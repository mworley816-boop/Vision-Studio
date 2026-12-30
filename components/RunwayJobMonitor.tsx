"use client";
import {useCallback,useEffect,useState} from 'react';
import {describeRunwayJobStatus} from '../lib/cloud/runway-job-display.mjs';
import {inspectRunwayChargeLedger} from '../lib/cloud/runway-charge-ledger.mjs';

type Job={id:string;provider:'runway';status:string;maxChargeCents:number|null;actualChargeCents:number|null;maxChargeCentsInvalid:boolean;actualChargeCentsInvalid:boolean;updatedAt:string|null};
type TaskResult={finalCredits?:number|null;jobId:string;taskCheck:string;ledgerStatus:string;providerStatusChecked:boolean;manualReconciliationRequired?:boolean;generationEnabled:false;paymentAuthorized:false};

function money(cents:number|null,invalid:boolean){return invalid?'Invalid amount':cents===null?'—':'$'+(cents/100).toFixed(2);}
export function RunwayJobMonitor({productionId}:{productionId:string}){return <RunwayJobMonitorInner key={productionId} productionId={productionId}/>;}
function RunwayJobMonitorInner({productionId}:{productionId:string}){
 const [jobs,setJobs]=useState<Job[]>([]);
 const [checks,setChecks]=useState<Record<string,TaskResult>>({});
 const [busy,setBusy]=useState(false);
 const [checking,setChecking]=useState<string|null>(null);
 const [error,setError]=useState('');
 const [importing,setImporting]=useState<string|null>(null);
 const [imported,setImported]=useState<Record<string,string>>({});
 const loadJobs=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/runway-production-jobs?productionId='+encodeURIComponent(productionId),{method:'GET',credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw new Error('Production job history unavailable');
   const data=await response.json();
   if(data.generationEnabled!==false||data.providerCalled!==false||data.paymentAuthorized!==false||data.productionId!==productionId||!Array.isArray(data.jobs))throw new Error('Unexpected job history response');
   const safe=data.jobs.filter((job:any)=>job&&typeof job.id==='string'&&job.provider==='runway'&&typeof job.status==='string').map((job:any)=>({
    id:job.id,provider:'runway' as const,status:job.status,
    maxChargeCents:Number.isSafeInteger(job.maxChargeCents)&&job.maxChargeCents>=0?job.maxChargeCents:null,
    actualChargeCents:Number.isSafeInteger(job.actualChargeCents)&&job.actualChargeCents>=0?job.actualChargeCents:null,
    maxChargeCentsInvalid:job.maxChargeCentsInvalid===true||(job.maxChargeCents!==null&&job.maxChargeCents!==undefined&&(!Number.isSafeInteger(job.maxChargeCents)||job.maxChargeCents<0)),
    actualChargeCentsInvalid:job.actualChargeCentsInvalid===true||(job.actualChargeCents!==null&&job.actualChargeCents!==undefined&&(!Number.isSafeInteger(job.actualChargeCents)||job.actualChargeCents<0)),
    updatedAt:typeof job.updatedAt==='string'?job.updatedAt:null
   }));
   setJobs(safe);setChecks({});setImported({});
  }catch(e){setError(e instanceof Error?e.message:'Job history unavailable');}
  finally{setBusy(false);}
 },[productionId]);
 useEffect(()=>{void loadJobs()},[loadJobs]);
 async function checkTask(jobId:string){
  if(checking)return;
  setChecking(jobId);setError('');
  try{
   const response=await fetch('/api/runway-task-status?jobId='+encodeURIComponent(jobId),{method:'GET',credentials:'same-origin',cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'Runway task status unavailable');
   if(data.jobId!==jobId||data.generationEnabled!==false||data.paymentAuthorized!==false||typeof data.taskCheck!=='string'||typeof data.providerStatusChecked!=='boolean')throw new Error('Unexpected task status response');
   setChecks(previous=>({...previous,[jobId]:data as TaskResult}));
  }catch(e){setError(e instanceof Error?e.message:'Runway task status unavailable');}
  finally{setChecking(null);}
 }
 async function importOutput(jobId:string){
  if(importing||checking)return;
  setImporting(jobId);setError('');
  try{
   const params=new URLSearchParams({productionId,jobId});
   const response=await fetch('/api/runway-output-import?'+params,{method:'POST',credentials:'same-origin',cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw Error(typeof data.error==='string'?data.error:'Completed video import unavailable');
   if(data.productionId!==productionId||data.jobId!==jobId||data.generationEnabled!==false||data.paymentAuthorized!==false||data.jobCreated!==false||data.sceneAssignmentVerified!==false||typeof data.assetId!=='string')throw Error('Unexpected import response');
   setImported(old=>({...old,[jobId]:data.assetId}));
  }catch(e){setError(e instanceof Error?e.message:'Completed video import unavailable')}
  finally{setImporting(null)}
 }
 return <section className="runway-job-monitor" aria-label="Runway job monitor">
  <div className="runway-job-monitor-head"><div><h3>Runway job monitor</h3><p className="muted">Read-only ledger history. Check status or import an already settled completed video on request.</p></div><button type="button" className="smallAction" disabled={busy||importing!==null||checking!==null} onClick={()=>void loadJobs()}>{busy?'Refreshing…':'Refresh jobs'}</button></div>
  {error&&<p role="alert" className="cloud-notice">{error}</p>}
  {!busy&&jobs.length===0&&!error&&<p className="muted">No Runway jobs are recorded for this production.</p>}
  {jobs.map(job=>{
   const result=checks[job.id];
   const label=describeRunwayJobStatus({ledgerStatus:job.status,taskCheck:result?.taskCheck,manualReconciliationRequired:result?.manualReconciliationRequired});
   const charge=inspectRunwayChargeLedger({maxChargeCents:job.maxChargeCents,actualChargeCents:job.actualChargeCents,invalidAmount:job.maxChargeCentsInvalid||job.actualChargeCentsInvalid});
   return <article className="runway-job-row" key={job.id}>
    <div className="runway-job-copy"><strong>{label}</strong>{typeof result?.finalCredits==='number'&&<small>Runway final cost · {result.finalCredits} credits</small>}<small>Ledger: {job.status} · Maximum reservation: {money(job.maxChargeCents,job.maxChargeCentsInvalid)} · Actual charge: {money(job.actualChargeCents,job.actualChargeCentsInvalid)}</small><small role={charge.anomaly?'alert':'status'}>{charge.message}</small>{job.updatedAt&&<small>Updated {new Date(job.updatedAt).toLocaleString()}</small>}{result&&<small>{result.providerStatusChecked?'Provider status checked on request':'Ledger-only status · no provider request made'}</small>}</div>
    <button type="button" className="smallAction" disabled={checking!==null||importing!==null} onClick={()=>void checkTask(job.id)}>{checking===job.id?'Checking…':'Check status'}</button>
    {result?.taskCheck==="succeeded"&&<div><video controls playsInline preload="metadata" style={{width:"100%",maxWidth:640}} src={"/api/runway-review?job="+job.id}/><a download="Runway-review.mp4" href={"/api/runway-review?job="+job.id}>Download review video</a></div>}
    {job.status==='completed'&&charge.status==='within_reservation'&&<button type="button" className="smallAction" disabled={busy||importing!==null||checking!==null} onClick={()=>void importOutput(job.id)}>{importing===job.id?'Importing…':'Import completed video into private storage'}</button>}
    {imported[job.id]&&<p role="status">Private video registered: {imported[job.id]}. <a href="/render">Open Render Workspace</a> and select this production to match the clip to a scene.</p>}
   </article>
  })}
  <p className="muted">No task is created, retried, cancelled, or billed by this monitor. Output URLs are never displayed.</p>
 </section>;
}
