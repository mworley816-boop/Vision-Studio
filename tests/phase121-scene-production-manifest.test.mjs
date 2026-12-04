import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSceneProductionManifest as build} from '../lib/cloud/scene-production-manifest.mjs';
test('splits scenes into contiguous ordered clips without losing duration',()=>{
 const r=build({scenes:[{id:'a',duration:16},{id:'b',duration:30},{id:'c',duration:1}]});
 assert.equal(r.status,'manifest_preview_only');
 assert.equal(r.totalDurationSeconds,47);
 assert.deepEqual(r.clips.map(c=>[c.sceneId,c.sceneOffsetSeconds,c.timelineStartSeconds,c.durationSeconds,c.timelineEndSeconds]),[['a',0,0,15,15],['a',15,15,1,16],['b',0,16,15,31],['b',15,31,15,46],['c',0,46,1,47]]);
 assert.deepEqual(r.clips.map(c=>c.clipIndex),[0,1,2,3,4]);
 for(const key of ['generationEnabled','providerCalled','jobCreated','paymentAuthorized'])assert.equal(r[key],false);
});
test('supports music and episode length timelines',()=>{
 for(const duration of [180,420]){
  const r=build({scenes:Array.from({length:duration/15},(_,i)=>({id:String(i),duration:15}))});
  assert.equal(r.totalDurationSeconds,duration);
 }
});
test('rejects malformed or ambiguous scenes and limits',()=>{
 for(const input of [{scenes:[]},{scenes:[null]},{scenes:[{id:'a',duration:0}]},{scenes:[{id:'a',duration:31}]},{scenes:[{id:'a',duration:1.5}]},{scenes:[{id:'a',duration:1},{id:'a',duration:2}]},{scenes:[{id:'a',duration:1}],maximumClipSeconds:0}]){
  const r=build(input);assert.equal(r.status,'blocked');assert.equal(r.paymentAuthorized,false);
 }
});
