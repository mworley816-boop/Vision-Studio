import test from 'node:test';
import assert from 'node:assert/strict';
import {probeRunwayConnection} from '../lib/cloud/runway-connection.mjs';
const env={RUNWAYML_API_SECRET:'test_only_0000000000000'};
const entry={path:'/v1/image_to_video',requestName:'grok_imagine_1_5_lite',state:'available',price:{credits:3,unit:'credits_per_second'}};
async function check(entries,balance=16,code=200){
 const calls=[];
 const r=await probeRunwayConnection({env,checkModel:true,fetchImpl:async(url,opts)=>{
  calls.push([new URL(url),opts]);
  return calls.length===1?Response.json({creditBalance:balance}):Response.json({schemaVersion:1,models:[{medium:'video',entries}]},{status:code});
 }});
 assert.equal(calls.length,Number.isFinite(balance)?2:1);
 for(const [url,opts] of calls){
  assert.equal(url.origin,'https://api.dev.runwayml.com');
  assert.equal(opts.method,'GET');
  assert.notEqual(opts.redirect,'follow');
 }
 if(calls[1]){
  assert.equal(calls[1][0].pathname,'/v1/model_catalog');
  assert.equal(calls[1][0].searchParams.get('model'),entry.requestName);
 }
 assert.equal(r.generationEnabled,false);
 assert.equal(r.paymentAuthorized,false);
 assert.ok(!JSON.stringify(r).includes(env.RUNWAYML_API_SECRET));
 assert.ok(!('creditBalance' in r));
 return r;
}
test('catalog admission and credit sufficiency cannot authorize generation',async()=>{
 const r=await check([entry]);
 assert.equal(r.creditCheck,'covers_estimate');
 assert.equal(r.modelAccess,'available');
 assert.equal(r.pricing,'advertised_per_second');
 assert.equal(r.verifiedMaximumCharge,false);
 assert.equal(r.verifiedIdempotency,false);
});
test('gated model and insufficient balance are distinct',async()=>{
 const r=await check([{...entry,state:'gated'}],15);
 assert.equal(r.creditCheck,'below_estimate');
 assert.equal(r.modelAccess,'gated');
});
test('reject ambiguous or unrelated results and invalid account responses',async()=>{
 for(const entries of [[],[entry,entry],[{...entry,path:'/v1/text_to_video'}]])
  assert.equal((await check(entries)).modelAccess,'unknown');
 assert.equal((await check([entry],16,403)).modelAccess,'unknown');
 assert.equal((await check([entry],null)).status,'unverified');
});
test('catalog distinguishes absent models from permission and version errors',async()=>{
 assert.equal((await check([])).catalogStatus,'not_listed');
 assert.equal((await check([],16,403)).catalogStatus,'http_403');
 assert.equal((await check([],16,404)).catalogStatus,'http_404');
});
test('exact ungrouped admission is recognized without assuming a rate',async()=>{
 const result=await probeRunwayConnection({env,checkModel:true,fetchImpl:async url=>
  Response.json(url.endsWith('/organization')?{creditBalance:25}:{schemaVersion:1,models:[],ungroupedEntries:[{...entry,price:null}]})});
 assert.equal(result.modelAccess,'available');
 assert.equal(result.pricing,'unknown');
 assert.equal(result.paymentAuthorized,false);
});
test('router probe reports only availability and never creates a router',async()=>{
 const calls=[];
 const r=await probeRunwayConnection({env,checkModel:true,checkRouter:true,fetchImpl:async(url,opts)=>{
  calls.push(opts.method);
  return Response.json(url.endsWith('/organization')?{creditBalance:45}:url.endsWith('/routers')?{data:[{slug:'private-config'}]}:{schemaVersion:1,models:[]});
 }});
 assert.deepEqual(calls,['GET','GET','GET']);
 assert.equal(r.routerStatus,'readable');
 assert.ok(!JSON.stringify(r).includes('private-config'));
});
