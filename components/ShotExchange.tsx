import {useState} from 'react';
import type {Shot} from '../lib/cloud/scene-queue.mjs';
import {previewRunwayShot} from '../lib/cloud/runway-lite-request.mjs';

async function validateClip(file:File,seconds:number){
 if(file.size>100*1024*1024||!['video/mp4','video/webm'].includes(file.type))
  throw Error('Choose an MP4 or WebM up to 100 MB.');
 const video=document.createElement('video');
 const url=URL.createObjectURL(file);
 try{
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Clip loading timed out.')),15000);
   video.onloadeddata=()=>{clearTimeout(timer);resolve()};
   video.onerror=()=>{clearTimeout(timer);reject(Error('Cannot decode this video.'))};
   video.muted=true;video.preload='auto';video.src=url;
  });
  if(!video.videoWidth||!video.videoHeight||!Number.isFinite(video.duration)||Math.abs(video.duration-seconds)>0.1)
   throw Error('Choose a playable '+seconds+' second clip.');
 }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}

export function ShotExchange({shot,loadImage,onImport,onBusy}:{onBusy:(busy:boolean)=>void;shot:Shot;loadImage:(id:string)=>Promise<Blob>;onImport:(file:File)=>void}){
 const [report,setReport]=useState('');
 const [busy,setBusy]=useState(false);
 async function check(file?:File){
  onBusy(true);setBusy(true);setReport('');
  try{
   if(file){
    if(shot.video&&!confirm('Replace this shot and clear its approval?'))return;
    await validateClip(file,shot.seconds);
    onImport(file);setReport('Imported for local assembly. Dialogue is mixed separately.');
    return;
   }
   const image=await loadImage(shot.referenceAssetId!);
   if(image.size>3932160)throw Error('Starting image exceeds 3.75 MiB.');
   const bitmap=await createImageBitmap(image);
   const {width,height}=bitmap;bitmap.close();
   const uri=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(Error('Cannot read image.'));
    reader.readAsDataURL(image);
   });
   const result=previewRunwayShot(shot,uri,width,height);
   setReport(result.model+' · 480p · '+width+' × '+height+' input · '+result.seconds+'s · '+result.prompt);
  }catch(e){setReport(e instanceof Error?e.message:'Could not check this shot.')}
  finally{setBusy(false);onBusy(false)}
 }
 return <details><summary>Runway preview and clip import</summary>
  <p>Local checks only. No submission or charge. Importing replaces this shot’s visuals.</p>
  <button type="button" className="smallAction" disabled={busy} onClick={()=>void check()}>Check starting image and prompt</button>
  <label>Import {shot.seconds}s video<input disabled={busy} type="file" accept="video/mp4,video/webm" onChange={e=>{
   const file=e.target.files?.[0];e.target.value='';if(file)void check(file);
  }}/></label>
  <p role="status">{busy?'Checking…':report}</p>
 </details>
}
