/** Read-only Runway task monitor. Never creates, retries, cancels or bills a task. */
const BASE='https://api.dev.runwayml.com/v1/tasks/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES=new Map([['PENDING','pending'],['THROTTLED','pending'],['RUNNING','running'],['SUCCEEDED','succeeded'],['FAILED','failed'],['CANCELLED','cancelled']]);
/**
 * @param {string} taskId
 * @param {{env?: {RUNWAYML_API_SECRET?: string}, fetchImpl?: typeof fetch, timeoutMs?: number}} [options]
 */
export async function inspectRunwayTask(taskId,{env,fetchImpl=globalThis.fetch,timeoutMs=10000}={}){
 const blocked=(status)=>Object.freeze({provider:'runway',status,generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false});
 if(!UUID.test(taskId||''))return blocked('invalid_task_id');
 const key=env?.RUNWAYML_API_SECRET;
 if(typeof key!=='string'||key.length<16||key.length>512||/\s/.test(key))return blocked('not_configured');
 if(typeof fetchImpl!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>15000)return blocked('unavailable');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetchImpl(BASE+taskId,{method:'GET',headers:{Authorization:'Bearer '+key,'X-Runway-Version':'2024-11-06',Accept:'application/json'},signal:controller.signal,redirect:'manual'});
  if(response.status===404)return blocked('not_found');
  if(response.status===401||response.status===403)return blocked('authentication_rejected');
  if(response.status===429)return blocked('rate_limited');
  if(response.status>=500)return blocked('provider_error');
  if(!response.ok||response.status>=300)return blocked('unverified');
  const task=await response.json();
  if(task?.id!==taskId||!STATES.has(task?.status))return blocked('unverified');
  const status=STATES.get(task.status);
  // estimatedCost on nonterminal tasks is never a final charge.
  const credits=task.cost?.credits;
  const finalCredits=['succeeded','failed','cancelled'].includes(status)&&Number.isSafeInteger(credits)&&credits>=0?credits:null;
  return Object.freeze({provider:'runway',taskId,status,finalCredits,outputAvailable:status==='succeeded'&&Array.isArray(task.output)&&task.output.length>0,generationEnabled:false,providerCalled:true,jobCreated:false,paymentAuthorized:false});
 }catch{return blocked(controller.signal.aborted?'timed_out':'network_unavailable');}
 finally{clearTimeout(timer);}
}
