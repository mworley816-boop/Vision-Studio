/** Runway Dev read-only authenticated connection probe.
 * GET /v1/organization is documented as a credit balance/usage endpoint.
 * Never sends a generation request, returns raw provider data or logs credentials.
 */
const URL='https://api.dev.runwayml.com/v1/organization';
const VERSION='2024-11-06';
/** Return only fixed diagnostic labels; never serialize error messages, URLs, or headers. */
export function classifyRunwayNetworkError(error,{aborted=false}={}){
 if(aborted)return 'timed_out';
 const code=error&&typeof error==='object'&&error.cause&&typeof error.cause==='object'?error.cause.code:undefined;
 if(code==='ENOTFOUND'||code==='EAI_AGAIN')return 'dns_failed';
 if(code==='ECONNREFUSED'||code==='ECONNRESET'||code==='ETIMEDOUT'||code==='UND_ERR_CONNECT_TIMEOUT')return 'connection_failed';
 if(typeof code==='string'&&/^ERR_TLS_|^CERT_|^DEPTH_ZERO_SELF_SIGNED_CERT$/.test(code))return 'tls_failed';
 // Fetch throws TypeError for redirects rejected by redirect:error, but also for network errors.
 // Do not guess the cause from its message because it may contain sensitive data.
 return 'network_unavailable';
}
/** @param {{env?: Record<string, string | undefined>, fetchImpl?: typeof fetch, timeoutMs?: number,checkModel?: boolean,checkRouter?: boolean}} [options] */
export async function probeRunwayConnection({env,fetchImpl=globalThis.fetch,timeoutMs=10000,checkModel=false,checkRouter=false}={}){
 const blocked=(status)=>Object.freeze({provider:'runway',status,generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false});
 const key=env?.RUNWAYML_API_SECRET;
 if(typeof key!=='string'||key.length<16||key.length>512||/\s/.test(key))return blocked('not_configured');
 if(typeof fetchImpl!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>15000)return blocked('unavailable');
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetchImpl(URL,{method:'GET',headers:{Authorization:'Bearer '+key,'X-Runway-Version':VERSION,Accept:'application/json'},signal:controller.signal,redirect:'manual'});
  if(response.status>=300&&response.status<400)return blocked('unexpected_redirect');
  if(response.status===400)return blocked('request_rejected');
  if(response.status===404)return blocked('endpoint_not_found');
  if(response.status===429)return blocked('rate_limited');
  if(response.status>=500)return blocked('provider_error');
  if(response.status===401||response.status===403)return blocked('authentication_rejected');
  if(!response.ok)return blocked('unverified');
  // A successful authenticated GET proves the connection, not pricing or credit sufficiency.
  const connected=blocked('connected_read_only');
  if(!checkModel)return connected;
  // Report a threshold only. Neither account data nor provider error text leaves the server.
  const report={...connected,modelAccess:'unknown',creditCheck:'unknown',pricing:'unknown',
   verifiedMaximumCharge:false,verifiedIdempotency:false};
  try{
   const account=await response.json();
   if(!Number.isFinite(account?.creditBalance)||account.creditBalance<0)
    return blocked('unverified');
   // Published 720p reference for 5 seconds plus one starting frame.
   report.creditCheck=account.creditBalance>=16?'covers_estimate':'below_estimate';
   if(checkRouter){
    report.routerStatus='unknown';
    try{
     const routers=await fetchImpl('https://api.dev.runwayml.com/v1/routers',{
      method:'GET',redirect:'manual',signal:controller.signal,
      headers:{Authorization:'Bearer '+key,'X-Runway-Version':VERSION,Accept:'application/json'}
     });
     if(routers.status===200&&Array.isArray((await routers.json())?.data))report.routerStatus='readable';
     else if([401,403,404,429].includes(routers.status))report.routerStatus='http_'+routers.status;
    }catch{/* Keep the independent catalog check available. */}
   }
   const model='grok_imagine_1_5_lite';
   const path='/v1/image_to_video';
   const query=new URLSearchParams({endpoint:path,model,includePrice:'true'});
   const catalog=await fetchImpl('https://api.dev.runwayml.com/v1/model_catalog?'+query,{
    method:'GET',redirect:'manual',signal:controller.signal,
    headers:{Authorization:'Bearer '+key,'X-Runway-Version':VERSION,Accept:'application/json'}
   });
   if(catalog.status!==200)return {...report,catalogStatus:[400,401,403,404,429].includes(catalog.status)?'http_'+catalog.status:'request_failed'};
   const body=await catalog.json();
   if(body?.schemaVersion!==1||!Array.isArray(body.models)||!Array.isArray(body.ungroupedEntries??[]))
    return {...report,catalogStatus:'unsupported_schema'};
   const matches=body.models.filter(m=>m?.medium==='video'&&Array.isArray(m.entries))
    .flatMap(m=>m.entries).concat(body.ungroupedEntries??[]).filter(e=>e?.path===path&&e.requestName===model);
   if(matches.length!==1)return {...report,catalogStatus:matches.length?'ambiguous':'not_listed'};
   report.catalogStatus='matched';
   const entry=matches[0];
   if(entry.state==='gated')report.modelAccess='gated';
   if(entry.state==='available'){
    report.modelAccess='available';
    if(entry.price?.unit==='credits_per_second'&&Number.isFinite(entry.price.credits)&&entry.price.credits>0)
     report.pricing='advertised_per_second';
   }
   return report;
  }catch{return report.creditCheck==='unknown'?blocked('unverified'):{...report,catalogStatus:controller.signal.aborted?'timeout':'invalid_response'}}
 }catch(error){return blocked(classifyRunwayNetworkError(error,{aborted:controller.signal.aborted}));}
 finally{clearTimeout(timer);}
}
