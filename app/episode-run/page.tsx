'use client';
import {useEffect,useRef,useState} from 'react';
import {browserClient} from '../../lib/cloud/browser';
import {sceneReferenceSnapshot} from "../../lib/visual-editor.mjs";
import {saveStoryboard,uploadPrivateAsset,getPrivateAssetUrl} from '../../lib/cloud/studio-cloud.mjs';
export default function EpisodeRun(){
 const [production,setProduction]=useState<any>(),[jobs,setJobs]=useState<Record<number,string>>({}),[message,say]=useState('Loading episode…'),[busy,lock]=useState(false),[review,show]=useState('');
 const stop=useRef(false);
 useEffect(()=>{async function load(){
  const c=browserClient(),params=new URLSearchParams(location.search),id=params.get('production');
  const {data:p}=await c.from('studio_productions').select('id,project_id,title,storyboard,revision').eq('kind','episode').eq('id',id).single();
  if(!p)throw Error();
  const {data,error}=await c.rpc('studio_episode_history',{p_production:id});
  if(error)throw Error();
  setJobs(Object.fromEntries(data.map((j:any)=>[j.shot,j.job_id])));
  setProduction(p);say('');
  if(params.get('review')){
   const {data:a}=await c.from('studio_assets').select('*').eq('project_id',p.project_id).eq('id',params.get('review')).eq('media_type','video/mp4').single();
   if(a)show(await getPrivateAssetUrl(c,a));
  }
 }load().catch(()=>say('Could not load private episode.'))},[]);
 async function upload(file?:File){
  if(!file||busy||file.type!=='video/mp4')return;
  lock(true);
  try{
   const a=await uploadPrivateAsset(browserClient(),{projectId:production.project_id,file});
   const url=new URL(location.href);url.searchParams.set('review',a.id);location.assign(url.href);
  }catch{say('Review upload failed.');lock(false)}
 }
 const scenes:any[]=production?.storyboard.scenes||[];
 const ready=scenes.map((s,i)=>s.approved&&i!==0&&i!==5&&!jobs[i+1]?i+1:0).filter(Boolean);
 async function frames(files:FileList|null){
  if(!files?.length||busy)return;
  lock(true);
  try{
   const c=browserClient(),projectId=production.project_id;
   const {data:v}=await c.from('studio_projects').select('visual_bible').eq('id',projectId).single();
   const updated=scenes.slice();
   for(const file of Array.from(files)){
    const n=Number(/^shot-(\d+)\.(png|jpeg|jpg|webp)$/i.exec(file.name)?.[1]);
    if(!n||n===1||n===6||jobs[n]||!updated[n-1]||updated[n-1].approved)throw Error();
    const a=await uploadPrivateAsset(c,{projectId,file});
    const scene={...updated[n-1],referenceAssetId:a.id,approved:true};
    scene.referenceSnapshot=sceneReferenceSnapshot(scene,v!.visual_bible);
    updated[n-1]=scene;
   }
   await saveStoryboard(c,{projectId,productionId:production.id,revision:production.revision,storyboard:{...production.storyboard,scenes:updated}});
   location.reload();
  }catch{say('Check shot filenames, approval state and revision.');lock(false)}
 }
 async function run(){
  if(busy||!ready.length||!confirm('Submit scenes '+ready.join(', ')+' in order? Each 5s at 720p. Estimated 16 credits each. Reserve $0.25 each under the $20 cap. Routing limits apply to estimates. No retries.'))return;
  lock(true);stop.current=false;
  try{
   for(const shot of ready){
    if(stop.current)break;
    say('Checking scene '+shot);
    const r=await fetch('/api/episode-shot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:production.project_id,productionId:production.id,decision:'episode_single_5s_720p_max_25',shot})});
    const result=await r.json();
    if(result.status!=='submitted'||!result.jobId){say('Stopped at scene '+shot+' · '+result.status);return}
    setJobs(old=>({...old,[shot]:result.jobId}));
    let ok=false;
    for(let t=0;t<60;t++){
     say('Rendering scene '+shot);
     await new Promise(resolve=>setTimeout(resolve,5000));
     const task=await (await fetch('/api/runway-task-status?jobId='+result.jobId,{cache:'no-store'})).json();
     if(task.taskCheck==='succeeded'&&task.finalCredits===16){ok=true;break}
     if(!['running','pending'].includes(task.taskCheck))break;
    }
    if(!ok){say('Paused for status or charge review at scene '+shot);return}
   }
   say(stop.current?'Stopped after current shot':'Batch complete · 16 credits per shot');
  }catch{say('Unconfirmed result. Check job history before continuing.')}
  finally{lock(false)}
 }
 return <main className="monitorShell"><h1>{production?.title}</h1>
 {review&&<video controls playsInline style={{width:'100%',maxWidth:960}} src={review}/>}
 <p role="status">{message}</p>
 {production&&<><label>Upload episode review <input type="file" accept="video/mp4" disabled={busy} onChange={e=>upload(e.target.files?.[0])}/></label>
 <p><label>Approve starting frames by filename (shot-7.png) <input type="file" multiple accept="image/*" disabled={busy} onChange={e=>frames(e.target.files)}/></label></p>
 <p>Reserved per shot $0.25 · Episode limit $20 · No automatic retries</p>
 {busy?<button onClick={()=>stop.current=true}>Stop after current shot</button>:<button className="smallAction" disabled={!ready.length} onClick={run}>Generate approved scenes {ready.join(', ')}</button>}
 {scenes.map((s,i)=>jobs[i+1]||ready.includes(i+1)?<p key={s.id}>Scene {i+1} · {s.description.split(' · ')[0]} {jobs[i+1]&&<a href={'/api/runway-review?job='+jobs[i+1]}>Watch scene {i+1}</a>}</p>:null)}</>}
 </main>
}
