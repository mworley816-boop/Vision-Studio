'use client';
import {useState,useRef} from 'react';
export default function BrowserRender(){
 const [files,setFiles]=useState<File[]>([]);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const cancel=useRef(false);
 async function render(){
  setBusy(true);setMessage('Preparing local video');cancel.current=false;
  const urls:string[]=[];const video=document.createElement('video');video.muted=true;video.playsInline=true;
  let stream:MediaStream|undefined;let recorder:MediaRecorder|undefined;
  try{
   if(typeof MediaRecorder==='undefined'||!MediaRecorder.isTypeSupported('video/webm;codecs=vp8'))throw Error('This browser does not support WebM recording.');
   const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
   const clips=files.map(f=>{const url=URL.createObjectURL(f);urls.push(url);return url});
   async function load(url:string){await new Promise<void>((ok,fail)=>{const timer=setTimeout(()=>fail(Error('Media load timed out')),15000);video.onloadeddata=()=>{clearTimeout(timer);ok()};video.onerror=()=>{clearTimeout(timer);fail(Error('Cannot decode clip'))};video.src=url;video.load()})}
   let total=0;
   for(const url of clips){await load(url);if(!Number.isFinite(video.duration)||video.duration<=0)throw Error('Invalid clip duration');total+=video.duration;if(total>420)throw Error('Maximum total duration is seven minutes');}
   stream=canvas.captureStream(30);recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:2500000});
   const chunks:Blob[]=[];const rec=recorder;
   const finished=new Promise<Blob>((ok,fail)=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=()=>ok(new Blob(chunks,{type:'video/webm'}));rec.onerror=()=>fail(Error('Recording failed'))});
   // Attach rejection handler immediately while playback is in progress.
   void finished.catch(()=>{});
   for(let i=0;i<clips.length;i++){
    if(cancel.current)throw Error('Cancelled');
    await load(clips[i]);setMessage('Rendering clip '+(i+1)+' of '+clips.length);
    const draw=()=>{ctx.fillStyle='black';ctx.fillRect(0,0,1280,720);const scale=Math.min(1280/video.videoWidth,720/video.videoHeight);const w=video.videoWidth*scale,h=video.videoHeight*scale;ctx.drawImage(video,(1280-w)/2,(720-h)/2,w,h)};
    draw();await video.play();if(rec.state==='inactive')rec.start(1000);else rec.resume();
    await new Promise<void>((ok,fail)=>{let frame=0;const start=performance.now();const tick=()=>{if(cancel.current||rec.state==='inactive'||performance.now()-start>(video.duration+30)*1000){cancelAnimationFrame(frame);fail(Error('Rendering interrupted'));return}if(video.ended){ok();return}draw();frame=requestAnimationFrame(tick)};tick()});
    rec.pause();
   }
   rec.stop();const blob=await finished;if(!blob.size)throw Error('Empty recording');
   const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='vision-local-preview.webm';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setMessage('Silent WebM preview downloaded.');
  }catch(e){setMessage(e instanceof Error?e.message:'Rendering failed')}
  finally{video.pause();if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(t=>t.stop());video.removeAttribute('src');video.load();urls.forEach(u=>URL.revokeObjectURL(u));setBusy(false)}
 }
 return <section className="monitorCard"><h2>Render a local video preview</h2><p>Experimental silent WebM export. Select clips in order; full clip durations are used. Keep this tab visible during rendering. No upload or AI provider calls.</p><input aria-label="Preview video clips" type="file" accept="video/*" multiple disabled={busy} onChange={e=>setFiles(Array.from(e.target.files??[]))}/><ol>{files.map((f,i)=><li key={i}>{f.name}</li>)}</ol><button disabled={busy||!files.length||files.length>100} onClick={render}>Render and download silent preview</button>{busy&&<button onClick={()=>{cancel.current=true}}>Cancel</button>}<p role="status">{message}</p></section>
}
