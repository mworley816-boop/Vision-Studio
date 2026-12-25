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
