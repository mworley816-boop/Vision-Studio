import {requireStudioOwner,productionBudgetCents} from './owner-access.mjs';
import {projectProductionKindsMatch} from './project-production-kind.mjs';
import {cloudStoryboardReadiness,sceneNeedsContinuityReview} from '../visual-editor.mjs';
import {buildRunwayClipJobPlan} from './runway-clip-job-binding.mjs';
import {validateProviderQuote} from './provider-reconciliation.mjs';
import {verifyPrivateStartingImages} from './private-starting-images.mjs';

const MODEL='grok_imagine_1_5_lite';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId=v=>typeof v==='string'&&UUID.test(v);
const rev=v=>Number.isSafeInteger(v)&&v>=0;
const fail=()=>{throw Error('Exact paid clip confirmation required; planning reviews do not authorize reservations')};
/**
 * Internal server adapter, deliberately not exposed as an HTTP endpoint.
 * A trusted caller must supply the authenticated owner client, independently
 * verified provider contract, server-side quote resolver and private RPC transport.
 * Only this adapter constructs the reservation document from saved state.
 */
export async function reserveApprovedRunwayClip({client,db,request,resolveVerifiedQuote,contract,nowMs=Date.now()}={}){
 if(typeof window!=='undefined')throw Error('Server-only reservation adapter');
 if(!request||request.confirmed!==true||request.decision!=='approve_paid_clip'||!isId(request.projectId)||!isId(request.productionId)||!rev(request.projectRevision)||!rev(request.productionRevision)||![5,10,15].includes(request.maximumClipSeconds)||!rev(request.clipIndex)||request.clipIndex>99||!['480p','720p'].includes(request.resolution)||!Number.isSafeInteger(request.maximumCostCents)||request.maximumCostCents<1||typeof request.quoteId!=='string'||typeof request.clipBinding!=='string')fail();
 if(typeof db?.callInternal!=='function'||typeof resolveVerifiedQuote!=='function'||contract?.verifiedIdempotency!==true||contract?.verifiedMaximumCharge!==true||contract?.provider!=='runway'||!Number.isSafeInteger(nowMs))throw Error('Trusted reservation transport and provider billing contract required');
 const owner=await requireStudioOwner(client);if(!isId(owner))throw Error('Owner unavailable');
 const [pr,po]=await Promise.all([
  client.from('studio_projects').select('id,owner_id,revision,kind,visual_bible').eq('id',request.projectId).eq('owner_id',owner).single(),
  client.from('studio_productions').select('id,owner_id,project_id,revision,kind,budget_cents,storyboard').eq('id',request.productionId).eq('owner_id',owner).eq('project_id',request.projectId).single()
 ]);
 const project=pr.data,production=po.data;
 if(pr.error||po.error||project?.id!==request.projectId||project.owner_id!==owner||production?.id!==request.productionId||production.owner_id!==owner||production.project_id!==project.id||project.revision!==request.projectRevision||production.revision!==request.productionRevision||!projectProductionKindsMatch(project.kind,production.kind)||production.budget_cents!==productionBudgetCents(production.kind)||request.maximumCostCents>production.budget_cents)throw Error('Saved production, revisions or budget changed');
 const scenes=production.storyboard?.scenes;
 if(!Array.isArray(scenes)||!scenes.length||scenes.some(s=>!s||s.approved!==true||!s.referenceSnapshot||sceneNeedsContinuityReview(s,project.visual_bible))||!cloudStoryboardReadiness(production.storyboard,project.visual_bible).ready)throw Error('Current saved scene approvals required');
 const plan=await buildRunwayClipJobPlan({projectId:project.id,productionId:production.id,revision:production.revision,scenes,maximumClipSeconds:request.maximumClipSeconds});
 const slot=plan.clips[request.clipIndex],scene=slot&&scenes.find(s=>s.id===slot.sceneId);
 if(!slot||slot.idempotencyKey!==request.clipBinding||!scene||typeof scene.description!=='string'||!scene.description.trim()||scene.description.trim().length>1000||!isId(scene.referenceAssetId)||scene.referenceSnapshot.sceneReferenceAssetId!==scene.referenceAssetId)fail();
 const clip={...slot,prompt:scene.description,referenceAssetId:scene.referenceAssetId,resolution:request.resolution,model:MODEL};
 const image=await client.from('studio_assets').select('id,media_type,storage_path').eq('id',clip.referenceAssetId).eq('owner_id',owner).eq('project_id',project.id).single();
 if(image.error||image.data?.id!==clip.referenceAssetId||!['image/png','image/jpeg','image/webp'].includes(image.data.media_type)||typeof image.data.storage_path!=='string'||!image.data.storage_path.startsWith(owner+'/'+project.id+'/')||image.data.storage_path.split('/').length!==3||/[\\%?#]/.test(image.data.storage_path)||image.data.storage_path.endsWith('/..')||image.data.storage_path.endsWith('/.'))throw Error('Private starting image unavailable');
 await verifyPrivateStartingImages(client,[image.data]);
 // The resolver is trusted server code, not a request-body quote or reference estimate.
 const verified=await resolveVerifiedQuote({ownerId:owner,projectId:project.id,productionId:production.id,projectRevision:project.revision,productionRevision:production.revision,quoteId:request.quoteId,clip});
 if(!verified||verified.verified!==true||verified.clipBinding!==slot.idempotencyKey||verified.projectRevision!==project.revision||verified.productionRevision!==production.revision||verified.durationSeconds!==slot.durationSeconds||verified.resolution!==clip.resolution||verified.referenceAssetId!==clip.referenceAssetId||verified.prompt!==clip.prompt||verified.currency!=='USD')throw Error('Matching independently verified clip quote required');
 const quote=validateProviderQuote(verified,{now:nowMs});
 if(quote.provider!=='runway'||quote.model!==MODEL||quote.productionId!==production.id||quote.kind!==production.kind||quote.quoteId!==request.quoteId||quote.priceCents!==request.maximumCostCents)throw Error('Confirmed clip quote changed');
 const approval={decision:'approve_paid_clip',ownerId:owner,projectId:project.id,productionId:production.id,projectRevision:project.revision,productionRevision:production.revision,maximumClipSeconds:request.maximumClipSeconds,clipIndex:slot.clipIndex,sceneId:slot.sceneId,sceneOffsetSeconds:slot.sceneOffsetSeconds,durationSeconds:slot.durationSeconds,clipBinding:slot.idempotencyKey,prompt:clip.prompt,referenceAssetId:clip.referenceAssetId,resolution:clip.resolution,model:MODEL,quoteId:quote.quoteId,currency:'USD',maximumCostCents:quote.priceCents,expiresAt:quote.expiresAt};
 // Single transaction: lock and recheck saved snapshots, persist approval and
 // reserve the exact slot. A transport error means UNKNOWN, never retry blindly.
 let response;
 try{response=await db.callInternal('reserve_bound_runway_clip',{p_approval:approval,p_bible:project.visual_bible,p_storyboard:production.storyboard})}catch{throw Error('Reservation unconfirmed; reconcile ledger before retry')}
 if(response?.error||!isId(response?.data))throw Error('Reservation unconfirmed; reconcile ledger before retry');
 return {status:'reserved_only',jobId:response.data,productionId:production.id,clipIndex:slot.clipIndex,clipBinding:slot.idempotencyKey,maximumCostCents:quote.priceCents,generationEnabled:false,providerCalled:false,providerSubmissionAuthorized:false,reservationCreatedOrReused:true};
}
