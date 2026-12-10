import {buildVideoAssemblyPlan} from './video-assembly-plan.mjs';
import {storageKey} from './asset-registry.mjs';

/** Server-side reference resolution only. Caller must supply owner-scoped registry. */
export function resolveRenderAssets({projectId,registry,...input}={}){
 const safe={generationEnabled:false,providerCalled:false,paymentAuthorized:false,exportAuthorized:false};
 const block=reason=>({status:'blocked',reason,...safe});
 if(typeof projectId!=='string'||!Array.isArray(registry))return block('Project asset registry required');
 const plan=buildVideoAssemblyPlan(input);
 if(plan.status!=='assembly_plan_only')return block(plan.reason);
 const assets=new Map();
 for(const segment of plan.segments){
  if(assets.has(segment.assetId))continue;
  const matches=registry.filter(a=>a?.projectId===projectId&&a.assetId===segment.assetId);
  if(matches.length!==1)return block('Missing or ambiguous project asset');
  const a=matches[0];
  if(a.type!=='video'||!['video/mp4','video/webm'].includes(a.mimeType)||a.status!=='verified'||a.verified!==true||!Number.isSafeInteger(a.bytes)||a.bytes<1||a.bytes>1000000000)return block('Verified video asset required');
  let key;
  try{key=storageKey(projectId,a.assetId,a.sha256)}catch{return block('Invalid asset identity')}
  if(a.storageKey!==key)return block('Asset storage identity mismatch');
  assets.set(a.assetId,Object.freeze({assetId:a.assetId,storageKey:key,sha256:a.sha256,bytes:a.bytes,mimeType:a.mimeType}));
 }
 return Object.freeze({status:'render_asset_plan_only',projectId,segments:plan.segments,assets:Object.freeze([...assets.values()]),totalDurationSeconds:plan.totalDurationSeconds,requiresOwnerAuthorization:true,requiresByteVerification:true,...safe});
}
