import type {ProductionSession,PaidClipReview} from './production-session.mjs';

type ImageCheck={width:number;height:number;sha256:string;inlineSizeOK:boolean};
export type ReviewedClip=PaidClipReview & {image:ImageCheck};

// Decode private bytes locally. Keep only dimensions and checksum in the report.
async function inspectImage(blob:Blob):Promise<ImageCheck>{
 if(!blob.size||blob.size>10*1024*1024)throw Error('Use a starting image of at most 10 MB.');
 const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 const sha256=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 const bitmap=await createImageBitmap(blob).catch(()=>{throw Error('The browser could not decode the starting image.')});
 const {width,height}=bitmap;
 bitmap.close();
 if(!height||width/height<0.4||width/height>2.5)
  throw Error('Starting image must have a width-to-height ratio from 0.4 to 2.5.');
 return {width,height,sha256,inlineSizeOK:blob.size<=3300000};
}

export async function reviewProduction(
 session:ProductionSession,resolution:'480p'|'720p',selected:number|null,
 request:(body:Record<string,unknown>)=>Promise<any>,loadImage:(id:string)=>Promise<Blob>,
 progress:(index:number)=>void,signal:AbortSignal
){
 const clips=selected===null?session.clips:[session.clips[selected]];
 const images=new Map<string,ImageCheck>();
 const results:ReviewedClip[]=[];
 const {projectRevision,productionRevision}=session;
 for(const slot of clips){
  signal.throwIfAborted();
  progress(slot.clipIndex);
  const {clipIndex,clipBinding,referenceAssetId}=slot;
  if(!referenceAssetId)throw Error('Save the scene’s starting image first.');
  const data:PaidClipReview=await request({action:'reviewPaidClip',projectRevision,productionRevision,clipIndex,clipBinding,resolution});
  if(data.status!=='exact_clip_review_only'||data.clipBinding!==clipBinding||
     data.projectRevision!==projectRevision||data.productionRevision!==productionRevision||
     data.projectId!==session.projectId||data.productionId!==session.productionId||
     data.clipIndex!==clipIndex||data.referenceAssetId!==referenceAssetId||
     data.description!==slot.description||data.durationSeconds!==slot.durationSeconds||
     data.maximumClipSeconds!==session.maximumClipSeconds||data.resolution!==resolution||
     data.model!=='grok_imagine_1_5_lite'||data.budgetCapCents!==session.budgetCapCents||
     data.liveQuoteAvailable!==false||data.maximumCostCents!==null||data.quoteId!==null)
   throw Error('Clip changed. Reload the saved production.');
  signal.throwIfAborted();
  const image=images.get(referenceAssetId)??await inspectImage(await loadImage(referenceAssetId));
  if(image.sha256!==data.referenceSha256)throw Error('Private image changed. Reload the saved production.');
  images.set(referenceAssetId,image);
  results.push({...data,image});
 }
 signal.throwIfAborted();
 return results;
}
