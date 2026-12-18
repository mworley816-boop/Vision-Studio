import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {importSettledRunwayVideo} from '../../../lib/cloud/runway-output-import.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(request:Request){
 const parsed=new URL(request.url),params=parsed.searchParams;
 if(request.headers.get('origin')!==parsed.origin||[...params.keys()].some(k=>!['jobId','productionId'].includes(k))||params.getAll('jobId').length!==1||params.getAll('productionId').length!==1)return NextResponse.json({error:'Invalid import request'},{status:400,headers});
 const jobId=params.get('jobId'),productionId=params.get('productionId');
 if(!jobId||!productionId||!UUID.test(jobId)||!UUID.test(productionId))return NextResponse.json({error:'Invalid identifiers'},{status:400,headers});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 try{
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){}}});
  let runtime:Record<string,unknown>={};
  try{runtime=(await getCloudflareContext({async:true})).env as Record<string,unknown>}catch{/* Local environment. */}
  const get=(name:string)=>typeof runtime[name]==='string'?runtime[name] as string:process.env[name];
  const data=await importSettledRunwayVideo(client,{productionId,jobId,env:{RUNWAYML_API_SECRET:get('RUNWAYML_API_SECRET'),RUNWAY_OUTPUT_HOSTS:get('RUNWAY_OUTPUT_HOSTS')}});
  return NextResponse.json(data,{headers});
 }catch{return NextResponse.json({error:'Completed video import unavailable. Verify the settled job, provider output availability and private storage configuration.'},{status:409,headers});}
}
