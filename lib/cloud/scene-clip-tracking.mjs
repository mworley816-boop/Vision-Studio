import {buildSceneProductionManifest} from './scene-production-manifest.mjs';
/** Offline matching only; asset IDs are references, not verified media. */
export function inspectSceneClipTracking({scenes,maximumClipSeconds=15,results=[]}={}){
 const safe={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false,exportAuthorized:false};
 const block=reason=>Object.freeze({status:'blocked',reason,...safe});
 const manifest=buildSceneProductionManifest({scenes,maximumClipSeconds});
 if(manifest.status!=='manifest_preview_only')return block(manifest.reason);
 if(!Array.isArray(results)||results.length>manifest.clips.length)return block('Invalid clip results');
 const byIndex=new Map();
 for(const result of results){
  if(!result||!Number.isSafeInteger(result.clipIndex)||result.clipIndex<0||result.clipIndex>=manifest.clips.length||byIndex.has(result.clipIndex))return block('Invalid or duplicate clip index');
  const expected=manifest.clips[result.clipIndex];
  if(result.sceneId!==expected.sceneId||result.sceneOffsetSeconds!==expected.sceneOffsetSeconds||result.durationSeconds!==expected.durationSeconds)return block('Clip does not match planned scene');
  if(!['pending','failed','completed'].includes(result.status))return block('Invalid clip status');
  if(result.status==='completed'&&(typeof result.assetId!=='string'||!result.assetId.trim()||result.assetId.length>256))return block('Completed clip requires an asset reference');
  byIndex.set(result.clipIndex,result);
 }
 const clips=manifest.clips.map(clip=>{
  const result=byIndex.get(clip.clipIndex);
  return Object.freeze({...clip,status:result?.status??'pending',assetId:result?.status==='completed'?result.assetId:null});
 });
 const completedCount=clips.filter(c=>c.status==='completed').length;
 return Object.freeze({status:'clip_tracking_preview_only',clips:Object.freeze(clips),totalDurationSeconds:manifest.totalDurationSeconds,completedCount,failedCount:clips.filter(c=>c.status==='failed').length,pendingCount:clips.filter(c=>c.status==='pending').length,allReferencesPresent:completedCount===clips.length,requiresMediaVerification:true,...safe});
}
