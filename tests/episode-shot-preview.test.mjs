import test from 'node:test';
import assert from 'node:assert/strict';
import {movieScenes,productionShots} from '../lib/cloud/movie-scenes.mjs';
import {storyClips} from '../lib/cloud/series-opening.mjs';
import {planShots} from '../lib/cloud/scene-queue.mjs';
import {previewRunwayShot} from '../lib/cloud/runway-lite-request.mjs';
import {previewGrokLiteBudget} from '../lib/cloud/grok-lite-budget.mjs';

test('Showcase shots retain original episode timing after replacing the intro',()=>{
 const description=`Showcase announcement
Estimated episode times
2.1  00:15.0–00:20.0  Wide shot of the dancers practicing together.
2.2  00:20.0–00:30.0  Ms. Twirlwind claps her paws and gathers the class.
00:20.3–00:24.3  Ms. Twirlwind (Speak)  “Our Moonlight Meadow Showcase is almost here!”
2.3  00:30.0–00:35.0  Close-up of Xy's delighted expression.`;
 const scenes=movieScenes([{id:1,duration:15},{id:2,duration:20,description}],{style:'storybook'});
 const clips=storyClips({opening:{skipScene:1},clips:[{sceneId:1},...[0,10].map(sceneOffsetSeconds=>({sceneId:2,sceneOffsetSeconds,durationSeconds:10,description,referenceAssetId:'private'}))]});
 const shots=productionShots(clips,scenes,c=>planShots('episode','',[c]));
 assert.deepEqual(shots.map(s=>s.prompt.split(' ')[0]),['Wide','Ms.','Ms.','Close-up']);
 assert.deepEqual(shots.map(s=>s.cues.length),[0,1,0,0]);
 const uri='data:image/png;base64,YWJj';
 const preview=previewRunwayShot(shots[1],uri,1280,720);
 assert.match(preview.prompt,/claps.*storybook/);
 assert.doesNotMatch(JSON.stringify(preview),/base64|private|almost here/);
 assert.equal(preview.generationEnabled,false);
 assert.throws(()=>previewRunwayShot(shots[0],uri,4000,200));
 assert.throws(()=>previewRunwayShot(shots[0],'https://example.org',1280,720));
});
test('81 five-second shots stay estimates only and respect existing holds',()=>{
 const scenes=Array.from({length:81},()=>({duration:5}));
 for(const [resolution,cents] of [['480p',891],['720p',1296]]){
  const quote=previewGrokLiteBudget({kind:'episode',scenes,resolution});
  assert.equal(quote.videoCents,cents);
  assert.equal(quote.paymentAuthorized,false);
  assert.equal(previewGrokLiteBudget({kind:'episode',scenes,resolution,reservedCents:1100,spentCents:10}).withinCap,false);
  assert.equal(previewGrokLiteBudget({kind:'music',scenes,resolution}).withinCap,false);
 }
});
