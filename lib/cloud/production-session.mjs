import {seriesOpening} from './series-opening.mjs';
import {movieScenes} from './movie-scenes.mjs';
import {requireStudioOwner,productionBudgetCents} from './owner-access.mjs';
import {projectProductionKindsMatch} from './project-production-kind.mjs';
import {buildRunwayClipJobPlan} from './runway-clip-job-binding.mjs';
import {cloudStoryboardReadiness,sceneNeedsContinuityReview} from '../visual-editor.mjs';
import {readBoundRunwayStartingImage} from './runway-verified-image.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=v=>typeof v==='string'&&UUID.test(v);
const safe={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false};
export class StoryboardIssue extends Error {}
async function loadSnapshot(client,{projectId,productionId,maximumClipSeconds}={},preview=false){
 if(!id(projectId)||!id(productionId)||![5,10,15].includes(maximumClipSeconds))throw Error('Select a saved project, production and clip length');
 const ownerId=await requireStudioOwner(client);
 const [pr,po]=await Promise.all([
  client.from('studio_projects').select('id,owner_id,revision,kind,visual_bible').eq('id',projectId).eq('owner_id',ownerId).single(),
  client.from('studio_productions').select('id,project_id,owner_id,title,revision,kind,budget_cents,mode,storyboard').eq('id',productionId).eq('project_id',projectId).eq('owner_id',ownerId).single()
 ]);
 const project=pr.data,production=po.data;
 if(pr.error||po.error||project?.id!==projectId||production?.id!==productionId||project.owner_id!==ownerId||production.owner_id!==ownerId||production.project_id!==projectId||!Number.isSafeInteger(project.revision)||project.revision<0||!Number.isSafeInteger(production.revision)||production.revision<0||!projectProductionKindsMatch(project.kind,production.kind)||production.budget_cents!==productionBudgetCents(production.kind)||!['auto','approval'].includes(production.mode))throw Error('Saved production unavailable');
 const legacy=preview&&Array.isArray(production.storyboard);
 const scenes=legacy?production.storyboard:production.storyboard?.scenes;
 if(!Array.isArray(scenes)||!scenes.length)throw new StoryboardIssue('No saved scenes yet. Open Storyboard, add a description and choose Save storyboard. Then load again.');
 const ids=new Set();
 let totalSeconds=0,clipCount=0;
 for(const [i,scene] of scenes.entries()){
  const label='Scene '+(i+1);
  if(typeof scene?.description!=='string'||!scene.description.trim()||scene.description.length>3000)
   throw new StoryboardIssue(label+' needs a description of 1–3,000 characters. Edit and save the storyboard.');
  if(!Number.isSafeInteger(scene.duration)||scene.duration<1)
   throw new StoryboardIssue(label+' needs a whole number of seconds above zero. Edit and save the storyboard.');
  if(typeof scene.id!=='string'||!scene.id.trim()||scene.id.length>128||ids.has(scene.id))
   throw new StoryboardIssue(label+' has a missing or duplicate ID. Copy its text, recreate the scene and save.');
  ids.add(scene.id);
  totalSeconds+=scene.duration;
  clipCount+=Math.ceil(scene.duration/maximumClipSeconds);
 }
 const limit=production.kind==='music'?180:420;
 if(totalSeconds>limit)throw new StoryboardIssue('Saved storyboard exceeds the production duration cap. Shorten it to '+limit+' seconds or less and save.');
 if(clipCount>100)throw new StoryboardIssue('This split creates more than 100 clips. Choose a longer clip length or shorten the storyboard.');
 const localOnly=preview&&(legacy||scenes.some(s=>s.duration>30));
 // Never mint paid bindings for an editor-only timeline.
 const plan=localOnly?{clips:[]}:await buildRunwayClipJobPlan({projectId,productionId,revision:production.revision,scenes,maximumClipSeconds});
 if(localOnly)for(const scene of scenes){
  for(let offset=0;offset<scene.duration;offset+=maximumClipSeconds){
   plan.clips.push({clipIndex:plan.clips.length,sceneId:scene.id,sceneOffsetSeconds:offset,
    durationSeconds:Math.min(maximumClipSeconds,scene.duration-offset),idempotencyKey:''});
  }
 }
 const clips=plan.clips.map(slot=>{const scene=scenes.find(s=>s.id===slot.sceneId);return {clipIndex:slot.clipIndex,sceneId:slot.sceneId,sceneOffsetSeconds:slot.sceneOffsetSeconds,durationSeconds:slot.durationSeconds,clipBinding:slot.idempotencyKey,description:scene.description,referenceAssetId:id(scene.referenceAssetId)?scene.referenceAssetId:null,sceneApproved:scene.approved===true,reviewReady:!localOnly&&scene.approved===true&&!!scene.referenceSnapshot&&id(scene.referenceAssetId)&&scene.referenceSnapshot.sceneReferenceAssetId===scene.referenceAssetId&&cloudStoryboardReadiness({scenes:[scene]},project.visual_bible).ready&&!sceneNeedsContinuityReview(scene,project.visual_bible)}});
 const paidSceneReady=!localOnly&&cloudStoryboardReadiness(production.storyboard,project.visual_bible).ready&&scenes.every(s=>s.approved===true&&s.referenceSnapshot&&id(s.referenceAssetId)&&s.referenceSnapshot.sceneReferenceAssetId===s.referenceAssetId&&!sceneNeedsContinuityReview(s,project.visual_bible));
 return {ownerId,project,production,scenes,session:{...(localOnly?{localOnly:true}:{}),status:'saved_production_session',projectId,productionId,projectRevision:project.revision,productionRevision:production.revision,title:production.title,kind:production.kind,mode:production.mode,budgetCapCents:production.budget_cents,maximumClipSeconds,totalSeconds,clips,paidSceneReady,liveQuoteAvailable:false,...safe}};
}
export async function loadConsolePreview(client,input){
 const {session,scenes,project}=await loadSnapshot(client,input,true);
 return {...session,opening:seriesOpening(session,project.visual_bible),movieScenes:movieScenes(scenes,project.visual_bible)};
}
export async function loadProductionSession(client,input){return (await loadSnapshot(client,input)).session;}
/** Expose the exact clip and private image checksum for owner review, never a payment authorization. */
export async function preparePaidClipReview(client,input={}){
 const {session,ownerId}=await loadSnapshot(client,input);
 if(!(session.paidSceneReady||(session.mode==='approval'&&session.clips[input.clipIndex]?.reviewReady))||session.projectRevision!==input.projectRevision||session.productionRevision!==input.productionRevision||!Number.isInteger(input.clipIndex)||!['480p','720p'].includes(input.resolution))throw Error('Save the current visual bible and approved storyboard, then reload the production');
 const clip=session.clips[input.clipIndex];
 if(!clip||clip.clipBinding!==input.clipBinding||!clip.referenceAssetId||clip.description.trim().length>1000)throw Error('Selected clip changed or lacks an approved image or valid prompt');
 const image=await readBoundRunwayStartingImage(client,{ownerId,projectId:session.projectId,referenceAssetId:clip.referenceAssetId});
 // Detect edits made during image verification, not a claim of atomic paid authorization.
 const latest=(await loadSnapshot(client,input)).session;
 if(latest.projectRevision!==session.projectRevision||latest.productionRevision!==session.productionRevision||latest.mode!==session.mode||latest.paidSceneReady!==session.paidSceneReady||JSON.stringify(latest.clips)!==JSON.stringify(session.clips))throw Error('Saved production changed while reviewing the image');
 return {status:'exact_clip_review_only',projectId:session.projectId,productionId:session.productionId,projectRevision:session.projectRevision,productionRevision:session.productionRevision,maximumClipSeconds:session.maximumClipSeconds,clipIndex:clip.clipIndex,clipBinding:clip.clipBinding,description:clip.description,durationSeconds:clip.durationSeconds,referenceAssetId:clip.referenceAssetId,referenceSha256:image.sha256,resolution:input.resolution,model:'grok_imagine_1_5_lite',budgetCapCents:session.budgetCapCents,liveQuoteAvailable:false,quoteId:null,maximumCostCents:null,reason:'A verified per-clip maximum charge and provider submission contract are not configured. Reference prices cannot authorize paid work.',...safe};
}
