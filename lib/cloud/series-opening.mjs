// An opening is pre-rendered private media. Never change the paid storyboard or its bindings.
export function seriesOpening(session,bible){
 const entry=bible?.seriesOpening;
 if(session.kind!=='episode'||!entry)return null;
 if(typeof entry.assetId!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(entry.assetId))
  throw Error('Invalid series opening.');
 const replace=entry.productionId===session.productionId&&entry.sceneId===session.clips[0]?.sceneId;
 return {assetId:entry.assetId,skipScene:replace?entry.sceneId:null};
}
export function storyClips(session){
 const skip=session.opening?.skipScene;
 return skip?session.clips.filter(clip=>clip.sceneId!==skip):session.clips;
}
