import {authorizeProviderSubmission,submitReservedProviderJob} from './provider-reconciliation.mjs';
import {extractRunwayClipBinding} from './runway-clip-job-binding.mjs';
import {readBoundRunwayStartingImage} from './runway-verified-image.mjs';
const MODEL='grok_imagine_1_5_lite';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isId=v=>typeof v==='string'&&UUID.test(v);
async function invoke(db,name,args){const r=await db.callInternal(name,args);if(!r||r.error)throw Error('Worker database operation unconfirmed');return r.data;}
/** Internal worker only. No scheduler or live Runway transport is installed.
 * The injected transport MUST preserve the approved image bytes, exact quote,
 * idempotency and maximum charge. Nothing is claimed by default. */
export async function runBoundRunwayWorkerOnce({enabled=false,db,client,workerId,leaseSeconds=120,contract,adapter,now=()=>Date.now()}={}){
 const blocked=reason=>({status:'blocked',reason,generationEnabled:false,providerCalled:false});
 if(typeof window!=='undefined'||enabled!==true)return blocked('Bound Runway worker disabled');
 if(typeof workerId!=='string'||workerId.length<8||workerId.length>120||!Number.isInteger(leaseSeconds)||leaseSeconds<30||leaseSeconds>600||typeof db?.callInternal!=='function'||!client?.from||typeof now!=='function')return blocked('Worker configuration unavailable');
 if(contract?.provider!=='runway'||contract.verifiedIdempotency!==true||contract.verifiedMaximumCharge!==true||contract.verifiedExactImageDelivery!==true||adapter?.supportsIdempotency!==true||adapter.supportsMaximumCharge!==true||adapter.supportsExactImageBytes!==true||typeof adapter.submit!=='function')return blocked('Verified idempotency, maximum charge and exact image delivery required');
 let claimed;
 try{claimed=await invoke(db,'claim_bound_runway_job',{p_worker:workerId,p_lease_seconds:leaseSeconds})}catch{return blocked('Claim unconfirmed; inspect ledger')}
 if(claimed===null)return {status:'idle',generationEnabled:false,providerCalled:false};
 const job=claimed?.job,approval=claimed?.approval;
 if(!isId(job?.id))return blocked('Claim receipt unverified; inspect ledger');
 let providerCalled=false;
 const quarantine=async reason=>{
  let quarantineConfirmed=false;
  try{quarantineConfirmed=await invoke(db,'quarantine_bound_runway_job',{p_job:job.id,p_worker:workerId})===true}catch{/* Never retry a provider call. */}
  return {status:'reconciliation_required',jobId:job.id,reason,quarantineConfirmed,generationEnabled:false,providerCalled};
 };
 if(!approval||approval.decision!=='approve_paid_clip'||!isId(approval.ownerId)||!isId(approval.projectId)||!isId(approval.productionId)||!isId(approval.referenceAssetId)||approval.productionId!==job.production_id||approval.ownerId!==job.owner_id||typeof approval.clipBinding!=='string'||approval.clipBinding!==job.idempotency_key||extractRunwayClipBinding(approval.clipBinding)!==approval.clipBinding||approval.maximumCostCents!==job.max_charge_cents||approval.currency!=='USD'||approval.model!==MODEL||!['480p','720p'].includes(approval.resolution)||!Number.isInteger(approval.durationSeconds)||approval.durationSeconds<1||approval.durationSeconds>15||typeof approval.prompt!=='string'||!approval.prompt.trim()||approval.prompt.trim().length>1000||typeof approval.referenceSha256!=='string'||!/^[a-f0-9]{64}$/.test(approval.referenceSha256)||job.provider!=='runway'||job.status!=='running'||job.worker_id!==workerId||job.attempts!==1||job.provider_request_id!==null||job.submission_started_at!==null||!Number.isFinite(Date.parse(job.lease_expires_at))||Date.parse(job.lease_expires_at)<=now())return quarantine('Claim or recorded paid approval invalid');
 let authorization,image;
 try{
  authorization=authorizeProviderSubmission({quote:{productionId:approval.productionId,kind:claimed.kind,provider:'runway',model:approval.model,priceCents:approval.maximumCostCents,currency:approval.currency,quoteId:approval.quoteId,expiresAt:approval.expiresAt},reservation:{productionId:approval.productionId,quoteId:approval.quoteId,status:'reserved',amountCents:job.max_charge_cents,idempotencyKey:approval.clipBinding},approved:true,now:now()});
  image=await readBoundRunwayStartingImage(client,{ownerId:approval.ownerId,projectId:approval.projectId,referenceAssetId:approval.referenceAssetId});
  if(image.sha256!==approval.referenceSha256)throw Error('Image bytes changed');
 }catch{return quarantine('Approved quote or private image no longer matches')}
 // Final transactional recheck; a false or uncertain response always means
 // no provider call. A consumed submission opportunity is never reopened.
 try{
  const started=await invoke(db,'begin_bound_runway_submission',{p_job:job.id,p_worker:workerId,p_approval:approval,p_reference_sha256:image.sha256});
  if(started!==true)return quarantine('Atomic final authorization refused');
 }catch{return quarantine('Atomic final authorization unconfirmed')}
 let receipt;
 try{
  // A slow gate response can outlive the quote or lease. Never reopen the gate.
  const dispatchTime=now();
  if(!Number.isFinite(dispatchTime)||dispatchTime>=Date.parse(approval.expiresAt)||dispatchTime>=Date.parse(job.lease_expires_at))
   return quarantine('Authorization expired before dispatch');
  providerCalled=true;
  receipt=await submitReservedProviderJob(adapter,authorization,{prompt:approval.prompt.trim(),durationSeconds:approval.durationSeconds,resolution:approval.resolution,referenceSha256:image.sha256,mediaType:image.mediaType,imageBytes:image.bytes,quoteId:approval.quoteId});
  if(!TASK.test(receipt.requestId))throw Error('Invalid provider task receipt');
 }catch{return quarantine('Provider submission uncertain; never retry automatically')}
 try{
  if(await invoke(db,'record_provider_submission',{p_job:job.id,p_worker:workerId,p_request:receipt.requestId})!==true)return quarantine('Provider task receipt not committed');
 }catch{return quarantine('Provider task receipt not committed')}
 return {status:'submitted',jobId:job.id,providerRequestId:receipt.requestId,generationEnabled:true,providerCalled:true,paymentAuthorized:true,chargeSettled:false};
}
