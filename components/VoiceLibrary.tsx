"use client";
import {speak} from '../lib/cloud/device-media';
import {useEffect,useRef,useState} from 'react';
import {lockVoice,localVoices,requireAvailableVoice,validateProfile} from '../lib/voice-library.mjs';
import {planDialogueTiming} from '../lib/voice-timing.mjs';

type Asset={id:string,media_type:string,created_at:string,storage_path:string};
type Props={upload:(file:File)=>Promise<Asset>,bible:any,storyboard:any,assets:Asset[],save:(next:any)=>Promise<void>,url:(a:Asset)=>Promise<string>};
const prompts={
  Excited:'Our very first show is tonight!',
  Nervous:'What if I forget the steps?',
  Calm:'One little breath. I’m right here.'
};

function Player({asset,url,heard}:{asset?:Asset,url:Props['url'],heard?:()=>void}){
 const [src,setSrc]=useState(''),[error,setError]=useState(false);
 if(!asset)return <p>Recording unavailable. Voice paused.</p>;
 return <div>
  <button type="button" className="smallAction" onClick={async()=>{
   try{setError(false);setSrc(await url(asset))}catch{setError(true)}
  }}>{src?'Refresh playback link':'Preview voice'}</button>
  {src&&<audio aria-label="Reference recording" controls autoPlay src={src} onEnded={heard} onError={()=>setError(true)}/>}
  {error&&<p role="alert">Can’t play this recording. Refresh the link or check the file.</p>}
 </div>
}

function CharacterVoice({actor,bible,assets,save,url,storyboard,upload}:Props&{actor:any}){
 const old=actor.voiceProfile;
 const [editing,edit]=useState(!old),[busy,setBusy]=useState(false),[message,say]=useState('');
 const [heard,listen]=useState(''),[approved,approve]=useState(false);
 const [draft,set]=useState<any>({...old,provider:old?.provider??'',voiceId:old?.voiceId??actor.voiceId??'',
  model:old?.model??'',version:old?.version??'',speed:old?.speed??1,pitch:old?.pitch??0,
  stability:old?.stability??0.5,direction:old?.direction??actor.voice??'',pronunciation:old?.pronunciation??'',sampleId:''});
 const [emotion,choose]=useState('Calm'),[take,compare]=useState('');
 const controller=useRef<AbortController|null>(null);
 const [sample,record]=useState<{src:string,blob:Blob}|null>(null);
 const [test,setTest]=useState('');
 useEffect(()=>()=>controller.current?.abort(),[]);
 useEffect(()=>()=>{if(sample)URL.revokeObjectURL(sample.src)},[sample]);
 useEffect(()=>()=>{if(test)URL.revokeObjectURL(test)},[test]);
 const local=draft.provider==='On device';
 async function audition(profile:any,text:string,reference=false){
  const abort=new AbortController();
  controller.current=abort;
  setBusy(true);say('');setTest('');
  try{
   if(!reference)requireAvailableVoice(profile,localVoices);
   else validateProfile({...profile,sampleId:'pending'});
   if(!reference&&!find(profile.sampleId))throw Error('Missing reference. Playback paused.');
   const blob=await speak(text,profile.voiceId,abort.signal,say,profile.speed);
   if(reference){listen('');approve(false);record({src:URL.createObjectURL(blob),blob})}
   else setTest(URL.createObjectURL(blob));
   say('');
  }catch(e){say(e instanceof Error?e.message:'Local voice unavailable.')}
  finally{setBusy(false)}
 }
 const audio=assets.filter(a=>a.media_type.startsWith('audio/'));
 const find=(id:string)=>audio.find(a=>a.id===id);
 function change(key:string,value:unknown){
  set({...draft,[key]:value});approve(false);say('');
  if(key==='sampleId'||key==='speed'){listen('');record(null)}
 }
 function recordings(label:string,id:string,select:(id:string)=>void){
  return <label>{label}<select value={id} onChange={e=>select(e.target.value)}>
   <option value="">Choose private audio</option>
   {audio.map(a=><option key={a.id} value={a.id}>{new Date(a.created_at).toLocaleString()} · {a.id.slice(0,6)}</option>)}
  </select></label>
 }
 async function commit(){
  setBusy(true);say('');
  try{
   if(!approved||heard!==(local?sample?.src:draft.sampleId))throw Error('Listen to the full sample and approve the profile first.');
   let profile=draft,media=assets;
   if(local&&sample){
    validateProfile({...draft,sampleId:'pending'});
    const asset=await upload(new File([sample.blob],'voice.wav',{type:'audio/wav'}));
    profile={...draft,sampleId:asset.id};media=[asset,...assets];
   }
   await save(lockVoice(bible,actor.id,profile,media,Boolean(old)));
  }catch(e){say(e instanceof Error?e.message:'Save failed. Reload and try again.')}
  finally{setBusy(false)}
 }
 function episodeLines(){
  try{return planDialogueTiming({storyboard:storyboard??{scenes:[]},bible}).cues.filter((c:any)=>c.characterId===actor.id)}
  catch{return null}
 }
 const lines=episodeLines();
 return <article>
  <h3>{actor.name} · {old?.locked?'Locked v'+old.revision:'Needs a voice'}</h3>
  <p>{actor.voice}</p>
  {old&&<>
   <p>{old.provider} · {old.model} ({old.version}) · {old.voiceId}</p>
   <p>Speed {old.speed}× · Pitch {old.pitch} st · Stability {old.stability}</p>
   <p>{old.direction} {old.pronunciation}</p>
   <Player asset={find(old.sampleId)} url={url}/>
   <button className="smallAction" onClick={()=>edit(!editing)}>{editing?'Cancel replacement':'Replace voice'}</button>
   {actor.voiceHistory?.length>0&&<details><summary>Previous recordings</summary>
    {actor.voiceHistory.map((p:any)=><section key={p.revision}>v{p.revision} · {p.provider} · {p.voiceId}
     <Player asset={find(p.sampleId)} url={url}/></section>)}</details>}
  </>}
  {editing&&<fieldset disabled={busy}>
   <legend>{old?'Replacement for every episode':'Set up a series voice'}</legend>
   <p>Try a free storybook voice. Character names are suggestions. Preview on this device before locking.</p>
   <label>Voice source<select value={local?draft.voiceId:''} onChange={e=>{
    const preset=localVoices.find(v=>v.voiceId===e.target.value);
    set({...draft,...(preset??{provider:'',voiceId:'',model:'',version:''}),sampleId:'',speed:1,pitch:preset?.pitch??0,stability:0.5});
    record(null);listen('');approve(false);say('');
   }}>
    <option value="">External voice · use uploaded audio</option>
    {localVoices.map(v=><option key={v.voiceId} value={v.voiceId}>{v.pitch?'Free storybook':'Local'} · {v.label}</option>)}
   </select></label>
   {local?<p>Kokoro 1.0 · First use downloads model files. Speed is adjustable. Pitch and stability are fixed. Locking saves the sample privately.</p>:<p>Upload a recording in Media first. Use public identifiers only. Never enter API keys.</p>}
   <div className="voiceFields">
   {!local&&Object.entries({provider:'Provider',voiceId:'Voice ID',model:'Model',version:'Model version'}).map(([k,label])=>
    <label key={k}>{label}<input maxLength={120} value={draft[k]} onChange={e=>change(k,e.target.value.trimStart())}/></label>)}
   {Object.entries({speed:['Speed ×',0.5,2,0.05],pitch:['Pitch (semitones)',-12,12,1],stability:['Stability',0,1,0.05]}).filter(([k])=>!local||k==="speed").map(([k,[label,min,max,step]])=>
    <label key={k}>{label}<input type="number" min={min} max={max} step={step} value={draft[k]} onChange={e=>change(k,e.target.value===''?'':Number(e.target.value))}/></label>)}
   </div>
   <label>Pronunciation guide<input maxLength={500} value={draft.pronunciation} onChange={e=>change('pronunciation',e.target.value)}/></label>
   <label>Emotional delivery<textarea maxLength={500} value={draft.direction} onChange={e=>change('direction',e.target.value)}/></label>
   {local?<><button className="smallAction" type="button" disabled={!draft.speed||draft.speed<0.5||draft.speed>2} onClick={()=>audition(draft,'One little step. Can you see the moon?',true)}>Preview local voice</button>
    {sample&&<audio key={sample.src} controls autoPlay src={sample.src} onEnded={()=>listen(sample.src)}/>}</>:recordings('Reference recording',draft.sampleId,id=>change('sampleId',id))}
   {draft.sampleId&&<Player key={draft.sampleId} asset={find(draft.sampleId)} url={url} heard={()=>listen(draft.sampleId)}/>}
   <p>Listen to the full sample to enable approval.</p>
   <label><input type="checkbox" disabled={!heard||heard!==(local?sample?.src:draft.sampleId)} checked={approved} onChange={e=>approve(e.target.checked)}/> I approve this {old?'replacement':'voice'} for all episodes in this project.</label>
   <button className="goldAction" disabled={!approved||busy} onClick={commit}>{busy?'Saving…':old?'Save and lock replacement':'Lock voice'}</button>

  </fieldset>}
  {message&&<p role="status">{message}</p>}
  {test&&<div><audio controls autoPlay src={test}/><a href={test} download={actor.name+'.wav'}>Download take</a></div>}
  <details><summary>Test emotions</summary>
   <p>Compare an uploaded take with the reference above. Listen for changes in accent, pitch and pace.</p>
   <label>Practice line<select value={emotion} onChange={e=>{choose(e.target.value);compare('')}}>{Object.keys(prompts).map(k=><option key={k}>{k}</option>)}</select></label>
   <blockquote>{prompts[emotion as keyof typeof prompts]}</blockquote>
   {old?.provider==='On device'&&<button disabled={busy} onClick={()=>audition(old,prompts[emotion as keyof typeof prompts])}>Read practice line locally</button>}
   {recordings('Comparison take',take,compare)}
   {take&&<Player key={take} asset={find(take)} url={url}/>}
  </details>
  {lines?<details><summary>Episode lines ({lines.length})</summary>{lines.map((c:any,i:number)=><p key={i}>Scene {c.sceneIndex+1} · {c.delivery} {c.text} {old?.provider==='On device'&&c.delivery!=='Sing'&&<button disabled={busy} onClick={()=>audition(old,c.text)}>Read in locked voice</button>}</p>)}</details>:<p>Check scene durations and duplicate character names to see episode lines.</p>}
 </article>
}

export function VoiceLibrary(props:Props){
 const cast=props.bible.characters??[];
 const [id,select]=useState('');
 const actor=cast.find((c:any)=>c.id===id)??cast[0];
 return <section className="voiceLibrary">
  <h2>Voice Library</h2>
  <p>{cast.filter((c:any)=>c.voiceProfile?.locked).length} of {cast.length} locked · Shared across episodes in this project</p>
  <p>Audition on this device or compare private recordings. Paid synthesis is off. Delivery and pronunciation notes are for review.</p>
  {actor?<><label>Character<select value={actor.id} onChange={e=>select(e.target.value)}>{cast.map((c:any)=>
   <option key={c.id} value={c.id}>{c.name}{c.voiceProfile?.locked?' · Locked':''}</option>)}</select></label>
   <CharacterVoice key={actor.id+':'+(actor.voiceProfile?.revision??0)} actor={actor} {...props}/></>:<p>Add a character in Media → Visual Bible first.</p>}
 </section>
}
