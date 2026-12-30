import {requireStudioOwner,productionBudgetCents} from './owner-access.mjs';
import {sha256} from './asset-registry.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const taskUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxBytes=25*1024*1024;
const isId=v=>typeof v==='string'&&uuid.test(v);
const validCents=v=>Number.isSafeInteger(v)&&v>=0;
const safe={generationEnabled:false,jobCreated:false,paymentAuthorized:false,sceneAssignmentVerified:false};
async function readBounded(response,limit){
 if(response.status!==200||!response.body)throw Error('Provider response unavailable');
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw Error('Provider response exceeds size limit');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Provider response exceeds size limit');chunks.push(value);}
 }catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 if(!size||(length!==null&&size!==Number(length)))throw Error('Provider response size mismatch');
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}return bytes;
}
function trustedOutputUrl(value,configuredHosts){
 if(typeof value!=='string'||value.length>8192)throw Error('Invalid provider output URL');
 const url=new URL(value);
 const hosts=new Set(['dnznrvs05pmza.cloudfront.net',...(configuredHosts??'').split(',').map(s=>s.trim().toLowerCase()).filter(s=>/^[a-z0-9-]+\.cloudfront\.net$/.test(s))]);
 if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||!hosts.has(url.hostname)||!url.pathname.toLowerCase().endsWith('.mp4'))throw Error('Provider output host or format not approved');
 return url.href;
}
export async function fetchCompletedVideo(taskId,{env,fetchImpl,timeoutMs}){
 const key=env?.RUNWAYML_API_SECRET;
 if(typeof key!=='string'||key.length<16||key.length>512||/\s/.test(key))throw Error('Runway credentials unavailable');
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetchImpl('https://api.dev.runwayml.com/v1/tasks/'+taskId,{method:'GET',headers:{Authorization:'Bearer '+key,'X-Runway-Version':'2024-11-06',Accept:'application/json'},redirect:'manual',signal:controller.signal});
  const task=JSON.parse(new TextDecoder().decode(await readBounded(response,65536)));
  if(task.id!==taskId||task.status!=='SUCCEEDED'||!Array.isArray(task.output)||task.output.length!==1)throw Error('Single completed Runway output required');
  const url=trustedOutputUrl(task.output[0],env?.RUNWAY_OUTPUT_HOSTS);
  const video=await fetchImpl(url,{method:'GET',headers:{Accept:'video/mp4'},redirect:'manual',signal:controller.signal});
  if(video.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='video/mp4')throw Error('Provider output is not MP4');
  const bytes=await readBounded(video,maxBytes);
  if(bytes.length<12||String.fromCharCode(...bytes.slice(4,8))!=='ftyp')throw Error('Invalid MP4 signature');
  return bytes;
 }finally{clearTimeout(timer)}
}
// Only an already settled owner job can be retrieved. No submission, retry or charge mutation.
export async function importSettledRunwayVideo(client,{productionId,jobId,env,fetchImpl=globalThis.fetch,timeoutMs=25000}={}){
 if(!isId(productionId)||!isId(jobId)||typeof fetchImpl!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>30000)throw Error('Invalid import request');
 const owner=await requireStudioOwner(client);if(!isId(owner))throw Error('Invalid owner');
 const prod=await client.from('studio_productions').select('id,project_id,kind,budget_cents').eq('id',productionId).eq('owner_id',owner).maybeSingle();
 if(prod.error||prod.data?.id!==productionId||!isId(prod.data.project_id)||prod.data.budget_cents!==productionBudgetCents(prod.data.kind))throw Error('Production unavailable');
 const projectId=prod.data.project_id;
 const project=await client.from('studio_projects').select('id').eq('id',projectId).eq('owner_id',owner).maybeSingle();
 if(project.error||project.data?.id!==projectId)throw Error('Project unavailable');
 const job=await client.from('studio_paid_jobs').select('id,provider,status,provider_request_id,submission_started_at,max_charge_cents,actual_charge_cents,runway_output_sha256').eq('id',jobId).eq('production_id',productionId).eq('owner_id',owner).maybeSingle();
 const j=job.data;
 if(job.error||j?.id!==jobId||j.provider!=='runway'||j.status!=='completed'||!taskUuid.test(j.provider_request_id??'')||!Number.isFinite(Date.parse(j.submission_started_at))||!validCents(j.actual_charge_cents)||!validCents(j.max_charge_cents)||j.actual_charge_cents>j.max_charge_cents||j.max_charge_cents>prod.data.budget_cents)throw Error('A settled Runway job within the production reservation is required');
 const pinned=j.runway_output_sha256;
 if(pinned!=null&&!/^[a-f0-9]{64}$/.test(pinned))throw Error('Invalid archived output digest');
 const bytes=pinned?null:await fetchCompletedVideo(j.provider_request_id,{env,fetchImpl,timeoutMs});
 const digest=pinned??sha256(bytes);
 const path=owner+'/'+projectId+'/runway-'+jobId+'-'+digest+'.mp4';
 const lookup=()=>client.from('studio_assets').select('id,media_type,storage_path').eq('owner_id',owner).eq('project_id',projectId).eq('production_id',productionId).eq('storage_path',path).maybeSingle();
 let length=0;
 const result=(asset,reused)=>({productionId,jobId,assetId:asset.id,mediaType:'video/mp4',bytes:length,reused,sha256:digest,providerCalled:!pinned,archiveVerified:!!pinned,...safe});
 const validAsset=a=>isId(a?.id)&&a.media_type==='video/mp4'&&a.storage_path===path;
 const bucket=client.storage.from('vision-private');
 async function verifyExisting(){
  const stored=await bucket.download(path);
  if(stored.error||!(stored.data instanceof Blob)||stored.data.size<12||stored.data.size>maxBytes||(bytes&&stored.data.size!==bytes.byteLength)||sha256(new Uint8Array(await stored.data.arrayBuffer()))!==digest)throw Error('Existing private video could not be verified');
  length=stored.data.size;
 }
 const prior=await lookup();
 if(prior.error)throw Error('Private asset lookup failed');
 if(prior.data){if(!validAsset(prior.data))throw Error('Invalid private asset registration');await verifyExisting();return result(prior.data,true);}
 if(pinned)throw Error('Archived private video is missing');
 // Never overwrite an object. If upload reports error, only continue with matching stored bytes.
 await bucket.upload(path,new Blob([bytes],{type:'video/mp4'}),{contentType:'video/mp4',upsert:false});
 await verifyExisting();
 const registered=await client.from('studio_assets').insert({owner_id:owner,project_id:projectId,production_id:productionId,storage_path:path,media_type:'video/mp4'}).select('id,media_type,storage_path').single();
 if(!registered.error&&validAsset(registered.data))return result(registered.data,false);
 const concurrent=await lookup();
 if(!concurrent.error&&validAsset(concurrent.data))return result(concurrent.data,true);
 // Keep the content-addressed object on uncertain registration; retry can verify and recover.
 throw Error('Private video registration could not be confirmed; retry import to recover');
}
