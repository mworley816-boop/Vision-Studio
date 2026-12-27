import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {StoryboardIssue,loadConsolePreview,preparePaidClipReview} from '../../../lib/cloud/production-session.mjs';
import {readProductionProgress} from '../../../lib/cloud/production-progress.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Origin mismatch'},{status:403,headers});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 let loading=false;
 try{
  const raw=await request.text();if(raw.length>4096)throw Error('Invalid request');
  const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b)||!['load','reviewPaidClip'].includes(b.action))return NextResponse.json({error:'Invalid session request'},{status:400,headers});
  loading=b.action==='load';
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){}}});
  const common={projectId:b.projectId,productionId:b.productionId,maximumClipSeconds:b.maximumClipSeconds};
  const data=b.action==='load'?await loadConsolePreview(client,common):await preparePaidClipReview(client,{...common,projectRevision:b.projectRevision,productionRevision:b.productionRevision,clipIndex:b.clipIndex,clipBinding:b.clipBinding,resolution:b.resolution});
  if(data.status==='saved_production_session'){
    let progress=null;
    if(!data.localOnly){
     try{progress=await readProductionProgress(client,data)}
     catch{ /* Never infer a balance from an unavailable ledger. */ }
    }
    return NextResponse.json({...data,progress},{headers});
  }
  return NextResponse.json(data,{headers});
 }catch(error){
  if(error instanceof StoryboardIssue)return NextResponse.json({error:error.message},{status:422,headers});
  if(error instanceof Error&&error.message==='Authentication required')
   return NextResponse.json({error:'Sign in again in a separate tab, then retry here to keep your edits.'},{status:401,headers});
  if(error instanceof Error&&error.message==='Studio owner access required')
   return NextResponse.json({error:'Owner access could not be verified. Check that you are using the studio owner account.'},{status:403,headers});
  return NextResponse.json({error:loading?'Could not verify this saved production. Save your edits and reopen the project.':'Check scene approvals and private images, then reload the saved production.'},{status:409,headers});
 }
}
