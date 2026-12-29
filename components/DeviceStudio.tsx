'use client';
import {storybookVoices} from '../lib/storybook-voices.mjs';
import {ShotStudio} from './ShotStudio';
import {useEffect,useRef,useState} from 'react';
import type {ProductionSession} from '../lib/cloud/production-session.mjs';
import {checkWan,generateWan} from '../lib/cloud/local-wan.mjs';
import {motionClip,speak} from '../lib/cloud/device-media';

type Props={session?:ProductionSession;loadImage?:(id:string)=>Promise<Blob>};
type Mode='motion'|'voice'|'wan';
export function DeviceStudio({session,loadImage}:Props){
 const [mode,setMode]=useState<Mode>('motion'),[file,setFile]=useState<File|null>(null);
 const [line,setLine]=useState(''),[voice,setVoice]=useState('af_heart'),[seconds,setSeconds]=useState(Math.min(5,session?.clips[0]?.durationSeconds??5));
 const [prompt,setPrompt]=useState(session?.clips[0]?.description??''),[index,setIndex]=useState(0);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const [media,setMedia]=useState<{url:string;type:string}|null>(null);
 const pending=useRef<AbortController|null>(null);
 const clip=session?.clips[index];
 useEffect(()=>()=>pending.current?.abort(),[]);
 useEffect(()=>()=>{if(media)URL.revokeObjectURL(media.url)},[media]);
 function clear(){setMedia(null);setStatus('')}
 async function run(checkOnly=false){
  if(pending.current)return;
  const controller=new AbortController(),signal=controller.signal;
  pending.current=controller;setBusy(true);clear();
  try{
   let blob:Blob;
   if(mode==='voice')blob=await speak(line,voice,signal,setStatus);
   else if(mode==='wan'){
    setStatus('Checking this computer for Wan…');
    if(checkOnly){setStatus(await checkWan(signal));return}
    blob=await generateWan(prompt,seconds,signal,setStatus);
   }else{
    const image=file??(clip?.referenceAssetId&&loadImage?await loadImage(clip.referenceAssetId):null);
    if(!image)throw Error('Choose a starting image.');
    blob=await motionClip(image,line,voice,seconds,signal,setStatus);
   }
   signal.throwIfAborted();
   setMedia({url:URL.createObjectURL(blob),type:blob.type});
   setStatus('Ready. Download your file before leaving this page.');
  }catch(e){
   setStatus(signal.aborted?(mode==='wan'?'Stopped watching. Check ComfyUI for any queued task.':'Stopped.'):
    mode==='wan'&&e instanceof TypeError?'Could not reach local ComfyUI. Check the setup instructions and your browser’s local network permission.':
    e instanceof Error?e.message:'Generation failed.');
  }finally{setBusy(false);pending.current=null}
 }
 const extension=media?.type.startsWith('audio')?'wav':media?.type==='video/mp4'?'mp4':'webm';
 return <><ShotStudio key={JSON.stringify([session?.projectId,session?.productionId,session?.projectRevision,session?.productionRevision,session?.maximumClipSeconds])} session={session} loadImage={loadImage}/><section className="deviceStudio">
  <div className="deviceHeading"><h2>Create on device</h2><span>$0 provider fee</span></div>
  <fieldset disabled={busy}>
   <label>What do you want to make?
    <select value={mode} onChange={e=>{setMode(e.target.value as Mode);setFile(null);clear()}}>
     <option value="motion">Image to narrated video</option>
     <option value="voice">Voice only</option>
     <option value="wan">Text to video · Local Wan</option>
    </select>
   </label>
   {session&&mode!=='voice'&&<label>Saved clip<select value={index} onChange={e=>{
    const n=Number(e.target.value);setIndex(n);setPrompt(session.clips[n].description);setFile(null);setSeconds(Math.min(5,session.clips[n].durationSeconds));clear()
   }}>{session.clips.map(c=><option value={c.clipIndex} key={c.clipIndex}>{c.clipIndex+1} · {c.description.slice(0,65)}</option>)}</select></label>}
   {mode==='motion'&&<>
    <p>AI estimates depth to move the camera through a still image. Add a line for narration.</p>
    <label>{clip?.referenceAssetId?'Using the saved image. Choose a file to replace it for this clip.':'Starting image'}
     <input key={index} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{setFile(e.target.files?.[0]??null);clear()}}/>
    </label>
   </>}
   {mode==='wan'?<>
    <p>Generate new footage on your own GPU with Wan 2.2. This sends the prompt only to ComfyUI on this computer.</p>
    <details><summary>Set up local video</summary>
     <p>Install <a href="https://docs.comfy.org/tutorials/video/wan/wan2_2" target="_blank" rel="noreferrer">ComfyUI and the Wan 2.2 5B models</a>. Use the native nodes with the original filenames on a computer you control. No hosted or metered server is needed.</p>
     <p>From the ComfyUI folder, start it with this command. Keep the server on loopback and allow only this site.</p>
     <code suppressHydrationWarning>python main.py --listen 127.0.0.1 --port 8188 --offline --disable-metadata --enable-cors-header {typeof window!=='undefined'?window.location.origin:'https://vision-studio.m-worley816.workers.dev'}</code>
     <p>Allow local network access in your browser. Closing this tab does not cancel queued jobs.</p>
    </details>
    <button type="button" className="smallAction" onClick={()=>void run(true)}>Check local connection</button>
    {prompt.length>1000&&<p role="alert">Shorten the prompt to 1,000 characters.</p>}
    <label>Video prompt<textarea rows={4} maxLength={1000} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Describe the scene, motion and camera"/></label>
   </>:<>
    <label>{mode==='voice'?'Dialogue':'Narration (optional)'}
     <textarea rows={3} value={line} maxLength={400} onChange={e=>setLine(e.target.value)} placeholder="Type the words to speak in English"/>
    </label>
    {(mode==='voice'||line.trim())&&<label>AI voice<select value={voice} onChange={e=>setVoice(e.target.value)}>
     <option value="af_heart">Heart · US</option><option value="am_michael">Michael · US</option>
     <option value="bf_emma">Emma · UK</option><option value="bm_george">George · UK</option>{storybookVoices.map(v=><option key={v.voiceId} value={v.voiceId}>Free · {v.label}</option>)}
    </select></label>}
   </>}
   {mode!=='voice'&&<label>Length<select value={seconds} onChange={e=>setSeconds(Number(e.target.value))}>
    {[1,2,3,4,5].map(s=><option value={s} key={s}>{s} {s===1?'second':'seconds'}</option>)}
   </select>{mode==='motion'&&line.trim()&&<small>The video extends to fit your narration.</small>}</label>}
   {mode!=='wan'&&<p className="modelNote">First use downloads {mode==='voice'?'Kokoro voice':line.trim()?'Depth Anything and Kokoro':'Depth Anything'} files from Vision Studio ({mode==='voice'?'about 115 MB':line.trim()?'about 145 MB':'about 50 MB'}). Use Wi-Fi. Your text and image stay on this device during inference.</p>}
   <button type="button" className="goldAction" onClick={()=>void run()} disabled={mode==='motion'?!file&&!clip?.referenceAssetId:mode==='voice'?!line.trim():!prompt.trim()||prompt.length>1000}>
    {busy?'Working…':mode==='voice'?'Generate voice':mode==='motion'?'Create motion video':'Generate with local Wan'}
   </button>
  </fieldset>
  {busy&&<button className="smallAction" onClick={()=>pending.current?.abort()}>{mode==='wan'?'Stop watching':'Cancel'}</button>}
  <p role="status">{status}</p>
  {media&&<div className="deviceResult">
   {extension==='wav'?<audio controls src={media.url}/>:<video controls playsInline src={media.url}/>}
   <a className="goldAction" href={media.url} download={'vision-'+mode+'-'+(index+1)+'.'+extension}>Download {extension.toUpperCase()}</a>
   <p>Use your downloaded clips and soundtrack in <a href="/render" target="_blank" rel="noreferrer">Render</a>.</p>
  </div>}
 </section></>
}
