'use client';
import {storyClips} from '../lib/cloud/series-opening.mjs';
import {DeviceStudio} from './DeviceStudio';
import {previewGrokLiteBudget} from '../lib/cloud/grok-lite-budget.mjs';
import {reviewProduction,type ReviewedClip} from '../lib/cloud/review-production';
import {useEffect,useRef,useState} from 'react';
import {browserClient} from '../lib/cloud/browser';
import {requireStudioOwner} from '../lib/cloud/owner-access.mjs';
import type {ProductionSession} from '../lib/cloud/production-session.mjs';
import {ProductionRehearsal} from './ProductionRehearsal';
import type {ProductionProgress} from '../lib/cloud/production-progress.mjs';
const guidance={
 reconcile:'Resolve the ledger or failed clip before continuing.',
 waiting:'Waiting for reserved work to settle.',
 archive_required:'A settled clip still needs a verified private copy. Further generation is paused.',
 verify_outputs:'All clips have verified private copies. Open Render to assemble them.',
 budget_exhausted:'The production has reached its spending cap.',
 review_storyboard:'Approve and save all scene references first.',
 production_permission:'Automatic mode requires permission for the full quoted production.',
 clip_approval:'Approval mode requires a separate decision for each quoted clip.'
};
function Ledger({session}:{session:ProductionSession & {progress:ProductionProgress}}){
 const p=session.progress;
 const scenes=storyClips(session).filter((c:ProductionSession["clips"][number])=>p.clips[c.clipIndex]==='unreserved')
  .map((c:ProductionSession["clips"][number])=>({duration:c.durationSeconds}));
 const usd=(c:number)=>'$'+(c/100).toFixed(2);
 return <section><h3>Production budget</h3>
  <p>{usd(p.spent)} spent · {usd(p.held)} reserved · {usd(p.remaining)} remaining across all revisions</p>
  <p>{guidance[p.state]} Paid generation is disabled.</p>
  {scenes.length>0 && p.state!=='reconcile' && <div>
   <h4>Runway Grok Lite · {scenes.length} unreserved {scenes.length===1?'clip':'clips'}</h4>
   {['480p','720p'].map(resolution=>{
    const estimate=previewGrokLiteBudget({kind:session.kind,scenes,resolution,spentCents:p.spent,reservedCents:p.held});
    if(estimate.status==='blocked')return <p key={resolution}>{resolution} · Estimate unavailable</p>;
    return <p key={resolution}>{resolution} · {usd(estimate.videoCents)} estimated · {usd(Math.abs(estimate.remainingCents))} {estimate.withinCap?'left after video':'over budget'}</p>;
   })}
   <p>One attempt and one starting image per clip. Excludes taxes, retries, audio and other assets. <a href="https://docs.dev.runwayml.com/guides/pricing/" target="_blank" rel="noreferrer">Published rates</a> do not guarantee a maximum charge.</p>
  </div>}
  {p.state==='verify_outputs'&&<a href="/render">Open Render</a>}
  <details><summary>Clip status · {p.clips.filter(s=>s==='completed').length} of {p.clips.length} completed</summary>
   <ol>{p.clips.map((status,i)=><li key={i}>Clip {i+1} · {status.replaceAll('_',' ')}</li>)}</ol>
  </details></section>;
}
export function ProductionConsole({projectId,productionId}:{projectId:string;productionId:string}){
 const [split,setSplit]=useState(10),[session,setSession]=useState<(ProductionSession & {progress:ProductionProgress|null})|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [clipIndex,setClipIndex]=useState(0),[resolution,setResolution]=useState<'480p'|'720p'>('480p'),[review,setReview]=useState<ReviewedClip[]|null>(null);
 const pending=useRef<AbortController|null>(null);
 const [checking,setChecking]=useState(false);
 useEffect(()=>()=>pending.current?.abort(),[]);
 async function request(body:Record<string,unknown>){
  const res=await fetch('/api/production-session',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(60000),body:JSON.stringify({projectId,productionId,maximumClipSeconds:split,...body})});
  const data=await res.json();if(!res.ok)throw Error(data.error||'Production session unavailable');
  if(data.generationEnabled!==false||data.providerCalled!==false||data.paymentAuthorized!==false||data.jobCreated!==false)throw Error('Unexpected production session response');
  return data;
 }
 async function load(){
  setSession(null);setReview(null);setBusy(true);setMessage('Loading latest saved production…');
  try{const data=await request({action:'load'});if(data.status!=='saved_production_session'||data.projectId!==projectId||data.productionId!==productionId||data.maximumClipSeconds!==split||!Array.isArray(data.clips)||!data.clips.length)throw Error('Production snapshot could not be verified');setSession(data);setClipIndex(0);setMessage('Saved storyboard loaded. You can run either rehearsal mode without spending.')}
  catch(error){setMessage(error instanceof Error?error.message:'Could not load production')}
  finally{setBusy(false)}
 }
 async function reviewClip(all=false){
  if(!session||pending.current)return;
  const controller=new AbortController();
  pending.current=controller;
  setBusy(true);setChecking(true);setReview(null);
  let current=0;
  try{
   const result=await reviewProduction(session,resolution,all?null:clipIndex,request,loadImage,index=>{
    current=index;
    setMessage('Checking clip '+(index+1)+' of '+session.clips.length+' and its private starting image…');
   },controller.signal);
   setReview(result);
   setMessage('Checked '+result.length+' of '+session.clips.length+' clips. No provider request or spending authorization.');
  }catch(error){
   setMessage(controller.signal.aborted?'Review cancelled.':'Clip '+(current+1)+': '+(error instanceof Error?error.message:'Review unavailable'));
  }finally{pending.current=null;setBusy(false);setChecking(false)}
 }
 async function loadImage(id:string){
  const client=browserClient(),ownerId=await requireStudioOwner(client);
  const {data,error}=await client.from('studio_assets').select('id,media_type,storage_path').eq('id',id).eq('project_id',projectId).eq('owner_id',ownerId).single();
  if(error||data?.id!==id||!['image/png','image/jpeg','image/webp'].includes(data.media_type)||typeof data.storage_path!=='string'||!data.storage_path.startsWith(ownerId+'/'+projectId+'/')||data.storage_path.split('/').length!==3)throw Error('Private reference unavailable');
  const result=await client.storage.from('vision-private').download(data.storage_path);if(result.error||!result.data)throw Error('Private reference unavailable');return result.data;
 }
 function downloadReview(){
  if(!review)return;const url=URL.createObjectURL(new Blob([JSON.stringify(review.length===1?review[0]:review,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='vision-exact-clip-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="monitorCard" style={{marginTop:16}}><h2>Production console</h2><p>Choose Save storyboard before loading. Local previews need no scene approvals or reference images.</p>
 <label>Maximum clip length<select disabled={busy} value={split} onChange={e=>{setSplit(Number(e.target.value));setSession(null);setReview(null);setMessage('')}}><option value={5}>5 seconds</option><option value={10}>10 seconds</option><option value={15}>15 seconds</option></select></label>
 <button disabled={busy} onClick={()=>void load()}>{busy?'Checking…':'Load saved production · No charge'}</button><p role="status">{message}</p>
 {!session&&!busy&&message&&<a href="/generate" target="_blank" rel="noreferrer">Start a separate local movie without loading a storyboard</a>}
 {session&&<><p><strong>{session.title}</strong> · saved storyboard revision {session.productionRevision} · {session.totalSeconds} seconds · USD {(session.budgetCapCents/100).toFixed(2)} cap</p>
 {session.progress?<Ledger session={{...session,progress:session.progress}}/>:
  <p>{session.localOnly?'Local preview only. Your saved scenes are split into clips without changing the storyboard.':'Budget history unavailable. Local preview is available. Paid generation stays disabled.'}</p>}
 <details className="focusFold"><summary>Create video or voice · $0 provider fee</summary>
  <DeviceStudio session={session} loadImage={loadImage}/>
 </details>
 <ProductionRehearsal key={session.productionId+':'+session.productionRevision+':'+session.maximumClipSeconds} input={session} initialMode={session.mode} loadImage={loadImage}/>
 {!session.localOnly&&<details><summary>Review AI production inputs · No charge</summary><p>Review only. A quote and independent provider billing and submission guarantees must be verified before paid approval becomes available. A rehearsal or review does not authorize spending.</p>
 {!session.paidSceneReady&&session.mode!=='approval'?<p>Approve and save all scene references in the storyboard, then reload the saved production.</p>:<><label>Clip<select disabled={busy} value={clipIndex} onChange={e=>{setClipIndex(Number(e.target.value));setReview(null)}}>{session.clips.map(c=><option key={c.clipIndex} value={c.clipIndex}>Clip {c.clipIndex+1} · {c.reviewReady?'Ready':'Needs review'} · {c.durationSeconds}s — {c.description.slice(0,100)}</option>)}</select></label>
 <label>Resolution<select disabled={busy} value={resolution} onChange={e=>{setResolution(e.target.value==='720p'?'720p':'480p');setReview(null)}}><option value="480p">480p</option><option value="720p">720p</option></select></label> {!session.clips[clipIndex]?.reviewReady&&<p>Open Scenes, choose Approve &amp; save scene for this scene, then reload the saved production. Other scenes can stay in draft in approval mode.</p>}<button disabled={busy||!session.clips[clipIndex]?.reviewReady} onClick={()=>void reviewClip()}>Verify exact paid clip inputs · No charge</button>
 <button disabled={busy||!session.paidSceneReady} onClick={()=>void reviewClip(true)}>Check all {session.clips.length} clips · No charge</button>
 {checking&&<button onClick={()=>pending.current?.abort()}>Cancel review</button>}</>}
 {review&&<div><h3>Exact clip review · {review.length} checked</h3>
 {review.map(c=><details key={c.clipBinding} open={review.length===1}>
  <summary>Clip {c.clipIndex+1} · {c.durationSeconds}s · {c.resolution} · {c.image.width} × {c.image.height} source</summary>
  <p>{c.description}</p><p>Private starting image SHA-256: <code style={{overflowWrap:'anywhere'}}>{c.referenceSha256}</code></p>
 </details>)}
 {review.some(c=>!c.image.inlineSizeOK)&&<p>Some images exceed the 3.3 MB inline delivery limit. Use smaller images or a verified upload method before submission.</p>}
 <p>{review[0].reason}</p><button onClick={downloadReview}>Download review packet</button>
 <p>Includes private prompts and image checksums. No image files or access links are included.</p>
 <p><strong>Paid approval unavailable — no job quote.</strong></p></div>}</details>}</>}
 </section>;
}
