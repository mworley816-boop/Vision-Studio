import test from 'node:test';
import assert from 'node:assert/strict';
import {stillGraph,generateStill} from '../lib/cloud/local-wan.mjs';
import {castDialogue,planShots} from '../lib/cloud/scene-queue.mjs';
import {storybookVoices} from '../lib/storybook-voices.mjs';

test('scene splits keep one spoken line, cast aliases and preserve unknown text',()=>{
 const shots=castDialogue(planShots('episode','',[
  {description:'A path | Pip: Hello!',durationSeconds:7},
  {description:'Home | Mimi: Welcome.',durationSeconds:5},
  {description:'Door | Time: noon',durationSeconds:5}
 ]),storybookVoices);
 assert.deepEqual(shots.map(s=>s.line),['Hello!','','Welcome.','Time: noon']);
 assert.equal(shots[0].voice,'af_sky');
 assert.equal(shots[2].voice,shots[0].voice);
});

test('local illustrations share character details and noise across camera changes',()=>{
 const a=stillGraph('wide','green scarf'), b=stillGraph('close','green scarf');
 assert.equal(a[5].inputs.seed,b[5].inputs.seed);
 assert.equal(b[2].inputs.text,'green scarf, close');
 assert.throws(()=>stillGraph('',''));
});

test('API-backed node prevents submission',async t=>{
 const info=Object.fromEntries(Object.values(stillGraph('scene','')).map(n=>[n.class_type,{}]));
 info.SaveImage.api_node=true;
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return Response.json(info)});
 await assert.rejects(generateStill('scene','',new AbortController().signal,()=>{}),/native/);
 assert.deepEqual(calls,['http://127.0.0.1:8188/object_info']);
});

import {movieScenes,productionShots} from '../lib/cloud/movie-scenes.mjs';
import {nextShot} from '../lib/cloud/scene-queue.mjs';
import {localVoices} from '../lib/voice-library.mjs';

test('saved dialogue follows the locked voice and stays timed across clip boundaries',()=>{
 const profile={...localVoices.find(v=>v.voiceId==='af_bella'),speed:1.1,direction:'',pronunciation:'',stability:0.5,locked:true,sampleId:'private'};
 const actor={id:'a',name:'Fern',description:'copper fur',wardrobe:'red scarf',voiceProfile:profile};
 const scene={id:'s',duration:12,characterIds:['a'],description:'Garden\nEstimated episode times\n00:06 – 00:09 Fern (Speak) “Hello!”'};
 const clips=[0,10].map(offset=>({sceneId:'s',sceneOffsetSeconds:offset,durationSeconds:offset?2:10,description:scene.description,referenceAssetId:'picture'}));
 const plan=()=>productionShots(clips,movieScenes([scene],{characters:[actor]}),clip=>planShots('episode','',[clip]));
 const shots=plan();
 assert.deepEqual(shots.map(s=>s.cues.length),[0,1,0]);
 assert.equal(shots[1].cues[0].offset,1);
 assert.equal(shots[1].cues[0].speed,1.1);
 assert.equal(shots[1].cues[0].voice,'af_bella');
 assert.equal(shots[1].prompt,'Garden');
 assert.equal(shots[2].referenceAssetId,'picture');
 assert.match(shots[0].look,/red scarf/);
 assert.ok(!JSON.stringify(shots).includes('private'));
 assert.equal(nextShot(shots.map(s=>({...s,video:true})),false).index,1);
 profile.version='old';
 assert.throws(plan,/local voice/);
});
