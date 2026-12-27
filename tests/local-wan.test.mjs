import test from 'node:test';
import assert from 'node:assert/strict';
import {checkWan,generateWan,wanGraph} from '../lib/cloud/local-wan.mjs';
function fixture(t,fail=''){
 const requests=[];
 const graph=wanGraph('scene',3,23);
 const info=Object.fromEntries(Object.values(graph).map(n=>[n.class_type,{input:{required:Object.fromEntries(
  Object.entries(n.inputs).map(([k,v])=>[k,[[v]]]))}}]));
 if(fail==='model')info.UNETLoader.input.required.unet_name=[[]];
 if(fail==='remote')info.KSampler.api_node=true;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  requests.push({url,...options});
  const path=new URL(url).pathname;
  if(path==='/object_info')return Response.json(info);
  if(path==='/prompt'){
   if(fail==='timeout')throw Error('lost response');
   return Response.json({prompt_id:'example-job'});
  }
  if(path==='/history/example-job')return Response.json({'example-job':{
   status:{status_str:'success',completed:true},outputs:{11:{images:[{type:'output',filename:fail==='path'?'../other.mp4':'VisionStudio_00001_.mp4',subfolder:''}]}}
  }});
  if(path==='/view')return new Response('0000ftypisom');
  throw Error('unplanned request');
 });
 return requests;
}
const run=()=>generateWan('A leaf floats down.',3,AbortSignal.timeout(2000),()=>{});
test('only fixed loopback Wan nodes receive text, with one submission',async t=>{
 const requests=fixture(t);
 const result=await run();
 assert.equal(result.type,'video/mp4');
 assert.equal(requests.length,4);
 for(const req of requests){
  assert.equal(new URL(req.url).origin,'http://127.0.0.1:8188');
  assert.equal(req.redirect,'error');assert.equal(req.credentials,'omit');
 }
 const graph=JSON.parse(requests[1].body).prompt;
 assert.equal(graph[5].inputs.text,'A leaf floats down.');
 assert.equal(graph[7].inputs.length,73);
 assert.deepEqual([...new Set(Object.values(graph).map(n=>n.class_type))],
  ['UNETLoader','CLIPLoader','VAELoader','ModelSamplingSD3','CLIPTextEncode','Wan22ImageToVideoLatent','KSampler','VAEDecode','CreateVideo','SaveVideo']);
});
for(const fail of ['remote','model','path','timeout'])test('reject '+fail+' without retry',async t=>{
 const requests=fixture(t,fail);
 await assert.rejects(run());
 assert.equal(requests.filter(r=>r.method==='POST').length,['path','timeout'].includes(fail)?1:0);
 assert.equal(requests.some(r=>r.url.includes('/view')),false);
});
test('no network for invalid inputs',async t=>{
 const calls=fixture(t);
 for(const input of [['',2],['ok',0],['ok',6],['ok',2.3]])assert.throws(()=>wanGraph(...input,1));
 assert.equal(calls.length,0);
});
