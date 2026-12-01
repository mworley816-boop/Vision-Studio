import {previewGrokLiteBudget} from './grok-lite-budget.mjs';
/** Internal request manifest, not a verified provider wire payload. No transport. */
export function prepareGrokLiteRequests(input={}){
 const safe={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false};
 const block=reason=>({status:'blocked',reason,...safe});
 const budget=previewGrokLiteBudget(input);
 if(budget.status!=='reference_only'||!budget.withinCap)return block('Reference budget unavailable or exceeded');
 const requests=[];
 for(const [index,scene] of input.scenes.entries()){
  if(typeof scene.description!=='string'||scene.description.trim().length<3||scene.description.length>4000||typeof scene.referenceAssetId!=='string'||!scene.referenceAssetId.trim())return block('Each scene requires a prompt and saved starting-image reference');
  for(let offset=0;offset<scene.duration;offset+=15){
   requests.push({sceneIndex:index,offsetSeconds:offset,durationSeconds:Math.min(15,scene.duration-offset),prompt:scene.description.trim(),referenceAssetId:scene.referenceAssetId,resolution:budget.resolution,maximumAttempts:(input.retries??0)+1});
  }
 }
 return {status:'request_manifest_preview_only',model:budget.model,requests,budget,requiresVerifiedAssetAccess:true,requiresVerifiedProviderContract:true,requiresJobQuote:true,...safe};
}
