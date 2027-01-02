import {NextResponse} from 'next/server';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';
import {listStudioVoices,auditionBalance} from '../../../lib/cloud/elevenlabs.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 const origin=request.headers.get('origin');
 if(!origin||origin!==new URL(request.url).origin)return NextResponse.json({error:'Origin mismatch'},{status:403,headers});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 try{
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){/* read-only */}}});
  await requireStudioOwner(client);
 }catch{return NextResponse.json({error:'Studio owner authentication required'},{status:403,headers});}
 let secret: unknown;
 try {
   const {env}=await getCloudflareContext({async:true});
   secret=(env as Record<string,unknown>).ELEVENLABS_API_KEY;
 } catch { /* Local development */ }
 const result=await listStudioVoices(secret ?? process.env.ELEVENLABS_API_KEY);
 const balance=result.error?null:await auditionBalance(secret ?? process.env.ELEVENLABS_API_KEY);
 return NextResponse.json({...result,balance},{headers,status:result.error?503:200});
}
