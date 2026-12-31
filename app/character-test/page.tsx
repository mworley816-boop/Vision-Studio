'use client';
import {eyeContinuity} from '../../lib/cloud/eye-continuity.mjs';
import {useEffect,useState} from 'react';
import {browserClient} from '../../lib/cloud/browser';
import {uploadPrivateAsset,saveStoryboard,getPrivateAssetUrl} from '../../lib/cloud/studio-cloud.mjs';
import {sceneReferenceSnapshot} from '../../lib/visual-editor.mjs';
import {RunwayJobMonitor} from '../../components/RunwayJobMonitor';
export default function CharacterTest(){
 const [data,set]=useState<any>(),[msg,say]=useState('Loading saved scene…'),[busy,lock]=useState(false);
 useEffect(()=>{async function load(){
  const productionId=new URLSearchParams(location.search).get('production');
  const c=browserClient();
  const {data:p}=await c.from('studio_productions').select('title,project_id,revision,storyboard').eq('id',productionId).single();
  const sheet=new URLSearchParams(location.search).has('sheets');
  const pair=sheet||new URLSearchParams(location.search).get('pair')==='10';
  const projectId=p!.project_id,s=p!.storyboard.scenes[pair?9:5];
  const {data:v}=await c.from('studio_projects').select('visual_bible').eq('id',projectId).single();
  const bible=v!.visual_bible;
  const snap=sceneReferenceSnapshot(s,bible);
  const url=async(id:string)=>{const {data:a}=await c.from('studio_assets').select('id,storage_path,media_type,created_at').eq('id',id).eq('project_id',projectId).single();return getPrivateAssetUrl(c,a!)};
  const cast=snap.characters.map((actor:any)=>bible.characters.find((c:any)=>c.id===actor.id)).filter(Boolean);
  const models=[...bible.characters,...bible.locations].filter(a=>a.referenceAssetId);
  const labels=sheet?models.map(a=>a.name):pair?[...cast.map((c:any)=>c.name),'Location']:['Character','Location','Starting frame'];
  const refs=sheet?models.map(a=>a.referenceAssetId):pair?[...cast.map((c:any)=>c.referenceAssetId),snap.locationReferenceAssetId]:[snap.characters[0].referenceAssetId,snap.locationReferenceAssetId,s.referenceAssetId];
  const images=await Promise.all(refs.map(url));
  const review=new URLSearchParams(location.search).get('review');
  const video=review?await url(review):null;
  set({sheet,pair,labels,productionId,projectId,p,bible,s,images,video,rule:eyeContinuity(snap.characters.map((actor:any)=>bible.characters.find((c:any)=>c.id===actor.id)).filter(Boolean))});say('');
 }load().catch(()=>say('Open a saved episode with character and location references.'))},[]);
 async function save(file?:File){
  if(!file||busy)return;
  lock(true);
  try{
   const {projectId,productionId,p,bible,s}=data,c=browserClient();
   const a=await uploadPrivateAsset(c,{projectId,file});
   const scene={...s,referenceAssetId:a.id,approved:true};
   scene.referenceSnapshot=sceneReferenceSnapshot(scene,bible);
   const storyboard={...p.storyboard,scenes:p.storyboard.scenes.map((x:any,i:number)=>i===5?scene:x)};
   await saveStoryboard(c,{projectId,productionId,storyboard,revision:p.revision});location.reload();
  }catch{say('Could not save. Reload to check the current revision.')}
 }
 async function reviewCopy(file?:File){
  if(!file||busy||file.type!=='video/mp4')return;
  lock(true);
  try{
   const asset=await uploadPrivateAsset(browserClient(),{projectId:data.projectId,file});
   const next=new URL(location.href);
   next.searchParams.set('review',asset.id);
   location.assign(next.href);
  }catch{say('Could not upload the review copy.');lock(false)}
 }
 async function send(){
  if(busy||!confirm('Generate scene 6 once? 5s at 720p, estimated 16 credits. The 25-credit routing limit applies to estimates. No retries.'))return;
  lock(true);say('Checking the one-time permit…');
  try{const r=await fetch('/api/runway-pilot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:data.projectId,productionId:data.productionId,decision:'submit_six_5s_720p_max_25'})});say((await r.json()).status)}catch{say('Check history. Do not retry.')}
 }
 return <main className="monitorShell"><h1>{data?.sheet?'Character and location references':data?.pair?'Scenes 10–11 · Dialogue review':'Scene 6 · Character test'}</h1>{data&&<>
 <h2>{data.p.title}</h2>{!data.sheet&&<p>{data.s.description}</p>}{!data.sheet&&data.pair&&<p>{data.p.storyboard.scenes[10].description}</p>}
 {!data.sheet&&data.rule&&<p><strong>Continuity check</strong> · {data.rule}</p>}
 {data.video&&<video controls playsInline style={{width:'100%',maxWidth:840}} src={data.video}/>}
 <p><label>Save a private review copy <input type="file" accept="video/mp4" disabled={busy} onChange={e=>reviewCopy(e.target.files?.[0])}/></label></p>
 <div style={{display:'flex',flexWrap:'wrap'}}>{data.images.map((src:string,i:number)=><figure key={i} style={{width:'32%',margin:4}}><img style={{width:'100%',maxHeight:320,objectFit:'contain'}} src={src} alt={data.labels[i]}/><figcaption>{data.labels[i]}</figcaption></figure>)}</div>
 {!data.pair&&<><label>Upload and approve a new starting frame <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>save(e.target.files?.[0])}/></label>
 <p><button className="smallAction" disabled={busy||!data.s.approved} onClick={send}>Generate scene 6 once · 16 credits estimated</button></p></>}</>}
 <p role="status">{msg}</p>{data&&!data.pair&&<RunwayJobMonitor productionId={data.productionId}/>}</main>
}
