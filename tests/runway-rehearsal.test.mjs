import test from 'node:test';
import assert from 'node:assert/strict';
import {rehearseRunway} from '../lib/cloud/runway-rehearsal.mjs';
async function simulate(credits,override={},status=200){
 const calls=[];
 const r=await rehearseRunway({secret:'test_only_000000000',prompt:'Sunrise',image:{bytes:new Uint8Array([1]),mediaType:'image/png'},fetchImpl:async(url,options)=>{
  const body=JSON.parse(options.body||'{}');
  calls.push({url,body});
  if(options.method==='GET')return Response.json({data:[]});
  if(url.endsWith('/routers'))return Response.json(body);
  return Response.json({dryRun:true,routing:{configId:body.configId,model:'grok_imagine_1_5_lite',resolvedSettings:{priceCeiling:25},estimatedCost:{credits}},...override},{status});
 }});
 assert.equal(calls.length,3);
 assert.equal(calls[1].body.settings.maxCreditsPerGeneration.video,25);
 assert.equal(calls[2].body.dryRun,true);
 assert.equal(calls[2].body.input.duration,5);
 assert.equal(calls[2].body.input.resolution,'720p');
 assert.equal(r.paymentAuthorized,false);
 return r.status;
}
test('only dry runs within the 25 credit router filter are recognized',async()=>{
 assert.equal(await simulate(16),'preview_verified');
 assert.equal(await simulate(26),'price_outside_limit');
 assert.equal(await simulate(16,{id:'unexpected'}),'decision_mismatch');
 assert.equal(await simulate(16,{dryRun:false}),'decision_mismatch');
});
test('redirects stop before any private image transfer',async()=>{
 let count=0;
 const r=await rehearseRunway({secret:'test_only_000000000',prompt:'Sunrise',image:{bytes:new Uint8Array([1]),mediaType:'image/png'},fetchImpl:async(url,options)=>{
  count++;
  assert.equal(options.redirect,'manual');
  return Response.redirect('https://example.org');
 }});
 assert.equal(count,1);
 assert.equal(r.status,'router_lookup_302');
});
test('router rejection identifies the filter without leaking input',async()=>{
 assert.equal(await simulate(0,{code:'no_eligible_model',pipeline:[{filter:'price',models:[]}]},400),'excluded_by_price');
});
