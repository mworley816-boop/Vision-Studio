import {spawnSync} from 'node:child_process';
import {realpathSync,statSync,readFileSync,existsSync} from 'node:fs';
import {resolve,relative,isAbsolute,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildAudioTimelinePlan} from '../lib/cloud/audio-timeline-plan.mjs';
import {buildVideoAssemblyPlan} from '../lib/cloud/video-assembly-plan.mjs';

export function renderLocalVideo(input,{root,output}){
 const base=realpathSync(root);
 const inside=p=>{const rel=relative(base,p);return rel!==''&&!rel.startsWith('..')&&!isAbsolute(rel)};
 const asset=id=>{
  if(!Object.hasOwn(input.assets??{},id)||typeof input.assets[id]!=='string')throw Error('Missing local asset: '+id);
  const p=realpathSync(resolve(base,input.assets[id]));
  if(!inside(p)||!statSync(p).isFile())throw Error('Asset must be a local file inside root');
  return p;
 };
 const out=resolve(base,output);
 if(!inside(out)||!inside(realpathSync(dirname(out)))&&realpathSync(dirname(out))!==base||!out.endsWith('.mp4')||existsSync(out))throw Error('Choose a new MP4 output inside root');
 if(input.audioTracks!==undefined&&!Array.isArray(input.audioTracks))throw Error('Invalid audio tracks');
 const audio=input.audioTracks?.length?buildAudioTimelinePlan(input):null;
 const video=audio?audio.video:buildVideoAssemblyPlan(input);
 if(!video||video.status!=='assembly_plan_only'||audio&&audio.status!=='audio_timeline_plan_only')throw Error('Invalid production plan');
 const args=['-nostdin','-v','error','-n'];
 const filters=[];
 const probe=(p,kind,minimum)=>{
  const result=spawnSync('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-select_streams',kind,'-show_entries','stream=duration','-of','json',p],{encoding:'utf8',timeout:30000});
  if(result.status!==0)throw Error('Media probe failed');
  const duration=Number(JSON.parse(result.stdout).streams?.[0]?.duration);
  if(!Number.isFinite(duration)||duration+0.001<minimum)throw Error('Media duration is shorter than planned or unavailable');
 };
 for(const s of video.segments){
  const p=asset(s.assetId);probe(p,'v:0',s.expectedDurationSeconds);
  args.push('-protocol_whitelist','file,pipe','-i',p);
  filters.push('['+s.index+':v]trim=duration='+s.expectedDurationSeconds+',setpts=PTS-STARTPTS,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v'+s.index+']');
 }
 filters.push(video.segments.map(s=>'[v'+s.index+']').join('')+'concat=n='+video.segments.length+':v=1:a=0[vout]');
 const tracks=audio?.placements??[];
 for(const [i,t] of tracks.entries()){
  const p=asset(t.assetId);probe(p,'a:0',(t.sourceOffsetMs+t.lengthMs)/1000);
  args.push('-protocol_whitelist','file,pipe','-i',p);
  filters.push('['+(video.segments.length+i)+':a]atrim=start='+t.sourceOffsetMs/1000+':duration='+t.lengthMs/1000+',asetpts=PTS-STARTPTS,aresample=48000,volume='+t.gain+',adelay='+t.startMs+':all=1[a'+i+']');
 }
 if(tracks.length)filters.push(tracks.map((_,i)=>'[a'+i+']').join('')+'amix=inputs='+tracks.length+':normalize=0,alimiter=limit=0.95,apad,atrim=duration='+video.totalDurationSeconds+'[aout]');
 args.push('-filter_complex_threads','1','-filter_complex',filters.join(';'),'-map','[vout]');
 if(tracks.length)args.push('-map','[aout]','-c:a','aac');
 args.push('-c:v','libx264','-preset','fast','-pix_fmt','yuv420p','-t',String(video.totalDurationSeconds),'-movflags','+faststart',out);
 const result=spawnSync('ffmpeg',args,{encoding:'utf8',timeout:1800000});
 if(result.status!==0)throw Error('FFmpeg rendering failed: '+(result.stderr??'').slice(0,1000));
 return {output:out,durationSeconds:video.totalDurationSeconds,providerCalled:false,paymentAuthorized:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [manifest,root,output]=process.argv.slice(2);
 if(!manifest||!root||!output)throw Error('Usage: node scripts/render-local-video.mjs manifest.json media-root output.mp4');
 console.log(JSON.stringify(renderLocalVideo(JSON.parse(readFileSync(manifest,'utf8')),{root,output})));
}
