import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {downloadOwnerVideo} from '../../../lib/cloud/owner-video-download.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud unavailable'},{status:503,headers});
 const params=new URL(request.url).searchParams;
 const names=['projectId','productionId','assetId'];
 if([...params.keys()].some(k=>!names.includes(k))||names.some(k=>params.getAll(k).length!==1))return NextResponse.json({error:'Invalid request'},{status:400,headers});
 try{
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){}}});
  const result=await downloadOwnerVideo(client,{projectId:params.get('projectId'),productionId:params.get('productionId'),assetId:params.get('assetId')});
  return new Response(result.blob,{headers:{...headers,'Content-Type':result.mimeType,'Content-Disposition':'attachment','X-Vision-Checksum-Verified':String(result.checksumVerified)}});
 }catch{return NextResponse.json({error:'Private video unavailable'},{status:403,headers});}
}
