import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareRunwayClipRecovery,recoverRunwayClipTimeline} from '../lib/cloud/runway-clip-recovery.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const context={projectId:id(1),productionId:id(2),revision:8,maximumClipSeconds:10,scenes:[{id:'open',description:'Opening',duration:23},{id:'close',description:'Closing',duration:7}],assets:[]};
const completed=n=>({id:id(n),provider:'runway',status:'completed',maxChargeCents:100,actualChargeCents:80,maxChargeCentsInvalid:false,actualChargeCentsInvalid:false,updatedAt:'2026-12-01T00:00:00Z'});
const history={productionId:context.productionId,generationEnabled:false,providerCalled:false,paymentAuthorized:false,jobs:[3,4,5,6].map(completed)};
const assignments={0:id(6),1:id(4),2:id(5),3:id(3)};
const reply=jobId=>({productionId:context.productionId,jobId,assetId:id(100+Number(jobId.slice(-12))),mediaType:'video/mp4',bytes:1200,reused:false,providerCalled:true,generationEnabled:false,jobCreated:false,paymentAuthorized:false,sceneAssignmentVerified:false});
const options={context,history,assignments,importJob:async jobId=>reply(jobId)};
test('plan splits longer scenes and excludes unsettled, over-reservation or invalid jobs',()=>{
 const prepared=prepareRunwayClipRecovery(context,{...history,jobs:[...history.jobs,{...completed(7),status:'running'},{...completed(8),actualChargeCents:101},{...completed(9),actualChargeCentsInvalid:true},{...completed(10),actualChargeCents:null}]});
 assert.deepEqual(prepared.slots.map(s=>[s.sceneId,s.sceneOffsetSeconds,s.durationSeconds]),[['open',0,10],['open',10,10],['open',20,3],['close',0,7]]);
 assert.equal(prepared.jobs.length,4);
});
test('explicit selected job ordering composes completed private asset timeline',async()=>{
 const calls=[],checks=[],progress=[];
 const result=await recoverRunwayClipTimeline({...options,verifySnapshot:async()=>{checks.push(calls.length)},onProgress:(done,total)=>progress.push([done,total]),importJob:async jobId=>{calls.push(jobId);return reply(jobId)}});
 assert.deepEqual(calls,[id(6),id(4),id(5),id(3)]);
 assert.deepEqual(checks,[0,4]);assert.deepEqual(progress,[[0,4],[1,4],[2,4],[3,4]]);
 assert.deepEqual(result.entries,[{id:id(106),seconds:10},{id:id(104),seconds:10},{id:id(105),seconds:3},{id:id(103),seconds:7}]);
 assert.equal(result.totalSeconds,30);assert.equal(result.manifest.revision,8);assert.ok(result.manifest.results.every(r=>r.status==='completed'));
 assert.equal(result.generationEnabled,false);assert.equal(result.jobCreated,false);assert.equal(result.paymentAuthorized,false);
});
test('reject wrong production, unsafe history, duplicates, incomplete and unknown assignments before retrieving anything',async()=>{
 for(const patch of [{history:{...history,productionId:id(20)}},{history:{...history,paymentAuthorized:true}},{history:{...history,jobs:[...history.jobs,history.jobs[0]]}},{assignments:{0:id(6)}},{assignments:{...assignments,1:id(6)}},{assignments:{...assignments,1:id(99)}}]){
  let calls=0;await assert.rejects(recoverRunwayClipTimeline({...options,...patch,importJob:async()=>{calls++}}));assert.equal(calls,0);
 }
});
test('reject mismatched receipt or unsafe flags and stop immediately',async()=>{
 for(const patch of [{productionId:id(20)},{jobId:id(7)},{jobCreated:true},{paymentAuthorized:true},{generationEnabled:true},{sceneAssignmentVerified:true},{assetId:'https://provider.example/video.mp4'},{bytes:26*1024*1024}]){
  let calls=0;await assert.rejects(recoverRunwayClipTimeline({...options,importJob:async jobId=>{calls++;return {...reply(jobId),...patch}}}));assert.equal(calls,1);
 }
});
test('cancellation or stale storyboard stops recovery and never returns partial timeline',async()=>{
 let calls=0;await assert.rejects(recoverRunwayClipTimeline({...options,isCancelled:()=>calls===1,importJob:async jobId=>{calls++;return reply(jobId)}}),/cancelled/);assert.equal(calls,1);
 calls=0;await assert.rejects(recoverRunwayClipTimeline({...options,verifySnapshot:async()=>{throw Error('Storyboard changed')},importJob:async()=>{calls++}}),/changed/);assert.equal(calls,0);
 let checks=0;await assert.rejects(recoverRunwayClipTimeline({...options,verifySnapshot:async()=>{if(++checks===2)throw Error('Storyboard changed')}}),/changed/);
});
test('reject duplicate private output IDs and accumulated size beyond preview limits',async()=>{
 await assert.rejects(recoverRunwayClipTimeline({...options,importJob:async jobId=>({...reply(jobId),assetId:id(200)})}),/same asset/);
 const long={...context,scenes:[{id:'a',description:'a',duration:30},{id:'b',description:'b',duration:30}]},six={...history,jobs:[3,4,5,6,7,8].map(completed)},matches=Object.fromEntries(six.jobs.map((j,i)=>[i,j.id]));
 await assert.rejects(recoverRunwayClipTimeline({context:long,history:six,assignments:matches,importJob:async jobId=>({...reply(jobId),bytes:25*1024*1024})}),/128 MiB/);
});
