import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {renderLocalVideo} from '../scripts/render-local-video.mjs';
const available=['ffmpeg','ffprobe'].every(bin=>spawnSync(bin,['-version']).status===0);
test('renders two synthetic clips and audio into a playable MP4',{skip:!available,timeout:120000},()=>{
 const root=mkdtempSync(join(tmpdir(),'vision-render-'));
 const run=(bin,args)=>{const r=spawnSync(bin,args,{encoding:'utf8',timeout:60000});assert.equal(r.status,0,r.stderr);return r.stdout;};
 try{
  for(const [id,color] of [['a','red'],['b','blue']])run('ffmpeg',['-v','error','-f','lavfi','-i','color='+color+':s=160x90:r=30:d=1','-c:v','libx264','-pix_fmt','yuv420p',join(root,id+'.mp4')]);
  run('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration=2',join(root,'tone.wav')]);
  const input={scenes:[{id:'a',duration:1},{id:'b',duration:1}],results:['a','b'].map((id,clipIndex)=>({clipIndex,sceneId:id,sceneOffsetSeconds:0,durationSeconds:1,status:'completed',assetId:id})),assets:{a:'a.mp4',b:'b.mp4',tone:'tone.wav'},audioTracks:[{id:'music',assetId:'tone',role:'music',startMs:0,sourceOffsetMs:0,sourceDurationMs:2000,lengthMs:2000}]};
  const result=renderLocalVideo(input,{root,output:'out.mp4'});
  const probe=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',result.output]));
  assert.ok(Math.abs(Number(probe.format.duration)-2)<0.1);
  assert.ok(probe.streams.some(s=>s.codec_name==='h264'&&s.width===1280&&s.height===720));
  assert.ok(probe.streams.some(s=>s.codec_name==='aac'));
  assert.throws(()=>renderLocalVideo(input,{root,output:'out.mp4'}),/new MP4/);
  assert.equal(result.paymentAuthorized,false);
 }finally{rmSync(root,{recursive:true,force:true});}
});
