'use client';
import {useState,useRef} from 'react';
import {browserClient} from '../../lib/cloud/browser';
import {requireStudioOwner} from '../../lib/cloud/owner-access.mjs';
import {restoreCloudPreviewAssignments,saveCloudPreviewAssignments} from '../../lib/cloud/preview-assignments.mjs';
import {createCloudClipResultsTemplate,buildCloudClipResultTimeline} from '../../lib/cloud/cloud-clip-results.mjs';
import {prepareRunwayClipRecovery,recoverRunwayClipTimeline} from '../../lib/cloud/runway-clip-recovery.mjs';
import {buildRunwayClipJobPlan,matchRunwayClipJobs} from '../../lib/cloud/runway-clip-job-binding.mjs';
export default function BrowserRender(){
 const [files,setFiles]=useState<File[]>([]);
 const [plan,setPlan]=useState<{name:string;seconds:number}[]|null>(null);
 const [projects,setProjects]=useState<{id:string;title:string}[]>([]);
 const [productions,setProductions]=useState<{id:string;title:string}[]>([]);
 const [assets,setAssets]=useState<{id:string;media_type:string}[]>([]);
 const [storyScenes,setStoryScenes]=useState<{id:string;description:string;duration:number}[]>([]);
 const [assignments,setAssignments]=useState<Record<string,string>>({});
 const [mappingKey,setMappingKey]=useState('');
 const [cloudRevision,setCloudRevision]=useState<number|null>(null);
 const [hasCloudMapping,setHasCloudMapping]=useState(false);
 const [selectedAsset,setSelectedAsset]=useState('');
 const [seconds,setSeconds]=useState(5);
 const [cloudProject,setCloudProject]=useState('');
 const [cloudProduction,setCloudProduction]=useState('');
 const [cloudScenes,setCloudScenes]=useState('');
 const [cloudReview,setCloudReview]=useState(false);
 const [music,setMusic]=useState<File|null>(null);
 const [format,setFormat]=useState<'webm'|'mp4'>('webm');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [recoveryLimit,setRecoveryLimit]=useState(10);
 const [recoveryHistory,setRecoveryHistory]=useState<unknown>(null);
 const [recoveryPlan,setRecoveryPlan]=useState<ReturnType<typeof prepareRunwayClipRecovery>|null>(null);
 const [recoveryLinks,setRecoveryLinks]=useState<Awaited<ReturnType<typeof matchRunwayClipJobs>>|null>(null);
 const [recoveryAssignments,setRecoveryAssignments]=useState<Record<number,string>>({});
 const [recoveredManifest,setRecoveredManifest]=useState<unknown>(null);
 const cancel=useRef(false);
 function resetRecovery(){setRecoveryHistory(null);setRecoveryPlan(null);setRecoveryLinks(null);setRecoveryAssignments({});setRecoveredManifest(null)}

 async function browseCloud(level:'projects'|'productions'|'assets',id=''){
  setBusy(true);setMessage('Loading saved '+level);
  resetRecovery();setStoryScenes([]);setAssignments({});setMappingKey('');setCloudRevision(null);setHasCloudMapping(false);if(cloudReview){setFiles([]);setPlan(null);setCloudReview(false);}
  try{
   let loadedMessage='Saved '+level+' loaded (up to 100).';
   const client=browserClient();const owner=await requireStudioOwner(client);
   if(level==='projects'){
    setProjects([]);setProductions([]);setAssets([]);setCloudProject('');setCloudProduction('');setCloudScenes('');setSelectedAsset('');
    const {data,error}=await client.from('studio_projects').select('id,title').eq('owner_id',owner).order('title').limit(100);
    if(error)throw Error('Saved projects unavailable');setProjects(data??[]);
   }else if(level==='productions'){
    setCloudProject(id);setCloudProduction('');setProductions([]);setAssets([]);setCloudScenes('');setSelectedAsset('');
    if(id){const {data,error}=await client.from('studio_productions').select('id,title').eq('owner_id',owner).eq('project_id',id).order('title').limit(100);if(error)throw Error('Saved productions unavailable');setProductions(data??[]);}
   }else{
    setCloudProduction(id);setAssets([]);setCloudScenes('');setSelectedAsset('');
    if(id){const {data,error}=await client.from('studio_assets').select('id,media_type').eq('owner_id',owner).eq('project_id',cloudProject).eq('production_id',id).in('media_type',['video/mp4','video/webm']).order('created_at').limit(100);if(error)throw Error('Saved video assets unavailable');setAssets(data??[]);const saved=await client.from('studio_productions').select('storyboard,revision').eq('id',id).eq('project_id',cloudProject).eq('owner_id',owner).single();if(saved.error||!saved.data||!Number.isSafeInteger(saved.data.revision))throw Error('Saved storyboard unavailable');setCloudRevision(saved.data.revision);const scenes=saved.data?.storyboard?.scenes;if(Array.isArray(scenes)){
     const valid=scenes.filter((v:any)=>v&&typeof v.id==='string'&&typeof v.description==='string'&&typeof v.duration==='number');
     if(valid.length!==scenes.length)throw Error('Invalid saved storyboard');
     setStoryScenes(valid);
     const key='vision-preview-mapping-v1:'+owner+':'+cloudProject+':'+id;
     setMappingKey(key);
     const cloudMapping=restoreCloudPreviewAssignments(saved.data.storyboard,saved.data.revision,data??[]);
     if(cloudMapping!==null){
      setHasCloudMapping(true);setAssignments(cloudMapping);
      loadedMessage=Object.keys(cloudMapping).length===valid.length&&valid.length?'Cloud scene assignments restored. Review the timeline before rendering.':'Cloud assignments are cleared, incomplete or stale. Match the missing scenes again.';
     }else try{
      const cached=JSON.parse(localStorage.getItem(key)??'null');
      if(cached?.snapshot===JSON.stringify(valid.map((v:any)=>[v.id,v.description,v.duration]))&&cached.assignments&&typeof cached.assignments==='object'){
       setAssignments(Object.fromEntries(valid.flatMap((v:any)=>Object.hasOwn(cached.assignments,v.id)&&(data??[]).some(a=>a.id===cached.assignments[v.id])?[[v.id,cached.assignments[v.id]]]:[])));
      }
     }catch{/* Storage unavailable or invalid: require manual assignment. */}
    }}
   }
   setMessage(loadedMessage);
  }catch(e){setMessage(e instanceof Error?e.message:'Cloud listing unavailable')}finally{setBusy(false)}
 }
 function saveMapping(){
  if(!mappingKey||!storyScenes.length||new Set(storyScenes.map(s=>s.id)).size!==storyScenes.length||storyScenes.some(s=>!assets.some(a=>a.id===assignments[s.id]))){setMessage('Assign every saved scene before saving');return}
  try{
   localStorage.setItem(mappingKey,JSON.stringify({snapshot:JSON.stringify(storyScenes.map(s=>[s.id,s.description,s.duration])),assignments:Object.fromEntries(storyScenes.map(s=>[s.id,assignments[s.id]]))}));
   setMessage('Scene assignments saved on this browser. They will be restored when you reopen the unchanged storyboard.');
  }catch{setMessage('Browser storage unavailable; assignments were not saved')}
 }
 async function syncMapping(clear=false){
  if(!mappingKey||cloudRevision===null||!cloudProject||!cloudProduction){setMessage('Open a saved production first');return}
  if(!clear&&(!storyScenes.length||storyScenes.some(s=>!assets.some(a=>a.id===assignments[s.id])))){setMessage('Assign every saved scene before saving');return}
  setBusy(true);setMessage(clear?'Clearing cloud assignments':'Saving cloud assignments');
  try{
   const saved=await saveCloudPreviewAssignments(browserClient(),{projectId:cloudProject,productionId:cloudProduction,revision:cloudRevision,assignments:clear?null:assignments});
   setCloudRevision(saved.revision);setHasCloudMapping(true);resetRecovery();
   try{localStorage.removeItem(mappingKey)}catch{/* Cloud record takes precedence. */}
   if(clear){setAssignments({});setCloudScenes('');if(cloudReview){setFiles([]);setPlan(null);setCloudReview(false)}}
   setMessage((clear?'Cloud assignments cleared.':'Scene assignments saved to your cloud production.')+' Reopen the production on another device. Storyboard revision advanced; refresh planning reviews before generation.');
  }catch(e){setMessage(e instanceof Error?e.message:'Cloud assignments could not be saved')}
  finally{setBusy(false)}
 }
 function clipResultContext(){
  if(cloudRevision===null||!cloudProject||!cloudProduction)throw Error('Open a saved production first');
  return {projectId:cloudProject,productionId:cloudProduction,revision:cloudRevision,scenes:storyScenes,assets};
 }
 function downloadClipResultsTemplate(){
  try{
   const template=createCloudClipResultsTemplate(clipResultContext());
   const url=URL.createObjectURL(new Blob([JSON.stringify(template,null,2)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download='vision-cloud-clip-results.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   setMessage('Pending clip results template downloaded. It does not create generation jobs.');
  }catch(e){setMessage(e instanceof Error?e.message:'Cannot prepare results template')}
 }
 async function importClipResults(file:File){
  setBusy(true);setCloudScenes('');if(cloudReview){setFiles([]);setPlan(null);setCloudReview(false)}
  try{
   if(file.size>1000000)throw Error('Clip results manifest is too large');
   const result=buildCloudClipResultTimeline(JSON.parse(await file.text()),clipResultContext());
   setCloudScenes(result.entries.map(e=>e.id+' '+e.seconds).join('\n'));
   setMessage('Completed clip references matched: '+result.entries.length+' clips · '+result.totalSeconds+' seconds. Load private cloud scenes to review; media not checksum verified.');
  }catch(e){setMessage(e instanceof Error?e.message:'Invalid completed clip results')}
  finally{setBusy(false)}
 }
 async function loadRecoveryJobs(){
  setBusy(true);cancel.current=false;resetRecovery();setMessage('Loading completed Runway jobs');
  try{
   const context={...clipResultContext(),maximumClipSeconds:recoveryLimit};
   const response=await fetch('/api/runway-production-jobs?'+new URLSearchParams({productionId:context.productionId,completedOnly:'1'}),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw Error('Completed job history unavailable');
   const history=await response.json(),prepared=prepareRunwayClipRecovery(context,history);
   const links=await matchRunwayClipJobs(context,prepared.jobs);
   if(cancel.current)throw Error('Cancelled');
   setRecoveryHistory(history);setRecoveryPlan(prepared);setRecoveryLinks(links);setRecoveryAssignments(links.assignments);
   setMessage(links.linkedCount+' of '+prepared.slots.length+' clips matched by exact ledger identity. Review remaining unlinked clips before recovery.');
  }catch(e){setMessage(e instanceof Error?e.message:'Completed job history unavailable')}
  finally{setBusy(false)}
 }
 async function downloadRunwayJobPlan(){
  setBusy(true);cancel.current=false;
  try{
   const plan=await buildRunwayClipJobPlan({...clipResultContext(),maximumClipSeconds:recoveryLimit});
   if(cancel.current)throw Error('Cancelled');
   const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download='vision-runway-clip-job-plan.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   setMessage('Downloaded revision-bound clip identities for future job reservations. No jobs, reservations or payments created.');
  }catch(e){setMessage(e instanceof Error?e.message:'Could not prepare clip job plan')}
  finally{setBusy(false)}
 }
 async function recoverClips(){
  setBusy(true);cancel.current=false;setRecoveredManifest(null);setCloudScenes('');
  if(cloudReview){setFiles([]);setPlan(null);setCloudReview(false)}
  try{
   const context={...clipResultContext(),maximumClipSeconds:recoveryLimit},client=browserClient();
   const verifySnapshot=async()=>{
    const owner=await requireStudioOwner(client);
    const saved=await client.from('studio_productions').select('storyboard,revision').eq('id',context.productionId).eq('project_id',context.projectId).eq('owner_id',owner).single();
    const current=saved.data?.storyboard?.scenes;
    if(saved.error||saved.data?.revision!==context.revision||!Array.isArray(current)||JSON.stringify(current.map((s:any)=>[s.id,s.description,s.duration]))!==JSON.stringify(context.scenes.map(s=>[s.id,s.description,s.duration])))throw Error('Storyboard changed. Reopen the production and match the clips again.');
   };
   const result=await recoverRunwayClipTimeline({context,history:recoveryHistory,assignments:recoveryAssignments,verifySnapshot,isCancelled:()=>cancel.current,onProgress:(done,total)=>setMessage('Recovering completed video '+(done+1)+' of '+total),importJob:async jobId=>{
    const response=await fetch('/api/runway-output-import?'+new URLSearchParams({productionId:context.productionId,jobId}),{method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Completed video unavailable for job '+jobId.slice(0,8)+'. Check provider output and private storage.');
    return response.json();
   }});
   setAssets(old=>Array.from(new Map([...old,...result.imported].map(a=>[a.id,a])).values()));
   setCloudScenes(result.entries.map(e=>e.id+' '+e.seconds).join('\n'));
   setRecoveredManifest(result.manifest);
   setMessage('Recovered '+result.entries.length+' clips · '+result.totalSeconds+' seconds. Timeline populated. Load private cloud scenes to review.');
  }catch(e){setMessage((e instanceof Error?e.message:'Recovery failed')+'. No partial timeline applied. Previously imported private videos may remain saved for retry.')}
  finally{setBusy(false)}
 }
 function downloadRecoveredManifest(){
  if(!recoveredManifest)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(recoveredManifest,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='vision-completed-cloud-clip-results.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function loadCloud(){
  setBusy(true);setMessage('Loading private scenes');cancel.current=false;
  setFiles([]);setPlan(null);setCloudReview(false);
  try{
   const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
   if(!uuid.test(cloudProject)||!uuid.test(cloudProduction))throw Error('Enter valid project and production IDs');
   const entries=cloudScenes.trim().split(/\r?\n/).map(line=>{const parts=line.trim().split(/\s+/);const seconds=Number(parts[1]);if(parts.length!==2||!uuid.test(parts[0])||!Number.isInteger(seconds)||seconds<1||seconds>15)throw Error('Each line must contain an asset ID and 1–15 planned seconds');return {id:parts[0],seconds}});
   if(entries.length>100||entries.reduce((n,e)=>n+e.seconds,0)>420)throw Error('Timeline exceeds limits');
   const loaded=new Map<string,File>();let bytes=0,verified=0;
   for(const entry of entries){
    if(cancel.current)throw Error('Cancelled');
    if(loaded.has(entry.id))continue;
    const query=new URLSearchParams({projectId:cloudProject,productionId:cloudProduction,assetId:entry.id});
    const response=await fetch('/api/private-render-video?'+query,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(30000)});
    const type=response.headers.get('Content-Type');
    if(!response.ok||(type!=='video/mp4'&&type!=='video/webm'))throw Error('Private video unavailable: '+entry.id);
    const blob=await response.blob();bytes+=blob.size;
    if(!blob.size||blob.size>25*1024*1024||bytes>128*1024*1024)throw Error('Cloud media exceeds preview size limits');
    if(response.headers.get('X-Vision-Checksum-Verified')==='true')verified++;
    loaded.set(entry.id,new File([blob],entry.id+(type==='video/mp4'?'.mp4':'.webm'),{type}));
   }
   if(cancel.current)throw Error('Cancelled');
   setFiles([...loaded.values()]);setPlan(entries.map(e=>({name:loaded.get(e.id)!.name,seconds:e.seconds})));setCloudReview(true);
   setMessage('Cloud clips loaded. '+verified+' of '+loaded.size+' files match a verified Runway archive checksum. Review the timeline before rendering.');
  }catch(e){setMessage(e instanceof Error?e.message:'Cloud retrieval failed')}finally{setBusy(false)}
 }
 async function render(){
  setBusy(true);setMessage('Preparing local video');cancel.current=false;
  const urls:string[]=[];const video=document.createElement('video');video.muted=true;video.playsInline=true;
  let audioContext:AudioContext|undefined;let audio:HTMLAudioElement|undefined;
  let stream:MediaStream|undefined;let recorder:MediaRecorder|undefined;
  try{
   const candidates=format==='mp4'?(music?['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2']:['video/mp4;codecs=avc1.42001f','video/mp4;codecs=avc1']):[music?'video/webm;codecs=vp8,opus':'video/webm;codecs=vp8'];
   const mime=typeof MediaRecorder==='undefined'?undefined:candidates.find(value=>MediaRecorder.isTypeSupported(value));
   if(!mime)throw Error(format==='mp4'?'H.264 MP4 recording is unavailable in this browser. Choose WebM or use the local MP4 renderer.':'This browser does not support WebM recording.');
   if(music){audioContext=new AudioContext();await audioContext.resume();}
   const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
   const ordered=plan?plan.map(entry=>{const matches=files.filter(file=>file.name===entry.name);if(matches.length!==1)throw Error('Select exactly one file named '+entry.name);return matches[0]}):files;
   const clips=ordered.map(f=>{const url=URL.createObjectURL(f);urls.push(url);return url});
   async function load(url:string){await new Promise<void>((ok,fail)=>{const timer=setTimeout(()=>fail(Error('Media load timed out')),15000);video.onloadeddata=()=>{clearTimeout(timer);ok()};video.onerror=()=>{clearTimeout(timer);fail(Error('Cannot decode clip'))};video.src=url;video.load()})}
   let total=0;
   const durations:number[]=[];
   for(const [i,url] of clips.entries()){await load(url);if(!Number.isFinite(video.duration)||video.duration<=0)throw Error('Invalid clip duration');const duration=plan?.[i].seconds??video.duration;if(video.duration+0.001<duration)throw Error('Clip shorter than planned: '+ordered[i].name);durations.push(duration);total+=duration;if(total>420)throw Error('Maximum total duration is seven minutes');}
   stream=canvas.captureStream(0);
   const captureTrack=stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
   if(typeof captureTrack.requestFrame!=='function')throw Error('Manual canvas frame capture is unavailable');
   if(music&&audioContext){
    audio=document.createElement('audio');const url=URL.createObjectURL(music);urls.push(url);
    const track=audio;
    await new Promise<void>((ok,fail)=>{const timer=setTimeout(()=>fail(Error('Soundtrack load timed out')),15000);track.onloadeddata=()=>{clearTimeout(timer);ok()};track.onerror=()=>{clearTimeout(timer);fail(Error('Cannot decode soundtrack'))};track.src=url;track.load()});
    if(!Number.isFinite(track.duration)||track.duration<total)throw Error('Soundtrack must cover the full video duration');
    const destination=audioContext.createMediaStreamDestination();const gain=audioContext.createGain();gain.gain.value=0.8;
    audioContext.createMediaElementSource(track).connect(gain).connect(destination);
    destination.stream.getAudioTracks().forEach(t=>stream!.addTrack(t));
   }
   recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2500000});
   const chunks:Blob[]=[];const rec=recorder;
   const finished=new Promise<Blob>((ok,fail)=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=()=>ok(new Blob(chunks,{type:format==='mp4'?'video/mp4':'video/webm'}));rec.onerror=()=>fail(Error('Recording failed'))});
   // Attach rejection handler immediately while playback is in progress.
   void finished.catch(()=>{});
   for(let i=0;i<clips.length;i++){
    if(cancel.current)throw Error('Cancelled');
    await load(clips[i]);setMessage('Rendering clip '+(i+1)+' of '+clips.length);
    const draw=()=>{ctx.fillStyle='black';ctx.fillRect(0,0,1280,720);const scale=Math.min(1280/video.videoWidth,720/video.videoHeight);const w=video.videoWidth*scale,h=video.videoHeight*scale;ctx.drawImage(video,(1280-w)/2,(720-h)/2,w,h);captureTrack.requestFrame()};
    await video.play();if(rec.state==='inactive')rec.start(1000);else rec.resume();draw();if(audio)await audio.play();
    await new Promise<void>((ok,fail)=>{let frame=0;let lastDraw=-Infinity;const start=performance.now();const tick=()=>{if(cancel.current||rec.state==='inactive'||performance.now()-start>(video.duration+30)*1000){cancelAnimationFrame(frame);fail(Error('Rendering interrupted'));return}if(video.ended||video.currentTime>=durations[i]){
      video.pause();
      // A short source may reach its end before the recorder has captured
      // its full interval. Keep sampling the last frame until that boundary.
      if(performance.now()-start>=durations[i]*1000){draw();ok();return}
    }const now=performance.now();if(now-lastDraw>=30){draw();lastDraw=now}frame=requestAnimationFrame(tick)};tick()});
    audio?.pause();rec.pause();
   }
   rec.stop();const blob=await finished;if(!blob.size)throw Error('Empty recording');
   const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='vision-local-preview.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setMessage(format.toUpperCase()+(music?' preview with soundtrack downloaded.':' silent preview downloaded.'));
  }catch(e){setMessage(e instanceof Error?e.message:'Rendering failed')}
  finally{audio?.pause();if(audio){audio.removeAttribute('src');audio.load()}if(audioContext)void audioContext.close().catch(()=>{});video.pause();if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(t=>t.stop());video.removeAttribute('src');video.load();urls.forEach(u=>URL.revokeObjectURL(u));setBusy(false)}
 }
 return <section className="monitorCard"><h2>Render a local video preview</h2><p>Experimental WebM or native MP4 export with optional soundtrack. MP4 requires browser H.264 support (and AAC for soundtracks). Source clip audio is discarded. Select clips in order, or import a local production manifest to use its ordering and planned durations. Keep this tab visible during rendering. Local rendering makes no AI provider calls; completed Runway recovery retrieves existing outputs separately.</p><details><summary>Load saved cloud scenes (experimental)</summary><p>Choose a saved project and production, then add video assets in timeline order. Archived Runway clips are checked against saved checksums when loaded. Review other uploads manually.</p><button disabled={busy} onClick={()=>void browseCloud('projects')}>Browse saved projects</button><label>Saved project<select disabled={busy} value={cloudProject} onChange={e=>void browseCloud('productions',e.target.value)}><option value="">Choose project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label><label>Saved production<select disabled={busy||!cloudProject} value={cloudProduction} onChange={e=>void browseCloud('assets',e.target.value)}><option value="">Choose production</option>{productions.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>{storyScenes.length>0&&<div><h3>Storyboard timeline</h3><details><summary>Recover completed Runway clips</summary><p>Use videos from jobs already completed and settled. Jobs recorded with exact clip identities are matched automatically. Older jobs without an identity still require manual matching; jobs linked to a different storyboard or clip cannot be assigned here. Recovery retrieves existing provider outputs and saves them privately. It does not submit jobs or authorize generation spending.</p><label>Maximum clip duration<select disabled={busy} value={recoveryLimit} onChange={e=>{setRecoveryLimit(Number(e.target.value));resetRecovery()}}><option value={5}>5 seconds</option><option value={10}>10 seconds</option><option value={15}>15 seconds</option></select></label><button disabled={busy||cloudRevision===null} onClick={()=>void downloadRunwayJobPlan()}>Download clip job plan · no generation</button><button disabled={busy||cloudRevision===null} onClick={()=>void loadRecoveryJobs()}>Load and match completed Runway jobs</button>{recoveryPlan&&<div><p>{recoveryPlan.jobs.length} eligible jobs · {recoveryPlan.slots.length} planned clips · {recoveryLinks?.linkedCount??0} automatically matched</p>{!!recoveryLinks?.stale&&<p>{recoveryLinks.stale} linked jobs belong to another storyboard or split size and are unavailable for this timeline.</p>}{!!recoveryLinks?.conflicts&&<p>{recoveryLinks.conflicts} clips have conflicting linked jobs. Review before selection.</p>}{recoveryPlan.jobs.length<recoveryPlan.slots.length&&<p>Not enough completed jobs for the full timeline.</p>}{recoveryPlan.slots.map(slot=><label key={slot.clipIndex}>Clip {slot.clipIndex+1}: {storyScenes.find(s=>s.id===slot.sceneId)?.description??slot.sceneId} · offset {slot.sceneOffsetSeconds}s · {slot.durationSeconds}s{recoveryLinks?.assignments[slot.clipIndex]&&recoveryAssignments[slot.clipIndex]===recoveryLinks.assignments[slot.clipIndex]?' · Linked job':''}<select disabled={busy} value={recoveryAssignments[slot.clipIndex]??''} onChange={e=>setRecoveryAssignments(old=>({...old,[slot.clipIndex]:e.target.value}))}><option value="">Choose completed job</option>{recoveryPlan.jobs.filter(job=>job.clipBinding===null||job.clipBinding===recoveryLinks?.slotKeys[slot.clipIndex]).map(job=><option key={job.id} value={job.id} disabled={Object.entries(recoveryAssignments).some(([index,value])=>Number(index)!==slot.clipIndex&&value===job.id)}>{job.id} · {job.updatedAt??'Date unavailable'} · settled &#36;{(job.actualChargeCents/100).toFixed(2)}</option>)}</select></label>)}<button disabled={busy||recoveryPlan.slots.some(slot=>!recoveryAssignments[slot.clipIndex])||new Set(Object.values(recoveryAssignments)).size!==recoveryPlan.slots.length} onClick={()=>void recoverClips()}>Recover videos and populate timeline</button>{recoveredManifest!==null&&<button disabled={busy} onClick={downloadRecoveredManifest}>Download completed clip results</button>}</div>}</details><p>For completed clip results supplied by a generation workflow, import a matching cloud results manifest. Split scenes are assembled in clip order. No provider is contacted.</p><button disabled={busy||cloudRevision===null} onClick={downloadClipResultsTemplate}>Download pending clip results template</button><label>Import completed cloud clip results<input type="file" accept=".json,application/json" disabled={busy||cloudRevision===null} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void importClipResults(file)}}/></label><p>Match each saved scene to its video. Scene order and duration come from the saved storyboard. For manual assignments, scenes longer than 15 seconds require clip splitting; the results import supports split scenes.</p>{storyScenes.map((scene,i)=><label key={i}>Scene {i+1}: {scene.description} ({scene.duration}s)<select disabled={busy} value={assignments[scene.id]??''} onChange={e=>setAssignments(old=>({...old,[scene.id]:e.target.value}))}><option value="">Choose matching video</option>{assets.map((a,j)=><option key={a.id} value={a.id}>Video {j+1} · {a.id.slice(0,8)}</option>)}</select></label>)}<button disabled={busy} onClick={()=>{if(storyScenes.length>100||new Set(storyScenes.map(s=>s.id)).size!==storyScenes.length||storyScenes.some(s=>!Number.isInteger(s.duration)||s.duration<1||s.duration>15||!assets.some(a=>a.id===assignments[s.id]))||storyScenes.reduce((n,s)=>n+s.duration,0)>420){setMessage('Assign every scene and use valid durations of 1–15 seconds, up to 420 seconds total.');return}setCloudScenes(storyScenes.map(s=>assignments[s.id]+' '+s.duration).join('\n'));setMessage('Storyboard timeline populated. Load private cloud scenes to preview.')}}>Populate timeline from storyboard</button><p>Cloud assignment saves advance the storyboard revision. Refresh planning reviews before future generation.</p><button disabled={busy||cloudRevision===null} onClick={()=>void syncMapping()}>Save scene assignments to cloud</button>{hasCloudMapping?<button disabled={busy||cloudRevision===null} onClick={()=>void syncMapping(true)}>Clear cloud assignments on all devices</button>:<><button disabled={busy||!mappingKey} onClick={saveMapping}>Save scene assignments on this browser</button><button disabled={busy||!mappingKey} onClick={()=>{try{localStorage.removeItem(mappingKey);setAssignments({});setCloudScenes('');if(cloudReview){setFiles([]);setPlan(null);setCloudReview(false)}setMessage('Saved browser assignments cleared.')}catch{setMessage('Unable to clear saved assignments')}}}>Clear saved browser assignments</button></>}</div>}<label>Saved video asset<select disabled={busy||!cloudProduction} value={selectedAsset} onChange={e=>setSelectedAsset(e.target.value)}><option value="">Choose video</option>{assets.map((a,i)=><option key={a.id} value={a.id}>Video {i+1} · {a.id.slice(0,8)} · {a.media_type}</option>)}</select></label><label>Planned seconds<input type="number" min={1} max={15} value={seconds} disabled={busy} onChange={e=>setSeconds(Number(e.target.value))}/></label><button disabled={busy||!selectedAsset||!Number.isInteger(seconds)||seconds<1||seconds>15} onClick={()=>setCloudScenes(s=>[s.trim(),selectedAsset+' '+seconds].filter(Boolean).join('\n'))}>Add video to timeline</button><label>Cloud scene asset IDs and seconds<textarea rows={4} value={cloudScenes} disabled={busy} onChange={e=>setCloudScenes(e.target.value)} placeholder="asset-uuid 5"/></label><button disabled={busy||!cloudProject||!cloudProduction||!cloudScenes.trim()} onClick={loadCloud}>Load private cloud scenes</button></details>{cloudReview&&<p>Manual cloud preview. Review the clip order and timing before export.</p>}<label>Import local production manifest<input aria-label="Preview production manifest" type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];setPlan(null);if(cloudReview)setFiles([]);setCloudReview(false);if(!file)return;try{
 if(file.size>1000000)throw Error('Manifest too large');
 const data=JSON.parse(await file.text());
 if(!Array.isArray(data.scenes)||!Array.isArray(data.results)||!data.assets||data.scenes.length<1||data.scenes.length>100||data.results.length!==data.scenes.length)throw Error('Expected a local manifest with one completed clip per scene');
 const ids=new Set<string>();let total=0;
 const entries=data.scenes.map((scene:{id:string;duration:number},i:number)=>{
 const result=data.results.find((v:{clipIndex:number})=>v.clipIndex===i);
 if(typeof scene.id!=='string'||!scene.id||ids.has(scene.id)||!Number.isInteger(scene.duration)||scene.duration<1||scene.duration>15||!result||result.status!=='completed'||result.sceneId!==scene.id||result.sceneOffsetSeconds!==0||result.durationSeconds!==scene.duration||typeof result.assetId!=='string'||!Object.hasOwn(data.assets,result.assetId))throw Error('Invalid scene or completed clip reference');
 ids.add(scene.id);const name=data.assets[result.assetId];if(typeof name!=='string'||!name||name.includes('/')||name.includes(String.fromCharCode(92)))throw Error('Use local filenames only');
 total+=scene.duration;return {name,seconds:scene.duration};
 });
 if(total>420)throw Error('Maximum total duration is seven minutes');
 if(data.audioTracks?.length)throw Error('Import a video-only manifest; select the soundtrack separately');
 setPlan(entries);setMessage('Manifest loaded. Select matching local video files.');
 }catch(err){setMessage(err instanceof Error?err.message:'Invalid manifest')}}}/></label>{plan&&<div><p>Manifest timeline: {plan.length} clips · {plan.reduce((n,c)=>n+c.seconds,0)} seconds</p><ol>{plan.map((c,i)=><li key={i}>{c.name} — {c.seconds}s</li>)}</ol><button disabled={busy} onClick={()=>setPlan(null)}>Clear manifest</button></div>}<input aria-label="Preview video clips" type="file" accept="video/*" multiple disabled={busy} onChange={e=>{setFiles(Array.from(e.target.files??[]));if(cloudReview){setPlan(null);setCloudReview(false)}}}/><label>Optional preview soundtrack<input aria-label="Preview soundtrack" type="file" accept="audio/*" disabled={busy} onChange={e=>setMusic(e.target.files?.[0]??null)}/></label><label>Export format<select aria-label="Preview export format" disabled={busy} value={format} onChange={e=>setFormat(e.target.value==='mp4'?'mp4':'webm')}><option value="webm">WebM (VP8)</option><option value="mp4">MP4 (H.264)</option></select></label><ol>{files.map((f,i)=><li key={i}>{f.name}</li>)}</ol><button disabled={busy||!files.length||files.length>100} onClick={render}>{music?'Render and download with soundtrack':'Render and download silent preview'}</button>{busy&&<button onClick={()=>{cancel.current=true}}>Cancel</button>}<p role="status">{message}</p></section>
}
