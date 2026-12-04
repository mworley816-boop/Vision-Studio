import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectSceneClipTracking as inspect} from '../lib/cloud/scene-clip-tracking.mjs';
const scenes=[{id:'a',duration:16},{id:'b',duration:10}];
const results=[{clipIndex:0,sceneId:'a',sceneOffsetSeconds:0,durationSeconds:15,status:'completed',assetId:'asset-a'},{clipIndex:1,sceneId:'a',sceneOffsetSeconds:15,durationSeconds:1,status:'completed',assetId:'asset-b'},{clipIndex:2,sceneId:'b',sceneOffsetSeconds:0,durationSeconds:10,status:'completed',assetId:'asset-c'}];
test('out of order results follow manifest order',()=>{
 const r=inspect({scenes,results:[...results].reverse()});
 assert.equal(r.allReferencesPresent,true);assert.equal(r.completedCount,3);
 assert.deepEqual(r.clips.map(c=>c.assetId),['asset-a','asset-b','asset-c']);
 assert.equal(r.totalDurationSeconds,26);assert.equal(r.requiresMediaVerification,true);
 for(const key of ['generationEnabled','providerCalled','jobCreated','paymentAuthorized','exportAuthorized'])assert.equal(r[key],false);
});
test('missing and failed clips remain incomplete',()=>{
 const r=inspect({scenes,results:[results[0],{...results[1],status:'failed'}]});
 assert.equal(r.allReferencesPresent,false);assert.equal(r.completedCount,1);assert.equal(r.failedCount,1);assert.equal(r.pendingCount,1);
 assert.equal(r.clips[1].assetId,null);
});
test('rejects duplicate or mismatched results and missing asset IDs',()=>{
 for(const invalid of [[results[0],results[0]],[{...results[0],sceneId:'b'}],[{...results[0],durationSeconds:1}],[{...results[0],sceneOffsetSeconds:1}],[{...results[0],assetId:''}],[{...results[0],clipIndex:3}],[{...results[0],status:'unknown'}]]){
  const r=inspect({scenes,results:invalid});assert.equal(r.status,'blocked');assert.equal(r.exportAuthorized,false);
 }
});
