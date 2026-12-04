import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVideoAssemblyPlan as build} from '../lib/cloud/video-assembly-plan.mjs';
const scenes=[{id:'first',duration:16},{id:'second',duration:10}];
const results=[{clipIndex:0,sceneId:'first',sceneOffsetSeconds:0,durationSeconds:15,status:'completed',assetId:'a'},{clipIndex:1,sceneId:'first',sceneOffsetSeconds:15,durationSeconds:1,status:'completed',assetId:'b'},{clipIndex:2,sceneId:'second',sceneOffsetSeconds:0,durationSeconds:10,status:'completed',assetId:'c'}];
test('assembly plan preserves contiguous ordered segments',()=>{
 const r=build({scenes,results:[...results].reverse()});
 assert.equal(r.status,'assembly_plan_only');assert.equal(r.totalDurationSeconds,26);
 assert.deepEqual(r.segments.map(s=>[s.assetId,s.startSeconds,s.endSeconds]),[['a',0,15],['b',15,16],['c',16,26]]);
 assert.equal(r.requiresMediaVerification,true);assert.equal(r.requiresRendering,true);
 for(const key of ['generationEnabled','providerCalled','jobCreated','paymentAuthorized','exportAuthorized'])assert.equal(r[key],false);
});
test('assembly blocks missing, failed and mismatched clips',()=>{
 for(const clips of [[],results.slice(0,2),[...results.slice(0,2),{...results[2],status:'failed'}],[...results.slice(0,2),{...results[2],durationSeconds:9}]]){
  const r=build({scenes,results:clips});assert.equal(r.status,'blocked');assert.equal(r.exportAuthorized,false);
 }
});
