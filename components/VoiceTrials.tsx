'use client';
import {useState} from 'react';
import {designs} from '../lib/cloud/voice-design.mjs';
function Trial({role}:{role:string}){
 const [message,set]=useState('');
 const [clips,show]=useState<{audio:string,id:string,selected?:boolean}[]>([]);
 const [busy,lock]=useState(false);
 async function run(action:string){
   lock(true);set('Checking…');
   try{
    const response=await fetch('/api/voice-trial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,role})});
    const data=await response.json();set(data.message||data.error);show(data.clips||[]);
   }catch{set('Check saved audio before continuing.');}
   finally{lock(false);}
 }
 return <section><h3>{role}</h3>
 <button disabled={busy} onClick={()=>run('read')}>Load {role} previews</button>
 {message==='No saved previews'&&<button disabled={busy} onClick={()=>run('audition')}>Use included credits for {role} once</button>}
 <p>{message}</p>
 {clips.map((clip,i)=>{
 const src='data:audio/mpeg;base64,'+clip.audio;
 return <div key={clip.id}>{clip.selected&&<strong>Selected for {role} · Option {i+1}</strong>}<audio aria-label={role+' option '+(i+1)} controls preload="metadata" src={src}/><a href={src} download={role+'-'+(i+1)+'.mp3'}>Download {role} {i+1}</a></div>;
 })}
 </section>
}
export function VoiceTrials(){return <><h2>Episode 02 · Listen to auditions</h2><p>One Voice Design request per role using its first direction. Loading saved samples is free.</p>{designs.map(d=><Trial key={d.role} role={d.role}/>)}</>}
