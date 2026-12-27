import test from 'node:test';
import assert from 'node:assert/strict';
import {settleRunwayTask} from '../lib/cloud/runway-settlement.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function setup({status='SUCCEEDED',receipt={},dbResult=true,jobPatch={}}={}){
 const calls=[],events=[];
 const job={id:id(1),owner_id:id(2),production_id:id(3),provider_request_id:id(4),provider:'runway',
  submission_started_at:new Date().toISOString(),status:'running',attempts:1,actual_charge_cents:null,max_charge_cents:25,
  idempotency_key:'vision-clip-v1:'+'a'.repeat(64)+':0',...jobPatch};
 const input={job,approval:{decision:'approve_paid_clip',productionId:id(3),ownerId:id(2),clipBinding:job.idempotency_key,
  maximumCostCents:25,currency:'USD',quoteId:'quote-0001'},env:{RUNWAYML_API_SECRET:'fixture-only-no-network'},
  fetchImpl:async(url,options)=>{
   events.push([options.method,url]);
   return Response.json({id:id(4),status,output:status==='SUCCEEDED'?['private-output']:[]});
  },
  readVerifiedReceipt:async identity=>{
   events.push('billing');
   return {...identity,verified:true,final:true,currency:'USD',chargeCents:15,receiptId:'receipt-1234',...receipt};
  },
  db:{async callInternal(name,args){
   calls.push([name,args]);
   if(dbResult==='timeout')throw Error('sensitive transport detail');
   return {data:dbResult};
  }}};
 return {input,calls,events};
}
test('settlement matches task and verified final receipt, including charged failures',async()=>{
 for(const status of ['SUCCEEDED','FAILED']){
  const {input,calls,events}=setup({status});
  const result=await settleRunwayTask(input);
  assert.equal(result.status,'settled');
  assert.equal(result.releaseCents,10);
  assert.equal(result.outputAvailable,status==='SUCCEEDED');
  assert.deepEqual(events,[['GET','https://api.dev.runwayml.com/v1/tasks/'+id(4)],'billing']);
  assert.deepEqual(calls,[['settle_bound_runway_job',{p_production:id(3),p_job:id(1),p_task:id(4),
   p_binding:input.job.idempotency_key,p_quote:'quote-0001',p_receipt:'receipt-1234',p_currency:'USD',p_charge:15,p_success:status==='SUCCEEDED'}]]);
  assert.doesNotMatch(JSON.stringify(result),/private-output|receipt-1234|fixture-only/);
 }
});
test('unverified and conflicting receipts preserve the reservation',async()=>{
 for(const receipt of [{verified:false},{final:false},{currency:'EUR'},{taskId:id(7)},{jobId:id(5)},
  {productionId:id(5)},{provider:'other'},{outcome:'failed'},{quoteId:'wrong'},{chargeCents:26},
  {chargeCents:-1},{chargeCents:1.5},{receiptId:''},{idempotencyKey:'wrong'}]){
  const {input,calls}=setup({receipt});
  assert.equal((await settleRunwayTask(input)).status,'reconciliation_required');
  assert.equal(calls.length,0);
 }
});
test('pending, missing and ambiguous tasks never start another submission or release funds',async()=>{
 for(const status of ['PENDING','RUNNING','THROTTLED','UNKNOWN']){
  const {input,calls,events}=setup({status});
  assert.notEqual((await settleRunwayTask(input)).status,'settled');
  assert.equal(calls.length,0);assert.equal(events.length,1);
 }
 for(const patch of [{provider_request_id:null},{submission_started_at:null},{status:'completed'},{attempts:2}]){
  const {input,events}=setup({jobPatch:patch});
  assert.equal((await settleRunwayTask(input)).status,'reconciliation_required');
  assert.equal(events.length,0);
 }
 for(const dbResult of [false,'timeout']){
  const {input,calls}=setup({dbResult});
  const result=await settleRunwayTask(input);
  assert.equal(result.status,'reconciliation_required');assert.equal(calls.length,1);
  assert.doesNotMatch(JSON.stringify(result),/sensitive|releaseCents/);
 }
});

import {inspectRunwayTask} from '../lib/cloud/runway-task-monitor.mjs';
test('only integer terminal cost.credits counts, including refunds',async()=>{
 for(const [status,credits,expected] of [['SUCCEEDED',22,22],['FAILED',0,0],['CANCELLED',0,0],
  ['RUNNING',30,null],['SUCCEEDED',undefined,null],['FAILED',-1,null],['FAILED',0.1,null]]){
  const result=await inspectRunwayTask(id(4),{env:{RUNWAYML_API_SECRET:'fixture-credential'},fetchImpl:async()=>Response.json({
   id:id(4),status,estimatedCost:{credits:999},cost:{credits}
  })});
  assert.equal(result.finalCredits,expected);
 }
});
test('a final credit amount must agree with the authenticated billing receipt',async()=>{
 for(const providerCredits of [undefined,1,15]){
  const {input,calls}=setup({receipt:{providerCredits}});
  input.fetchImpl=async()=>Response.json({id:id(4),status:'SUCCEEDED',cost:{credits:15}});
  const result=await settleRunwayTask(input);
  assert.equal(calls.length,providerCredits===15?1:0);
  assert.equal(result.status,providerCredits===15?'settled':'reconciliation_required');
 }
});
