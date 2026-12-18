import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildRunwayClipJobPlan,extractRunwayClipBinding,matchRunwayClipJobs,verifyRunwayClipJobBinding} from '../lib/cloud/runway-clip-job-binding.mjs';
import {prepareRunwayClipRecovery,recoverRunwayClipTimeline} from '../lib/cloud/runway-clip-recovery.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const context={projectId:id(1),productionId:id(2),revision:8,maximumClipSeconds:10,scenes:[{id:'a',description:'Intro',duration:22},{id:'b',description:'End',duration:5}],assets:[]};
const build=()=>buildRunwayClipJobPlan(context);
const job=(n,clipBinding,patch={})=>({id:id(n),provider:'runway',status:'completed',maxChargeCents:100,actualChargeCents:80,maxChargeCentsInvalid:false,actualChargeCentsInvalid:false,updatedAt:null,clipBinding,...patch});
const history=jobs=>({productionId:context.productionId,generationEnabled:false,providerCalled:false,paymentAuthorized:false,jobs});
const reply=jobId=>({productionId:context.productionId,jobId,assetId:id(100+Number(jobId.slice(-12))),mediaType:'video/mp4',bytes:1000,reused:false,providerCalled:true,generationEnabled:false,jobCreated:false,paymentAuthorized:false,sceneAssignmentVerified:false});
test('stable canonical clip identity for each split slot without generation or approval',async()=>{
 const plan=await build();assert.deepEqual(plan,await build());assert.equal(plan.clips.length,4);
 assert.deepEqual(plan.clips.map(c=>[c.sceneId,c.sceneOffsetSeconds,c.durationSeconds]),[['a',0,10],['a',10,10],['a',20,2],['b',0,5]]);
 assert.equal(new Set(plan.clips.map(c=>c.idempotencyKey)).size,4);
 assert.ok(plan.clips.every(c=>extractRunwayClipBinding(c.idempotencyKey)===c.idempotencyKey&&c.idempotencyKey.length<180));
 for(const flag of ['generationEnabled','providerCalled','jobCreated','paymentAuthorized'])assert.equal(plan[flag],false);
 assert.equal(await verifyRunwayClipJobBinding(context,0,plan.clips[0].idempotencyKey),true);
 assert.equal(await verifyRunwayClipJobBinding(context,1,plan.clips[0].idempotencyKey),false);
});
test('project, production, revision, scene change, order, duration and split limit invalidate bindings',async()=>{
 const original=await build();
 for(const patch of [{projectId:id(3)},{productionId:id(4)},{revision:9},{scenes:[...context.scenes].reverse()},{scenes:[{...context.scenes[0],description:'new'},context.scenes[1]]},{scenes:[{...context.scenes[0],duration:23},context.scenes[1]]},{maximumClipSeconds:5}]){
  const next=await buildRunwayClipJobPlan({...context,...patch});assert.notEqual(next.storyboardDigest,original.storyboardDigest);
  assert.equal(await verifyRunwayClipJobBinding({...context,...patch},0,original.clips[0].idempotencyKey),false);
 }
});
test('only recognized ledger keys exposed, not arbitrary tokens or noncanonical indices',async()=>{
 const key=(await build()).clips[0].idempotencyKey;
 for(const candidate of [null,123,'private-token',key+'\n',key.replace(/:0$/,':00'),key.replace(/:0$/,':100'),key.replace('vision-clip-v1','vision-clip-v2')])assert.equal(extractRunwayClipBinding(candidate),null);
 const route=readFileSync(new URL('../app/api/runway-production-jobs/route.ts',import.meta.url),'utf8');
 assert.match(route,/clipBinding:extractRunwayClipBinding\(job\.idempotency_key\)/);
 assert.doesNotMatch(route,/idempotencyKey:\s*job\.idempotency_key/);
 assert.match(route,/\.eq\('production_id',productionId\)\.eq\('owner_id',ownerId\)/);
});
test('auto-match exact eligible current jobs independent of history order; stale, legacy, unsettled and conflicts remain unassigned',async()=>{
 const plan=await build(),older=await buildRunwayClipJobPlan({...context,revision:7});
 const jobs=[job(9,plan.clips[3].idempotencyKey),job(5,plan.clips[0].idempotencyKey),job(6,plan.clips[0].idempotencyKey),job(7,plan.clips[1].idempotencyKey,{status:'running'}),job(8,older.clips[1].idempotencyKey),job(10,null),job(11,plan.clips[2].idempotencyKey,{actualChargeCents:200})];
 const prepared=prepareRunwayClipRecovery(context,history(jobs));
 const m=await matchRunwayClipJobs(context,prepared.jobs);
 assert.deepEqual(m.assignments,{3:id(9)});assert.equal(m.linkedCount,1);assert.equal(m.conflicts,1);assert.equal(m.stale,1);
});
test('linked jobs assemble without manual selection while legacy rows can still be explicitly matched',async()=>{
 const plan=await build(),jobs=plan.clips.map((c,i)=>job(i+3,i===2?null:c.idempotencyKey)).reverse(),h=history(jobs);
 const m=await matchRunwayClipJobs(context,prepareRunwayClipRecovery(context,h).jobs);
 assert.equal(m.linkedCount,3);
 const calls=[];
 const result=await recoverRunwayClipTimeline({context,history:h,assignments:{...m.assignments,2:id(5)},importJob:async j=>{calls.push(j);return reply(j)}});
 assert.deepEqual(calls,[id(3),id(4),id(5),id(6)]);assert.equal(result.totalSeconds,27);assert.equal(result.paymentAuthorized,false);
});
test('reject wrong clip or stale linked job before any retrieval',async()=>{
 const plan=await build(),older=await buildRunwayClipJobPlan({...context,revision:7});
 for(const [jobs,assignments] of [[plan.clips.map((c,i)=>job(i+3,c.idempotencyKey)),{0:id(4),1:id(3),2:id(5),3:id(6)}],[plan.clips.map((c,i)=>job(i+3,i===0?older.clips[0].idempotencyKey:c.idempotencyKey)),{0:id(3),1:id(4),2:id(5),3:id(6)}]]){
  let calls=0;
  await assert.rejects(recoverRunwayClipTimeline({context,history:history(jobs),assignments,importJob:async()=>{calls++}}),/different clip or storyboard/);
  assert.equal(calls,0);
 }
});
