'use client';
import {useState,useRef,useEffect} from 'react';
import {createRehearsalPlan,approveRehearsalClip,type RehearsalPlan} from '../lib/cloud/production-rehearsal.mjs';
import {renderStoryboardRehearsal} from '../lib/cloud/render-storyboard-rehearsal';
type Input=Parameters<typeof createRehearsalPlan>[0];
export function ProductionRehearsal({input,initialMode='approval',loadImage}:{input:Input;initialMode?:'auto'|'approval';loadImage?:(id:string)=>Promise<Blob>}){
 const [plan,setPlan]=useState<RehearsalPlan>(()=>createRehearsalPlan(input,initialMode));
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function render(){
  const abort=new AbortController();controller.current=abort;setBusy(true);setStatus('Loading reference images for local rehearsal…');
  try{
   const result=await renderStoryboardRehearsal({plan,signal:abort.signal,loadImage,onProgress:(sec,index)=>setStatus('Rendering rehearsal · clip '+(index+1)+'/'+plan.clips.length+' · '+sec+'/'+plan.totalSeconds+' seconds')});
   if(abort.signal.aborted)return;
   const url=URL.createObjectURL(result.blob);const a=document.createElement('a');a.href=url;a.download='vision-storyboard-rehearsal.webm';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setStatus('Storyboard rehearsal downloaded.'+(result.missingImages?' '+result.missingImages+' unavailable reference image(s) used placeholders.':'')+' No AI jobs or payments created.');
  }catch(error){setStatus(error instanceof Error?error.message:'Rehearsal failed')}
  finally{controller.current=null;setBusy(false)}
 }
 return <div className="monitorCard" style={{marginTop:12}}><h3>No-charge storyboard rehearsal</h3><p>Render a silent animatic locally from your storyboard and available starting images. This is a timing and continuity preview, not AI-generated footage. No provider receives your media. Keep this tab visible during the export.</p>
 <label>Rehearsal mode<select aria-label="Rehearsal mode" value={plan.mode} disabled={busy} onChange={e=>{setPlan(createRehearsalPlan(input,e.target.value==='auto'?'auto':'approval'));setStatus('')}}><option value="auto">Automatic · assemble all clips</option><option value="approval">Approval-based · review every clip</option></select></label>
 <p>{plan.clips.length} clips · {plan.totalSeconds} seconds · $0 generation cost · USD {(plan.budgetCapCents/100).toFixed(2)} production cap</p>
 {plan.mode==='approval'&&<div><strong>Approve clips for local rehearsal only</strong>{plan.clips.map(c=><label key={c.clipIndex} style={{display:'flex',alignItems:'flex-start',gap:8,margin:'7px 0'}}><input type="checkbox" checked={plan.approved.includes(c.clipIndex)} disabled={busy} onChange={e=>{const checked=e.target.checked;setPlan(old=>approveRehearsalClip(old,c.clipIndex,checked))}}/><span>Clip {c.clipIndex+1} · {c.durationSeconds}s — {c.description}</span></label>)}</div>}
 <button disabled={busy||plan.approved.length!==plan.clips.length} onClick={()=>void render()}>{busy?'Rendering…':'Render and download storyboard rehearsal'}</button>
 {busy&&<button onClick={()=>controller.current?.abort()}>Cancel rehearsal</button>}<p role="status">{status}</p></div>;
}
