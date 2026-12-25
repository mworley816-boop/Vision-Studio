import {createHash} from 'node:crypto';
import {readVerifiedPrivateStartingImage} from './private-starting-images.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Shared by reservation and worker, never delivers a mutable storage URL. */
export async function readBoundRunwayStartingImage(client,{ownerId,projectId,referenceAssetId}={}){
 if(typeof window!=='undefined'||![ownerId,projectId,referenceAssetId].every(v=>typeof v==='string'&&UUID.test(v)))throw Error('Valid server-owned image context required');
 const {data:asset,error}=await client.from('studio_assets').select('id,media_type,storage_path').eq('id',referenceAssetId).eq('owner_id',ownerId).eq('project_id',projectId).single();
 if(error||asset?.id!==referenceAssetId||!['image/png','image/jpeg','image/webp'].includes(asset.media_type)||typeof asset.storage_path!=='string'||!asset.storage_path.startsWith(ownerId+'/'+projectId+'/')||asset.storage_path.split('/').length!==3||/[\\%?#]/.test(asset.storage_path)||asset.storage_path.endsWith('/..')||asset.storage_path.endsWith('/.')||asset.storage_path.endsWith('/'))throw Error('Private starting image unavailable');
 const blob=await readVerifiedPrivateStartingImage(client,asset);
 const bytes=new Uint8Array(await blob.arrayBuffer());
 if(bytes.byteLength!==blob.size)throw Error('Private image size mismatch');
 return {bytes,mediaType:asset.media_type,sha256:createHash('sha256').update(bytes).digest('hex')};
}
