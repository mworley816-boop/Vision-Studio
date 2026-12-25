'use client';
import {useState} from 'react';
import Link from 'next/link';
import BrowserRender from './BrowserRender';
type Clip={name:string;seconds:number};
export default function RenderPage(){
 const [clips,setClips]=useState<Clip[]>([]);
 const [music,setMusic]=useState('');
 const [error,setError]=useState('');
 const total=clips.reduce((n,c)=>n+c.seconds,0);
 function download(){
  if(!clips.length||clips.length>500||clips.some(c=>!Number.isInteger(c.seconds)||c.seconds<1||c.seconds>15)||total>420){setError('Choose clips of 1–15 whole seconds, totaling no more than 420 seconds.');return;}
  if(new Set(clips.map(c=>c.name)).size!==clips.length||clips.some(c=>c.name===music)){setError('Use distinct filenames for all assets.');return;}
  const scenes=clips.map((c,i)=>({id:'scene-'+i,duration:c.seconds}));
  const assets=Object.fromEntries(clips.map((c,i)=>['clip-'+i,c.name]));
  const results=scenes.map((s,i)=>({clipIndex:i,sceneId:s.id,sceneOffsetSeconds:0,durationSeconds:s.duration,status:'completed',assetId:'clip-'+i}));
  const audioTracks=music?[{id:'soundtrack',assetId:'soundtrack',role:'music',startMs:0,sourceOffsetMs:0,sourceDurationMs:total*1000,lengthMs:total*1000,gain:0.8}]:[];
  if(music)assets.soundtrack=music;
  const url=URL.createObjectURL(new Blob([JSON.stringify({scenes,results,assets,audioTracks},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='production-manifest.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setError('');
 }
 return <main className="monitorShell"><div className="monitorTop"><Link href="/production">← Production overview</Link><span>LOCAL RENDER PREPARATION</span></div><h1>Render <em>Workspace</em></h1><p><Link href="/rehearsal">Try the no-charge storyboard rehearsal</Link></p><p>Prepare a manifest for the verified local FFmpeg renderer. Files stay on your computer; the manifest builder does not upload media.</p><div className="monitorCard"><label>Choose video clips in timeline order<input type="file" accept="video/*" multiple onChange={e=>{setClips(Array.from(e.target.files??[]).map(f=>({name:f.name,seconds:1})));setError('')}}/></label>{clips.map((c,i)=><div key={i}><label>{i+1}. {c.name} — planned seconds<input type="number" min={1} max={15} value={c.seconds} onChange={e=>setClips(old=>old.map((v,j)=>j===i?{...v,seconds:Number(e.target.value)}:v))}/></label><button disabled={i===0} onClick={()=>setClips(old=>{const next=[...old];[next[i-1],next[i]]=[next[i],next[i-1]];return next})}>Move up</button><button onClick={()=>setClips(old=>old.filter((_,j)=>j!==i))}>Remove</button></div>)}<label>Optional soundtrack<input type="file" accept="audio/*" onChange={e=>setMusic(e.target.files?.[0]?.name??'')}/></label><p>Planned duration: {total} seconds. Soundtrack must cover the entire timeline. Actual durations are checked by the local renderer, not this page.</p><button disabled={!clips.length} onClick={download}>Download production manifest</button>{error&&<p role="alert">{error}</p>}</div><p>Place selected media files together in a local media folder, then run the renderer from the repository with Node.js and FFmpeg installed.</p><pre>node scripts/render-local-video.mjs production-manifest.json media finished.mp4</pre><p>No AI generation, payment, or cloud render is authorized by this page.</p><BrowserRender/></main>;
}
