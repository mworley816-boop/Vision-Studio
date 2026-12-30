import {NextResponse} from 'next/server';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';
import {loadConsolePreview} from '../../../lib/cloud/production-session.mjs';
import {readBoundRunwayStartingImage} from '../../../lib/cloud/runway-verified-image.mjs';
import {submitPilot} from '../../../lib/cloud/runway-pilot.mjs';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({status:'origin_mismatch'},403);
 try{
  const jar=await cookies();
  const client=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{cookies:{getAll:()=>jar.getAll(),setAll(){}}});
  const ownerId=await requireStudioOwner(client);
  const {projectId,productionId,decision,shot}=await request.json();
  const episode=decision==='episode_single_5s_720p_max_25';
  if(episode&&(!Number.isInteger(shot)||shot<2||shot>84||shot===6))return reply({status:'invalid_shot'},400);
  const index=episode?shot-1:decision==='submit_six_5s_720p_max_25'?5:0;
  if(!index&&decision!=='submit_one_5s_720p_max_25')return reply({status:'confirmation_required'},400);
  const session=await loadConsolePreview(client,{projectId,productionId,maximumClipSeconds:5});
  const clip=session.clips[index];
  if(session.kind!=='episode'||clip?.durationSeconds!==5||!clip.referenceAssetId||session.opening?.skipScene===clip.sceneId)return reply({status:'invalid_first_scene'},400);
  const image=await readBoundRunwayStartingImage(client,{ownerId,projectId,referenceAssetId:clip.referenceAssetId});
  const {env}=await getCloudflareContext({async:true});
  const secret=(env as Record<string,unknown>).RUNWAYML_API_SECRET;
  const result=await submitPilot({client,secret,image,session,index,episode});
  return reply(typeof result==='string'?{status:result}:result);
 }catch{return reply({status:'owner_or_image_unavailable'},400)}
}
