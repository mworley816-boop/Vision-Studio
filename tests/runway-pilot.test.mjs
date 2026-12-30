import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {submitPilot} from '../lib/cloud/runway-pilot.mjs';
function fixture({episode=false,movieScenes,index=0,cost=16,expired=false,lost=false,approved=true}={}){
 const bytes=new Uint8Array([1,2,3]),image={bytes,mediaType:'image/png',sha256:createHash('sha256').update(bytes).digest('hex')};
 const clip={sceneId:'scene-1',reviewReady:approved,clipIndex:index,durationSeconds:5,description:'Sunrise'};
 const session={movieScenes,mode:'approval',kind:'episode',budgetCapCents:2000,maximumClipSeconds:5,clips:Array(index).fill(null).concat(clip)};
 const router={slug:'vision-grok-lite-25',settings:{models:{mode:'allowlist_only',ids:['grok_imagine_1_5_lite']},maxCreditsPerGeneration:{video:25}}};
 const routing={model:router.settings.models.ids[0],configId:router.slug,resolvedSettings:{priceCeiling:25},estimatedCost:{credits:cost}};
 const calls=[],receipts=[];
 let used=false,t=0;
 const client={async rpc(name,args){
  if(name===(episode?'studio_start_episode_shot':index===5?'studio_start_character_pilot':'studio_start_pilot')){
   if(used)return {error:true};
   used=true;if(expired)t=16000;
   return {data:randomUUID()};
  }
  receipts.push(args.p_task);
  return {data:true};
 }};
 const fetchImpl=async(url,opts)=>{
  if(url.endsWith('/routers'))return Response.json({data:[router]});
  const body=JSON.parse(opts.body);
  calls.push(body);
  if(body.dryRun)return Response.json({dryRun:true,routing});
  if(lost)throw Error();
  return Response.json({id:randomUUID(),dryRun:false,routing});
 };
 return {calls,receipts,run:()=>submitPilot({episode,index,session,image,client,fetchImpl,secret:'test_credential_only',now:()=>t})};
}
test('one paid POST with identical rehearsed input even for simultaneous confirmations',async()=>{
 const f=fixture();assert.deepEqual((await Promise.all([f.run(),f.run()])).sort(),['gate_refused','submitted']);
 const paid=f.calls.filter(x=>x.dryRun===false);
 assert.equal(paid.length,1);assert.deepEqual(paid[0].input,f.calls[0].input);
 assert.equal(f.receipts.length,1);
});
test('lost response never reopens the permit',async()=>{
 const f=fixture({lost:true});assert.equal(await f.run(),'reconciliation_required');assert.equal(await f.run(),'gate_refused');
 assert.equal(f.calls.filter(x=>!x.dryRun).length,1);assert.deepEqual(f.receipts,[null]);
});
test('unapproved scene, changed price, and slow authorization block payment',async()=>{
 for(const opts of [{approved:false},{cost:17},{cost:26},{expired:true}]){
  const f=fixture(opts);await f.run();assert.ok(f.calls.every(x=>x.dryRun));
 }
});
test('scene six uses its own gate once and cannot select adjacent shots',async()=>{
 const f=fixture({index:5});
 assert.equal(await f.run(),'submitted');
 assert.equal(await f.run(),'gate_refused');
 assert.equal(f.calls.filter(x=>!x.dryRun).length,1);
 assert.equal(await fixture({index:4}).run(),'scene_unavailable');
});
import {movieScenes} from '../lib/cloud/movie-scenes.mjs';
test('lavender iris direction follows the character across scenes and reaches the rehearsed and paid inputs',async()=>{
 const scenes=movieScenes([{id:'scene-1',characterIds:['xy'],duration:5,description:'Wake up'},{id:'other',characterIds:[],duration:5,description:'Village'}],{characters:[{id:'xy',name:'Xy',description:'White bunny, lavender eyes.'}]});
 assert.match(scenes[0].look,/Xy always.*lavender irises/);
 assert.doesNotMatch(scenes[1].look,/lavender/);
 const f=fixture({index:5,movieScenes:scenes});
 assert.equal(await f.run(),'submitted');
 for(const call of f.calls)assert.match(call.input.promptText,/lavender irises/);
});
test('episode shots exclude both pilots, reject out of range and dispatch scene two once',async()=>{
 for(const index of [0,5,84,1.5]){
  if(!Number.isInteger(index))continue;
  assert.equal(await fixture({episode:true,index}).run(),'scene_unavailable');
 }
 const f=fixture({episode:true,index:1});
 assert.equal((await f.run()).status,'submitted');
 assert.equal(await f.run(),'gate_refused');
 assert.equal(f.calls.filter(c=>!c.dryRun).length,1);
});
