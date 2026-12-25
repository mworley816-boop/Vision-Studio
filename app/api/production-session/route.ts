import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {loadProductionSession,preparePaidClipReview} from '../../../lib/cloud/production-session.mjs';
import {readProductionProgress} from '../../../lib/cloud/production-progress.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Origin mismatch'},{status:403,headers});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 try{
  const raw=await request.text();if(raw.length>4096)throw Error('Invalid request');
  const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b)||!['load','reviewPaidClip'].includes(b.action))return NextResponse.json({error:'Invalid session request'},{status:400,headers});
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){}}});
  const common={projectId:b.projectId,productionId:b.productionId,maximumClipSeconds:b.maximumClipSeconds};
  const data=b.action==='load'?await loadProductionSession(client,common):await preparePaidClipReview(client,{...common,projectRevision:b.projectRevision,productionRevision:b.productionRevision,clipIndex:b.clipIndex,clipBinding:b.clipBinding,resolution:b.resolution});
  if(data.status==='saved_production_session'){
    const progress=await readProductionProgress(client,data);
    return NextResponse.json({...data,progress},{headers});
  }
  return NextResponse.json(data,{headers});
 }catch{return NextResponse.json({error:'Session unavailable. Verify owner access, save valid scenes (1–30 seconds each), and reload. Paid clip review requires current scene approvals and private reference images.'},{status:409,headers});}
}
