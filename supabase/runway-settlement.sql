-- Service-only accounting. No schedule, public RPC, generation or provider requests.
begin;
create table studio_internal.runway_settlements (
 job_id uuid primary key references studio_internal.runway_clip_reservations(job_id),
 task_id uuid not null unique,
 receipt_id text not null unique check (receipt_id ~ '^[a-zA-Z0-9_.:-]{8,200}$'),
 charge_cents integer not null check (charge_cents between 0 and 2000),
 succeeded boolean not null,
 settled_at timestamptz not null default clock_timestamp()
);
alter table studio_internal.runway_settlements enable row level security;
revoke all on studio_internal.runway_settlements from public,anon,authenticated,service_role;
grant select on studio_internal.runway_settlements to service_role;

-- A legacy reconciliation or direct ledger write must never bypass the receipt.
create function studio_internal.guard_bound_settlement() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from studio_internal.runway_clip_reservations where job_id=old.id) then return new; end if;
 if old.status in ('completed','failed') or
    (old.provider_request_id is not null and new.provider_request_id is distinct from old.provider_request_id)
 then raise exception 'Bound task or settlement cannot be changed'; end if;
 if new.actual_charge_cents is not null or new.status in ('completed','failed') then
   if not exists(select 1 from studio_internal.runway_settlements s
     where s.job_id=old.id and s.task_id::text=new.provider_request_id
       and s.charge_cents=new.actual_charge_cents and s.charge_cents<=old.max_charge_cents
       and new.status=case when s.succeeded then 'completed' else 'failed' end)
   then raise exception 'Bound settlement receipt required'; end if;
 end if;
 return new;
end $$;
revoke all on function studio_internal.guard_bound_settlement() from public,anon,authenticated;
create trigger guard_bound_settlement before update of actual_charge_cents,status,provider_request_id
on public.studio_paid_jobs for each row execute function studio_internal.guard_bound_settlement();

create function studio_internal.settle_bound_runway_job(
 p_production uuid,p_job uuid,p_binding text,p_task uuid,p_quote text,
 p_receipt text,p_currency text,p_charge integer,p_success boolean
) returns boolean language plpgsql security definer set search_path='' as $$
declare
 j public.studio_paid_jobs%rowtype;
 a jsonb;
begin
 if p_task is null or p_charge is null or p_charge<0 or p_success is null
    or p_currency is distinct from 'USD' or coalesce(p_receipt,'') !~ '^[a-zA-Z0-9_.:-]{8,200}$'
 then return false; end if;
 -- Same lock order as the reservation transaction. Settlement must survive
 -- edits to the current storyboard, so use the immutable original approval.
 perform 1 from public.studio_productions where id=p_production for update;
 if not found then return false; end if;
 select * into j from public.studio_paid_jobs where id=p_job and production_id=p_production for update;
 if not found or j.provider is distinct from 'runway' or j.submission_started_at is null
    or j.provider_request_id is distinct from p_task::text or j.idempotency_key is distinct from p_binding
    or j.attempts<>1 or p_charge>j.max_charge_cents then return false; end if;
 select approval into a from studio_internal.runway_clip_reservations where job_id=j.id;
 if not found or a->>'clipBinding' is distinct from j.idempotency_key
    or a->>'quoteId' is distinct from p_quote or p_quote is null
    or a->>'ownerId' is distinct from j.owner_id::text
    or a->>'productionId' is distinct from p_production::text
    or a->>'currency' is distinct from p_currency
    or a->>'maximumCostCents' is distinct from j.max_charge_cents::text then return false; end if;
 if j.status in ('completed','failed') then
  return exists(select 1 from studio_internal.runway_settlements s
    where s.job_id=j.id and s.task_id=p_task and s.receipt_id=p_receipt
      and s.charge_cents=p_charge and s.succeeded=p_success
      and j.actual_charge_cents=p_charge and (j.status='completed')=p_success);
 end if;
 if j.status not in ('running','needs_reconciliation') or j.actual_charge_cents is not null then return false; end if;
 insert into studio_internal.runway_settlements(job_id,task_id,receipt_id,charge_cents,succeeded)
 values(j.id,p_task,p_receipt,p_charge,p_success) on conflict do nothing;
 if not found then return false; end if;
 update public.studio_paid_jobs set status=case when p_success then 'completed' else 'failed' end,
   actual_charge_cents=p_charge,lease_expires_at=null,updated_at=clock_timestamp() where id=j.id;
 if not found then raise exception 'Settlement not committed'; end if;
 return true;
end $$;
revoke all on function studio_internal.settle_bound_runway_job(uuid,uuid,text,uuid,text,text,text,integer,boolean) from public,anon,authenticated;
grant execute on function studio_internal.settle_bound_runway_job(uuid,uuid,text,uuid,text,text,text,integer,boolean) to service_role;
-- The worker pins the first verified private copy. Browser roles only have
-- SELECT on studio_paid_jobs and cannot attest an arbitrary uploaded file.
alter table public.studio_paid_jobs add column runway_output_sha256 text
 check (runway_output_sha256 is null or runway_output_sha256 ~ '^[0-9a-f]{64}$');
create function studio_internal.pin_runway_output(p_production uuid,p_job uuid,p_asset uuid,p_digest text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if coalesce(p_digest,'') !~ '^[0-9a-f]{64}$' then return false; end if;
 update public.studio_paid_jobs j set runway_output_sha256=p_digest,updated_at=clock_timestamp()
 from public.studio_productions p,public.studio_assets a,studio_internal.runway_settlements s
 where j.id=p_job and j.production_id=p_production and j.provider='runway' and j.status='completed'
 and (j.runway_output_sha256 is null or j.runway_output_sha256=p_digest)
 and s.job_id=j.id and s.succeeded and s.task_id::text=j.provider_request_id and s.charge_cents=j.actual_charge_cents
 and p.id=j.production_id and p.owner_id=j.owner_id and a.id=p_asset and a.owner_id=j.owner_id
 and a.production_id=p.id and a.project_id=p.project_id and a.media_type='video/mp4'
 and a.storage_path=j.owner_id::text||'/'||p.project_id::text||'/runway-'||j.id::text||'-'||p_digest||'.mp4';
 return found;
end $$;
revoke all on function studio_internal.pin_runway_output(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function studio_internal.pin_runway_output(uuid,uuid,uuid,text) to service_role;
commit;
