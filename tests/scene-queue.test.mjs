import test from 'node:test';
import assert from 'node:assert/strict';
import {planShots,nextShot} from '../lib/cloud/scene-queue.mjs';
test('idea expands to four shots with one spoken line',()=>{
 const shots=planShots('episode','A bird takes flight | Fly!');
 assert.equal(shots.length,4);
 assert.deepEqual(shots.map(s=>s.line),['Fly!','','','']);
 assert.ok(shots.every(s=>!s.prompt.includes('|')));
});
test('saved durations split exactly and respect caps',()=>{
 const saved=n=>[{durationSeconds:n,description:'City'}];
 assert.deepEqual(planShots('music','',saved(12)).map(s=>s.seconds),[5,5,2]);
 for(const [kind,max] of [['music',180],['episode',420]]){
  assert.equal(planShots(kind,'',saved(max)).length,max/5);
  assert.throws(()=>planShots(kind,'',saved(max+1)));
 }
});
test('approval gates the next shot and assembly, automatic still requires audio',()=>{
 const shots=planShots('episode','First | Hello\nSecond');
 shots[0].video=new Blob();
 assert.equal(nextShot(shots,false).index,0);
 shots[0].audio=new Blob();
 assert.equal(nextShot(shots,true).action,'review');
 assert.equal(nextShot(shots,false).index,1);
 shots[0].approved=true;
 shots[1].video=new Blob();
 assert.equal(nextShot(shots,true).action,'review');
 assert.equal(nextShot(shots,false).action,'assemble');
 shots[1].approved=true;
 assert.equal(nextShot(shots,true).action,'assemble');
});
test('saved scene dialogue is spoken once across multiple slots',()=>{
 const clips=[0,10].map(sceneOffsetSeconds=>({sceneOffsetSeconds,description:'Bird | Fly!',durationSeconds:10}));
 assert.deepEqual(planShots('episode','',clips).map(s=>s.line),['Fly!','','','']);
});
