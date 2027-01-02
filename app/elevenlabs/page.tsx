'use client';
import {VoiceTrials} from '../../components/VoiceTrials';
import {VoiceDirections} from '../../components/VoiceDirections';
import {useState} from 'react';

const cast=[
 ['Xy','Curious and playful','Mama, look! My ears are still spinning!',''],
 ['Mama','Warm and reassuring','Ready for ballet, little dancer?','Sarah'],
 ['Mimi','Bright and spontaneous','Xy! Come see!',''],
 ['Tully','Gentle and a little shy',"It's a surprise!",''],
 ['Ms. Twirlwind','Patient and encouraging','Tonight is our ballet showcase!','Alice'],
 ['Lumi','Soft and comforting','Even brave dancers feel it.','']
];
const storageKey='blooming-burrow:episode-02:auditions';
export default function VoiceCatalog(){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [voices,setVoices]=useState<{id:string,name:string,preview?:string}[]>([]);
  const [picks,select]=useState<string[]>([]);
  const [saved,notify]=useState('');
  async function check(){
    setBusy(true);
    setMessage('Checking voice access…');
    setVoices([]);
    try {
      const response=await fetch('/api/elevenlabs-voices',{method:'POST'});
      const result=await response.json();
      if(!response.ok) setMessage(result.error || 'Connection unavailable.');
      else {
        setVoices(result.voices);
        let prior:string[]=[];
        try { prior=JSON.parse(localStorage.getItem(storageKey)||'[]')||[]; } catch {}
        select(cast.map((row,i)=>result.voices.find((v:any)=>v.id===prior[i])?.id ||
          result.voices.find((v:any)=>v.name.split(' ')[0]===row[3])?.id || ''));
        setMessage('Connected to ElevenLabs · '+result.voices.length+' voices shown'+(result.more?' (first page)':'')+' · '+result.balance);
      }
    } catch {setMessage('Connection unavailable.');}
    finally {setBusy(false);}
  }
  return <main className="monitorShell">
    <a href="/cloud">← Studio</a>
    <h1>ElevenLabs voices</h1>
    <p>Read the voice catalog without generating speech or using generation credits.</p>
    <button className="smallAction" disabled={busy} onClick={check}>Check connection</button>
    <p role="status">{message}</p>
    {voices.length>0 && <>
      <VoiceTrials/><VoiceDirections/><h2>Existing voice catalog</h2>
      <p>Compare existing samples. The lines below are for a future audition. Paid speech is off.</p>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',gap:16}}>
      {cast.map(([role,tone,line],i)=>{
        const voice=voices.find(v=>v.id===picks[i]);
        return <section key={role} style={{border:'1px solid #9996',borderRadius:16,padding:18,minWidth:0}}>
          <h3>{role}</h3><p>{tone}</p><p>“{line}”</p>
          <select aria-label={role+' voice'} style={{width:'100%'}} value={picks[i]||''} onChange={e=>{
            select(picks.map((id,j)=>i===j?e.target.value:id));notify('');
          }}>
            <option value="">Choose a voice</option>
            {voices.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          {voice?.preview?<audio style={{width:'100%',marginTop:14}} aria-label={role+' sample'} controls preload="none" key={voice.id} src={voice.preview}
            onPlay={e=>document.querySelectorAll('audio').forEach(a=>{if(a!==e.currentTarget)a.pause()})}/>:<p>No sample selected or available.</p>}
        </section>
      })}</div>
      <p>Choose six distinct voices. Saving keeps this shortlist in this browser only.</p>
      <button className="smallAction" disabled={picks.includes('')||new Set(picks).size!==6} onClick={()=>{
        try{localStorage.setItem(storageKey,JSON.stringify(picks));notify('Shortlist saved on this device.');}
        catch{notify('Browser storage unavailable.');}
      }}>Save shortlist</button> {saved}
      <details><summary>Voice IDs</summary><ul>{voices.map(v=><li key={v.id}>{v.name} · <code>{v.id}</code></li>)}</ul></details>
    </>}
  </main>;
}
