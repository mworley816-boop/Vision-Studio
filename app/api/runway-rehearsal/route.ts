import {NextResponse} from 'next/server';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';
import {loadConsolePreview} from '../../../lib/cloud/production-session.mjs';
import {readBoundRunwayStartingImage} from '../../../lib/cloud/runway-verified-image.mjs';
import {rehearseRunway} from '../../../lib/cloud/runway-rehearsal.mjs';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({status:'origin_mismatch'},403);
 try{
  const jar=await cookies();
  const client=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{cookies:{getAll:()=>jar.getAll(),setAll(){}}});
  const ownerId=await requireStudioOwner(client);
  const {projectId,productionId}=await request.json();
  const session=await loadConsolePreview(client,{projectId,productionId,maximumClipSeconds:5});
  const clip=session.clips[0];
  if(session.kind!=='episode'||clip?.durationSeconds!==5||!clip.referenceAssetId||session.opening?.skipScene===clip.sceneId)return reply({status:'invalid_first_scene'},400);
  const image=await readBoundRunwayStartingImage(client,{ownerId,projectId,referenceAssetId:clip.referenceAssetId});
  const prompt=[clip.description.split(/Estimated episode times| · /)[0],session.movieScenes?.find(s=>s.id===clip.sceneId)?.look,'Slow continuous camera glide. Keep the original shapes and colors. No text.'].filter(Boolean).join(' ').slice(0,1000);
  const {env}=await getCloudflareContext({async:true});
  const secret=(env as Record<string,unknown>).RUNWAYML_API_SECRET;
  return reply(await rehearseRunway({secret,image,prompt}));
 }catch{return reply({status:'owner_or_image_unavailable'},400)}
}
