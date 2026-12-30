import {createHash,randomUUID} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {rehearseRunway} from './runway-rehearsal.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hash=data=>createHash('sha256').update(data).digest('hex');
export async function submitPilot({client,secret,session,image,index=0,fetchImpl=fetch,now=Date.now}){
 if(index!==0&&index!==5)return 'scene_unavailable';
 const clip=session.clips[index];
 if(typeof window!=='undefined'||session.mode!=='approval'||session.kind!=='episode'||session.budgetCapCents!==2000||session.maximumClipSeconds!==5||!clip?.reviewReady||clip.clipIndex!==index||clip.durationSeconds!==5||session.opening?.skipScene===clip.sceneId||image.sha256!==hash(image.bytes))return 'scene_unavailable';
 const rule=session.movieScenes?.find(s=>s.id===clip.sceneId)?.eyeRule;
 const prompt=rule?rule+'\n'+clip.description:clip.description;
 const verification=await rehearseRunway({secret,image,prompt,fetchImpl});
 if(verification.status!=='preview_verified'||verification.credits!==16)return 'preview_changed';
 const nonce=randomUUID();
 const uri='data:'+image.mediaType+';base64,'+Buffer.from(image.bytes).toString('base64');
 const body=JSON.stringify({configId:'vision-grok-lite-25',dryRun:false,input:{duration:5,resolution:'720p',promptText:prompt,referenceImages:[{role:'first',uri}]}});
 const start=now();
 let job=null,task=null;
 try{
  const gate=await client.rpc(index===5?'studio_start_character_pilot':'studio_start_pilot',{p_production:session.productionId,p_binding:clip.clipBinding,p_hash:image.sha256,p_receipt_hash:hash(nonce),p_project_rev:session.projectRevision,p_prod_rev:session.productionRevision});
  if(gate.error||!uuid.test(gate.data))return 'gate_refused';
  job=gate.data;
  if(now()-start>=15000||now()<start)throw Error();
  // One native POST after the committed gate. No SDK retries or redirect following.
  const response=await fetchImpl('https://api.dev.runwayml.com/v1/generate/video',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(35000),body,
   headers:{Authorization:'Bearer '+secret,'X-Runway-Version':'2024-11-06','Content-Type':'application/json'}
  });
  if(!response.ok)throw Error();
  const data=await response.json();
  if(data.dryRun===false&&uuid.test(data.id))task=data.id;
 }catch{if(!job)return 'gate_unconfirmed'}
 try{
  const saved=await client.rpc(index===5?'studio_finish_character_pilot':'studio_finish_pilot',{p_job:job,p_nonce:nonce,p_task:task});
  if(!saved.error&&saved.data===true&&task)return 'submitted';
 }catch{/* A lost receipt never triggers another dispatch. */}
 return 'reconciliation_required';
}
