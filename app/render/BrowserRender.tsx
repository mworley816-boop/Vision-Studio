'use client';
import {useState,useRef} from 'react';
export default function BrowserRender(){
 const [files,setFiles]=useState<File[]>([]);
 const [plan,setPlan]=useState<{name:string;seconds:number}[]|null>(null);
 const [music,setMusic]=useState<File|null>(null);
 const [format,setFormat]=useState<'webm'|'mp4'>('webm');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const cancel=useRef(false);
 async function render(){
  setBusy(true);setMessage('Preparing local video');cancel.current=false;
  const urls:string[]=[];const video=document.createElement('video');video.muted=true;video.playsInline=true;
  let audioContext:AudioContext|undefined;let audio:HTMLAudioElement|undefined;
  let stream:MediaStream|undefined;let recorder:MediaRecorder|undefined;
  try{
   const candidates=format==='mp4'?(music?['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2']:['video/mp4;codecs=avc1.42001f','video/mp4;codecs=avc1']):[music?'video/webm;codecs=vp8,opus':'video/webm;codecs=vp8'];
   const mime=typeof MediaRecorder==='undefined'?undefined:candidates.find(value=>MediaRecorder.isTypeSupported(value));
   if(!mime)throw Error(format==='mp4'?'H.264 MP4 recording is unavailable in this browser. Choose WebM or use the local MP4 renderer.':'This browser does not support WebM recording.');
   if(music){audioContext=new AudioContext();await audioContext.resume();}
   const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
   const ordered=plan?plan.map(entry=>{const matches=files.filter(file=>file.name===entry.name);if(matches.length!==1)throw Error('Select exactly one file named '+entry.name);return matches[0]}):files;
   const clips=ordered.map(f=>{const url=URL.createObjectURL(f);urls.push(url);return url});
   async function load(url:string){await new Promise<void>((ok,fail)=>{const timer=setTimeout(()=>fail(Error('Media load timed out')),15000);video.onloadeddata=()=>{clearTimeout(timer);ok()};video.onerror=()=>{clearTimeout(timer);fail(Error('Cannot decode clip'))};video.src=url;video.load()})}
   let total=0;
   const durations:number[]=[];
   for(const [i,url] of clips.entries()){await load(url);if(!Number.isFinite(video.duration)||video.duration<=0)throw Error('Invalid clip duration');const duration=plan?.[i].seconds??video.duration;if(video.duration+0.001<duration)throw Error('Clip shorter than planned: '+ordered[i].name);durations.push(duration);total+=duration;if(total>420)throw Error('Maximum total duration is seven minutes');}
   stream=canvas.captureStream(0);
   const captureTrack=stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
   if(typeof captureTrack.requestFrame!=='function')throw Error('Manual canvas frame capture is unavailable');
   if(music&&audioContext){
    audio=document.createElement('audio');const url=URL.createObjectURL(music);urls.push(url);
    const track=audio;
    await new Promise<void>((ok,fail)=>{const timer=setTimeout(()=>fail(Error('Soundtrack load timed out')),15000);track.onloadeddata=()=>{clearTimeout(timer);ok()};track.onerror=()=>{clearTimeout(timer);fail(Error('Cannot decode soundtrack'))};track.src=url;track.load()});
    if(!Number.isFinite(track.duration)||track.duration<total)throw Error('Soundtrack must cover the full video duration');
    const destination=audioContext.createMediaStreamDestination();const gain=audioContext.createGain();gain.gain.value=0.8;
    audioContext.createMediaElementSource(track).connect(gain).connect(destination);
    destination.stream.getAudioTracks().forEach(t=>stream!.addTrack(t));
   }
   recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2500000});
   const chunks:Blob[]=[];const rec=recorder;
   const finished=new Promise<Blob>((ok,fail)=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=()=>ok(new Blob(chunks,{type:format==='mp4'?'video/mp4':'video/webm'}));rec.onerror=()=>fail(Error('Recording failed'))});
   // Attach rejection handler immediately while playback is in progress.
   void finished.catch(()=>{});
   for(let i=0;i<clips.length;i++){
    if(cancel.current)throw Error('Cancelled');
    await load(clips[i]);setMessage('Rendering clip '+(i+1)+' of '+clips.length);
    const draw=()=>{ctx.fillStyle='black';ctx.fillRect(0,0,1280,720);const scale=Math.min(1280/video.videoWidth,720/video.videoHeight);const w=video.videoWidth*scale,h=video.videoHeight*scale;ctx.drawImage(video,(1280-w)/2,(720-h)/2,w,h);captureTrack.requestFrame()};
    draw();await video.play();if(rec.state==='inactive')rec.start(1000);else rec.resume();if(audio)await audio.play();
    await new Promise<void>((ok,fail)=>{let frame=0;let lastDraw=-Infinity;const start=performance.now();const tick=()=>{if(cancel.current||rec.state==='inactive'||performance.now()-start>(video.duration+30)*1000){cancelAnimationFrame(frame);fail(Error('Rendering interrupted'));return}if(video.ended||video.currentTime>=durations[i]){video.pause();ok();return}const now=performance.now();if(now-lastDraw>=30){draw();lastDraw=now}frame=requestAnimationFrame(tick)};tick()});
    audio?.pause();rec.pause();
   }
   rec.stop();const blob=await finished;if(!blob.size)throw Error('Empty recording');
   const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='vision-local-preview.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setMessage(format.toUpperCase()+(music?' preview with soundtrack downloaded.':' silent preview downloaded.'));
  }catch(e){setMessage(e instanceof Error?e.message:'Rendering failed')}
  finally{audio?.pause();if(audio){audio.removeAttribute('src');audio.load()}if(audioContext)void audioContext.close().catch(()=>{});video.pause();if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(t=>t.stop());video.removeAttribute('src');video.load();urls.forEach(u=>URL.revokeObjectURL(u));setBusy(false)}
 }
 return <section className="monitorCard"><h2>Render a local video preview</h2><p>Experimental WebM or native MP4 export with optional soundtrack. MP4 requires browser H.264 support (and AAC for soundtracks). Source clip audio is discarded. Select clips in order, or import a local production manifest to use its ordering and planned durations. Keep this tab visible during rendering. No upload or AI provider calls.</p><label>Import local production manifest<input aria-label="Preview production manifest" type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];setPlan(null);if(!file)return;try{
 if(file.size>1000000)throw Error('Manifest too large');
 const data=JSON.parse(await file.text());
 if(!Array.isArray(data.scenes)||!Array.isArray(data.results)||!data.assets||data.scenes.length<1||data.scenes.length>100||data.results.length!==data.scenes.length)throw Error('Expected a local manifest with one completed clip per scene');
 const ids=new Set<string>();let total=0;
 const entries=data.scenes.map((scene:{id:string;duration:number},i:number)=>{
 const result=data.results.find((v:{clipIndex:number})=>v.clipIndex===i);
 if(typeof scene.id!=='string'||!scene.id||ids.has(scene.id)||!Number.isInteger(scene.duration)||scene.duration<1||scene.duration>15||!result||result.status!=='completed'||result.sceneId!==scene.id||result.sceneOffsetSeconds!==0||result.durationSeconds!==scene.duration||typeof result.assetId!=='string'||!Object.hasOwn(data.assets,result.assetId))throw Error('Invalid scene or completed clip reference');
 ids.add(scene.id);const name=data.assets[result.assetId];if(typeof name!=='string'||!name||name.includes('/')||name.includes(String.fromCharCode(92)))throw Error('Use local filenames only');
 total+=scene.duration;return {name,seconds:scene.duration};
 });
 if(total>420)throw Error('Maximum total duration is seven minutes');
 if(data.audioTracks?.length)throw Error('Import a video-only manifest; select the soundtrack separately');
 setPlan(entries);setMessage('Manifest loaded. Select matching local video files.');
 }catch(err){setMessage(err instanceof Error?err.message:'Invalid manifest')}}}/></label>{plan&&<div><p>Manifest timeline: {plan.length} clips · {plan.reduce((n,c)=>n+c.seconds,0)} seconds</p><ol>{plan.map((c,i)=><li key={i}>{c.name} — {c.seconds}s</li>)}</ol><button disabled={busy} onClick={()=>setPlan(null)}>Clear manifest</button></div>}<input aria-label="Preview video clips" type="file" accept="video/*" multiple disabled={busy} onChange={e=>setFiles(Array.from(e.target.files??[]))}/><label>Optional preview soundtrack<input aria-label="Preview soundtrack" type="file" accept="audio/*" disabled={busy} onChange={e=>setMusic(e.target.files?.[0]??null)}/></label><label>Export format<select aria-label="Preview export format" disabled={busy} value={format} onChange={e=>setFormat(e.target.value==='mp4'?'mp4':'webm')}><option value="webm">WebM (VP8)</option><option value="mp4">MP4 (H.264)</option></select></label><ol>{files.map((f,i)=><li key={i}>{f.name}</li>)}</ol><button disabled={busy||!files.length||files.length>100} onClick={render}>{music?'Render and download with soundtrack':'Render and download silent preview'}</button>{busy&&<button onClick={()=>{cancel.current=true}}>Cancel</button>}<p role="status">{message}</p></section>
}
