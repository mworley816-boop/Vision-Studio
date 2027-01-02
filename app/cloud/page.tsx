"use client";
import {DialogueDirection} from '../../components/DialogueDirection';
import {RunwayPilot} from '../../components/RunwayPilot';
import {useEffect,useRef,useState} from 'react';
import {previewGrokLiteBudget} from '../../lib/cloud/grok-lite-budget.mjs';
import {Clapperboard,Music2,Film,Layers3,ShieldCheck,Plus,FolderOpen,LogOut,Image as ImageIcon,ExternalLink} from 'lucide-react';
import {browserClient} from '../../lib/cloud/browser';
import {BibleEditor,StoryboardEditor} from '../../components/VisualEditor';
import {VoiceLibrary} from '../../components/VoiceLibrary';
import {DirectorEditor} from '../../components/DirectorEditor';
import {GenerationPreflight} from '../../components/GenerationPreflight';
import {RunwayJobMonitor} from '../../components/RunwayJobMonitor';
import {ProductionConsole} from '../../components/ProductionConsole';
import {normalizeBible,normalizeStoryboard} from '../../lib/visual-editor.mjs';
import {previewSavedStoryboardBudget} from '../../lib/cloud/runway-saved-storyboard-budget.mjs';
import {explainStoryboardBudget} from '../../lib/cloud/storyboard-budget-guidance.mjs';
import {compareSavedStoryboardModels} from '../../lib/cloud/storyboard-model-comparison.mjs';
import {createCloudProject,listCloudProjects,uploadPrivateAsset,loadCloudProject,listCloudProductions,saveVisualBible,saveStoryboard,listPrivateAssets,getPrivateAssetUrl} from '../../lib/cloud/studio-cloud.mjs';
type Project={id:string,title:string,kind:string};
type MediaAsset={id:string,storage_path:string,media_type:string,created_at:string};
const getReferencePreviewUrl=(asset:{id:string,media_type:string,storage_path:string,created_at:string})=>getPrivateAssetUrl(browserClient(),asset);
const views=['Storyboard','Media','Voices','Preview','Budget','Tools'] as const;
type View=typeof views[number];
export default function CloudWorkspace(){
 const [view,setView]=useState<View>('Storyboard');
 const [loadingProjects,setLoadingProjects]=useState(true);
 const [signedOut,setSignedOut]=useState(false);
 const [library,setLibrary]=useState(true);
 const [creating,setCreating]=useState(false);
 const estimateVersion=useRef(0);const [verification,setVerification]=useState('');const [savedEstimate,setSavedEstimate]=useState('');const [reviewedRate,setReviewedRate]=useState('');const [litePreview,setLitePreview]=useState('');const [litePlan,setLitePlan]=useState('');const [liteResolution,setLiteResolution]=useState('480p');const [liteBusy,setLiteBusy]=useState(false);const [budgetGuidance,setBudgetGuidance]=useState('');const [modelComparison,setModelComparison]=useState<{modelKey:string;estimatedCents:number;withinCap:boolean}[]>([]);const [savedEstimateBreakdown,setSavedEstimateBreakdown]=useState<{label:string;cents:number}[]>([]);const [savedModel,setSavedModel]=useState('gen4_turbo');const [estimateBusy,setEstimateBusy]=useState(false);const [estimateRetries,setEstimateRetries]=useState('0');const [estimateAssetCents,setEstimateAssetCents]=useState('0');const [estimateAudioCents,setEstimateAudioCents]=useState('0');const [estimateOtherCents,setEstimateOtherCents]=useState('0');const [assets,setAssets]=useState<MediaAsset[]>([]),[selected,setSelected]=useState<string|null>(null),[bible,setBible]=useState<any>({}),[bibleRevision,setBibleRevision]=useState(0),[productions,setProductions]=useState<any[]>([]),[activeProduction,setActiveProduction]=useState<string|null>(null),[storyboard,setStoryboard]=useState<any>({scenes:[]}),[storyRevision,setStoryRevision]=useState(0),[projects,setProjects]=useState<Project[]>([]),[title,setTitle]=useState(''),[kind,setKind]=useState('music'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 function invalidateSavedEstimate(){estimateVersion.current+=1;setLitePreview('');setReviewedRate('');setLitePlan('');setSavedEstimate('');setSavedEstimateBreakdown([]);setBudgetGuidance('');setModelComparison([])}
 async function refresh(){const data=await listCloudProjects(browserClient());setProjects(data)}
 useEffect(()=>{refresh().catch(e=>{setSignedOut(e.message==='Sign in required');setMessage(e.message)}).finally(()=>setLoadingProjects(false))},[]);
 const currentVoiceProject=useRef(selected);
 currentVoiceProject.current=selected;
 async function openProject(id:string){try{const [project,items,media]=await Promise.all([loadCloudProject(browserClient(),id),listCloudProductions(browserClient(),id),listPrivateAssets(browserClient(),id)]);setSelected(id);setBible(normalizeBible(project.visual_bible));setBibleRevision(project.revision);setProductions(items);setAssets(media);setActiveProduction(null);setVerification('');invalidateSavedEstimate();setLibrary(false);setView('Storyboard');setMessage('');window.scrollTo(0,0)}catch(e){setMessage(e instanceof Error?e.message:'Unable to open project')}}
 async function setOpening(assetId:string|null,replace=false){
  if(!selected||busy)return;
  setBusy(true);
  try{
   const client=browserClient();
   const current=await loadCloudProject(client,selected);
   if(current.revision!==bibleRevision||JSON.stringify(normalizeBible(current.visual_bible))!==JSON.stringify(bible))
    throw Error('Save Visual Bible edits or reload the project first.');
   const next={...current.visual_bible};
   if(assetId)next.seriesOpening={assetId,...(replace?{productionId:activeProduction,sceneId:storyboard.scenes[0].id}:{})};
   else delete next.seriesOpening;
   const saved=await saveVisualBible(client,{projectId:selected,visualBible:next,revision:bibleRevision});
   if(currentVoiceProject.current!==selected)return;
   setBible(normalizeBible(next));setBibleRevision(saved.revision);invalidateSavedEstimate();
   setMessage(assetId?'Series opening saved for this project.':'Series opening removed.');
  }catch(e){setMessage(e instanceof Error?e.message:'Opening update failed.')}
  finally{setBusy(false)}
 }
 async function saveBible(){if(!selected)return;try{const result=await saveVisualBible(browserClient(),{projectId:selected,visualBible:bible,revision:bibleRevision});setBibleRevision(result.revision);invalidateSavedEstimate();setMessage('Visual Bible saved securely')}catch(e){setMessage(e instanceof Error?e.message:'Invalid JSON')}}
 async function changeProductionMode(mode:'auto'|'approval'){
  if(!selected||!activeProduction||busy)return;
  setBusy(true);
  try{
   const client=browserClient();
   const {data,error}=await client.from('studio_productions')
    .update({mode,revision:storyRevision+1})
    .eq('id',activeProduction).eq('project_id',selected).eq('revision',storyRevision)
    .select('revision,mode').single();
   if(error||data?.revision!==storyRevision+1||data.mode!==mode)throw Error('Mode was not saved. Reopen the latest production and try again.');
   setProductions(old=>old.map(item=>item.id===activeProduction?{...item,...data}:item));
   setStoryRevision(data.revision);invalidateSavedEstimate();setVerification('');
   setMessage('Production mode saved. No spending authorized.');
  }catch(e){setMessage(e instanceof Error?e.message:'Unable to save mode')}
  finally{setBusy(false)}
 }
 async function saveScenes(document?:any){if(!selected||!activeProduction)return;try{const scenes=normalizeStoryboard(document??storyboard);const result=await saveStoryboard(browserClient(),{projectId:selected,productionId:activeProduction,storyboard:scenes,revision:storyRevision});setProductions(old=>old.map(item=>item.id===activeProduction?{...item,storyboard:scenes,revision:result.revision}:item));setStoryboard(scenes);setStoryRevision(result.revision);invalidateSavedEstimate();setMessage(`Storyboard saved securely · ${scenes.scenes.length} scene(s). Recalculate the saved estimate to include changes.`)}catch(e){setMessage(e instanceof Error?e.message:'Invalid JSON')}}
 async function verifySavedStoryboard(){if(!selected||!activeProduction)return;setBusy(true);setVerification('');try{const [saved,project,media]=await Promise.all([listCloudProductions(browserClient(),selected),loadCloudProject(browserClient(),selected),listPrivateAssets(browserClient(),selected)]);const production=saved.find(item=>item.id===activeProduction);if(!production)throw Error('Production not found on server');const scenes=normalizeStoryboard(production.storyboard?.scenes?production.storyboard:{scenes:Array.isArray(production.storyboard)?production.storyboard:[]}).scenes;const total=scenes.reduce((sum:number,scene:any)=>sum+Number(scene.duration||0),0);const refs=new Set(media.filter(asset=>asset.media_type.startsWith('image/')).map(asset=>asset.id));const bibleOnServer=normalizeBible(project.visual_bible);const missingSceneRefs=scenes.filter((scene:any)=>scene.referenceAssetId&&!refs.has(scene.referenceAssetId)).length;const missingBibleRefs=[...bibleOnServer.characters,...bibleOnServer.locations].filter((record:any)=>record.referenceAssetId&&!refs.has(record.referenceAssetId)).length;const invalid=scenes.filter((scene:any)=>!scene.description?.trim()||!Number.isFinite(scene.duration)||scene.duration<=0).length;setVerification(`Server saved: ${scenes.length} scenes · ${total} seconds · ${invalid} invalid descriptions/durations · ${missingSceneRefs} missing scene images · ${missingBibleRefs} missing Visual Bible images. ${scenes.length===12&&total===180&&invalid===0&&missingSceneRefs===0&&missingBibleRefs===0?'12-scene plan verified.':'Review discrepancies before approval.'} This is a read-only check; unsaved edits are not included.`)}catch(e){setVerification(e instanceof Error?e.message:'Server verification unavailable')}finally{setBusy(false)}}
 async function estimateSavedStoryboard(){
  if(!selected||!activeProduction||estimateBusy)return;
  setEstimateBusy(true);invalidateSavedEstimate();const estimateRequest=estimateVersion.current;
  try{
   const saved=await listCloudProductions(browserClient(),selected);
   if(estimateRequest!==estimateVersion.current)return;
   const item=saved.find(p=>p.id===activeProduction);
   if(!item)throw Error('Saved production not found');
   const scenes=normalizeStoryboard(item.storyboard?.scenes?item.storyboard:{scenes:Array.isArray(item.storyboard)?item.storyboard:[]}).scenes;
   const kind=projects.find(p=>p.id===selected)?.kind==='series'?'episode':'music';
   const values=[estimateRetries,estimateAssetCents,estimateAudioCents,estimateOtherCents];
   if(values.some(v=>!/^[0-9]{1,7}$/.test(v)))throw Error('Enter whole-number retry and cost values');
   const liteOptions=['480p','720p'].map(resolution=>previewGrokLiteBudget({kind,scenes,resolution,retries:Number(estimateRetries),extrasCents:Number(estimateAssetCents)+Number(estimateAudioCents)+Number(estimateOtherCents),spentCents:item.spent_cents??0,reservedCents:item.reserved_cents??0}));
   setLitePreview(liteOptions.filter(x=>x.status==='reference_only').map(x=>'Grok Lite '+x.resolution+': USD '+((x.estimatedCents??0)/100).toFixed(2)+' · '+x.clips+' clips · '+(x.withinCap?'Within cap':'Over cap')).join(' | '));
   const result=previewSavedStoryboardBudget({production:{kind,scenes,spentCents:item.spent_cents??0,reservedCents:item.reserved_cents??0},modelKey:savedModel,retriesPerClip:Number(estimateRetries),assetCents:Number(estimateAssetCents),audioCents:Number(estimateAudioCents),otherCents:Number(estimateOtherCents)});
   if(result.status!=='saved_storyboard_reference_only'){setSavedEstimate('Estimate blocked · '+String(result.reason||'Review saved scenes'));return;}
   if(!Number.isSafeInteger(result.estimatedCents)||!Number.isSafeInteger(result.remainingCents)||!Number.isSafeInteger(result.originalSceneCount)||!Number.isSafeInteger(result.estimatedClipCount)||!Number.isSafeInteger(result.totalGeneratedSeconds)||typeof result.withinCap!=='boolean')throw Error('Invalid reference estimate');
   if(result.providerCalled!==false||result.jobCreated!==false||result.paymentAuthorized!==false||result.generationEnabled!==false)throw Error('Unexpected safety response');
   const comparison=compareSavedStoryboardModels({production:{kind,scenes,spentCents:item.spent_cents??0,reservedCents:item.reserved_cents??0},retriesPerClip:Number(estimateRetries),assetCents:Number(estimateAssetCents),audioCents:Number(estimateAudioCents),otherCents:Number(estimateOtherCents)});
   if(comparison.providerCalled!==false||comparison.paymentAuthorized!==false)throw Error('Unsafe model comparison');
   setModelComparison(comparison.options.filter((x):x is typeof x & {estimatedCents:number;withinCap:boolean}=>x.status==='reference_only'&&typeof x.estimatedCents==='number'&&typeof x.withinCap==='boolean').map(x=>({modelKey:x.modelKey,estimatedCents:x.estimatedCents,withinCap:x.withinCap})).sort((a,b)=>a.estimatedCents-b.estimatedCents));
   const guidance=explainStoryboardBudget(result);
   if(guidance.providerCalled!==false||guidance.paymentAuthorized!==false)throw Error('Unsafe budget guidance');
   setBudgetGuidance(guidance.status==='over_budget'?'Reference estimate exceeds remaining budget by USD '+((guidance.overByCents??0)/100).toFixed(2)+'. Largest estimated category: '+guidance.largestCategory+'. Planning options: '+(guidance.suggestions??[]).join('; ')+'. These changes do not authorize generation.':'Reference estimate fits the remaining budget, but live pricing and provider compatibility are still unverified.');
   setSavedEstimateBreakdown([{label:'Video generation (including retries)',cents:result.breakdown.videoCents},{label:'Image and asset allowance',cents:result.breakdown.assetCents},{label:'Audio allowance',cents:result.breakdown.audioCents},{label:'Other costs',cents:result.breakdown.otherCents},{label:'Already spent',cents:result.breakdown.spentCents},{label:'Already reserved',cents:result.breakdown.reservedCents},{label:'Budget remaining after estimate',cents:result.breakdown.availableAfterEstimateCents}]);
   setSavedEstimate('Saved storyboard: '+result.originalSceneCount+' scenes · '+result.estimatedClipCount+' estimated clips · '+result.retriesPerClip+' retries per clip · '+result.totalGeneratedSeconds+' generated seconds · USD '+((result.estimatedCents??0)/100).toFixed(2)+' reference cost · '+(result.withinCap?'Within remaining budget':'Over remaining budget')+'. No charge. Not a live provider quote. Unsaved edits excluded.');
   try{
    const response=await fetch('/api/runway-reviewed-rate',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({modelKey:savedModel,seconds:result.totalGeneratedSeconds})});
    const rate=await response.json();
    if(estimateRequest!==estimateVersion.current)return;
    if(!response.ok||rate.status!=='rate_evidence_preview_only'||rate.modelKey!==savedModel||rate.currency!=='USD'||rate.requiresJobQuote!==true||rate.generationEnabled!==false||rate.providerCalled!==false||rate.jobCreated!==false||rate.paymentAuthorized!==false||!Number.isSafeInteger(rate.estimatedCents)||rate.estimatedCents<1||!Number.isSafeInteger(rate.expiresAtMs)||rate.expiresAtMs<=Date.now()){setReviewedRate('Reviewed rate unavailable or expired · generation remains disabled.');return;}
    const total=rate.estimatedCents+result.breakdown.assetCents+result.breakdown.audioCents+result.breakdown.otherCents;
    const available=item.budget_cents-result.breakdown.spentCents-result.breakdown.reservedCents;
    if(!Number.isSafeInteger(total)||!Number.isSafeInteger(available)||available<0)throw Error('Invalid budget');
    setReviewedRate('Reviewed rate preview: USD '+(total/100).toFixed(2)+' including entered extras · '+(total<=available?'Within saved budget':'Over saved budget')+' · evidence expires '+new Date(rate.expiresAtMs).toLocaleString()+'. Not a job quote or spending approval.');
   }catch{if(estimateRequest===estimateVersion.current)setReviewedRate('Reviewed rate unavailable · generation remains disabled.');}
  }catch(e){if(estimateRequest===estimateVersion.current)setSavedEstimate(e instanceof Error?e.message:'Saved storyboard estimate unavailable');}
  finally{setEstimateBusy(false);}
 }
 async function prepareLitePlan(){
 if(!selected||!activeProduction||liteBusy)return;
 invalidateSavedEstimate();const version=estimateVersion.current;setLiteBusy(true);
 try{
 const values=[estimateRetries,estimateAssetCents,estimateAudioCents,estimateOtherCents];
 if(values.some(v=>!/^[0-9]{1,7}$/.test(v))||Number(estimateRetries)>10)throw Error('Enter valid whole-number costs and 0–10 retries');
 const response=await fetch('/api/grok-lite-plan',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:selected,productionId:activeProduction,projectRevision:bibleRevision,productionRevision:storyRevision,resolution:liteResolution,retries:Number(estimateRetries),extrasCents:values.slice(1).reduce((sum,v)=>sum+Number(v),0)})});
 const plan=await response.json();
 if(version!==estimateVersion.current)return;
 if(!response.ok||plan.status!=='request_manifest_preview_only')throw Error('Plan blocked. Check saved approvals, revisions, starting images and reference budget.');
 if(plan.generationEnabled!==false||plan.providerCalled!==false||plan.jobCreated!==false||plan.paymentAuthorized!==false||plan.requiresJobQuote!==true||plan.assetMetadataChecked!==true||plan.storageBytesVerified!==true||plan.projectRevision!==bibleRevision||plan.productionRevision!==storyRevision||!Array.isArray(plan.requests)||!Number.isSafeInteger(plan.budget?.estimatedCents))throw Error('Plan response could not be verified');
 setLitePlan(plan.requests.length+' clips prepared · USD '+(plan.budget.estimatedCents/100).toFixed(2)+' reference estimate. Private image access and file signatures checked; spending ledger not verified. No job or payment created.');
 }catch(e){if(version===estimateVersion.current)setLitePlan(e instanceof Error?e.message:'Plan unavailable');}finally{setLiteBusy(false);}
 }
 async function add(e:React.FormEvent){e.preventDefault();setBusy(true);try{await createCloudProject(browserClient(),{title,kind});setTitle('');await refresh();setCreating(false);setMessage('Project saved. Open it to add your first production.')}catch(e){setMessage(e instanceof Error?e.message:'Error')}finally{setBusy(false)}}
 async function addProduction(project:Project){const name=window.prompt('Production title');if(!name?.trim())return;setBusy(true);try{const response=await fetch('/api/productions',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:project.id,title:name.trim(),kind:project.kind==='series'?'episode':'music'})});const payload=await response.json();if(!response.ok||payload.status!=='created'||!payload.production)throw new Error(payload.error||'Production creation unavailable');const result=payload.production;setMessage(`Created ${name.trim()} with a ${(result.budget_cents/100).toFixed(2)} limit · AI generation disabled`);if(selected===project.id)await openProject(project.id)}catch(e){setMessage(e instanceof Error?e.message:'Unable to create production')}finally{setBusy(false)}}
 async function openAsset(asset:MediaAsset){const preview=window.open('','_blank');if(preview){preview.opener=null;preview.document.title='Opening private media…';preview.document.body.textContent='Preparing secure media preview…'}try{const url=await getPrivateAssetUrl(browserClient(),asset);if(preview&&!preview.closed){preview.location.replace(url);setMessage('Private media opened in a new tab')}else{setMessage('Your browser blocked the preview tab. Tap Open again and allow pop-ups for Vision Studio.')}}catch(e){if(preview&&!preview.closed)preview.close();setMessage(e instanceof Error?e.message:'Unable to open asset')}}
 async function upload(project:Project,file?:File){if(!file)return;try{await uploadPrivateAsset(browserClient(),{projectId:project.id,file});if(selected===project.id)setAssets(await listPrivateAssets(browserClient(),project.id));setMessage('Uploaded privately')}catch(e){setMessage(e instanceof Error?e.message:'Upload failed')}}
 const project=projects.find(p=>p.id===selected);
 const production=productions.find(item=>item.id===activeProduction);
 if(loadingProjects)return <main className="accessPage"><p role="status">Opening your workspace…</p></main>;
 if(signedOut)return <main className="accessPage"><section className="accessCard"><div className="accessBrand"><Clapperboard/>VISION STUDIO</div><h1>Private workspace</h1><p>Sign in to see your saved projects.</p><a className="goldAction" href="/login">Sign in</a></section></main>;
 const notice=message&&<p role="status" className="cloud-notice">{message}</p>;
 return <div className={library?"shell cloud-shell":"shell cloud-shell inProject"}><aside className="sidebar"><div className="brand"><Clapperboard size={31}/><div><strong>VISION STUDIO</strong><small>PRIVATE CREATIVE SUITE</small></div></div><nav className="nav" aria-label="Studio navigation"><a className="active" href="/cloud" onClick={e=>{e.preventDefault();setLibrary(true);setMessage('')}}><Layers3 size={19}/>Projects</a><a href="/"><FolderOpen size={19}/>Local Drafts</a><a href="/generate">Video &amp; voice</a></nav><div className="sidefoot"><ShieldCheck size={17}/> Private workspace</div></aside><main className="cloud-main">
 <header className="cloud-topbar">
  {library?<span className="eyebrow">Private workspace</span>:<button className="smallAction" onClick={()=>{setLibrary(true);setMessage('')}}>← All projects</button>}
 <button className="smallAction" onClick={async()=>{await browserClient().auth.signOut();window.location.assign('/login')}}><LogOut size={15}/> Sign out</button></header>
 {notice}
 {library&&<section className="focusHome">
  <div className="focusTitle"><h1>My projects</h1>
  {projects.length>0&&<button className="goldAction" onClick={()=>setCreating(!creating)} aria-expanded={creating}>{creating?'Cancel':'+ New project'}</button>}</div>
  {projects.length===0&&<p>Give your first project a name and choose a format.</p>}
  {(creating||projects.length===0)&&<form className="cloud-create" onSubmit={add}><input aria-label="Project title" placeholder="New project name" required value={title} onChange={e=>setTitle(e.target.value)}/><select aria-label="Project type" value={kind} onChange={e=>setKind(e.target.value)}><option value="music">Music video</option><option value="series">Animated series</option></select><button className="create" disabled={busy}><Plus size={17}/> Create project</button></form>}
  <p className="capLine">Music video · $5 cap &nbsp; / &nbsp; Episode · $20 cap</p>
  <section className="projectGrid cloud-projects">{projects.map(project=><article key={project.id} className="project cloud-project"><div className="projectIcon">{project.kind==='series'?<Film/>:<Music2/>}</div><h2>{project.title}</h2><p>{project.kind==='series'?'7-minute episodes · $20 cap':'3-minute music videos · $5 cap'}</p><div className="cloud-actions"><button className="goldAction" disabled={busy} onClick={()=>project.id===selected?setLibrary(false):openProject(project.id)}>Open workspace</button></div></article>)}</section>
 </section>}
 {selected&&project&&<div key={selected} hidden={library}>
  <div className="focusTitle"><h1>{project.title}</h1><span className="capLine">{project.kind==='music'?'$5 video cap':'$20 episode cap'}</span></div>
  <section className="pickProduction">
   <h2>Productions</h2>
   {!productions.length&&<p>Create a production to start your storyboard.</p>}
   <div className="pickList">{productions.map(item=><button key={item.id} disabled={busy} aria-pressed={activeProduction===item.id} onClick={()=>{if(activeProduction===item.id)return;setView('Storyboard');setMessage('');setActiveProduction(item.id);setVerification('');invalidateSavedEstimate();setStoryboard(normalizeStoryboard(item.storyboard?.scenes?item.storyboard:{scenes:Array.isArray(item.storyboard)?item.storyboard:[]}));setStoryRevision(item.revision)}}>{item.title} · ${item.budget_cents/100}</button>)}<button className={productions.length?'smallAction':'goldAction'} disabled={busy} onClick={()=>addProduction(project)}>+ New production</button></div>
  </section>
  <nav aria-label="Workspace tools" className="focusNav">
   {views.filter(v=>production||v==='Media').map(v=><button key={v} aria-pressed={view===v} onClick={()=>{setView(v);setMessage('')}}>{v==='Storyboard'?'Scenes':v}</button>)}
  </nav>
  <section className="cloud-editor biblePanel" hidden={!production&&view!=='Media'}>
  <div hidden={view!=='Media'}>
   <label className="cloud-upload">Upload media<input type="file" accept="audio/*,image/png,image/jpeg,image/webp,video/mp4" onChange={e=>upload(project,e.target.files?.[0])}/></label>
   {activeProduction&&<p>Series opening · Select a private MP4 with sound to start every episode in Make a movie. Replacing scene 1 applies only to this production. New episodes keep all story scenes.</p>}
   <div className="cloud-media"><h2><ImageIcon size={21}/> Project media library</h2><p className="muted">Private uploads for this project. Open media using a temporary secure link.</p>{assets.length===0?<p className="muted">No media uploaded yet.</p>:<div className="cloud-media-grid">{assets.map(asset=><article key={asset.id} className="cloud-media-item"><span className="cloud-media-icon"><ImageIcon size={22}/></span><div><strong>{asset.media_type.startsWith("image/")?"Image":asset.media_type.startsWith("audio/")?"Audio":"Video"}</strong><small>{new Date(asset.created_at).toLocaleDateString()}</small></div><button className="smallAction" onClick={()=>openAsset(asset)}><ExternalLink size={14}/> Open</button>
   {asset.media_type==='video/mp4'&&activeProduction&&<div>
    {bible.seriesOpening?.assetId===asset.id?<><strong>Series opening</strong>
     <button disabled={busy} onClick={()=>setOpening(null)}>Remove opening</button></>:<>
     <button disabled={busy} onClick={()=>setOpening(asset.id)}>Use as series opening</button>
     {storyboard.scenes?.length>1&&<button disabled={busy} onClick={()=>setOpening(asset.id,true)}>Use as series opening and replace scene 1 here</button>}
    </>}
   </div>}</article>)}</div>}</div><BibleEditor value={bible} onChange={setBible} onSave={saveBible} assets={assets} onGetReferenceUrl={getReferencePreviewUrl}/>
  </div>
  {view==='Voices'&&<a href="/elevenlabs" target="_blank" rel="noopener noreferrer">Check ElevenLabs voices ↗</a>}
  {view==='Voices'&&activeProduction&&<DialogueDirection key={activeProduction} board={storyboard} change={setStoryboard} save={()=>saveScenes(storyboard)}/>}
  {view==='Voices'&&selected&&<VoiceLibrary key={selected} bible={bible} storyboard={storyboard} assets={assets} url={getReferencePreviewUrl} upload={async file=>{
    const client=browserClient();
    const data=await uploadPrivateAsset(client,{projectId:selected,file});
    const media=await listPrivateAssets(client,selected);
    if(currentVoiceProject.current!==selected)throw Error('Project changed.');
    setAssets(media);
    const asset=media.find((a:MediaAsset)=>a.id===data.id);
    if(!asset)throw Error('Could not verify private sample.');
    return asset;
  }} save={async next=>{
    const client=browserClient();
    const current=await loadCloudProject(client,selected);
    if(current.revision!==bibleRevision)throw Error('Project changed. Reopen the project before locking.');
    if(JSON.stringify(normalizeBible(current.visual_bible))!==JSON.stringify(bible))throw Error('Save Visual Bible changes in Media before locking.');
    const result=await saveVisualBible(client,{projectId:selected,visualBible:next,revision:bibleRevision});
    if(currentVoiceProject.current!==selected)return;
    setBible(next);setBibleRevision(result.revision);invalidateSavedEstimate();setMessage('Voice locked for this project');
  }}/>}
  <div hidden={view!=='Storyboard'}>
   <details className="focusFold"><summary>Draft scenes with AI Director</summary>{activeProduction&&<DirectorEditor key={activeProduction} kind={projects.find(p=>p.id===selected)?.kind==='series'?'series':'music'} bible={bible} onApply={setStoryboard}/>} </details>
   {activeProduction&&<StoryboardEditor key={activeProduction} value={storyboard} onChange={setStoryboard} onSave={saveScenes} characters={normalizeBible(bible).characters} locations={normalizeBible(bible).locations} assets={assets} onGetReferenceUrl={getReferencePreviewUrl}/>}{activeProduction&&<div style={{marginTop:16}}><button className="smallAction" disabled={busy} onClick={verifySavedStoryboard}>Verify saved storyboard and visual references · No charge</button>{verification&&<p role="status" className="cloud-notice">{verification}</p>}</div>}
   <button className="goldAction" onClick={()=>{setView('Preview');window.scrollTo(0,0)}}>Preview saved scenes →</button>
  </div>
  <div hidden={view!=='Preview'}>{activeProduction&&<ProductionConsole key={activeProduction+':'+bibleRevision+':'+storyRevision} projectId={selected} productionId={activeProduction}/>} </div>
  <div hidden={view!=='Budget'}>
   {activeProduction&&<section><label>Saved production mode<select disabled={busy} value={productions.find(item=>item.id===activeProduction)?.mode??'approval'} onChange={e=>void changeProductionMode(e.target.value==='auto'?'auto':'approval')}>
 <option value="approval">Approve each clip</option><option value="auto">Automatic after production approval</option>
 </select></label><p>Changing mode saves a new revision. It never authorizes spending.</p><h3>Saved storyboard budget · No charge</h3><p className="muted">Loads the latest saved scenes from your authenticated cloud workspace. Unsaved editor changes are excluded. Long scenes are divided into estimated clips of at most 30 seconds.</p><label>Reference model <select value={savedModel} onChange={e=>{setSavedModel(e.target.value);invalidateSavedEstimate()}}><option value="gen4_turbo">Gen-4 Turbo</option><option value="gen4.5">Gen-4.5</option><option value="wan3_480p">WAN 3 · 480p</option><option value="wan3_720p">WAN 3 · 720p</option><option value="wan3_1080p">WAN 3 · 1080p</option></select></label><div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:8}}>
<label>Retries per clip <input type="number" min="0" max="10" step="1" value={estimateRetries} onChange={e=>{setEstimateRetries(e.target.value);invalidateSavedEstimate()}}/></label>
<label>Image/assets (cents) <input type="number" min="0" step="1" value={estimateAssetCents} onChange={e=>{setEstimateAssetCents(e.target.value);invalidateSavedEstimate()}}/></label>
<label>Audio (cents) <input type="number" min="0" step="1" value={estimateAudioCents} onChange={e=>{setEstimateAudioCents(e.target.value);invalidateSavedEstimate()}}/></label>
<label>Other costs (cents) <input type="number" min="0" step="1" value={estimateOtherCents} onChange={e=>{setEstimateOtherCents(e.target.value);invalidateSavedEstimate()}}/></label>
</div><button type="button" className="smallAction" disabled={estimateBusy} onClick={estimateSavedStoryboard}>{estimateBusy?'Estimating…':'Estimate latest saved storyboard · No charge'}</button>{savedEstimate&&<p role="status">{savedEstimate}</p>}{reviewedRate&&<p role="status">{reviewedRate}</p>}{litePreview&&<p role="status">{litePreview} · Reference only, includes start-frame fees and entered extras; not a job quote.</p>}{budgetGuidance&&<p role="status">{budgetGuidance}</p>}{modelComparison.length>0&&<details><summary>Compare Runway reference models · No charge</summary><p className="muted">Published reference rates only. Model availability, clip duration limits, audio capabilities, and live pricing are unverified. A lower estimate does not mean a model can execute this storyboard.</p><table><thead><tr><th>Model</th><th>Estimated USD</th><th>Budget</th></tr></thead><tbody>{modelComparison.map(m=><tr key={m.modelKey}><th scope="row">{m.modelKey}</th><td>{(m.estimatedCents/100).toFixed(2)}</td><td>{m.withinCap?'Within reference cap':'Over reference cap'}</td></tr>)}</tbody></table></details>}{savedEstimateBreakdown.length>0&&<table><caption>Reference cost breakdown · USD</caption><tbody>{savedEstimateBreakdown.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{(row.cents/100).toFixed(2)}</td></tr>)}</tbody></table>}<p className="muted">Reference rates only. No provider request, generation, approval, or payment. Includes only the retry and extra-cost amounts you enter; taxes and unentered fees are excluded.</p></section>}{activeProduction&&<section style={{marginTop:16,padding:14,border:'1px solid #856b87',borderRadius:12}}><h3>Prepare Grok Lite clips · No charge</h3><p className="muted">Uses saved approved scenes and project image registrations. Uses retry and extra-cost inputs above. Save changes first.</p><label>Resolution <select value={liteResolution} onChange={e=>{setLiteResolution(e.target.value);invalidateSavedEstimate()}}><option value="480p">480p</option><option value="720p">720p</option></select></label> <button type="button" className="smallAction" disabled={liteBusy} onClick={prepareLitePlan}>{liteBusy?'Preparing…':'Prepare saved clips · No charge'}</button>{litePlan&&<p role="status">{litePlan}</p>}</section>}
  </div>
  <div hidden={view!=='Tools'}><details className="focusFold"><summary>Runway job history</summary>{activeProduction&&<RunwayJobMonitor productionId={activeProduction}/>}</details>{activeProduction&&<a href={'/character-test?production='+activeProduction}>Scene 6 character test</a>}{activeProduction&&<RunwayPilot key={activeProduction+'-pilot'} projectId={selected} productionId={activeProduction}/>}{activeProduction&&<GenerationPreflight key={activeProduction} projectId={selected} productionId={activeProduction}/>}</div>
  </section>
  <footer>Paid generation requires explicit approval and a one-time permit.</footer>
 </div>}
 </main></div>
}
