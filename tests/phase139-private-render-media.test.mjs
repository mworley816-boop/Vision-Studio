import test from 'node:test';
import assert from 'node:assert/strict';
import {retrievePrivateRenderMedia} from '../lib/cloud/private-render-media.mjs';
import {verifyAssetBytes,sha256} from '../lib/cloud/asset-registry.mjs';
const bytes=new Uint8Array([0,0,0,12,102,116,121,112,0,0,0,0]);
const asset=verifyAssetBytes({projectId:'project-a',assetId:'clip-a',type:'video',mimeType:'video/mp4',bytes,expectedSha256:sha256(bytes)});
const input={projectId:'project-a',scenes:[{id:'scene-a',duration:2}],results:[{clipIndex:0,sceneId:'scene-a',sceneOffsetSeconds:0,durationSeconds:2,status:'completed',assetId:'clip-a'}],loadAuthorizedRegistry:async id=>{assert.equal(id,'project-a');return [asset]},readPrivateAsset:async(key,size)=>{assert.equal(key,asset.storageKey);assert.equal(size,bytes.length);return new Blob([bytes])}};
test('retrieves matching private bytes without authorizing export',async()=>{
 const result=await retrievePrivateRenderMedia(input);
 assert.equal(result.status,'private_media_retrieved');
 assert.equal(result.media[0].blob.size,bytes.length);
 assert.equal(result.requiresMediaDecoding,true);
 assert.equal(result.exportAuthorized,false);
});
test('rejects unauthorized registry and corrupt media',async()=>{
 await assert.rejects(retrievePrivateRenderMedia({...input,loadAuthorizedRegistry:async()=>{throw Error('Denied')},readPrivateAsset:async()=>assert.fail('Must not read')}),/Denied/);
 await assert.rejects(retrievePrivateRenderMedia({...input,readPrivateAsset:async()=>new Blob([new Uint8Array(bytes.length)])}),/checksum/);
 await assert.rejects(retrievePrivateRenderMedia({...input,readPrivateAsset:async()=>new Blob([])}),/size/);
});
