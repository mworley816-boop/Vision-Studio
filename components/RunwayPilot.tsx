'use client';
import {useState} from 'react';
export function RunwayPilot({projectId,productionId}:{projectId:string;productionId:string}){
 const [state,setState]=useState('');
 async function start(){
  if(state||!confirm('Send approved scene 1 to Runway once? 5 seconds, 720p, Grok Lite. Estimated $0.16, maximum $0.25. No retries.'))return;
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
 <p>Requires a separate one-time permit for this saved episode. Only the approved first scene can run. The episode budget still applies.</p>
 <button type="button" className="smallAction" disabled={!!state} onClick={start}>Generate scene 1 once · 5s · 720p · $0.25 maximum</button>
 {state&&<p role="status">{state}</p>}</details>
}
