'use client';
import {useState} from 'react';
import {editScene} from '../lib/visual-editor.mjs';

const labels={emotion:'Emotion',intensity:'Intensity (1–5)',pace:'Pace',pause:'Pause or breath',reaction:'Reaction',emphasis:'Emphasis',context:'Conversation context',face:'Facial expression and action',lipSync:'Lip sync',tag:'Eleven v3 audio tag'};
export function DialogueDirection({board,change,save}:{board:any,change:(next:any)=>void,save:()=>Promise<void>}){
 const [index,setIndex]=useState(0);
 const [busy,lock]=useState(false);
 const lines=(board?.scenes||[]).flatMap((scene:any,n:number)=>
   (Array.isArray(scene.dialogueCues)?scene.dialogueCues:[]).map((cue:any,j:number)=>({cue,scene,n,j})).filter((row:any)=>row.cue?.direction));
 if(!lines.length)return null;
 const at=Math.min(index,lines.length-1);
 const {scene,j,cue,n}=lines[at];
 const d=cue.direction;
 function update(field:string,value:string){
  const direction={...d,[field]:field==='intensity'?Number(value):value};
  const dialogueCues=scene.dialogueCues.map((c:any,k:number)=>k===j?{...c,direction}:c);
  change(editScene(board,scene.id,{dialogueCues}));
 }
 return <section style={{padding:'1rem',border:'1px solid #9996',borderRadius:16,marginBlock:16}}>
  <h2>Dialogue direction · {lines.length} lines</h2>
  <p>Save edits with the storyboard. Editing clears the shot’s approval. Audio stays unchanged.</p>
  <select aria-label="Dialogue line" style={{width:'100%'}} value={at} onChange={e=>setIndex(Number(e.target.value))}>
   {lines.map((l:any,i:number)=><option key={i} value={i}>{i+1} · Shot {l.n+1} · {l.cue.speaker} — {l.cue.text}</option>)}
  </select>
  <p>{d.group} · Shot {n+1} · {cue.startMs}–{cue.endMs} ms within shot</p>
  <h3>{cue.speaker} — {cue.text}</h3>
  <fieldset disabled={busy} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:12,border:0}}>
  {Object.entries(labels).map(([field,label])=><label key={field}>{label}
   {field==='intensity'?<select value={d[field]} onChange={e=>update(field,e.target.value)}>{[1,2,3,4,5].map(v=><option key={v}>{v}</option>)}</select>:
    <textarea rows={2} style={{width:'100%'}} value={d[field]} maxLength={200} onChange={e=>update(field,e.target.value)}/>}
  </label>)}
  </fieldset>
  <p>Script preview · {d.tag&&'['+d.tag+'] '}{cue.text}</p>
  <button disabled={!at} onClick={()=>setIndex(at-1)}>Previous line</button>
  <button disabled={at===lines.length-1} onClick={()=>setIndex(at+1)}>Next line</button>
  <button disabled={busy} onClick={async()=>{lock(true);try{await save()}finally{lock(false)}}}>Save storyboard and directions</button>
 </section>
}
