'use client';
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
  const projectId=p!.project_id,s=p!.storyboard.scenes[5];
  const {data:v}=await c.from('studio_projects').select('visual_bible').eq('id',projectId).single();
  const bible=v!.visual_bible;
  const snap=sceneReferenceSnapshot(s,bible);
  const url=async(id:string)=>{const {data:a}=await c.from('studio_assets').select('id,storage_path,media_type,created_at').eq('id',id).eq('project_id',projectId).single();return getPrivateAssetUrl(c,a!)};
  const images=await Promise.all([snap.characters[0].referenceAssetId,snap.locationReferenceAssetId,s.referenceAssetId].map(url));
  set({productionId,projectId,p,bible,s,images});say('');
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
 async function send(){
  if(busy||!confirm('Generate scene 6 once? 5s at 720p, estimated 16 credits. The 25-credit routing limit applies to estimates. No retries.'))return;
  lock(true);say('Checking the one-time permit…');
  try{const r=await fetch('/api/runway-pilot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:data.projectId,productionId:data.productionId,decision:'submit_six_5s_720p_max_25'})});say((await r.json()).status)}catch{say('Check history. Do not retry.')}
 }
 return <main className="monitorShell"><h1>Scene 6 · Character test</h1>{data&&<>
 <h2>{data.p.title}</h2><p>{data.s.description}</p>
 <div style={{display:'flex'}}>{data.images.map((src:string,i:number)=><figure key={i} style={{width:'32%',margin:4}}><img style={{width:'100%',maxHeight:320,objectFit:'contain'}} src={src} alt={['Character','Location','Starting frame'][i]}/><figcaption>{['Character','Location','Starting frame'][i]}</figcaption></figure>)}</div>
 <label>Upload and approve a new starting frame <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>save(e.target.files?.[0])}/></label>
 <p><button className="smallAction" disabled={busy||!data.s.approved} onClick={send}>Generate scene 6 once · 16 credits estimated</button></p></>}
 <p role="status">{msg}</p>{data&&<RunwayJobMonitor productionId={data.productionId}/>}</main>
}
