'use client';
import {useState} from 'react';
export function RunwayPilot({projectId,productionId}:{projectId:string;productionId:string}){
 const [state,setState]=useState('');
 async function start(){
  if(state||!confirm('Send approved scene 1 to Runway once? 5 seconds, 720p, Grok Lite. Estimated 16 credits. Runway filters estimates at 25 credits. Final billing is not guaranteed. No retries.'))return;
  setState('Checking approved frame, router and one-time permission…');
  try{
   const r=await fetch('/api/runway-pilot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId,productionId,decision:'submit_one_5s_720p_max_25'})});
   const data=await r.json();
   setState(data.status==='submitted'?'Submitted once. Open Runway job history to check progress.':
    data.status==='preview_changed'?'Price or routing check changed. No submission.':
    data.status==='scene_unavailable'?'Check approval for the saved first scene.':
    'Submission blocked or unconfirmed. Check Runway job history before taking further action.');
  }catch{setState('Result unknown. Check Runway job history. Do not retry.')}
 }
 return <details><summary>Runway · One paid test</summary>
 <p>Requires a separate one-time permit for this saved episode. Only the approved first scene can run. The app reserves $0.25 against the episode budget. Runway applies the limit to estimated cost and reports final charges separately.</p>
 <button type="button" className="smallAction" disabled={!!state} onClick={start}>Generate scene 1 once · 5s · 720p · 25-credit routing limit</button>
 {state&&<p role="status">{state}</p>}</details>
}
