import test from 'node:test';
import assert from 'node:assert/strict';
import {localVoices,lockVoice,requireAvailableVoice} from '../lib/voice-library.mjs';
import {planAudioProduction} from '../lib/audio-production.mjs';
const bible={characters:[{name:'Xy',id:'xy'}]};
const assets=['one','two'].map(id=>({id,media_type:'audio/wav'}));
const draft={...localVoices[0],sampleId:'one',pitch:0,speed:1,stability:0.5,direction:'Soft',pronunciation:''};
const locked=lockVoice(bible,'xy',draft,assets);
const profile=locked.characters[0].voiceProfile;
test('locked series voice persists across episodes and replacement archives its recording',()=>{
 assert.throws(()=>lockVoice(locked,'xy',draft,assets),/Replace/);
 assert.throws(()=>lockVoice(bible,'xy',draft,[]),/private audio/);
 assert.throws(()=>lockVoice(bible,'xy',{...draft,speed:3},assets),/speed/);
 const updated=lockVoice(locked,'xy',{...draft,...localVoices[1],sampleId:'two'},assets,true);
 assert.deepEqual(updated.characters[0].voiceHistory,[profile]);
 assert.equal(updated.characters[0].voiceProfile.revision,2);
 for(const id of ['episode1','episode2']){
  const storyboard={scenes:[{id,duration:9,dialogue:{speaker:'Xy',text:'Hello'}}]};
  const plan=planAudioProduction({kind:'episode',bible:locked,storyboard});
  assert.equal(plan.jobs[0].voiceProfile,profile);
  assert.equal(plan.readyForPaidGeneration,false);
  assert.match(plan.warnings.join(' '),/unverified/);
 }
});
test('missing catalog or model drift cannot pick a fallback',()=>{
 assert.equal(requireAvailableVoice(profile,localVoices),profile);
 for(const catalog of [undefined,[],[{...profile,version:'latest'}],[{...profile,available:false}],localVoices.slice(1)])
  assert.throws(()=>requireAvailableVoice(profile,catalog));
});
test('episode script keeps multiple timed lines distinct, including inner voice',()=>{
 const storyboard={scenes:[{id:'a',duration:5},{id:'b',duration:10,description:
 'Estimated episode times\n00:05.3–00:08.4  Xy (Speak)  “Hello!”\n00:10.0–00:14.0  Xy (Inner voice)  “I can.”'}]};
 const {jobs}=planAudioProduction({kind:'episode',bible:locked,storyboard});
 assert.deepEqual(jobs.map(j=>j.startSeconds),[5.3,10]);
 assert.notEqual(jobs[0].id,jobs[1].id);
 assert.equal(jobs[1].delivery,'Inner voice');
});
test('local casting version tracks the exact bundled model and voice files',async()=>{
 const {readFile}=await import('node:fs/promises');
 const files=JSON.parse(await readFile(new URL('../browser-ai/models.json',import.meta.url),'utf8'));
 const kokoro=Object.entries(files).filter(([url])=>url.includes('/Kokoro-82M-v1.0-ONNX/'));
 for(const voice of localVoices){
  assert.ok(kokoro.some(([url])=>url.endsWith('/voices/'+voice.voiceId+'.bin')));
  assert.ok(kokoro.every(([,file])=>voice.version.endsWith('@'+file.revision)));
 }
});
test('storybook casting preserves the versioned pitch for every returning character',()=>{
 const voices=localVoices.filter(v=>v.pitch);
 assert.equal(new Set(voices.map(v=>v.voiceId)).size,6);
 for(const voice of voices){
  const cast=lockVoice(bible,'xy',{...draft,...voice},assets);
  const saved=JSON.parse(JSON.stringify(cast)).characters[0].voiceProfile;
  assert.equal(requireAvailableVoice(saved,localVoices).pitch,voice.pitch);
  assert.throws(()=>lockVoice(bible,'xy',{...draft,...voice,pitch:0},assets),/unavailable/);
 }
});
