import {requireStudioOwner} from './owner-access.mjs';
import {inspectCloudGenerationPreflight} from './generation-preflight.mjs';
import {prepareGrokLiteRequests} from './grok-lite-request-plan.mjs';
import {normalizeStoryboard} from '../visual-editor.mjs';
export async function prepareCloudGrokLitePlan(client,input={}){
 const {projectId,productionId,projectRevision,productionRevision,resolution,retries,extrasCents}=input;
 const owner=await requireStudioOwner(client);
 const preflight=await inspectCloudGenerationPreflight(client,{projectId,productionId});
 if(!preflight.ready||preflight.projectRevision!==projectRevision||preflight.productionRevision!==productionRevision)throw Error('Saved readiness or revisions changed');
 const {data:p,error}=await client.from('studio_productions').select('storyboard,kind,revision').eq('id',productionId).eq('project_id',projectId).eq('owner_id',owner).eq('revision',productionRevision).single();
 if(error||!p||p.revision!==productionRevision)throw Error('Production unavailable');
 const scenes=normalizeStoryboard(p.storyboard).scenes;
 const {data:assets,error:assetError}=await client.from('studio_assets').select('id,media_type,storage_path').eq('project_id',projectId).eq('owner_id',owner);
 if(assetError||!Array.isArray(assets))throw Error('Assets unavailable');
 const images=new Set(assets.filter(a=>['image/png','image/jpeg','image/webp'].includes(a.media_type)&&typeof a.storage_path==='string'&&a.storage_path.startsWith(owner+'/'+projectId+'/')).map(a=>a.id));
 if(scenes.some(s=>!images.has(s.referenceAssetId)))throw Error('Each scene requires a registered project image');
 const plan=prepareGrokLiteRequests({kind:p.kind,scenes,resolution,retries,extrasCents});
 return {...plan,projectRevision,productionRevision,assetMetadataChecked:true,storageBytesVerified:false,ledgerBalanceVerified:false};
}
