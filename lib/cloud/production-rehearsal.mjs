/** Local no-charge production rehearsal. Never creates paid jobs or authorization. */
const caps={music:500,episode:2000},durations={music:180,episode:420};
const flags={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false,costCents:0};
export function createRehearsalPlan(input,mode){
 if(!input||!Object.hasOwn(caps,input.kind)||input.budgetCapCents!==caps[input.kind]||!['auto','approval'].includes(mode)||!Array.isArray(input.clips)||input.clips.length<1||input.clips.length>100||typeof input.title!=='string'||!input.title.trim())throw Error('Valid production rehearsal required');
 if(input.generationEnabled!==false||input.providerCalled!==false||input.jobCreated!==false||input.paymentAuthorized!==false)throw Error('Cannot use paid job results for a rehearsal');
 let totalSeconds=0;
 const clips=input.clips.map((clip,index)=>{
  if(!clip||clip.clipIndex!==index||typeof clip.description!=='string'||!clip.description.trim()||clip.description.length>3000||!Number.isInteger(clip.durationSeconds)||clip.durationSeconds<1||clip.durationSeconds>15)throw Error('Invalid rehearsal clip');
  const startSeconds=totalSeconds;totalSeconds+=clip.durationSeconds;
  return {clipIndex:index,description:clip.description,referenceAssetId:typeof clip.referenceAssetId==='string'?clip.referenceAssetId:null,durationSeconds:clip.durationSeconds,startSeconds,endSeconds:totalSeconds};
 });
 if(totalSeconds!==input.totalSeconds||totalSeconds>durations[input.kind])throw Error('Rehearsal duration exceeds limits or differs from plan');
 return {title:input.title,kind:input.kind,mode,budgetCapCents:input.budgetCapCents,totalSeconds,clips,approved:mode==='auto'?clips.map(c=>c.clipIndex):[],...flags};
}
export function approveRehearsalClip(plan,index,approved){
 if(plan.mode!=='approval'||typeof approved!=='boolean'||!Number.isInteger(index)||!plan.clips.some(c=>c.clipIndex===index))throw Error('Invalid rehearsal approval');
 const set=new Set(plan.approved);if(approved)set.add(index);else set.delete(index);
 return {...plan,approved:[...set].sort((a,b)=>a-b)};
}
export function assertRehearsalReady(plan){
 if(!plan||!Array.isArray(plan.clips)||!plan.clips.length||!['auto','approval'].includes(plan.mode)||plan.paymentAuthorized!==false||plan.providerCalled!==false||plan.costCents!==0||!Array.isArray(plan.approved)||new Set(plan.approved).size!==plan.clips.length||plan.clips.some(c=>!plan.approved.includes(c.clipIndex)))throw Error('Review and approve every rehearsal clip before rendering');
 return plan;
}
export function rehearsalClipAt(plan,seconds){
 if(!Number.isFinite(seconds)||seconds<0||seconds>=plan.totalSeconds)return null;
 return plan.clips.find(c=>seconds>=c.startSeconds&&seconds<c.endSeconds)??null;
}
