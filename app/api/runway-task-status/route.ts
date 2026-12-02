import {NextResponse} from 'next/server';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';
import {inspectRunwayTask} from '../../../lib/cloud/runway-task-monitor.mjs';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type PaidJob={id:string;owner_id:string;provider:string;provider_request_id:string|null;submission_started_at:string|null;status:string};

export async function GET(request:Request){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 let jobId:string|null=null;
 try{
  const parsed=new URL(request.url);
  if([...parsed.searchParams.keys()].some(k=>k!=='jobId')||parsed.searchParams.getAll('jobId').length!==1)throw Error();
  jobId=parsed.searchParams.get('jobId');
  if(!jobId||!UUID.test(jobId))throw Error();
 }catch{return NextResponse.json({error:'A valid jobId is required'},{status:400,headers});}

 let client:any,ownerId:string;
 try{
  const jar=await cookies();
  client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){/* Read-only status endpoint. */}}});
  ownerId=await requireStudioOwner(client);
 }catch{return NextResponse.json({error:'Studio owner authentication required'},{status:403,headers});}

 let job:PaidJob|null;
 try{
  const result=await client.from('studio_paid_jobs')
   .select('id,owner_id,provider,provider_request_id,submission_started_at,status')
   .eq('id',jobId).eq('owner_id',ownerId).maybeSingle();
  if(result.error)return NextResponse.json({error:'Job status unavailable'},{status:503,headers});
  job=result.data as PaidJob|null;
 }catch{return NextResponse.json({error:'Job status unavailable'},{status:503,headers});}

 if(!job)return NextResponse.json({error:'Job not found'},{status:404,headers});
 if(job.provider!=='runway')return NextResponse.json({error:'This job does not use Runway'},{status:409,headers});
 const base={jobId:job.id,ledgerStatus:job.status,generationEnabled:false,jobCreated:true,paymentAuthorized:false};
 if(job.status==='completed'||job.status==='failed'){
  return NextResponse.json({...base,taskCheck:'ledger_settled',providerStatusChecked:false},{headers});
 }
 if(!['running','needs_reconciliation'].includes(job.status)){
  return NextResponse.json({...base,taskCheck:'not_submitted',providerStatusChecked:false},{headers});
 }
 if(!job.submission_started_at){
  return NextResponse.json({...base,taskCheck:'not_submitted',providerStatusChecked:false},{headers});
 }
 if(!job.provider_request_id){
  return NextResponse.json({...base,taskCheck:'submission_unconfirmed',providerStatusChecked:false,manualReconciliationRequired:true},{headers});
 }

 let runtimeSecret:unknown;
 try{
  const context=await getCloudflareContext({async:true});
  runtimeSecret=(context.env as Record<string,unknown>).RUNWAYML_API_SECRET;
 }catch{/* Local Next.js may not have Worker bindings. */}
 const secret=typeof runtimeSecret==='string'?runtimeSecret:process.env.RUNWAYML_API_SECRET;
 const result=await inspectRunwayTask(job.provider_request_id,{env:{RUNWAYML_API_SECRET:secret}});
 return NextResponse.json({...result,...base,taskCheck:result.status,providerStatusChecked:result.providerCalled===true},{headers});
}
