import test from 'node:test';
import assert from 'node:assert/strict';
import {importSettledRunwayVideo} from '../lib/cloud/runway-output-import.mjs';
const owner='10000000-0000-4000-8000-000000000001',projectId='20000000-0000-4000-8000-000000000002',productionId='30000000-0000-4000-8000-000000000003',jobId='40000000-0000-4000-8000-000000000004',taskId='50000000-0000-4000-8000-000000000005',assetId='60000000-0000-4000-8000-000000000006';
const video=new Uint8Array([0,0,0,12,102,116,121,112,0,0,0,0]);
const source='https://dnznrvs05pmza.cloudfront.net/output.mp4?_jwt=test';
const options={productionId,jobId,env:{RUNWAYML_API_SECRET:'mock-secret-not-real'}};
function fixture({jobPatch={},taskPatch={},output=source,videoResponse,ownerAccess=true,wrongStorage=false,registrationFailure=false}={}){
 const calls=[],writes=[],requests=[],objects=new Map();let saved=null;
 const client={auth:{getUser:async()=>({data:{user:{id:owner}}})},from(table){
   const filters={};let insertion;
   const q={select(){return q},eq(k,v){filters[k]=v;return q},insert(x){insertion=x;return q},async maybeSingle(){
    calls.push({table,filters:{...filters}});
    if(table==='studio_owners')return {data:ownerAccess?{user_id:owner}:null};
    if(table==='studio_productions')return {data:{id:productionId,project_id:projectId,kind:'music',budget_cents:500}};
    if(table==='studio_projects')return {data:{id:projectId}};
    if(table==='studio_paid_jobs')return {data:{id:jobId,status:'completed',provider:'runway',provider_request_id:taskId,submission_started_at:'2026-12-01T12:00:00Z',max_charge_cents:100,actual_charge_cents:80,...jobPatch}};
    return {data:saved};
   },async single(){if(!insertion)return q.maybeSingle();writes.push({table,insertion});if(registrationFailure)return {error:true};saved={id:assetId,...insertion};return {data:saved}}};return q;
 },storage:{from(bucket){assert.equal(bucket,'vision-private');return {async upload(path,blob,opts){writes.push({path,opts});if(!objects.has(path))objects.set(path,blob);return {}},async download(path){return {data:wrongStorage?new Blob([new Uint8Array(12)]):objects.get(path)}}}}}};
 const fetchImpl=async(url,init)=>{requests.push({url,init});if(url.startsWith('https://api.dev.runwayml.com/'))return new Response(JSON.stringify({id:taskId,status:'SUCCEEDED',output:[output],...taskPatch}));return videoResponse?videoResponse():new Response(video,{headers:{'content-type':'video/mp4'}})};
 return {client,calls,writes,requests,fetchImpl,objects};
}
test('retrieve settled owner video, verify storage bytes and register in production; no provider authorization forwarded to CDN',async()=>{
 const f=fixture();const result=await importSettledRunwayVideo(f.client,{...options,fetchImpl:f.fetchImpl});
 assert.equal(result.assetId,assetId);assert.equal(result.generationEnabled,false);assert.equal(result.paymentAuthorized,false);assert.equal(result.sceneAssignmentVerified,false);
 assert.equal(f.requests.length,2);assert.ok(f.requests.every(r=>r.init.method==='GET'&&r.init.redirect==='manual'));assert.equal(f.requests[1].init.headers.Authorization,undefined);
 assert.deepEqual(f.calls.find(c=>c.table==='studio_paid_jobs').filters,{id:jobId,production_id:productionId,owner_id:owner});
 assert.equal(f.writes[0].opts.upsert,false);assert.equal(f.writes[1].insertion.production_id,productionId);assert.equal(f.writes[1].insertion.owner_id,owner);
 const again=await importSettledRunwayVideo(f.client,{...options,fetchImpl:f.fetchImpl});
 assert.equal(again.reused,true);assert.equal(f.writes.length,2);
});
test('unsettled, over-reservation, absent authorization and foreign or missing task fail before network',async()=>{
 for(const opts of [{ownerAccess:false},{jobPatch:{status:'running'}},{jobPatch:{actual_charge_cents:101}},{jobPatch:{submission_started_at:null}},{jobPatch:{id:projectId}},{jobPatch:{provider_request_id:'not-an-id'}}]){
  const f=fixture(opts);await assert.rejects(importSettledRunwayVideo(f.client,{...options,fetchImpl:f.fetchImpl}));assert.equal(f.requests.length,0);assert.equal(f.writes.length,0);
 }
});
test('untrusted hosts, ambiguous or wrong task outputs are rejected before CDN fetch',async()=>{
 for(const opts of [{output:'https://localhost/output.mp4'},{output:'https://evil.cloudfront.net/output.mp4'},{output:'https://dnznrvs05pmza.cloudfront.net.evil.test/output.mp4'},{taskPatch:{status:'RUNNING'}},{taskPatch:{id:projectId}},{taskPatch:{output:[source,source]}}]){
  const f=fixture(opts);await assert.rejects(importSettledRunwayVideo(f.client,{...options,fetchImpl:f.fetchImpl}));assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);
 }
});
test('refuse oversized, redirected or invalid MP4 without writing storage',async()=>{
 for(const videoResponse of [()=>new Response(video,{status:302,headers:{'content-type':'video/mp4',location:'https://example.com'}}),()=>new Response(video,{headers:{'content-type':'video/mp4','content-length':'999999999'}}),()=>new Response('not a video',{headers:{'content-type':'video/mp4'}})]){
  const f=fixture({videoResponse});await assert.rejects(importSettledRunwayVideo(f.client,{...options,fetchImpl:f.fetchImpl}));assert.equal(f.writes.length,0);
 }
});
test('bad stored bytes cannot register an asset; registration failure is retryable without deletion',async()=>{
 const bad=fixture({wrongStorage:true});await assert.rejects(importSettledRunwayVideo(bad.client,{...options,fetchImpl:bad.fetchImpl}),/verified/);assert.equal(bad.writes.length,1);
 const unconfirmed=fixture({registrationFailure:true});await assert.rejects(importSettledRunwayVideo(unconfirmed.client,{...options,fetchImpl:unconfirmed.fetchImpl}),/registration/);assert.equal(unconfirmed.objects.size,1);
});

import {processRunwayResult} from '../lib/cloud/runway-settlement.mjs';
import {downloadOwnerVideo} from '../lib/cloud/owner-video-download.mjs';
import {buildRunwayClipJobPlan} from '../lib/cloud/runway-clip-job-binding.mjs';
import {recoverRunwayClipTimeline} from '../lib/cloud/runway-clip-recovery.mjs';

test('final receipt to private archive to timeline without renewed provider access',async()=>{
 const context={productionId,projectId,revision:1,maximumClipSeconds:5,scenes:[{id:'a',duration:5,description:'Opening shot'}]};
 const clipBinding=(await buildRunwayClipJobPlan(context)).clips[0].idempotencyKey;
 const jobPatch={status:'running',actual_charge_cents:null};
 const {client,requests,fetchImpl,objects}=fixture({jobPatch});
 const job={id:jobId,owner_id:owner,production_id:productionId,provider_request_id:taskId,provider:'runway',
  status:'running',actual_charge_cents:null,max_charge_cents:100,attempts:1,idempotency_key:clipBinding,submission_started_at:new Date().toISOString()};
 const approval={decision:'approve_paid_clip',productionId,ownerId:owner,maximumCostCents:100,currency:'USD',quoteId:'quote-1234',clipBinding};
 const events=[];
 const db={async callInternal(name,args){
  events.push(name);
  if(name==='settle_bound_runway_job')Object.assign(jobPatch,{status:'completed',actual_charge_cents:args.p_charge});
  if(name==='pin_runway_output')jobPatch.runway_output_sha256=args.p_digest;
  return {data:true};
 }};
 const readVerifiedReceipt=async identity=>({...identity,verified:true,final:true,currency:'USD',chargeCents:80,receiptId:'receipt-001'});
 const result=await processRunwayResult({job,approval,client,db,fetchImpl,env:options.env,readVerifiedReceipt});
 assert.equal(result.archiveStatus,'verified');
 assert.deepEqual(events,['settle_bound_runway_job','pin_runway_output']);
 assert.equal(requests.length,3);
 assert.ok(requests.every(r=>r.init.method==='GET'));
 const history={productionId,providerCalled:false,generationEnabled:false,paymentAuthorized:false,jobs:[
  {id:jobId,provider:'runway',status:'completed',actualChargeCents:80,maxChargeCents:100,actualChargeCentsInvalid:false,maxChargeCentsInvalid:false,clipBinding}]};
 const offline=async()=>importSettledRunwayVideo(client,{productionId,jobId,fetchImpl:async()=>{throw Error('Expired URL')}});
 const timeline=await recoverRunwayClipTimeline({context,history,assignments:{0:jobId},importJob:offline});
 assert.deepEqual(timeline.entries,[{id:assetId,seconds:5}]);assert.equal(timeline.providerCalled,false);
 const download=()=>downloadOwnerVideo(client,{projectId,productionId,assetId});
 assert.equal((await download()).checksumVerified,true);
 const changed=video.slice();changed[11]=1;
 objects.set([...objects.keys()][0],new Blob([changed]));
 await assert.rejects(offline(),/verified/);
 await assert.rejects(download(),/checksum/);
});
