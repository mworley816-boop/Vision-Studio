import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';

import {extractRunwayClipBinding} from '../../../lib/cloud/runway-clip-job-binding.mjs';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Normalize database integer cents without silently hiding malformed values. */
function normalizeChargeCents(value:any):{value:number|null;invalid:boolean}{
 if(value===null||value===undefined)return {value:null,invalid:false};
 if(typeof value==='number')return Number.isSafeInteger(value)&&value>=0?{value,invalid:false}:{value:null,invalid:true};
 if(typeof value==='string'&&/^\d+$/.test(value)){
  const parsed=Number(value);
  return Number.isSafeInteger(parsed)?{value:parsed,invalid:false}:{value:null,invalid:true};
 }
 return {value:null,invalid:true};
}

export async function GET(request:Request){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 let productionId:string|null=null,completedOnly=false;
 try{
  const parsed=new URL(request.url);
  if([...parsed.searchParams.keys()].some(k=>!['productionId','completedOnly'].includes(k))||parsed.searchParams.getAll('productionId').length!==1||parsed.searchParams.getAll('completedOnly').length>1||(parsed.searchParams.has('completedOnly')&&parsed.searchParams.get('completedOnly')!=='1'))throw Error();
  completedOnly=parsed.searchParams.get('completedOnly')==='1';
  productionId=parsed.searchParams.get('productionId');
  if(!productionId||!UUID.test(productionId))throw Error();
 }catch{return NextResponse.json({error:'A valid productionId is required'},{status:400,headers});}

 try{
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){/* Read-only ledger endpoint. */}}});
  const ownerId=await requireStudioOwner(client);
  let query=client.from('studio_paid_jobs')
   .select(completedOnly?'id,provider,status,max_charge_cents,actual_charge_cents,updated_at,idempotency_key':'id,provider,status,max_charge_cents,actual_charge_cents,updated_at')
   .eq('production_id',productionId).eq('owner_id',ownerId)
   .eq('provider','runway');
  if(completedOnly)query=query.eq('status','completed');
  const result=await query.order('updated_at',{ascending:false}).limit(completedOnly?100:25);
  if(result.error)return NextResponse.json({error:'Production job history unavailable'},{status:503,headers});
  const jobs=(result.data??[]).map((job:any)=>{
   const max=normalizeChargeCents(job.max_charge_cents);
   const actual=normalizeChargeCents(job.actual_charge_cents);
   return {id:job.id,provider:'runway',status:typeof job.status==='string'?job.status:'unknown',
    maxChargeCents:max.value,actualChargeCents:actual.value,
    maxChargeCentsInvalid:max.invalid,actualChargeCentsInvalid:actual.invalid,
    updatedAt:typeof job.updated_at==='string'?job.updated_at:null,
    ...(completedOnly?{clipBinding:extractRunwayClipBinding(job.idempotency_key)}:{})};
  });
  return NextResponse.json({productionId,jobs,generationEnabled:false,providerCalled:false,paymentAuthorized:false},{headers});
 }catch{return NextResponse.json({error:'Owner access required or job history unavailable'},{status:403,headers});}
}
