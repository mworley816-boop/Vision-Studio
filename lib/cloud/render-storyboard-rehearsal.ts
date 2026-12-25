import {assertRehearsalReady,rehearsalClipAt,type RehearsalPlan} from './production-rehearsal.mjs';
type Options={plan:RehearsalPlan;signal:AbortSignal;loadImage?:(assetId:string)=>Promise<Blob>;onProgress?:(seconds:number,index:number)=>void};
function wrap(ctx:CanvasRenderingContext2D,text:string,maxWidth:number,maxLines:number){
 const words=text.trim().split(/\s+/),lines:string[]=[];let next='';
 for(const word of words){const w=word.length>90?word.slice(0,87)+'…':word;const candidate=next?next+' '+w:w;if(ctx.measureText(candidate).width>maxWidth&&next){lines.push(next);next=w;if(lines.length===maxLines)break;}else next=candidate;}
 if(lines.length<maxLines&&next)lines.push(next);
 if(lines.length===maxLines&&words.join(' ').length>lines.join(' ').length)lines[maxLines-1]=lines[maxLines-1].slice(0,100)+'…';
 return lines;
}
/** A silent, deterministic browser animatic; no generator, upload, or paid provider. */
export async function renderStoryboardRehearsal({plan,signal,loadImage,onProgress}:Options):Promise<{blob:Blob;missingImages:number}>{
 assertRehearsalReady(plan);
 if(typeof MediaRecorder==='undefined'||!MediaRecorder.isTypeSupported('video/webm;codecs=vp8'))throw Error('WebM recording is not supported in this browser');
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
 const bitmaps=new Map<string,ImageBitmap>();const ids=[...new Set(plan.clips.flatMap(c=>c.referenceAssetId?[c.referenceAssetId]:[]))];let missingImages=0,bytes=0;
 let stream:MediaStream|undefined,recorder:MediaRecorder|undefined,frame=0;
 const check=()=>{if(signal.aborted)throw Error('Rehearsal cancelled')};
 try{
  for(const id of ids){check();if(!loadImage){missingImages++;continue;}try{const blob=await loadImage(id);check();if(!blob.size||blob.size>10*1024*1024||bytes+blob.size>128*1024*1024)throw Error('Image exceeds rehearsal limit');bytes+=blob.size;const image=await createImageBitmap(blob,{resizeWidth:640,resizeHeight:360,resizeQuality:'medium'});bitmaps.set(id,image)}catch{check();missingImages++}}
  check();
  const draw=(seconds:number)=>{
   const clip=rehearsalClipAt(plan,Math.min(seconds,plan.totalSeconds-0.001));if(!clip)return;
   const local=(seconds-clip.startSeconds)/clip.durationSeconds;
   const grad=ctx.createLinearGradient(0,0,960,540);grad.addColorStop(0,'#21172d');grad.addColorStop(1,'#572a4b');ctx.fillStyle=grad;ctx.fillRect(0,0,960,540);
   const image=clip.referenceAssetId?bitmaps.get(clip.referenceAssetId):undefined;
   if(image){
    const zoom=1+Math.max(0,Math.min(local,1))*0.06,w=960*zoom,h=540*zoom;ctx.drawImage(image,(960-w)/2,(540-h)/2,w,h);
    ctx.fillStyle='rgba(12,9,16,0.64)';ctx.fillRect(0,300,960,240);
   }
   ctx.fillStyle='#f1c988';ctx.font='600 19px Arial';ctx.fillText('VISION STUDIO  /  STORYBOARD REHEARSAL',32,36);
   ctx.fillStyle='#f8edf5';ctx.font='600 26px Arial';ctx.fillText('Clip '+(clip.clipIndex+1)+' of '+plan.clips.length+(image?'':'  ·  Image placeholder'),32,image?340:118);
   ctx.font='400 26px Arial';const lines=wrap(ctx,clip.description,888,image?4:5);lines.forEach((line,i)=>ctx.fillText(line,32,(image?382:167)+i*32));
   ctx.fillStyle='#140d1c';ctx.fillRect(32,510,896,6);ctx.fillStyle='#f1c988';ctx.fillRect(32,510,896*Math.max(0,Math.min(seconds/plan.totalSeconds,1)),6);
  };
  draw(0);
  stream=canvas.captureStream(24);recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:1800000});
  const rec=recorder,chunks:Blob[]=[];
  const finished=new Promise<Blob>((resolve,reject)=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=()=>resolve(new Blob(chunks,{type:'video/webm'}));rec.onerror=()=>reject(Error('Rehearsal recording failed'))});
  void finished.catch(()=>{});
  rec.start(500);
  const start=performance.now();let lastClip=-1,lastSecond=-1;
  await new Promise<void>((resolve,reject)=>{
   const tick=()=>{
    if(signal.aborted||rec.state==='inactive'||document.hidden){reject(Error(signal.aborted?'Rehearsal cancelled':'Rehearsal interrupted; keep the tab visible'));return;}
    const elapsed=(performance.now()-start)/1000;
    if(elapsed>=plan.totalSeconds){draw(plan.totalSeconds-0.001);resolve();return;}
    draw(elapsed);const clip=rehearsalClipAt(plan,elapsed);if(clip&&(clip.clipIndex!==lastClip||Math.floor(elapsed)!==lastSecond)){lastClip=clip.clipIndex;lastSecond=Math.floor(elapsed);onProgress?.(lastSecond,lastClip);}
    frame=requestAnimationFrame(tick);
   };frame=requestAnimationFrame(tick);
  });
  check();rec.stop();const blob=await finished;check();if(!blob.size)throw Error('No video was recorded');
  return {blob,missingImages};
 }finally{cancelAnimationFrame(frame);if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(t=>t.stop());bitmaps.forEach(b=>b.close());}
}
