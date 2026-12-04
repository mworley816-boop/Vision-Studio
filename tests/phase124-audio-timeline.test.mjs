import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAudioTimelinePlan as build} from '../lib/cloud/audio-timeline-plan.mjs';
const base={scenes:[{id:'a',duration:10}],results:[{clipIndex:0,sceneId:'a',sceneOffsetSeconds:0,durationSeconds:10,status:'completed',assetId:'video'}]};
const music={id:'music',assetId:'song',role:'music',startMs:0,sourceOffsetMs:1000,sourceDurationMs:11000,lengthMs:10000,gain:0.5};
const dialogue={id:'voice',assetId:'voice',role:'dialogue',startMs:2500,sourceOffsetMs:0,sourceDurationMs:2000,lengthMs:2000};
test('places overlapping audio in chronological order without changing video length',()=>{
 const r=build({...base,audioTracks:[dialogue,music]});
 assert.equal(r.status,'audio_timeline_plan_only');assert.equal(r.durationMs,10000);
 assert.deepEqual(r.placements.map(t=>[t.id,t.startMs,t.endMs,t.gain]),[['music',0,10000,0.5],['voice',2500,4500,1]]);
 assert.equal(r.requiresMediaVerification,true);assert.equal(r.exportAuthorized,false);assert.equal(r.paymentAuthorized,false);
});
test('rejects out of bounds and invalid audio placements',()=>{
 for(const audioTracks of [[],[music,music],[{...music,startMs:1}],[{...music,sourceDurationMs:10000}],[{...music,gain:2}],[{...music,lengthMs:0}],[{...music,role:'unknown'}],[{...music,startMs:0.5}]]){
  const r=build({...base,audioTracks});assert.equal(r.status,'blocked');assert.equal(r.exportAuthorized,false);
 }
});
test('requires complete video references',()=>assert.equal(build({...base,results:[],audioTracks:[music]}).status,'blocked'));
