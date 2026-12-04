/** Offline timeline plan from an ordered scene list. No provider transport. */
export function buildSceneProductionManifest({scenes,maximumClipSeconds=15}={}){
 const safe={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false};
 const block=reason=>Object.freeze({status:'blocked',reason,...safe});
 if(!Array.isArray(scenes)||scenes.length<1||scenes.length>500)return block('Provide 1 to 500 scenes');
 if(!Number.isSafeInteger(maximumClipSeconds)||maximumClipSeconds<1||maximumClipSeconds>15)return block('Invalid clip duration limit');
 const ids=new Set(),clips=[];
 let timelineSeconds=0;
 for(const scene of scenes){
  if(!scene||typeof scene.id!=='string'||!scene.id.trim()||scene.id.length>128||ids.has(scene.id))return block('Unique scene identifiers required');
  if(!Number.isSafeInteger(scene.duration)||scene.duration<1||scene.duration>30)return block('Scene duration must be 1 to 30 seconds');
  ids.add(scene.id);
  for(let offset=0;offset<scene.duration;offset+=maximumClipSeconds){
   const durationSeconds=Math.min(maximumClipSeconds,scene.duration-offset);
   clips.push(Object.freeze({clipIndex:clips.length,sceneId:scene.id,sceneOffsetSeconds:offset,timelineStartSeconds:timelineSeconds,durationSeconds,timelineEndSeconds:timelineSeconds+durationSeconds}));
   timelineSeconds+=durationSeconds;
  }
 }
 return Object.freeze({status:'manifest_preview_only',sceneCount:scenes.length,totalDurationSeconds:timelineSeconds,clips:Object.freeze(clips),...safe});
}
