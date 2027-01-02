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
