import {productionBudgetCents} from './owner-access.mjs';

// Read all revisions, including unresolved work on superseded storyboards.
// Never return arbitrary reservation keys, provider IDs or worker metadata.
export async function readProductionProgress(client,session){
  const {data,error,count}=await client.from('studio_paid_jobs')
    .select('idempotency_key,status,max_charge_cents,actual_charge_cents,runway_output_sha256',{count:'exact'})
    .eq('production_id',session.productionId);
  if(error||!Array.isArray(data)||count!==data.length)throw Error('Incomplete production ledger');
  const cap=productionBudgetCents(session.kind);
  let spent=0,held=0,blocked=false;
  const jobs=new Map();
  for(const row of data){
    const {status,max_charge_cents:max,actual_charge_cents:actual,idempotency_key:key}=row;
    if(!Number.isSafeInteger(max)||max<1||max>cap||jobs.has(key)||
       !['completed','failed','queued','running','needs_reconciliation'].includes(status)||
       (actual!==null&&(!Number.isSafeInteger(actual)||actual<0||actual>max)))
      throw Error('Invalid production ledger');
    const archived=typeof row.runway_output_sha256==='string'&&/^[a-f0-9]{64}$/.test(row.runway_output_sha256);
    jobs.set(key,status==='completed'&&!archived?'awaiting archive':status);
    if(['completed','failed'].includes(status)&&actual!==null)spent+=actual;
    else {
      held+=max;
      if(!['queued','running'].includes(status)||actual!==null)blocked=true;
    }
  }
  const clips=session.clips.map(c=>jobs.get(c.clipBinding)??'unreserved');
  const next=clips.indexOf('unreserved');
  const state=blocked||spent+held>cap||clips.includes('failed')?'reconcile':
    held?'waiting':clips.includes('awaiting archive')?'archive_required':next<0?'verify_outputs':spent===cap?'budget_exhausted':
    !session.paidSceneReady?'review_storyboard':session.mode==='auto'?'production_permission':'clip_approval';
  return {spent,held,remaining:Math.max(0,cap-spent-held),clips,next,state};
}
