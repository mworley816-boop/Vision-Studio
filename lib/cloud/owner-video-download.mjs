import {requireStudioOwner} from './owner-access.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function downloadOwnerVideo(client,{projectId,productionId,assetId}){
 if(![projectId,productionId,assetId].every(v=>typeof v==='string'&&uuid.test(v)))throw Error('Invalid identifiers');
 const owner=await requireStudioOwner(client);
 const project=await client.from('studio_projects').select('id').eq('id',projectId).eq('owner_id',owner).single();
 const production=await client.from('studio_productions').select('id').eq('id',productionId).eq('project_id',projectId).eq('owner_id',owner).single();
 if(project.error||project.data?.id!==projectId||production.error||production.data?.id!==productionId)throw Error('Production unavailable');
 const {data:a,error}=await client.from('studio_assets').select('id,storage_path,media_type').eq('id',assetId).eq('project_id',projectId).eq('production_id',productionId).eq('owner_id',owner).single();
 if(error||a?.id!==assetId||!['video/mp4','video/webm'].includes(a.media_type))throw Error('Video unavailable');
 const prefix=owner+'/'+projectId+'/';
 if(typeof a.storage_path!=='string'||!a.storage_path.startsWith(prefix)||! /^[a-zA-Z0-9_-]+\.(mp4|webm)$/.test(a.storage_path.slice(prefix.length)))throw Error('Invalid private path');
 const {data:blob,error:failure}=await client.storage.from('vision-private').download(a.storage_path);
 if(failure||!(blob instanceof Blob)||blob.size<12||blob.size>25*1024*1024)throw Error('Video unavailable or exceeds 25 MiB');
 const b=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const valid=a.media_type==='video/mp4'?String.fromCharCode(...b.slice(4,8))==='ftyp':b[0]===26&&b[1]===69&&b[2]===223&&b[3]===163;
 if(!valid)throw Error('Video signature mismatch');
 return {blob,mimeType:a.media_type,checksumVerified:false};
}
