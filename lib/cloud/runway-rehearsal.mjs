import {Buffer} from 'node:buffer';
const model='grok_imagine_1_5_lite';
const slug='vision-grok-lite-25';
export async function rehearseRunway({secret,image,prompt,fetchImpl=fetch}){
 const result=status=>({status,generationEnabled:false,paymentAuthorized:false});
 if(typeof window!=='undefined'||typeof secret!=='string'||secret.length<16||/\s/.test(secret))return result('configuration_unavailable');
 if(!prompt?.trim()||prompt.length>1000||!['image/png','image/jpeg','image/webp'].includes(image?.mediaType)||!image.bytes?.length||image.bytes.length>3932100)return result('invalid_input');
 const headers={Authorization:'Bearer '+secret,'X-Runway-Version':'2024-11-06','Content-Type':'application/json'};
 const options={headers,redirect:'manual',signal:AbortSignal.timeout(20000)};
 const url='https://api.dev.runwayml.com/v1/';
 let stage='router_lookup';
 try{
  const list=await fetchImpl(url+'routers',{...options,headers:{Authorization:headers.Authorization,'X-Runway-Version':'2024-11-06',Accept:'application/json'},method:'GET'});
  if(!list.ok)return result(stage+'_'+list.status);
  stage='router_response';
  const routers=(await list.json()).data.filter(r=>r.slug===slug);
  if(routers.length>1)return result('ambiguous_router');
  let router=routers[0];
  if(!router){
   stage='router_setup';
   const settings={models:{mode:'allowlist_only',ids:[model]},maxCreditsPerGeneration:{video:25},optimizeFor:'cost'};
   const created=await fetchImpl(url+'routers',{...options,method:'POST',body:JSON.stringify({slug,name:'Vision Studio Grok Lite 25 credits',settings})});
   if(!created.ok)return result(stage+'_'+created.status);
   router=await created.json();
  }
  const settings=router?.settings;
  if(router?.slug!==slug||settings?.models?.mode!=='allowlist_only'||settings.models.ids?.length!==1||settings.models.ids[0]!==model||settings.maxCreditsPerGeneration?.video!==25)return result('router_settings_mismatch');
  const uri='data:'+image.mediaType+';base64,'+Buffer.from(image.bytes).toString('base64');
  const input={duration:5,resolution:'720p',promptText:prompt,referenceImages:[{role:'first',uri}]};
  stage='routing_preview';
  const preview=await fetchImpl(url+'generate/video',{...options,method:'POST',body:JSON.stringify({configId:slug,input,dryRun:true})});
  if(preview.status===400){
   const problem=await preview.json();
   if(problem.code==='no_eligible_model'){
    const failed=problem.pipeline?.find(f=>Array.isArray(f.models)&&!f.models.length)?.filter;
    return result(['capability','prompt_length','input_support','allow_deny','price'].includes(failed)?'excluded_by_'+failed:'no_eligible_model');
   }
   return result('input_validation_failed');
  }
  if(!preview.ok)return result(stage+'_'+preview.status);
  const response=await preview.json();
  const r=response?.routing;
  if(response?.dryRun!==true||'id' in response||r?.model!==model||r.configId!==slug||r.resolvedSettings?.priceCeiling!==25)return result('decision_mismatch');
  const credits=r.estimatedCost?.credits;
  if(!Number.isFinite(credits)||credits<=0||credits>25)return result('price_outside_limit');
  return {...result('preview_verified'),credits};
 }catch{return result(stage+'_unconfirmed')}
}
