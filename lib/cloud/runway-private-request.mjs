import {requireStudioOwner} from './owner-access.mjs';
import {verifyPrivateStartingImages} from './private-starting-images.mjs';
import {buildRunwayLiteRequest} from './runway-lite-request.mjs';
/** Internal server helper only: never serialize or log the returned signed URI.
 * Call immediately before an independently authorized submission.
 */
export async function preparePrivateRunwayRequest(client,{projectId,clip,storageOrigin}={}){
 const owner=await requireStudioOwner(client);
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(projectId||'')||!uuid.test(clip?.referenceAssetId||''))throw Error('Invalid asset identifiers');
 const {data:asset,error}=await client.from('studio_assets').select('id,media_type,storage_path').eq('id',clip.referenceAssetId).eq('owner_id',owner).eq('project_id',projectId).single();
 if(error||!asset||asset.id!==clip.referenceAssetId||!['image/png','image/jpeg','image/webp'].includes(asset.media_type)||typeof asset.storage_path!=='string'||!asset.storage_path.startsWith(owner+'/'+projectId+'/')||asset.storage_path.split('/').length!==3||/[\\%?#]/.test(asset.storage_path)||asset.storage_path.endsWith('/..'))throw Error('Private image unavailable');
 await verifyPrivateStartingImages(client,[asset]);
 const origin=new URL(storageOrigin);
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('Invalid configured storage origin');
 const {data,error:signError}=await client.storage.from('vision-private').createSignedUrl(asset.storage_path,300);
 if(signError||typeof data?.signedUrl!=='string')throw Error('Private image delivery unavailable');
 const signed=new URL(data.signedUrl);
 if(signed.origin!==origin.origin||signed.pathname!=='/storage/v1/object/sign/vision-private/'+asset.storage_path||!signed.searchParams.get('token'))throw Error('Unexpected signed image URL');
 return buildRunwayLiteRequest(clip,signed.href);
}
