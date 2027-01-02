'use client';
import {useState} from 'react';
export default function RecordDialogue(){
 const [message,set]=useState('Ready');
 const [busy,lock]=useState(false);
 async function record(start:number,end:number){
  lock(true);
  try{
   for(let slot=start;slot<=end;slot++){
    set('Processing '+slot+' of 21');
    const r=await fetch('/api/bb-dialogue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot})});
    const data=await r.json();set(data.message||data.error);
    if(data.message!=='Saved '+slot)break;
   }
  }catch{set('Unconfirmed. Check history.');}finally{lock(false);}
 }
 return <main className="monitorShell"><h1>Episode 02 · Dialogue</h1>
 <p>Use included ElevenLabs credits once for the selected cast and 17 conversations. No automatic retries.</p>
 <button disabled={busy} onClick={()=>record(1,4)}>Save four selected voices</button>
 <button disabled={busy} onClick={()=>record(5,5)}>Record first conversation</button>
 <button disabled={busy} onClick={()=>record(6,21)}>Record remaining conversations</button>
 <p role="status">{message}</p></main>;
}
