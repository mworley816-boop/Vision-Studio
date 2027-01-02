'use client';
import {useState} from 'react';

export default function VoiceCatalog(){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [voices,setVoices]=useState<{id:string,name:string}[]>([]);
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
        setMessage('Connected to ElevenLabs · '+result.voices.length+' voices shown'+(result.more?' (first page)':''));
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
    <ul>{voices.map(v=><li key={v.id}>{v.name} · <code>{v.id}</code></li>)}</ul>
  </main>;
}
