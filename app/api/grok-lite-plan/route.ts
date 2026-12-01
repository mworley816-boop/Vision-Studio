import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {prepareCloudGrokLitePlan} from '../../../lib/cloud/grok-lite-cloud-plan.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Origin mismatch'},{status:403,headers});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud unavailable'},{status:503,headers});
 try{
 const b=await request.json();
 if(!b||typeof b.projectId!=='string'||typeof b.productionId!=='string'||!UUID.test(b.projectId)||!UUID.test(b.productionId)||![b.projectRevision,b.productionRevision,b.retries,b.extrasCents].every(n=>Number.isSafeInteger(n)&&n>=0)||!['480p','720p'].includes(b.resolution))return NextResponse.json({error:'Invalid request'},{status:400,headers});
 const jar=await cookies();
 const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){}}});
 const result=await prepareCloudGrokLitePlan(client,{projectId:b.projectId,productionId:b.productionId,projectRevision:b.projectRevision,productionRevision:b.productionRevision,resolution:b.resolution,retries:b.retries,extrasCents:b.extrasCents});
 return NextResponse.json(result,{headers});
 }catch{return NextResponse.json({error:'Plan unavailable. Check owner access, saved approvals, revisions and project images.'},{status:409,headers});}
}
