import type {Shot} from './scene-queue.mjs';

export async function decodeTrack(ctx:AudioContext,file:Blob){
 if(file.size>80*1024*1024)throw Error('Use audio under 80 MB.');
 return ctx.decodeAudioData(await file.arrayBuffer());
}

function prepare(blob:Blob,signal:AbortSignal){
 const video=document.createElement('video');
 video.muted=true;
 video.playsInline=true;
 video.preload='auto';
 const url=URL.createObjectURL(blob);
 const ready=new Promise<void>((resolve,reject)=>{
  video.onloadeddata=()=>resolve();
  video.onerror=()=>reject(Error('Cannot decode this clip. Regenerate it or use H.264 MP4.'));
  video.src=url;
 });
 void ready.catch(()=>{});
 function dispose(){
  video.pause();
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(url);
  signal.removeEventListener('abort',dispose);
 }
 signal.addEventListener('abort',dispose,{once:true});
 return {video,ready,dispose};
}

export async function assembleShots(ctx:AudioContext,shots:Shot[],music:AudioBuffer|null,
 signal:AbortSignal,progress:(s:string)=>void,opening?:Blob){
 const format=['video/webm;codecs=vp8,opus','video/mp4'].find(f=>MediaRecorder.isTypeSupported(f));
 if(!format)throw Error('Use a browser with WebM or MP4 recording.');
 const canvas=document.createElement('canvas');
 canvas.width=832;canvas.height=480;
 const draw=canvas.getContext('2d')!;
 const mix=ctx.createMediaStreamDestination();
 const stream=canvas.captureStream(24);
 stream.addTrack(mix.stream.getAudioTracks()[0]);
 const controller=new AbortController();
 function interrupt(){controller.abort(Error('Export interrupted. Keep this tab visible and retry.'))}
 function visibility(){if(document.hidden)interrupt()}
 const stop=controller.signal;
 signal.addEventListener('abort',interrupt);
 document.addEventListener('visibilitychange',visibility);
 let recorder:MediaRecorder|undefined;
 try{
  signal.throwIfAborted();
  visibility();
  const intro=opening?await decodeTrack(ctx,opening):null;
  if(opening&&intro){
   shots=[{video:opening,seconds:intro.duration,prompt:'Opening',line:'',voice:''},...shots];
  }
  const lines=[];
  const dialogue:{buffer:AudioBuffer;delay:number}[][]=[];
  for(const shot of shots){
   stop.throwIfAborted();
   const cues=[];
   for(const cue of shot.cues??[]){
    if(!cue.audio)throw Error('Generate all dialogue before assembly.');
    cues.push({buffer:await decodeTrack(ctx,cue.audio),delay:cue.offset});
   }
   dialogue.push(cues);
   lines.push(shot.audio?await decodeTrack(ctx,shot.audio):null);
  }
  const record=recorder=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:2400000});
  const parts:Blob[]=[];
  const done=new Promise<Blob>((resolve,reject)=>{
   record.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
   record.onerror=interrupt;
   record.onstop=()=>parts.length?resolve(new Blob(parts,{type:format.split(';')[0]})):reject(Error('Empty recording.'));
  });
  void done.catch(()=>{});
  function play(buffer:AudioBuffer,volume:number,loop=false,delay=0){
   const source=ctx.createBufferSource(),gain=ctx.createGain();
   source.buffer=buffer;source.loop=loop;gain.gain.value=volume;
   source.connect(gain).connect(mix);source.start(ctx.currentTime+delay);
  }
  stop.throwIfAborted();
  let next=prepare(shots[0].video!,stop);
  for(const [i,shot] of shots.entries()){
   stop.throwIfAborted();
   progress('Joining shot '+(i+1)+' of '+shots.length+' · Keep this tab open');
   const current=next;
   const {video}=current;
   await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>finish(Error('Video load timed out.')),15000);
    function cancel(){finish(stop.reason)}
    function finish(error?:unknown){
     clearTimeout(timer);
     stop.removeEventListener('abort',cancel);
     if(error)reject(error);else resolve();
    }
    stop.addEventListener('abort',cancel,{once:true});
    current.ready.then(()=>finish(),finish);
   });
   stop.throwIfAborted();
   if(shots[i+1])next=prepare(shots[i+1].video!,stop);
   video.loop=!(intro&&i===0);
   await video.play();
   stop.throwIfAborted();
   if(!i){
    record.start(1000);
    if(intro)play(intro,1);
   }
   if(music&&i===(intro?1:0))play(music,lines.some(Boolean)||dialogue.some(group=>group.length)?0.2:0.9,true);
   const start=ctx.currentTime;
   for(const cue of dialogue[i])play(cue.buffer,0.8,false,cue.delay);
   if(lines[i])play(lines[i]!,0.8);
   await new Promise<void>((resolve,reject)=>{
    let frame=0;
    function cancel(){cancelAnimationFrame(frame);reject(stop.reason)}
    stop.addEventListener('abort',cancel,{once:true});
    function tick(){
     const t=ctx.currentTime-start;
     if(video.error||ctx.state!=='running'){interrupt();return}
     if(t>=shot.seconds){stop.removeEventListener('abort',cancel);resolve();return}
     draw.fillStyle='black';draw.fillRect(0,0,832,480);
     draw.globalAlpha=Math.min(1,t*5,(shot.seconds-t)*5);
     const scale=Math.min(832/video.videoWidth,480/video.videoHeight);
     const w=video.videoWidth*scale,h=video.videoHeight*scale;
     draw.drawImage(video,(832-w)/2,(480-h)/2,w,h);
     draw.globalAlpha=1;
     frame=requestAnimationFrame(tick);
    }
    tick();
   });
   current.dispose();
  }
  record.stop();
  const result=await done;
  stop.throwIfAborted();
  return result;
 }finally{
  controller.abort();
  document.removeEventListener('visibilitychange',visibility);
  signal.removeEventListener('abort',interrupt);
  if(recorder?.state==='recording')recorder.stop();
  stream.getTracks().forEach(track=>track.stop());
 }
}
