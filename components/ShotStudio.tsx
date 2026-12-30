'use client';
import {ShotExchange} from './ShotExchange';
import {storybookVoices} from '../lib/storybook-voices.mjs';
import {useEffect,useRef,useState} from 'react';
import type {ProductionSession} from '../lib/cloud/production-session.mjs';
import {storyClips} from '../lib/cloud/series-opening.mjs';
import {browserClient} from '../lib/cloud/browser';
import {requireStudioOwner} from '../lib/cloud/owner-access.mjs';
import {productionShots} from '../lib/cloud/movie-scenes.mjs';
import {movieDraft} from "../lib/cloud/movie-draft";
import {castDialogue,planShots,nextShot,type Shot} from '../lib/cloud/scene-queue.mjs';
import {assembleShots,decodeTrack} from '../lib/cloud/assemble-shots';
import {generateStill,generateWan} from '../lib/cloud/local-wan.mjs';
import {speak,motionClip} from '../lib/cloud/device-media';

function Player({file,name}:{file:Blob;name:string}){
 const [src,setSrc]=useState('');
 useEffect(()=>{
  const url=URL.createObjectURL(file);
  setSrc(url);
  return ()=>URL.revokeObjectURL(url);
 },[file]);
 if(!src)return null;
 const audio=file.type.startsWith('audio');
 return <div>{audio?<audio src={src} controls/>:<video src={src} controls playsInline/>}
  <a href={src} download={name+(audio?'.wav':file.type.includes('mp4')?'.mp4':'.webm')}>Download {name}</a></div>
}

export function ShotStudio({session,loadImage}:{session?:ProductionSession;loadImage?:(id:string)=>Promise<Blob>}){
 const [idea,setIdea]=useState(''),[kind,setKind]=useState(session?.kind??'episode');
 const [review,setReview]=useState(session?.mode!=='auto');
 const [shots,setShots]=useState<Shot[]>([]),[index,setIndex]=useState(0);
 const [music,setMusic]=useState<File>(),[image,setImage]=useState<File>();
 const [photos,setPhotos]=useState<Record<number,File>>({});
 const [engine,setEngine]=useState('wan');
 const [checking,setChecking]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [output,setOutput]=useState<Blob>();
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 const [identity,setIdentity]=useState('');
 const [ready,setReady]=useState(false),[storage,setStorage]=useState('');
 const key=session?JSON.stringify([session.projectId,session.productionId,session.projectRevision,session.productionRevision,session.maximumClipSeconds]):'standalone';
 const warning='Browser storage unavailable. Download your files before leaving.';
 useEffect(()=>{
  let active=true;
  movieDraft(key).then(d=>{
   if(!active||!d)return;
   setShots(d.shots);setKind(d.kind);setReview(d.review);setEngine(d.engine);
   setIdentity(d.identity);setImage(d.image);setPhotos(d.photos);setMusic(d.music);setOutput(d.output);
   setIndex(nextShot(d.shots,d.review).index);
   setMessage('Restored on this device. Nothing runs until you press a button.');
  }).catch(()=>{if(active)setStorage(warning)}).finally(()=>{if(active)setReady(true)});
  return ()=>{active=false};
 },[key]);
 useEffect(()=>{
  if(!ready||!shots.length)return;
  let active=true;
  setStorage('Saving…');
  movieDraft(key,{shots,kind,review,engine,identity,image,photos,music,output})
   .then(()=>{if(active)setStorage('Saved in this browser.')})
   .catch(()=>{if(active)setStorage(warning)});
  return ()=>{active=false};
 },[key,ready,shots,kind,review,engine,identity,image,photos,music,output]);
 const shot=shots[index];
 function plan(){
  try{
   const planned=session?.movieScenes
    ?productionShots(storyClips(session),session.movieScenes,(clip:ProductionSession['clips'][number])=>planShots(kind,'',[clip]))
    :planShots(kind,idea,session?.clips);
   setShots(castDialogue(planned,storybookVoices));
   setIndex(0);setMessage('');
  }catch(e){setMessage((e as Error).message)}
 }
 function edit(patch:Partial<Shot>){
  setShots(shots.map((s,i)=>i===index?{...s,...patch,approved:false}:s));
  setOutput(undefined);setMessage('');
 }
 async function run(approve=false,redo=false){
  if(pending.current)return;
  const controller=new AbortController(),signal=controller.signal;
  pending.current=controller;setBusy(true);setOutput(undefined);
  let ctx:AudioContext|undefined;
  let queue=shots.slice();
  function save(i:number,patch:Partial<Shot>){
   signal.throwIfAborted();
   queue=queue.slice();
   queue[i]={...queue[i],...patch};
   setShots(queue);
  }
  try{
   if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw Error('Use Chrome or Safari with video recording support.');
   if(kind==='music'&&!music)throw Error('Choose your soundtrack first.');
   ctx=new AudioContext();
   await ctx.resume();
   if(approve)save(index,{approved:true});
   let replace=redo;
   const track=music?await decodeTrack(ctx,music):null;
   while(true){
    signal.throwIfAborted();
    const step=replace?{action:"generate",index}:nextShot(queue,review);
    const i=step.index,s=queue[i];
    if(step.action==='assemble'){
     let opening:Blob|undefined;
     if(session?.opening){
      setMessage('Loading private series opening…');
      const client=browserClient(),owner=await requireStudioOwner(client);
      const {data}=await client.from('studio_assets').select('storage_path').eq('owner_id',owner)
       .eq('project_id',session.projectId).eq('id',session.opening.assetId).eq('media_type','video/mp4').single();
      const path=data?.storage_path;
      if(!path?.startsWith(owner+'/'+session.projectId+'/')||path.split('/').length!==3||!path.endsWith('.mp4'))
       throw Error('Series opening unavailable. Check project media.');
      const result=await client.storage.from('vision-private').download(path);
      if(!result.data)throw Error('Cannot download the series opening.');
      opening=result.data;
     }
     setOutput(await assembleShots(ctx,queue,track,signal,setMessage,opening));
     setMessage('Ready. Download your movie.');
     return;
    }
    setIndex(i);
    if(step.action==='review'){setMessage('Review the footage and any dialogue below.');return}
    const progress=(text:string)=>setMessage('Shot '+(i+1)+' of '+queue.length+' · '+text);
    progress('Preparing…');
    if(!s.prompt.trim())throw Error('Add a prompt for this shot.');
    const cues=s.cues?.slice()??[];
    for(const [j,cue] of cues.entries()){
     if(cue.audio)continue;
     const audio=await speak(cue.text,cue.voice,signal,progress,cue.speed);
     if((await decodeTrack(ctx,audio)).duration>cue.seconds)
      throw Error('Shorten the line by '+cue.speaker+' to fit '+cue.seconds+' seconds in the storyboard.');
     cues[j]={...cue,audio};
     save(i,{cues:cues.slice(),approved:false});
    }
    if(s.line.trim()&&!s.audio){
     const audio=await speak(s.line,s.voice,signal,progress);
     if((await decodeTrack(ctx,audio)).duration>s.seconds)throw Error('Shorten the dialogue to fit '+s.seconds+' seconds.');
     save(i,{audio,approved:false});
    }
    signal.throwIfAborted();
    if(!s.video||replace){
     if(engine==='image'&&!image)throw Error('Choose a starting image.');
     let still=s.still;
     if(engine==='references'&&!still){
      if(!s.referenceAssetId||!loadImage)throw Error('Save an image reference for each scene first.');
      still=queue.find(other=>other.referenceAssetId===s.referenceAssetId&&other.still)?.still
       ??await loadImage(s.referenceAssetId);
      save(i,{still});
     }
     if(engine==='still'&&(!still||replace)){
      still=await generateStill(s.prompt,[s.look,identity].filter(Boolean).join(". ").slice(0,500),signal,progress);
      save(i,{still,video:undefined,approved:false});
     }
     const video=engine==='still'||engine==='references'?await motionClip(still!,'',s.voice,s.seconds,signal,progress):
      engine==='image'?await motionClip(photos[i]??image!,'',s.voice,s.seconds,signal,progress):
      await generateWan(s.prompt,s.seconds,signal,progress);
     save(i,{video,approved:false});
     replace=false;
    }
   }
  }catch(e){
   setMessage(signal.aborted?'Stopped. Check ComfyUI for queued work.':
    e instanceof TypeError&&engine==='wan'?'Check local Wan setup and browser network permission.':
    e instanceof Error?e.message:'Could not finish this shot.');
  }finally{
   pending.current=null;setBusy(false);void ctx?.close();
  }
 }
 const step=shots.length?nextShot(shots,review):null;
 const canApprove=step?.action==='review'&&step.index===index;
 return <section className="deviceStudio">
  <div className="deviceHeading"><h2>Make a movie</h2><span>$0 provider fee</span></div>
  {session?.opening&&<p>Series opening included before the story · {session.opening.skipScene?'Replaces scene 1':'All story scenes retained'}. Soundtrack starts after the opening.</p>}
  <fieldset disabled={busy||checking||!ready}>
   {!shots.length?<><label>Project<select disabled={!!session} value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>
    <option value="episode">Episode · up to 7 min</option><option value="music">Music video · up to 3 min</option>
   </select></label>
   {session?<p>{session.title} · {session.totalSeconds}s · Using saved scene descriptions</p>:
    <label>One idea or one shot per line<textarea rows={4} value={idea} onChange={e=>setIdea(e.target.value)}
     placeholder="A pilot opens the hatch | We made it!"/>
     <small>One idea creates four shots. Add | before spoken words. Use | Pip: Hello! to cast a storybook voice automatically.</small></label>}
   <label>Video source<select value={engine} onChange={e=>setEngine(e.target.value)}>
    {session?.movieScenes&&loadImage&&session.clips.every(c=>c.referenceAssetId)&&<option value="references">Animate saved scene references</option>}
    <option value="still">AI illustrations + motion · Local SDXL</option>
    <option value="wan">New footage · Local Wan GPU</option>
    <option value="image">Camera motion · One photo</option>
   </select></label>
   {engine==='references'?<p>Each scene uses its saved reference image. Copies stay in this browser.</p>:engine==='still'?<label>Recurring characters and art style
    <textarea value={identity} maxLength={500} onChange={e=>setIdentity(e.target.value)} placeholder="Pip, a brown rabbit in a green scarf, watercolor"/>
    <small>Repeated with a fixed seed in every shot. Check likeness before approval. Requires sd_xl_base_1.0.safetensors in local ComfyUI checkpoints and the browser depth model.</small>
   </label>:engine==='wan'?<p>Runs on this computer. See Text to video below for ComfyUI setup.</p>:
    <label>Starting image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setImage(e.target.files?.[0])}/>
    <small>Change individual photos after planning. Prompts are planning notes only.</small></label>}
   <label>Workflow<select disabled={!!session} value={review?'approval':'auto'} onChange={e=>setReview(e.target.value==='approval')}>
    <option value="approval">Approve each shot</option><option value="auto">Automatic</option>
   </select></label>
   <button type="button" className="goldAction" disabled={(!session&&!idea.trim())||(engine==='image'&&!image)} onClick={plan}>Plan shots</button>
   </>:<>
   <label>Soundtrack {kind==='music'?'':'(optional)'}<input type="file" accept="audio/*" onChange={e=>{setMusic(e.target.files?.[0]);setOutput(undefined)}}/>
    <small>Loops or trims to fit. Volume lowers for projects with speech.</small></label>
   <label>{review?'Approval':'Automatic'} · {shots.reduce((n,s)=>n+s.seconds,0)}s
    <select value={index} onChange={e=>setIndex(Number(e.target.value))}>
     {shots.map((s,i)=><option key={i} value={i}>{i+1} · {s.approved?'Approved':s.video?'Rendered':'Draft'} · {s.prompt.slice(0,40)}</option>)}
    </select></label>
   <label>Shot {index+1} · {shot.seconds}s<textarea rows={3} maxLength={1000} value={shot.prompt}
    onChange={e=>edit({prompt:e.target.value,still:undefined,video:undefined})}/></label>
   {engine==='image'&&<label>Photo · {photos[index]?.name??image?.name}
    <input key={index} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
     const photo=e.target.files?.[0];
     if(photo){setPhotos({...photos,[index]:photo});edit({video:undefined})}
    }}/></label>}
   {shot.look&&<p>Visual Bible · {shot.look}</p>}
   {loadImage&&shot.referenceAssetId&&<ShotExchange onBusy={setChecking} key={index+shot.prompt} shot={shot} loadImage={loadImage} onImport={video=>edit({video})}/>}
   {shot.cues?.map((cue,i)=><div key={i}>
    <p>+{cue.offset}s · {cue.speaker} ({cue.voice}) · {cue.text}</p>
    {cue.audio&&<Player file={cue.audio} name={'line-'+(index+1)+'-'+(i+1)}/>}
   </div>)}
   {!shot.cues?.length&&<label>Dialogue (optional)<input maxLength={400} value={shot.line} onChange={e=>edit({line:e.target.value,audio:undefined})}/></label>}
   {shot.line.trim()&&<label>Voice<select value={shot.voice} onChange={e=>edit({voice:e.target.value,audio:undefined})}>
    <option value="af_heart">Heart</option><option value="am_michael">Michael</option>
    <option value="bf_emma">Emma</option><option value="bm_george">George</option>{storybookVoices.map(v=><option key={v.voiceId} value={v.voiceId}>Free · {v.label}</option>)}
   </select></label>}
   {shot.video&&<Player file={shot.video} name={'shot-'+(index+1)}/>}
   {shot.audio&&<Player file={shot.audio} name={'voice-'+(index+1)}/>}
   <button type="button" className="goldAction" onClick={()=>void run(canApprove)}>
    {step?.action==='assemble'?'Assemble movie':canApprove?'Approve and continue':step?.action==='review'?'Go to pending review':review?'Generate next shot':'Produce automatically'}
   </button>
   {shot.video&&<button type="button" className="smallAction" onClick={()=>void run(false,true)}>Regenerate shot {index+1}</button>}
   <button type="button" className="smallAction" onClick={()=>{
    if(shots.some(s=>s.video)&&!confirm('Discard these local clips and edits?'))return;
    setStorage('');
    void movieDraft(key,null).catch(()=>setStorage('Could not delete the saved draft.'));
    setIdentity('');setShots([]);setOutput(undefined);setMessage('');setMusic(undefined);setImage(undefined);setPhotos({});
   }}>Start over</button>
   </>}
  </fieldset>
  {busy&&<button type="button" className="smallAction" onClick={()=>pending.current?.abort()}>Stop</button>}
  <p role="status">{message}</p>
  {output&&<Player file={output} name="vision-movie"/>}
  <p>{storage}</p>
  <small>Keep this page open during rendering. This browser keeps a draft including media until Start over or browser data removal. Use a private device. Stopping leaves queued ComfyUI jobs running.</small>
 </section>
}
