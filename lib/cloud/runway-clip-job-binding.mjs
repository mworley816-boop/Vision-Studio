import {createCloudClipResultsTemplate} from './cloud-clip-results.mjs';
const PREFIX='vision-clip-v1:';
const TOKEN=/^vision-clip-v1:[a-f0-9]{64}:(0|[1-9][0-9]?)$/;
// Export only the recognized, non-secret clip identifier from the existing ledger.
// Never expose arbitrary reservation keys or provider request IDs.
export function extractRunwayClipBinding(value){
 return typeof value==='string'&&TOKEN.test(value)?value:null;
}
// Canonical snapshot including the full ordered storyboard and split size.
// A change to ANY of those fields changes every binding. This is a planning
// contract, not a signed authorization, quote, reservation or provider request.
export async function buildRunwayClipJobPlan(context){
 const template=createCloudClipResultsTemplate(context);
 if(!globalThis.crypto?.subtle)throw Error('Secure clip identity hashing unavailable');
 const canonical=JSON.stringify([template.format,template.projectId,template.productionId,template.revision,template.maximumClipSeconds,template.scenes.map(s=>[s.id,s.description,s.duration])]);
 const digest=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical)));
 const hash=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
 return {format:'vision-runway-clip-job-plan-v1',projectId:template.projectId,productionId:template.productionId,revision:template.revision,maximumClipSeconds:template.maximumClipSeconds,storyboardDigest:hash,clips:template.results.map(slot=>({clipIndex:slot.clipIndex,sceneId:slot.sceneId,sceneOffsetSeconds:slot.sceneOffsetSeconds,durationSeconds:slot.durationSeconds,idempotencyKey:PREFIX+hash+':'+slot.clipIndex})),generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false};
}
// The future reservation/submission adapter must derive the key from the
// saved snapshot, never accept a browser-supplied key as spending authority.
export async function verifyRunwayClipJobBinding(context,clipIndex,key){
 const plan=await buildRunwayClipJobPlan(context);
 return Number.isInteger(clipIndex)&&plan.clips.some(c=>c.clipIndex===clipIndex&&c.idempotencyKey===key);
}
// Match only the normalized, eligible jobs supplied by the owner-scoped
// recovery history. Duplicate matches and stale/untagged jobs are not guessed.
export async function matchRunwayClipJobs(context,jobs){
 if(!Array.isArray(jobs)||jobs.length>100)throw Error('Invalid completed jobs');
 const plan=await buildRunwayClipJobPlan(context),assignments={},slotKeys={};
 const seen=new Set();for(const job of jobs){
  if(!job||typeof job.id!=='string'||seen.has(job.id))throw Error('Duplicate completed job');
  seen.add(job.id);
 }
 let conflicts=0,stale=0;
 const availableKeys=new Set(plan.clips.map(c=>c.idempotencyKey));
 for(const job of jobs)if(extractRunwayClipBinding(job.clipBinding)&&!availableKeys.has(job.clipBinding))stale++;
 for(const clip of plan.clips){
  slotKeys[clip.clipIndex]=clip.idempotencyKey;
  const matches=jobs.filter(j=>j.clipBinding===clip.idempotencyKey);
  if(matches.length===1)assignments[clip.clipIndex]=matches[0].id;
  else if(matches.length>1)conflicts++;
 }
 return {assignments,slotKeys,linkedCount:Object.keys(assignments).length,conflicts,stale};
}
