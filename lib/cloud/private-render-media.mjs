import {resolveRenderAssets} from './render-asset-plan.mjs';
import {sha256} from './asset-registry.mjs';

/** Server-only adapter. Inject an owner-authorized registry loader and private storage reader.
 * No public URLs, provider calls or export authorization. */
export async function retrievePrivateRenderMedia({projectId,scenes,results,maximumClipSeconds,loadAuthorizedRegistry,readPrivateAsset}={}){
 if(typeof loadAuthorizedRegistry!=='function'||typeof readPrivateAsset!=='function')throw Error('Authorized storage adapters required');
 const registry=await loadAuthorizedRegistry(projectId);
 const plan=resolveRenderAssets({projectId,scenes,results,maximumClipSeconds,registry});
 if(plan.status!=='render_asset_plan_only')throw Error(plan.reason);
 const limit=128*1024*1024;
 if(plan.assets.reduce((n,a)=>n+a.bytes,0)>limit)throw Error('Render media exceeds 128 MiB retrieval limit');
 const media=[];
 for(const asset of plan.assets){
  const blob=await readPrivateAsset(asset.storageKey,asset.bytes);
  if(!(blob instanceof Blob)||blob.size!==asset.bytes)throw Error('Private video size mismatch');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(sha256(bytes)!==asset.sha256)throw Error('Private video checksum mismatch');
  const mp4=bytes.length>=12&&String.fromCharCode(...bytes.slice(4,8))==='ftyp';
  const webm=bytes.length>=4&&bytes[0]===26&&bytes[1]===69&&bytes[2]===223&&bytes[3]===163;
  if(!(asset.mimeType==='video/mp4'?mp4:webm))throw Error('Private video signature mismatch');
  media.push({assetId:asset.assetId,mimeType:asset.mimeType,blob});
 }
 return {status:'private_media_retrieved',segments:plan.segments,media,totalDurationSeconds:plan.totalDurationSeconds,requiresMediaDecoding:true,generationEnabled:false,providerCalled:false,paymentAuthorized:false,exportAuthorized:false};
}
