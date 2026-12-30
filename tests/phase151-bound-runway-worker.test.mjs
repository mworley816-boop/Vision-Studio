import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runBoundRunwayWorkerOnce} from '../lib/cloud/runway-bound-worker.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),ownerId=id(1),projectId=id(2),productionId=id(3),referenceAssetId=id(4),jobId=id(5),taskId=id(6),workerId='worker-001',nowMs=Date.parse('2026-12-18T12:00:00Z');
const bytes=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
const referenceSha256=createHash('sha256').update(bytes).digest('hex');
const clipBinding='vision-clip-v1:'+'a'.repeat(64)+':0';
const approval={decision:'approve_paid_clip',ownerId,projectId,productionId,clipBinding,referenceAssetId,referenceSha256,maximumCostCents:20,currency:'USD',model:'grok_imagine_1_5_lite',quoteId:'quote-0001',expiresAt:new Date(nowMs+3600000).toISOString(),resolution:'480p',durationSeconds:5,prompt:'A cat dances'};
const job={id:jobId,production_id:productionId,owner_id:ownerId,idempotency_key:clipBinding,max_charge_cents:20,provider:'runway',status:'running',worker_id:workerId,attempts:1,provider_request_id:null,submission_started_at:null,lease_expires_at:new Date(nowMs+120000).toISOString()};
function fixture({approvalPatch={},jobPatch={},contractPatch={},adapterPatch={},enabled=true,claimResult,beginResult=true,recordResult=true,changedImage=false,submitError=false,badReceipt=false}={}){
 const events=[],requests=[];
 const db={async callInternal(name,args){events.push({name,args});if(name==='claim_bound_runway_job')return {data:claimResult!==undefined?claimResult:{job:{...job,...jobPatch},approval:{...approval,...approvalPatch},kind:'music'}};if(name==='begin_bound_runway_submission'){if(beginResult==='throw')throw Error('unconfirmed');return {data:beginResult}}if(name==='record_provider_submission')return {data:recordResult};if(name==='quarantine_bound_runway_job')return {data:true};throw Error('unexpected') }};
 const client={from(){const q={select(){return q},eq(){return q},async single(){return {data:{id:referenceAssetId,media_type:'image/png',storage_path:ownerId+'/'+projectId+'/start.png'}}}};return q},storage:{from(){return {async download(){const data=bytes.slice();if(changedImage)data[11]=1;return {data:new Blob([data])}}}}}};
 const adapter={supportsIdempotency:true,supportsMaximumCharge:true,supportsExactImageBytes:true,async submit(r){events.push({name:'submit'});requests.push(r);if(submitError)throw Error('uncertain');return {requestId:badReceipt?'not-a-task-id':taskId,idempotencyKey:r.idempotencyKey}},...adapterPatch};
 return {options:{enabled,db,client,workerId,contract:{provider:'runway',verifiedIdempotency:true,verifiedMaximumCharge:true,verifiedExactImageDelivery:true,...contractPatch},adapter,now:()=>nowMs},events,requests};
}
test('disabled, unverified contract, or unavailable exact image delivery cannot claim anything',async()=>{
 for(const patch of [{enabled:false},{contractPatch:{verifiedMaximumCharge:false}},{contractPatch:{verifiedIdempotency:false}},{contractPatch:{verifiedExactImageDelivery:false}},{adapterPatch:{supportsExactImageBytes:false}}]){
  const f=fixture(patch);assert.equal((await runBoundRunwayWorkerOnce(f.options)).status,'blocked');assert.equal(f.events.length,0);
 }
});
test('empty bound queue is idle',async()=>{const f=fixture({claimResult:null});assert.equal((await runBoundRunwayWorkerOnce(f.options)).status,'idle');assert.equal(f.events.length,1)});
test('exact approved bytes and cost go to adapter only after atomic begin; receipt is committed',async()=>{
 const f=fixture();const r=await runBoundRunwayWorkerOnce(f.options);
 assert.equal(r.status,'submitted');assert.equal(r.providerRequestId,taskId);assert.equal(r.chargeSettled,false);
 assert.deepEqual(f.events.map(e=>e.name),['claim_bound_runway_job','begin_bound_runway_submission','submit','record_provider_submission']);
 assert.equal(f.events[1].args.p_reference_sha256,referenceSha256);assert.equal(f.events[1].args.p_approval.quoteId,approval.quoteId);
 assert.deepEqual(f.requests[0].payload.imageBytes,bytes);assert.equal(f.requests[0].maxChargeCents,20);assert.equal(f.requests[0].idempotencyKey,clipBinding);
});
test('bad approval, changed byte, expired lease or consumed opportunity cannot start or submit',async()=>{
 for(const patch of [{approvalPatch:{decision:'reviewed_only'}},{approvalPatch:{referenceSha256:'a'.repeat(64)}},{approvalPatch:{expiresAt:new Date(nowMs-1).toISOString()}},{jobPatch:{attempts:2}},{jobPatch:{submission_started_at:new Date(nowMs-1).toISOString()}},{jobPatch:{lease_expires_at:new Date(nowMs-1).toISOString()}},{changedImage:true}]){
  const f=fixture(patch);const r=await runBoundRunwayWorkerOnce(f.options);assert.equal(r.status,'reconciliation_required');assert.equal(r.providerCalled,false);assert.deepEqual(f.events.map(e=>e.name),['claim_bound_runway_job','quarantine_bound_runway_job']);
 }
});
test('refused or uncertain final begin quarantines without provider I/O',async()=>{
 for(const beginResult of [false,'throw']){const f=fixture({beginResult});const r=await runBoundRunwayWorkerOnce(f.options);assert.equal(r.providerCalled,false);assert.equal(r.quarantineConfirmed,true);assert.equal(f.requests.length,0)}
});
test('provider timeout, invalid task id and receipt persistence failure are quarantined, never retried',async()=>{
 for(const patch of [{submitError:true},{badReceipt:true},{recordResult:false}]){const f=fixture(patch);const r=await runBoundRunwayWorkerOnce(f.options);assert.equal(r.status,'reconciliation_required');assert.equal(r.providerCalled,true);assert.equal(f.requests.length,1);assert.equal(f.events.at(-1).name,'quarantine_bound_runway_job')}
});
test('worker SQL gates bound jobs, current snapshot, one submission and private privileges',()=>{
 const sql=readFileSync(new URL('../supabase/phase151-bound-runway-worker.sql',import.meta.url),'utf8');
 assert.match(sql,/for update of j skip locked/);assert.match(sql,/idempotency_key not like 'vision-clip-v1:%'/);assert.match(sql,/v_record\.approval is distinct from p_approval/);assert.match(sql,/v_record\.storyboard_digest/);assert.match(sql,/submission_started_at is null and provider_request_id is null/);assert.match(sql,/v_used>v_cap/);assert.match(sql,/revoke all on function.*from public,anon,authenticated/);
});
test('an expired lease or quote after the atomic gate never reaches Runway',async()=>{
 for(const approvalPatch of [{},{expiresAt:new Date(nowMs+1000).toISOString()}]){
  const f=fixture({approvalPatch});
  f.options.now=()=>f.events.some(e=>e.name==='begin_bound_runway_submission')
   ?nowMs+(approvalPatch.expiresAt?1000:120000):nowMs;
  const result=await runBoundRunwayWorkerOnce(f.options);
  assert.equal(result.status,'reconciliation_required');
  assert.equal(result.providerCalled,false);
  assert.equal(f.requests.length,0);
  assert.equal(result.quarantineConfirmed,true);
 }
});
test('concurrent deliveries and restart after a lost receipt consume one submission',async()=>{
 const f=fixture({submitError:true});
 const original=f.options.db.callInternal;
 let consumed=false;
 f.options.db.callInternal=async(name,args)=>{
  if(name==='begin_bound_runway_submission'){
   if(consumed)return {data:false};
   consumed=true;
  }
  return original(name,args);
 };
 const run=()=>runBoundRunwayWorkerOnce(f.options);
 const results=await Promise.all([run(),run()]);
 results.push(await run());
 assert.equal(f.requests.length,1);
 assert.equal(results.filter(r=>r.providerCalled).length,1);
 assert.ok(results.every(r=>r.status==='reconciliation_required'));
});
