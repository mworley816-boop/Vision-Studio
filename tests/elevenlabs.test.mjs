import test from 'node:test';
import assert from 'node:assert/strict';
import {listStudioVoices} from '../lib/cloud/elevenlabs.mjs';
test('catalog reads only and filters private fields',async()=>{
 let call;
 const result=await listStudioVoices('testkey',async(url,opts)=>{
  call={url,opts};
  return Response.json({voices:[{name:'Demo',voice_id:'123',private:'testkey'}]});
 });
 assert.equal(call.url,'https://api.elevenlabs.io/v2/voices?page_size=30');
 assert.equal(call.opts.method,'GET');
 assert.equal(call.opts.redirect,'manual');
 assert.equal(call.opts.headers['xi-api-key'],'testkey');
 assert.deepEqual(result,{voices:[{name:'Demo',id:'123'}],more:false});
});
test('missing key, restricted access and network failure fail closed',async()=>{
 let calls=0;
 assert.ok((await listStudioVoices('',()=>calls++)).error);
 assert.equal(calls,0);
 assert.match((await listStudioVoices('key',async()=>Response.json({detail:{status:'missing_permissions'}},{status:401}))).error,/Voices Read/);
 assert.doesNotMatch((await listStudioVoices('key',()=>{throw Error('private')})).error,/private/);
});
import {renderAudition} from '../lib/cloud/elevenlabs.mjs';
test('only trusted audio previews are exposed',async()=>{
 const url='https://storage.googleapis.com/eleven-public-prod/a.mp3';
 const {voices}=await listStudioVoices('key',async()=>Response.json({voices:[url,'https://example.org/a.mp3'].map(preview_url=>({name:'A',voice_id:'123',preview_url}))}));
 assert.equal(voices[0].preview,url);
 assert.equal(voices[1].preview,undefined);
});
test('six-part dialogue binds the reserved body and never sends without approval',async()=>{
 let calls=0,approved;
 const opts={secret:'fake',inputs:Array.from({length:6},(_,i)=>({voice_id:String(i).repeat(20),text:'Hello!'})),send:async(url,req)=>{
  calls++;assert.equal(req.body,approved);assert.equal(req.redirect,'manual');
  return new Response('sample',{headers:{'content-type':'audio/mpeg'}});
 }};
 await assert.rejects(renderAudition({...opts,reserve:async()=>false}));
 assert.equal(calls,0);
 await renderAudition({...opts,reserve:async body=>{approved=body;return true}});
 assert.equal(calls,1);
});
import {designRequest,designs} from '../lib/cloud/voice-design.mjs';
test('twelve audition directions use matching scripts and leave adults alone',()=>{
 assert.deepEqual(designs.map(d=>d.role),['Xy','Mimi','Tully','Lumi']);
 const unique=new Set();
 for(const d of designs){
  for(let i=0;i<3;i++){
   const body=designRequest(d.role,i);
   assert.equal(body.text,d.text);
   assert.ok(body.text.length>=100 && body.text.length<=1000);
   unique.add(body.voice_description);
  }
 }
 assert.equal(unique.size,12);
 assert.throws(()=>designRequest('Mama',0));
});
import {auditionBalance} from '../lib/cloud/elevenlabs.mjs';
test('read only balance ignores billing identifiers and fails closed',async()=>{
 const check=await auditionBalance('fake',async(url,o)=>{
  assert.equal(o.method,'GET');assert.equal(o.redirect,'manual');
  return Response.json({character_limit:10000,character_count:120,can_extend_character_limit:false,invoice:'secret'});
 });
 assert.equal(check,'9880 included credits remaining · Limit cannot be extended');
 assert.match(await auditionBalance('fake',async()=>new Response('',{status:403})),/denied/);
});
