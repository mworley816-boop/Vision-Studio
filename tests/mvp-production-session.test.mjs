import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadProductionSession,preparePaidClipReview} from '../lib/cloud/production-session.mjs';
import {approveScene} from '../lib/visual-editor.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1),projectId=id(2),productionId=id(3),referenceAssetId=id(4);
const bible={characters:[],locations:[]},scene={id:'scene-a',description:'Camera follows the hero',duration:15,referenceAssetId,characterIds:[],locationId:''};
const storyboard=approveScene({scenes:[scene]},scene.id,bible);
function fixture({projectPatch={},productionPatch={},assetPatch={},badBytes=false,changeDuringRead=false}={}){
 const records={studio_owners:{user_id:owner},studio_projects:{id:projectId,owner_id:owner,revision:3,kind:'music',visual_bible:bible,...projectPatch},studio_productions:{id:productionId,project_id:projectId,owner_id:owner,title:'My music video',revision:6,kind:'music',budget_cents:500,mode:'approval',storyboard,...productionPatch},studio_assets:{id:referenceAssetId,media_type:'image/png',storage_path:owner+'/'+projectId+'/start.png',...assetPatch}};
 const reads=[],client={auth:{getUser:async()=>({data:{user:{id:owner}}})},from(table){const filters={};const q={select(){return q},eq(k,v){filters[k]=v;return q},async single(){reads.push({table,filters});return {data:records[table]}},async maybeSingle(){reads.push({table,filters});return {data:records[table]}}};return q},storage:{from(){return {async download(){if(changeDuringRead)records.studio_productions.revision++;return {data:new Blob([new Uint8Array(badBytes?12:[137,80,78,71,13,10,26,10,0,0,0,0])])}}}}}};
 return {client,records,reads,input:{projectId,productionId,maximumClipSeconds:10}};
}
test('saved owner session splits exact clips and cannot authorize paid work',async()=>{
 const {client,input,reads}=fixture(),session=await loadProductionSession(client,input);
 assert.equal(session.budgetCapCents,500);assert.equal(session.mode,'approval');assert.equal(session.totalSeconds,15);assert.deepEqual(session.clips.map(x=>x.durationSeconds),[10,5]);
 assert.equal(session.paidSceneReady,true);assert.equal(session.liveQuoteAvailable,false);
 for(const key of ['generationEnabled','providerCalled','jobCreated','paymentAuthorized'])assert.equal(session[key],false);
 assert.ok(reads.some(r=>r.table==='studio_productions'&&r.filters.owner_id===owner&&r.filters.project_id===projectId));
});
test('exact review binds private image bytes, revisions and clip; price not invented',async()=>{
 const {client,input}=fixture(),session=await loadProductionSession(client,input);
 const review=await preparePaidClipReview(client,{...input,projectRevision:3,productionRevision:6,clipIndex:1,clipBinding:session.clips[1].clipBinding,resolution:'480p'});
 assert.equal(review.status,'exact_clip_review_only');assert.equal(review.durationSeconds,5);assert.equal(review.referenceSha256,createHash('sha256').update(new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])).digest('hex'));
 assert.equal(review.maximumCostCents,null);assert.equal(review.quoteId,null);assert.equal(review.paymentAuthorized,false);
});
test('bad owner, kind, mode and budget are rejected',async()=>{
 for(const patch of [{projectPatch:{owner_id:id(8)}},{productionPatch:{owner_id:id(8)}},{productionPatch:{project_id:id(8)}},{productionPatch:{budget_cents:2000}},{productionPatch:{mode:'fake'}},{productionPatch:{kind:'episode'}}]){
  const {client,input}=fixture(patch);await assert.rejects(loadProductionSession(client,input));
 }
});
test('stale revisions, clip substitution, invalid reference bytes and concurrent edits fail closed',async()=>{
 for(const patch of [{request:{projectRevision:2}},{request:{productionRevision:5}},{request:{clipBinding:'other'}},{request:{resolution:'other'}},{badBytes:true},{assetPatch:{storage_path:'another/project/start.png'}},{changeDuringRead:true},{productionPatch:{storyboard:{scenes:[{...storyboard.scenes[0],approved:false}]}}}]){
  const {client,input}=fixture(patch),session=await loadProductionSession(client,input);
  await assert.rejects(preparePaidClipReview(client,{...input,projectRevision:3,productionRevision:6,clipIndex:1,clipBinding:session.clips[1].clipBinding,resolution:'480p',...patch.request}));
 }
});

import {advanceProduction} from '../lib/cloud/advance-production.mjs';
import {readProductionProgress} from '../lib/cloud/production-progress.mjs';

for(const mode of ['auto','approval'])test(mode+' advances one exact reservation per settlement without live generation',async()=>{
 const {client,input}=fixture({productionPatch:{mode}});
 const rows=[],from=client.from;
 client.from=table=>table==='studio_paid_jobs'?{select:()=>({eq:()=>({data:rows,count:rows.length})})}:from(table);
 const session=await loadProductionSession(client,input);
 const clips=[];
 for(const slot of session.clips){
   const review=await preparePaidClipReview(client,{...input,projectRevision:3,productionRevision:6,clipIndex:slot.clipIndex,clipBinding:slot.clipBinding,resolution:'480p'});
   clips.push({...review,prompt:review.description,maximumCostCents:250,quoteId:'test-quote-'+slot.clipIndex});
 }
 const expiresAt=new Date(Date.now()+60000).toISOString();
 const consent={confirmed:true,decision:mode==='auto'?'approve_paid_production':'approve_paid_clip',projectRevision:3,productionRevision:6,expiresAt,clips:mode==='auto'?clips:[clips[0]]};
 const args={client,input,readConsent:async()=>consent,contract:{provider:'runway',verifiedIdempotency:true,verifiedMaximumCharge:true,verifiedExactImageDelivery:true},
  resolveVerifiedQuote:async({clip})=>({...clips[clip.clipIndex],verified:true,kind:'music',provider:'runway',priceCents:250,currency:'USD',expiresAt}),
  db:{async callInternal(name,{p_approval:a}){
    assert.equal(name,'reserve_bound_runway_clip');
    rows.push({idempotency_key:a.clipBinding,status:'queued',max_charge_cents:a.maximumCostCents,actual_charge_cents:null});
    return {data:id(8+rows.length)};
  }}};
 assert.equal((await advanceProduction({...args,contract:null})).state,'provider_blocked');
 assert.equal((await advanceProduction({...args,readConsent:async()=>null})).state,mode==='auto'?'production_permission':'clip_approval');
 if(mode==='auto'){
   rows.push({idempotency_key:'earlier-cut',status:'completed',max_charge_cents:100,actual_charge_cents:1});
   assert.equal((await advanceProduction(args)).state,'budget_exhausted');
   assert.equal(rows.length,1);
   rows.pop();
   const duplicate={...consent,clips:[clips[0],{...clips[1],quoteId:clips[0].quoteId}]};
   await assert.rejects(advanceProduction({...args,readConsent:async()=>duplicate}),/Distinct/);
   assert.equal(rows.length,0);
 }
 assert.equal((await advanceProduction(args)).status,'reserved_only');
 assert.equal((await advanceProduction(args)).state,'waiting');
 rows[0].status='needs_reconciliation';
 assert.equal((await advanceProduction(args)).state,'reconcile');
 rows[0].status='completed';
 assert.equal((await advanceProduction(args)).state,'reconcile');
 rows[0].actual_charge_cents=250;
 assert.equal((await advanceProduction(args)).state,'archive_required');
 assert.equal(rows.length,1);
 rows[0].runway_output_sha256='a'.repeat(64);
 if(mode==='approval'){
   await assert.rejects(advanceProduction(args),/permission/);
   consent.clips=[clips[1]];
 }
 assert.equal((await advanceProduction(args)).clipIndex,1);
 assert.equal((await readProductionProgress(client,session)).remaining,0);
 assert.equal(rows.length,2);
 rows[1].status='completed';rows[1].actual_charge_cents=250;
 assert.equal((await advanceProduction(args)).state,'archive_required');
 rows[1].runway_output_sha256='b'.repeat(64);
 assert.equal((await advanceProduction(args)).state,'verify_outputs');
 rows.push({...rows[0],idempotency_key:'old-revision'});
 assert.equal((await advanceProduction(args)).state,'reconcile');
});

import {loadConsolePreview,StoryboardIssue} from '../lib/cloud/production-session.mjs';
import {createRehearsalPlan} from '../lib/cloud/production-rehearsal.mjs';
test('long editor scenes split for local rehearsal only',async()=>{
 const scenes=[{...scene,duration:37}];
 for(const saved of [{scenes},scenes]){
  const {client,input}=fixture({productionPatch:{storyboard:saved}});
  const result=await loadConsolePreview(client,input);
  assert.equal(result.localOnly,true);
  assert.equal(result.paidSceneReady,false);
  assert.ok(result.clips.every(c=>!c.clipBinding));
  assert.deepEqual(result.clips.map(c=>c.durationSeconds),[10,10,10,7]);
  assert.equal(createRehearsalPlan(result,'auto').totalSeconds,37);
  await assert.rejects(loadProductionSession(client,input));
  await assert.rejects(preparePaidClipReview(client,input));
 }
});
test('console reports missing, fractional and over-limit scenes without exposing owner data',async()=>{
 for(const [scenes,pattern] of [[[],/Save storyboard/],[[{...scene,duration:1.5}],/Scene 1 needs/],[[{...scene,duration:181}],/180 seconds/]]){
  const {client,input}=fixture({productionPatch:{storyboard:{scenes}}});
  await assert.rejects(loadConsolePreview(client,input),e=>e instanceof StoryboardIssue&&pattern.test(e.message));
 }
 const {client,input}=fixture({projectPatch:{owner_id:id(7)},productionPatch:{storyboard:{scenes:[]}}});
 await assert.rejects(loadConsolePreview(client,input),/Saved production unavailable/);
});
test('individual review leaves 83 scenes in draft and never authorizes automatic mode',async()=>{
 const scenes=[{...storyboard.scenes[0],duration:5},...Array.from({length:83},(_,i)=>({...scene,id:'draft-'+i,duration:5,approved:false}))];
 for(const mode of ['approval','auto']){
  const {client,input}=fixture({projectPatch:{kind:'series'},productionPatch:{mode,kind:'episode',budget_cents:2000,storyboard:{scenes}}});
  const session=await loadProductionSession(client,input);
  assert.equal(session.paidSceneReady,false);
  const review=i=>preparePaidClipReview(client,{...input,projectRevision:3,productionRevision:6,clipIndex:i,clipBinding:session.clips[i].clipBinding,resolution:'720p'});
  if(mode==='approval')assert.equal((await review(0)).paymentAuthorized,false);
  else await assert.rejects(review(0));
  await assert.rejects(review(1));
 }
});
