import {inspectSceneClipTracking} from './scene-clip-tracking.mjs';
/** Reference-only assembly plan; no media access, rendering or export. */
export function buildVideoAssemblyPlan(input={}){
 const safe={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false,exportAuthorized:false};
 const block=reason=>Object.freeze({status:'blocked',reason,...safe});
 const tracking=inspectSceneClipTracking(input);
 if(tracking.status!=='clip_tracking_preview_only')return block(tracking.reason);
 if(!tracking.allReferencesPresent)return block('All planned clip references must be completed');
 const segments=tracking.clips.map(c=>Object.freeze({index:c.clipIndex,assetId:c.assetId,sceneId:c.sceneId,startSeconds:c.timelineStartSeconds,endSeconds:c.timelineEndSeconds,expectedDurationSeconds:c.durationSeconds}));
 return Object.freeze({status:'assembly_plan_only',segments:Object.freeze(segments),totalDurationSeconds:tracking.totalDurationSeconds,requiresMediaVerification:true,requiresRendering:true,...safe});
}
