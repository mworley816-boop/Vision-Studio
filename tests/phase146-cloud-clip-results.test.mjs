import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudClipResultsTemplate,buildCloudClipResultTimeline} from '../lib/cloud/cloud-clip-results.mjs';
const projectId='10000000-0000-4000-8000-000000000001';
const productionId='20000000-0000-4000-8000-000000000002';
const ids=['30000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000005'];
const context={projectId,productionId,revision:4,scenes:[{id:'a',description:'Open',duration:22},{id:'b',description:'Close',duration:5}],assets:ids.map(id=>({id,media_type:'video/mp4'}))};
const template=()=>createCloudClipResultsTemplate(context);
function completed(){const doc=template();doc.results=doc.results.map((r,i)=>({...r,status:'completed',assetId:ids[i]}));return doc}
test('pending clip template preserves split offset and never creates completed results',()=>{
 const m=template();
 assert.deepEqual(m.results.map(x=>[x.sceneId,x.sceneOffsetSeconds,x.durationSeconds,x.status,x.assetId]),[['a',0,15,'pending',null],['a',15,7,'pending',null],['b',0,5,'pending',null]]);
 assert.equal(m.revision,4);
 assert.throws(()=>buildCloudClipResultTimeline(m,context),/completed/);
});
test('unsorted completed results become a chronological cloud preview with split scenes',()=>{
 const m=completed();m.results.reverse();
 assert.deepEqual(buildCloudClipResultTimeline(m,context),{entries:[{id:ids[0],seconds:15},{id:ids[1],seconds:7},{id:ids[2],seconds:5}],totalSeconds:27,checksumVerified:false,generationEnabled:false,providerCalled:false,paymentAuthorized:false});
});
test('reject wrong project, production, revision, scene order or changed description',()=>{
 for(const patch of [{projectId:productionId},{productionId:projectId},{revision:3},{scenes:[...context.scenes].reverse()},{scenes:[{...context.scenes[0],description:'Changed'},context.scenes[1]]}]){
  assert.throws(()=>buildCloudClipResultTimeline({...completed(),...patch},context),/match/);
 }
});
test('reject pending, missing, duplicate and wrong-offset clips',()=>{
 for(const mutate of [m=>{m.results[0].status='pending'},m=>m.results.pop(),m=>{m.results[1].clipIndex=0},m=>{m.results[1].sceneOffsetSeconds=0}]){
  const m=completed();mutate(m);assert.throws(()=>buildCloudClipResultTimeline(m,context));
 }
});
test('unknown, non-video, and unregistered provider URLs cannot become timeline assets',()=>{
 for(const assetId of ['https://example.com/result.mp4','60000000-0000-4000-8000-000000000006']){
  const m=completed();m.results[0].assetId=assetId;assert.throws(()=>buildCloudClipResultTimeline(m,context),/available private video/);
 }
 assert.throws(()=>buildCloudClipResultTimeline(completed(),{...context,assets:context.assets.map(a=>({...a,media_type:'image/png'}))}),/available private video/);
});
test('reject invalid clip size, more than 100 clips or duration beyond 420 seconds',()=>{
 assert.throws(()=>createCloudClipResultsTemplate({...context,maximumClipSeconds:16}),/duration limit/);
 assert.throws(()=>createCloudClipResultsTemplate({...context,scenes:Array.from({length:15},(_,i)=>({id:'scene-'+i,description:'Scene',duration:30}))}),/exceeds/);
 assert.throws(()=>createCloudClipResultsTemplate({...context,maximumClipSeconds:1,scenes:Array.from({length:4},(_,i)=>({id:'scene-'+i,description:'Scene',duration:30}))}),/exceeds/);
});
