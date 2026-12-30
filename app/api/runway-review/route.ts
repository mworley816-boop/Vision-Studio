import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';
import {fetchCompletedVideo} from '../../../lib/cloud/runway-output-import.mjs';

export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers={'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request){
 const unavailable=()=>new Response('Private preview unavailable',{status:404,headers});
 const job=new URL(request.url).searchParams.get('job');
 if(!job||!uuid.test(job))return unavailable();
 try{
  const jar=await cookies();
  const client=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{cookies:{getAll:()=>jar.getAll(),setAll(){}}});
  const owner=await requireStudioOwner(client);
  const {data,error}=await client.from('studio_paid_jobs').select('provider_request_id,submission_started_at').eq('owner_id',owner).eq('id',job).eq('provider','runway').in('status',['running','needs_reconciliation','completed']).single();
  if(error||!data?.submission_started_at||!uuid.test(data.provider_request_id))return unavailable();
  const {env}=await getCloudflareContext({async:true});
  const bytes=await fetchCompletedVideo(data.provider_request_id,{env,fetchImpl:fetch,timeoutMs:25000});
  return new Response(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'video/mp4','Content-Disposition':'inline; filename="Runway-review.mp4"'}});
 }catch{return unavailable()}
}
