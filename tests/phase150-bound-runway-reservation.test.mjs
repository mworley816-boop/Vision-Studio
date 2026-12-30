import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {reserveApprovedRunwayClip} from '../lib/cloud/runway-bound-reservation.mjs';
import {buildRunwayClipJobPlan} from '../lib/cloud/runway-clip-job-binding.mjs';
import {approveScene} from '../lib/visual-editor.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1),projectId=id(2),productionId=id(3),referenceAssetId=id(4),jobId=id(5),nowMs=Date.parse('2026-12-18T12:00:00Z'),bible={characters:[],locations:[]};
const referenceSha256=createHash('sha256').update(new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])).digest('hex');
const scene={id:'scene-a',description:'Camera follows the hero',duration:15,referenceAssetId,characterIds:[],locationId:''};
const storyboard=approveScene({scenes:[scene]},scene.id,bible);
async function fixture({requestPatch={},projectPatch={},productionPatch={},quotePatch={},contractPatch={},assetPatch={},badBytes=false,rpcResult={data:jobId}}={}){
 const binding=(await buildRunwayClipJobPlan({projectId,productionId,revision:6,maximumClipSeconds:10,scenes:storyboard.scenes})).clips[1].idempotencyKey;
 const request={confirmed:true,decision:'approve_paid_clip',projectId,productionId,projectRevision:3,productionRevision:6,maximumClipSeconds:10,clipIndex:1,clipBinding:binding,referenceSha256,resolution:'480p',maximumCostCents:20,quoteId:'quote-123456',...requestPatch};
 const calls=[],quotes=[];
 const records={studio_owners:{user_id:owner},studio_projects:{id:projectId,owner_id:owner,revision:3,kind:'music',visual_bible:bible,...projectPatch},studio_productions:{id:productionId,owner_id:owner,project_id:projectId,revision:6,kind:'music',budget_cents:500,storyboard,...productionPatch},studio_assets:{id:referenceAssetId,media_type:'image/png',storage_path:owner+'/'+projectId+'/start.png',...assetPatch}};
 const client={auth:{getUser:async()=>({data:{user:{id:owner}}})},from(table){const filters={};const q={select(){return q},eq(k,v){filters[k]=v;return q},async single(){return {data:records[table]}},async maybeSingle(){return {data:records[table]}}};return q},storage:{from(){return {async download(){return {data:new Blob([new Uint8Array(badBytes?12:[137,80,78,71,13,10,26,10,0,0,0,0])])}}}}}};
 const resolveVerifiedQuote=async input=>{quotes.push(input);return {verified:true,productionId,kind:'music',provider:'runway',model:'grok_imagine_1_5_lite',priceCents:20,currency:'USD',expiresAt:new Date(nowMs+3600000).toISOString(),quoteId:'quote-123456',clipBinding:binding,projectRevision:3,productionRevision:6,durationSeconds:5,resolution:'480p',referenceAssetId,referenceSha256,prompt:scene.description,...quotePatch}};
 const db={async callInternal(name,args){calls.push({name,args});return rpcResult}};
 return {options:{client,db,request,resolveVerifiedQuote,contract:{provider:'runway',verifiedIdempotency:true,verifiedMaximumCharge:true,...contractPatch},nowMs},calls,quotes};
}
test('explicit owner-approved exact clip constructs a single atomic reservation from saved state',async()=>{
 const f=await fixture();const result=await reserveApprovedRunwayClip(f.options);
 assert.equal(result.jobId,jobId);assert.equal(result.status,'reserved_only');assert.equal(result.providerSubmissionAuthorized,false);assert.equal(result.generationEnabled,false);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].name,'reserve_bound_runway_clip');
 const args=f.calls[0].args;assert.deepEqual(args.p_bible,bible);assert.deepEqual(args.p_storyboard,storyboard);
 assert.equal(args.p_approval.clipIndex,1);assert.equal(args.p_approval.sceneOffsetSeconds,10);assert.equal(args.p_approval.durationSeconds,5);assert.equal(args.p_approval.referenceAssetId,referenceAssetId);assert.equal(args.p_approval.referenceSha256,referenceSha256);assert.equal(args.p_approval.maximumCostCents,20);assert.equal(args.p_approval.clipBinding,f.options.request.clipBinding);
});
test('planning review, stale revision, forged binding or unverified provider contract cannot reserve',async()=>{
 for(const patch of [{requestPatch:{decision:'reviewed_only'}},{requestPatch:{confirmed:false}},{requestPatch:{clipBinding:'fake'}},{requestPatch:{referenceSha256:'a'.repeat(64)}},{requestPatch:{projectRevision:2}},{requestPatch:{productionRevision:5}},{contractPatch:{verifiedMaximumCharge:false}},{contractPatch:{verifiedIdempotency:false}},{productionPatch:{budget_cents:2000}},{productionPatch:{owner_id:id(9)}}]){
  const f=await fixture(patch);await assert.rejects(reserveApprovedRunwayClip(f.options));assert.equal(f.calls.length,0);
 }
});
test('unapproved or changed scene and unavailable private image block before the quote or reservation',async()=>{
 for(const patch of [{productionPatch:{storyboard:{scenes:[{...storyboard.scenes[0],approved:false}]}}},{productionPatch:{storyboard:{scenes:[{...storyboard.scenes[0],referenceAssetId:id(9)}]}}},{assetPatch:{storage_path:'another-project/start.png'}},{badBytes:true}]){
  const f=await fixture(patch);await assert.rejects(reserveApprovedRunwayClip(f.options));assert.equal(f.quotes.length,0);assert.equal(f.calls.length,0);
 }
});
test('unverified, mismatched, stale or differently priced quote fails before any RPC',async()=>{
 for(const quotePatch of [{verified:false},{priceCents:21},{durationSeconds:10},{resolution:'720p'},{clipBinding:'other'},{quoteId:'other-quote'},{currency:'EUR'},{referenceAssetId:id(10)},{referenceSha256:'b'.repeat(64)},{prompt:'Other'},{expiresAt:new Date(nowMs-1).toISOString()}]){
  const f=await fixture({quotePatch});await assert.rejects(reserveApprovedRunwayClip(f.options));assert.equal(f.calls.length,0);
 }
});
test('ambiguous reservation result is not retried or presented as a success',async()=>{
 for(const rpcResult of [{error:true},{data:null},{data:'wrong'}]){
  const f=await fixture({rpcResult});await assert.rejects(reserveApprovedRunwayClip(f.options),/reconcile ledger/);assert.equal(f.calls.length,1);
 }
});
test('review patch is service-only, locks snapshots, rechecks budget and persists idempotently',()=>{
 const sql=readFileSync(new URL('../supabase/phase150-bound-runway-reservation.sql',import.meta.url),'utf8');
 assert.match(sql,/security invoker set search_path=''/);
 assert.match(sql,/revoke all on function studio_internal\.reserve_bound_runway_clip\(jsonb,jsonb,jsonb\) from public,anon,authenticated/);
 assert.match(sql,/grant execute on function studio_internal\.reserve_bound_runway_clip\(jsonb,jsonb,jsonb\) to service_role/);
 assert.match(sql,/revision=v_project_rev for share/);assert.match(sql,/revision=v_production_rev for update/);
 assert.match(sql,/v_db_story is distinct from p_storyboard/);assert.match(sql,/v_used\+v_max>v_cap/);
 assert.match(sql,/v_prior is distinct from p_approval/);
 assert.match(sql,/studio_internal\.reserve_job\(v_production,v_key,'runway',v_max\)/);
});
test('only approval mode can reserve the verified clip alongside a draft',async()=>{
 const scenes=[...storyboard.scenes,{...scene,id:'draft-b',approved:false}];
 const clipBinding=(await buildRunwayClipJobPlan({projectId,productionId,revision:6,maximumClipSeconds:10,scenes})).clips[1].idempotencyKey;
 for(const mode of ['approval','auto']){
  const f=await fixture({productionPatch:{mode,storyboard:{scenes}},requestPatch:{clipBinding},quotePatch:{clipBinding}});
  if(mode==='approval'){
   assert.equal((await reserveApprovedRunwayClip(f.options)).status,'reserved_only');
   assert.equal(f.calls.length,1);
   assert.equal(f.calls[0].args.p_approval.sceneId,scene.id);
  }else{
   await assert.rejects(reserveApprovedRunwayClip(f.options));
   assert.equal(f.calls.length,0);
  }
 }
});
