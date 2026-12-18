import {buildSceneProductionManifest} from './scene-production-manifest.mjs';
import {buildVideoAssemblyPlan} from './video-assembly-plan.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMAT='vision-cloud-clip-results-v1';
function contextSnapshot({projectId,productionId,revision,scenes,maximumClipSeconds=15}={}) {
 if (!UUID.test(projectId??'')||!UUID.test(productionId??'')||!Number.isSafeInteger(revision)||revision<0) throw Error('Open a saved cloud production first');
 if (!Array.isArray(scenes)||scenes.some(s=>!s||typeof s.description!=='string'||s.description.length>3000)) throw Error('Invalid saved storyboard');
 const plan=buildSceneProductionManifest({scenes,maximumClipSeconds});
 if(plan.status!=='manifest_preview_only')throw Error(plan.reason);
 if(plan.clips.length>100||plan.totalDurationSeconds>420)throw Error('Preview timeline exceeds 100 clips or seven minutes');
 return {projectId,productionId,revision,maximumClipSeconds,scenes:scenes.map(s=>({id:s.id,description:s.description,duration:s.duration})),plan};
}
// A pending result contract, not a generation request or authority to spend.
export function createCloudClipResultsTemplate(context) {
 const {plan,...snapshot}=contextSnapshot(context);
 return {format:FORMAT,...snapshot,results:plan.clips.map(c=>({clipIndex:c.clipIndex,sceneId:c.sceneId,sceneOffsetSeconds:c.sceneOffsetSeconds,durationSeconds:c.durationSeconds,status:'pending',assetId:null}))};
}
// Convert only completed, explicitly associated private video IDs into a manual preview timeline.
export function buildCloudClipResultTimeline(document,context) {
 if(!document||document.format!==FORMAT)throw Error('Expected a Vision cloud clip results manifest');
 const {plan:expected,...snapshot}=contextSnapshot({...context,maximumClipSeconds:document.maximumClipSeconds});
 if(document.projectId!==snapshot.projectId||document.productionId!==snapshot.productionId||document.revision!==snapshot.revision||document.maximumClipSeconds!==snapshot.maximumClipSeconds)throw Error('Results do not match this production and loaded storyboard revision');
 if(!Array.isArray(document.scenes)||document.scenes.length!==snapshot.scenes.length||snapshot.scenes.some((s,i)=>{const v=document.scenes[i];return !v||v.id!==s.id||v.description!==s.description||v.duration!==s.duration}))throw Error('Result storyboard does not match the loaded storyboard');
 if(!Array.isArray(document.results)||document.results.length!==expected.clips.length)throw Error('Every planned clip must have a completed result');
 const plan=buildVideoAssemblyPlan({scenes:snapshot.scenes,maximumClipSeconds:snapshot.maximumClipSeconds,results:document.results});
 if(plan.status!=='assembly_plan_only')throw Error(plan.reason);
 const accepted=new Set((context.assets??[]).filter(a=>a&&['video/mp4','video/webm'].includes(a.media_type)&&UUID.test(a.id??'')).map(a=>a.id));
 if(plan.segments.some(s=>!accepted.has(s.assetId)))throw Error('Every completed clip must reference an available private video in this production');
 return {entries:plan.segments.map(s=>({id:s.assetId,seconds:s.expectedDurationSeconds})),totalSeconds:plan.totalDurationSeconds,checksumVerified:false,generationEnabled:false,providerCalled:false,paymentAuthorized:false};
}
