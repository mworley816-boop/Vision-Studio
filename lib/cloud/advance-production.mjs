import {loadProductionSession,preparePaidClipReview} from './production-session.mjs';
import {readProductionProgress} from './production-progress.mjs';
import {reserveApprovedRunwayClip} from './runway-bound-reservation.mjs';

// Internal only. Invoke after settlement, or after a new owner decision.
// readConsent must read trusted owner records, never a browser request.
// Automatic consent covers an ordered, immutable set of exact quoted clips.
export async function advanceProduction({client,input,readConsent,contract,db,resolveVerifiedQuote}){
  if(typeof window!=='undefined')throw Error('Server only');
  const session=await loadProductionSession(client,input);
  const progress=await readProductionProgress(client,session);
  if(!['production_permission','clip_approval'].includes(progress.state))return progress;
  if(contract?.provider!=='runway'||contract.verifiedExactImageDelivery!==true||
     contract.verifiedMaximumCharge!==true||contract.verifiedIdempotency!==true)
    return {...progress,state:'provider_blocked'};
  const automatic=session.mode==='auto';
  const consent=await readConsent(session,progress.next);
  if(!consent||consent.confirmed!==true||consent.decision!==(automatic?'approve_paid_production':'approve_paid_clip')||
     !Number.isFinite(Date.parse(consent.expiresAt))||Date.parse(consent.expiresAt)<=Date.now()||
     !Array.isArray(consent.clips)||consent.clips.length!==(automatic?session.clips.length:1))return progress;
  let total=0, outstanding=0;
  const quotes=new Set();
  for(const [i,entry] of consent.clips.entries()){
    const slot=session.clips[automatic?i:progress.next];
    if(entry.clipBinding!==slot.clipBinding||!Number.isSafeInteger(entry.maximumCostCents)||entry.maximumCostCents<1)
      throw Error('Invalid clip permission');
    if(typeof entry.quoteId!=='string'||!entry.quoteId.trim()||quotes.has(entry.quoteId))
      throw Error('Distinct clip quotes required');
    quotes.add(entry.quoteId);
    total+=entry.maximumCostCents;
    if(progress.clips[slot.clipIndex]==='unreserved')outstanding+=entry.maximumCostCents;
  }
  const entry=consent.clips[automatic?progress.next:0];
  if(total>session.budgetCapCents||outstanding>progress.remaining)
    return {...progress,state:'budget_exhausted'};
  const review=await preparePaidClipReview(client,{...input,clipIndex:progress.next,
    projectRevision:consent.projectRevision,productionRevision:consent.productionRevision,
    clipBinding:entry.clipBinding,resolution:entry.resolution});
  if(entry.referenceSha256!==review.referenceSha256||entry.prompt!==review.description||
     entry.model!==review.model||entry.durationSeconds!==review.durationSeconds||
     entry.referenceAssetId!==review.referenceAssetId)throw Error('Clip permission changed');
  return reserveApprovedRunwayClip({client,db,contract,resolveVerifiedQuote,request:{
    ...review,confirmed:true,decision:'approve_paid_clip',quoteId:entry.quoteId,maximumCostCents:entry.maximumCostCents
  }});
}
