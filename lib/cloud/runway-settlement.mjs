import {classifyProviderCharge} from './provider-reconciliation.mjs';
import {extractRunwayClipBinding} from './runway-clip-job-binding.mjs';
import {inspectRunwayTask} from './runway-task-monitor.mjs';

// Internal only. Load job and approval from the private ledger. A trusted
// verifier must independently authenticate the final billing receipt.
// Neither a successful task nor a published rate proves the charge.
export async function settleRunwayTask({job,approval,db,readVerifiedReceipt,env,fetchImpl}={}){
 const result=(status,reason)=>({status,reason,generationEnabled:false,paymentAuthorized:false,jobCreated:false});
 const hold=reason=>result('reconciliation_required',reason);
 if(typeof window!=='undefined'||typeof db?.callInternal!=='function'||typeof readVerifiedReceipt!=='function')
  return result('blocked','Private accounting and receipt verification required');
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 if(job?.provider!=='runway'||!uuid.test(job.id)||!uuid.test(job.owner_id)||!uuid.test(job.production_id)||
    !['running','needs_reconciliation'].includes(job.status)||job.actual_charge_cents!==null||
    !Number.isFinite(Date.parse(job.submission_started_at))||job.attempts!==1||
    !extractRunwayClipBinding(job.idempotency_key)||!Number.isSafeInteger(job.max_charge_cents)||
    job.max_charge_cents<1||job.max_charge_cents>2000||
    approval?.decision!=='approve_paid_clip'||approval.productionId!==job.production_id||
    approval.ownerId!==job.owner_id||approval.clipBinding!==job.idempotency_key||
    approval.maximumCostCents!==job.max_charge_cents||approval.currency!=='USD'||
    typeof approval.quoteId!=='string'||approval.quoteId.length<8)
  return hold('Submitted job and saved approval required');
 const taskId=job.provider_request_id;
 const task=await inspectRunwayTask(taskId,{env,fetchImpl});
 if(['pending','running'].includes(task.status))return result('waiting','Task still in progress');
 if(!['succeeded','failed','cancelled'].includes(task.status)||task.taskId!==taskId)
  return hold('Provider outcome not verified');
 const identity={provider:'runway',taskId,quoteId:approval.quoteId,productionId:job.production_id,
  jobId:job.id,idempotencyKey:job.idempotency_key,outcome:task.status};
 let receipt;
 try{receipt=await readVerifiedReceipt(Object.freeze(identity))}
 catch{return hold('Receipt lookup unconfirmed')}
 if(receipt?.final!==true||Object.entries(identity).some(([k,v])=>receipt[k]!==v))
  return hold('Final receipt does not match submitted task');
 // A terminal provider credit amount must agree with the independently
 // verified receipt. Do not infer an all-in USD price from a credit list rate.
 if(task.finalCredits!==null&&receipt.providerCredits!==task.finalCredits)
  return hold('Final provider credits and billing receipt disagree');
 const decision=classifyProviderCharge({
  reservation:{amountCents:job.max_charge_cents,idempotencyKey:job.idempotency_key},receipt
 });
 if(decision.action!=='settle')return hold(decision.reason);
 try{
  const response=await db.callInternal('settle_bound_runway_job',{
   p_production:identity.productionId,p_job:identity.jobId,p_binding:identity.idempotencyKey,
   p_task:taskId,p_quote:identity.quoteId,p_receipt:decision.receiptId,p_currency:'USD',
   p_charge:decision.chargeCents,p_success:task.status==='succeeded'
  });
  if(response?.error||response?.data!==true)return hold('Accounting transaction refused');
 }catch{return hold('Settlement unconfirmed. Read ledger before continuing.')}
 return {...result('settled','Verified final receipt'),outcome:task.status,chargeCents:decision.chargeCents,
  releaseCents:decision.releaseCents,outputAvailable:task.outputAvailable===true};
}

// Archive only after a confirmed settlement. Retrying an archive never
// resubmits a generation task or changes an already committed charge.
export async function archiveSettledOutput({client,db,productionId,jobId,env,fetchImpl}){
 if(typeof window!=='undefined'||typeof db?.callInternal!=='function')throw Error('Private worker required');
 const {importSettledRunwayVideo}=await import('./runway-output-import.mjs');
 const output=await importSettledRunwayVideo(client,{productionId,jobId,env,fetchImpl});
 if(!output.archiveVerified){
  const result=await db.callInternal('pin_runway_output',{
   p_production:productionId,p_job:jobId,p_asset:output.assetId,p_digest:output.sha256
  });
  if(result?.error||result?.data!==true)throw Error('Output archive not confirmed');
 }
 return {...output,archiveVerified:true};
}

export async function processRunwayResult(options){
 const settlement=await settleRunwayTask(options);
 if(settlement.status!=='settled'||settlement.outcome!=='succeeded')return settlement;
 try{
  const output=await archiveSettledOutput({...options,productionId:options.job.production_id,jobId:options.job.id});
  return {...settlement,archiveStatus:'verified',output};
 }catch{
  return {...settlement,archiveStatus:'retrieval_required'};
 }
}
