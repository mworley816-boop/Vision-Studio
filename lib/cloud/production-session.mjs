import {requireStudioOwner,productionBudgetCents} from './owner-access.mjs';
import {projectProductionKindsMatch} from './project-production-kind.mjs';
import {buildRunwayClipJobPlan} from './runway-clip-job-binding.mjs';
import {cloudStoryboardReadiness,sceneNeedsContinuityReview} from '../visual-editor.mjs';
import {readBoundRunwayStartingImage} from './runway-verified-image.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=v=>typeof v==='string'&&UUID.test(v);
const safe={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false};
async function loadSnapshot(client,{projectId,productionId,maximumClipSeconds}={}){
 if(!id(projectId)||!id(productionId)||![5,10,15].includes(maximumClipSeconds))throw Error('Select a saved project, production and clip length');
 const ownerId=await requireStudioOwner(client);
 const [pr,po]=await Promise.all([
  client.from('studio_projects').select('id,owner_id,revision,kind,visual_bible').eq('id',projectId).eq('owner_id',ownerId).single(),
  client.from('studio_productions').select('id,project_id,owner_id,title,revision,kind,budget_cents,mode,storyboard').eq('id',productionId).eq('project_id',projectId).eq('owner_id',ownerId).single()
 ]);
 const project=pr.data,production=po.data;
 if(pr.error||po.error||project?.id!==projectId||production?.id!==productionId||project.owner_id!==ownerId||production.owner_id!==ownerId||production.project_id!==projectId||!Number.isSafeInteger(project.revision)||project.revision<0||!Number.isSafeInteger(production.revision)||production.revision<0||!projectProductionKindsMatch(project.kind,production.kind)||production.budget_cents!==productionBudgetCents(production.kind)||!['auto','approval'].includes(production.mode))throw Error('Saved production unavailable');
 const scenes=production.storyboard?.scenes;
 if(!Array.isArray(scenes)||!scenes.length||scenes.some(s=>!s||typeof s.description!=='string'||!s.description.trim()))throw Error('Add and save storyboard scenes first');
 const plan=await buildRunwayClipJobPlan({projectId,productionId,revision:production.revision,scenes,maximumClipSeconds});
 const totalSeconds=plan.clips.reduce((n,c)=>n+c.durationSeconds,0);
 if(totalSeconds>(production.kind==='music'?180:420))throw Error('Saved storyboard exceeds the production duration cap');
 const clips=plan.clips.map(slot=>{const scene=scenes.find(s=>s.id===slot.sceneId);return {clipIndex:slot.clipIndex,sceneId:slot.sceneId,sceneOffsetSeconds:slot.sceneOffsetSeconds,durationSeconds:slot.durationSeconds,clipBinding:slot.idempotencyKey,description:scene.description,referenceAssetId:id(scene.referenceAssetId)?scene.referenceAssetId:null,sceneApproved:scene.approved===true}});
 const paidSceneReady=cloudStoryboardReadiness(production.storyboard,project.visual_bible).ready&&scenes.every(s=>s.approved===true&&s.referenceSnapshot&&id(s.referenceAssetId)&&s.referenceSnapshot.sceneReferenceAssetId===s.referenceAssetId&&!sceneNeedsContinuityReview(s,project.visual_bible));
 return {ownerId,project,production,scenes,session:{status:'saved_production_session',projectId,productionId,projectRevision:project.revision,productionRevision:production.revision,title:production.title,kind:production.kind,mode:production.mode,budgetCapCents:production.budget_cents,maximumClipSeconds,totalSeconds,clips,paidSceneReady,liveQuoteAvailable:false,...safe}};
}
export async function loadProductionSession(client,input){return (await loadSnapshot(client,input)).session;}
/** Expose the exact clip and private image checksum for owner review, never a payment authorization. */
export async function preparePaidClipReview(client,input={}){
 const {session,ownerId}=await loadSnapshot(client,input);
 if(!session.paidSceneReady||session.projectRevision!==input.projectRevision||session.productionRevision!==input.productionRevision||!Number.isInteger(input.clipIndex)||!['480p','720p'].includes(input.resolution))throw Error('Save the current visual bible and approved storyboard, then reload the production');
 const clip=session.clips[input.clipIndex];
 if(!clip||clip.clipBinding!==input.clipBinding||!clip.referenceAssetId||clip.description.trim().length>1000)throw Error('Selected clip changed or lacks an approved image or valid prompt');
 const image=await readBoundRunwayStartingImage(client,{ownerId,projectId:session.projectId,referenceAssetId:clip.referenceAssetId});
 // Detect edits made during image verification, not a claim of atomic paid authorization.
 const latest=(await loadSnapshot(client,input)).session;
 if(latest.projectRevision!==session.projectRevision||latest.productionRevision!==session.productionRevision||!latest.paidSceneReady||JSON.stringify(latest.clips)!==JSON.stringify(session.clips))throw Error('Saved production changed while reviewing the image');
 return {status:'exact_clip_review_only',projectId:session.projectId,productionId:session.productionId,projectRevision:session.projectRevision,productionRevision:session.productionRevision,maximumClipSeconds:session.maximumClipSeconds,clipIndex:clip.clipIndex,clipBinding:clip.clipBinding,description:clip.description,durationSeconds:clip.durationSeconds,referenceAssetId:clip.referenceAssetId,referenceSha256:image.sha256,resolution:input.resolution,model:'grok_imagine_1_5_lite',budgetCapCents:session.budgetCapCents,liveQuoteAvailable:false,quoteId:null,maximumCostCents:null,reason:'A verified per-clip maximum charge and provider submission contract are not configured. Reference prices cannot authorize paid work.',...safe};
}
