import {authorizeProviderSubmission} from './provider-reconciliation.mjs';
/** Internal worker boundary. No provider transport or queue mutation is performed here. */
export function inspectRunwayWorkerJob({job,quote,review,now=Date.now(),contract}={}){
 const block=reason=>({status:'blocked',reason,generationEnabled:false,providerCalled:false});
 if(!job||job.status!=='running'||typeof job.worker_id!=='string'||!Number.isFinite(Date.parse(job.lease_expires_at))||Date.parse(job.lease_expires_at)<=now||job.provider!=='runway'||job.provider_request_id!=null||job.attempts!==1)return block('Fresh first-attempt worker lease required');
 if(!review||review.approved!==true||review.productionId!==job.production_id||review.quoteId!==quote?.quoteId||review.idempotencyKey!==job.idempotency_key)return block('Matching saved approval required');
 if(quote?.provider!=='runway'||quote.productionId!==job.production_id||quote.priceCents!==job.max_charge_cents)return block('Matching reserved quote required');
 try{authorizeProviderSubmission({quote,reservation:{productionId:job.production_id,quoteId:quote.quoteId,status:'reserved',amountCents:job.max_charge_cents,idempotencyKey:job.idempotency_key},approved:true,now});}catch{return block('Reservation authorization failed');}
 if(contract?.verifiedIdempotency!==true||contract?.verifiedMaximumCharge!==true)return block('Provider submission and billing guarantees unverified');
 return {status:'review_only',generationEnabled:false,providerCalled:false,reason:'Atomic submission authorization not connected'};
}
