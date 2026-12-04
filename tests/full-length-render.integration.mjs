import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {renderLocalVideo} from '../scripts/render-local-video.mjs';
const run=(bin,args)=>{const r=spawnSync(bin,args,{encoding:'utf8',timeout:600000});assert.equal(r.status,0,r.stderr);return r.stdout;};
for(const seconds of [180,420])test('renders '+seconds+' second production',{timeout:900000},()=>{
 const root=mkdtempSync(join(tmpdir(),'vision-full-'));
 try{
  run('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=160x90:r=30:d=15','-c:v','libx264','-pix_fmt','yuv420p',join(root,'clip.mp4')]);
  run('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration='+seconds,join(root,'tone.wav')]);
  const scenes=Array.from({length:seconds/15},(_,i)=>({id:'scene-'+i,duration:15}));
  const results=scenes.map((s,clipIndex)=>({clipIndex,sceneId:s.id,sceneOffsetSeconds:0,durationSeconds:15,status:'completed',assetId:'clip'}));
  const result=renderLocalVideo({scenes,results,assets:{clip:'clip.mp4',tone:'tone.wav'},audioTracks:[{id:'music',assetId:'tone',role:'music',startMs:0,sourceOffsetMs:0,sourceDurationMs:seconds*1000,lengthMs:seconds*1000}]},{root,output:'out.mp4'});
  const probe=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',result.output]));
  assert.ok(Math.abs(Number(probe.format.duration)-seconds)<0.1);
  for(const codec of ['h264','aac']){
   const stream=probe.streams.find(s=>s.codec_name===codec);
   assert.ok(stream);assert.ok(Math.abs(Number(stream.duration)-seconds)<0.1);
  }
  assert.equal(result.paymentAuthorized,false);
 }finally{rmSync(root,{recursive:true,force:true});}
});
