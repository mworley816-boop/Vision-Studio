import {createCloudClipResultsTemplate,buildCloudClipResultTimeline} from './cloud-clip-results.mjs';
import {extractRunwayClipBinding,matchRunwayClipJobs} from './runway-clip-job-binding.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=v=>typeof v==='string'&&UUID.test(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0;
const maxVideoBytes=25*1024*1024,maxTimelineBytes=128*1024*1024;
// Only completed ledger rows are candidates; the import endpoint rechecks ownership,
// settlement, budget, provider task and private storage independently.
export function prepareRunwayClipRecovery(context,history){
 const template=createCloudClipResultsTemplate(context);
 if(!history||history.productionId!==context.productionId||history.generationEnabled!==false||history.providerCalled!==false||history.paymentAuthorized!==false||!Array.isArray(history.jobs)||history.jobs.length>100)throw Error('Completed job history could not be verified');
 const seen=new Set(),jobs=[];
 for(const job of history.jobs){
  if(!job||!id(job.id)||seen.has(job.id))throw Error('Invalid or duplicate job identifier');
  seen.add(job.id);
  if(job.provider==='runway'&&job.status==='completed'&&job.maxChargeCentsInvalid===false&&job.actualChargeCentsInvalid===false&&cents(job.maxChargeCents)&&cents(job.actualChargeCents)&&job.actualChargeCents<=job.maxChargeCents&&job.maxChargeCents<=2000){
   jobs.push({id:job.id,updatedAt:typeof job.updatedAt==='string'?job.updatedAt:null,actualChargeCents:job.actualChargeCents,clipBinding:extractRunwayClipBinding(job.clipBinding)});
  }
 }
 return {template,slots:template.results,jobs};
}
export async function recoverRunwayClipTimeline({context,history,assignments,importJob,onProgress=()=>{},isCancelled=()=>false,verifySnapshot=async()=>{}}){
 const {template,slots,jobs}=prepareRunwayClipRecovery(context,history);
 if(!assignments||typeof assignments!=='object'||Object.keys(assignments).length!==slots.length||typeof importJob!=='function')throw Error('Choose one distinct completed job for every planned clip');
 const eligible=new Set(jobs.map(j=>j.id)),usedJobs=new Set();
 for(const slot of slots){
  const jobId=assignments[slot.clipIndex];
  if(!Object.hasOwn(assignments,slot.clipIndex)||!eligible.has(jobId)||usedJobs.has(jobId))throw Error('Choose one distinct completed job for every planned clip');
  usedJobs.add(jobId);
 }
 // A recognized ledger binding cannot be reassigned to another clip or revision.
 const linkedJobs=jobs.filter(job=>job.clipBinding!==null);
 if(linkedJobs.length){
  const {slotKeys}=await matchRunwayClipJobs(context,jobs);
  for(const slot of slots){
   const matched=linkedJobs.find(job=>job.id===assignments[slot.clipIndex]);
   if(matched&&matched.clipBinding!==slotKeys[slot.clipIndex])throw Error('Linked Runway job belongs to a different clip or storyboard revision');
  }
 }
 const checkCancel=()=>{if(isCancelled())throw Error('Recovery cancelled')};
 checkCancel();await verifySnapshot();checkCancel();
 const imported=[],usedAssets=new Set();let bytes=0;
 const results=[];let providerCalled=false;
 for(const slot of slots){
  checkCancel();
  const jobId=assignments[slot.clipIndex];
  onProgress(results.length,slots.length);
  const result=await importJob(jobId);
  checkCancel();
  if(!result||result.productionId!==context.productionId||result.jobId!==jobId||!id(result.assetId)||result.mediaType!=='video/mp4'||(result.providerCalled!==true&&!(result.providerCalled===false&&result.reused===true&&result.archiveVerified===true&&/^[a-f0-9]{64}$/.test(result.sha256)))||result.generationEnabled!==false||result.jobCreated!==false||result.paymentAuthorized!==false||result.sceneAssignmentVerified!==false||typeof result.reused!=='boolean'||!Number.isSafeInteger(result.bytes)||result.bytes<12||result.bytes>maxVideoBytes)throw Error('Completed video import could not be verified');
  if(usedAssets.has(result.assetId))throw Error('Distinct jobs returned the same asset; review the assignments');
  providerCalled ||= result.providerCalled;
  usedAssets.add(result.assetId);bytes+=result.bytes;
  if(bytes>maxTimelineBytes)throw Error('Recovered videos exceed the 128 MiB browser preview limit');
  imported.push({id:result.assetId,media_type:'video/mp4'});
  results.push({...slot,status:'completed',assetId:result.assetId});
 }
 await verifySnapshot();checkCancel();
 const manifest={...template,results};
 const timeline=buildCloudClipResultTimeline(manifest,{...context,assets:[...(context.assets??[]),...imported]});
 return {entries:timeline.entries,totalSeconds:timeline.totalSeconds,imported,manifest,generationEnabled:false,providerCalled,jobCreated:false,paymentAuthorized:false};
}
