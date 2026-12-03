import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request:Request){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 let productionId:string|null=null;
 try{
  const parsed=new URL(request.url);
  if([...parsed.searchParams.keys()].some(k=>k!=='productionId')||parsed.searchParams.getAll('productionId').length!==1)throw Error();
  productionId=parsed.searchParams.get('productionId');
  if(!productionId||!UUID.test(productionId))throw Error();
 }catch{return NextResponse.json({error:'A valid productionId is required'},{status:400,headers});}

 try{
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){/* Read-only ledger endpoint. */}}});
  const ownerId=await requireStudioOwner(client);
  const result=await client.from('studio_paid_jobs')
   .select('id,provider,status,max_charge_cents,actual_charge_cents,updated_at')
   .eq('production_id',productionId).eq('owner_id',ownerId)
   .eq('provider','runway').order('updated_at',{ascending:false}).limit(25);
  if(result.error)return NextResponse.json({error:'Production job history unavailable'},{status:503,headers});
  const jobs=(result.data??[]).map((job:any)=>({
   id:job.id,
   provider:'runway',
   status:typeof job.status==='string'?job.status:'unknown',
   maxChargeCents:Number.isSafeInteger(job.max_charge_cents)?job.max_charge_cents:null,
   actualChargeCents:Number.isSafeInteger(job.actual_charge_cents)?job.actual_charge_cents:null,
   updatedAt:typeof job.updated_at==='string'?job.updated_at:null
  }));
  return NextResponse.json({productionId,jobs,generationEnabled:false,providerCalled:false,paymentAuthorized:false},{headers});
 }catch{return NextResponse.json({error:'Owner access required or job history unavailable'},{status:403,headers});}
}
