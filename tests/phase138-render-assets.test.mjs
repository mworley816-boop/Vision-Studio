import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveRenderAssets} from '../lib/cloud/render-asset-plan.mjs';
import {verifyAssetBytes,sha256} from '../lib/cloud/asset-registry.mjs';
const bytes=new Uint8Array([1,2,3]);
const asset=verifyAssetBytes({projectId:'project-a',assetId:'clip-a',type:'video',mimeType:'video/mp4',bytes,expectedSha256:sha256(bytes)});
const input={projectId:'project-a',scenes:[{id:'scene-a',duration:2}],results:[{clipIndex:0,sceneId:'scene-a',sceneOffsetSeconds:0,durationSeconds:2,status:'completed',assetId:'clip-a'}],registry:[asset]};
test('resolve ordered saved asset references without authorizing export',()=>{
 const result=resolveRenderAssets(input);
 assert.equal(result.status,'render_asset_plan_only');
 assert.equal(result.assets[0].storageKey,asset.storageKey);
 assert.equal(result.segments[0].assetId,'clip-a');
 assert.equal(result.requiresByteVerification,true);
 assert.equal(result.exportAuthorized,false);
});
test('reject absent, foreign, quarantined, duplicate or altered asset records',()=>{
 for(const registry of [[],[{...asset,projectId:'project-b'}],[{...asset,status:'quarantined'}],[asset,asset],[{...asset,storageKey:'foreign'}],[{...asset,type:'audio'}]]){
  assert.equal(resolveRenderAssets({...input,registry}).status,'blocked');
 }
});
