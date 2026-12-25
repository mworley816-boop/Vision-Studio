import {mkdtemp,writeFile,rm,copyFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {requireStudioOwner} from '../lib/cloud/owner-access.mjs';
import {loadProductionSession} from '../lib/cloud/production-session.mjs';
import {readProductionProgress} from '../lib/cloud/production-progress.mjs';
import {downloadOwnerVideo} from '../lib/cloud/owner-video-download.mjs';
import {renderLocalVideo} from './render-local-video.mjs';

// Run on a private FFmpeg host with the authenticated owner client. Never use
// caller-provided media paths, task URLs or inferred ordering from job history.
export async function renderArchivedProduction({client,input,output}){
 if(typeof output!=='string'||!output.endsWith('.mp4'))throw Error('Choose an MP4 destination');
 const owner=await requireStudioOwner(client);
 const session=await loadProductionSession(client,input);
 const {projectId,productionId}=session;
 const verify=async()=>{
  const latest=await loadProductionSession(client,input);
  if(JSON.stringify(session)!==JSON.stringify(latest))throw Error('Production changed during assembly');
  const progress=await readProductionProgress(client,latest);
  if(progress.state!=='verify_outputs')throw Error('All current clips must be settled and archived');
 };
 await verify();
 const root=await mkdtemp(join(tmpdir(),'vision-assembly-'));
 try{
  const scenes=[],results=[],assets={};
  for(const clip of session.clips){
   const {data:job,error}=await client.from('studio_paid_jobs').select('id,runway_output_sha256')
    .eq('production_id',productionId).eq('owner_id',owner).eq('status','completed')
    .eq('provider','runway').eq('idempotency_key',clip.clipBinding).single();
   if(error||!job?.id||!/^[a-f0-9]{64}$/.test(job.runway_output_sha256))throw Error('Missing archive receipt');
   const path=owner+'/'+projectId+'/runway-'+job.id+'-'+job.runway_output_sha256+'.mp4';
   const asset=await client.from('studio_assets').select('id').eq('owner_id',owner)
    .eq('project_id',projectId).eq('production_id',productionId).eq('storage_path',path).single();
   if(asset.error||!asset.data?.id)throw Error('Missing private output');
   const assetId=asset.data.id;
   const video=await downloadOwnerVideo(client,{projectId,productionId,assetId,expectedJobId:job.id});
   if(!video.checksumVerified||Object.hasOwn(assets,assetId))throw Error('Invalid or repeated archived output');
   const name=clip.clipIndex+'.mp4';
   await writeFile(join(root,name),new Uint8Array(await video.blob.arrayBuffer()),{flag:'wx',mode:0o600});
   assets[assetId]=name;
   if(clip.sceneOffsetSeconds===0)scenes.push({id:clip.sceneId,description:clip.description,duration:0});
   scenes.at(-1).duration+=clip.durationSeconds;
   results.push({clipIndex:clip.clipIndex,sceneId:clip.sceneId,sceneOffsetSeconds:clip.sceneOffsetSeconds,
    durationSeconds:clip.durationSeconds,status:'completed',assetId});
  }
  const rendered=renderLocalVideo({scenes,maximumClipSeconds:session.maximumClipSeconds,results,assets},
   {root,output:'assembled.mp4'});
  await verify();
  await copyFile(rendered.output,output,constants.COPYFILE_EXCL);
  return {...rendered,output,productionId,revision:session.productionRevision};
 }finally{await rm(root,{recursive:true,force:true})}
}
