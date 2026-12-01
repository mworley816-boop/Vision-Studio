-- Review-only patch for existing Phase 22 ledger. Do not deploy before database integration tests.
begin;
create or replace function studio_internal.reserve_job(
 p_production_id uuid,p_key text,p_provider text,p_max_cents integer
) returns uuid language plpgsql security invoker set search_path='' as $$
declare v_owner uuid; v_budget integer; v_kind text; v_used bigint; v_id uuid;
begin
 if p_key is null or length(p_key) not between 8 and 180 or p_provider is distinct from 'runway' or p_max_cents is null or p_max_cents not between 1 and 2000 then raise exception 'Invalid reservation'; end if;
 select owner_id,budget_cents,kind into v_owner,v_budget,v_kind from public.studio_productions where id=p_production_id for update;
 if not found or v_budget is distinct from (case v_kind when 'music' then 500 when 'episode' then 2000 else 0 end) then raise exception 'Invalid production budget'; end if;
 select id into v_id from public.studio_paid_jobs where production_id=p_production_id and idempotency_key=p_key;
 if found then
  if not exists(select 1 from public.studio_paid_jobs where id=v_id and provider=p_provider and max_charge_cents=p_max_cents and owner_id=v_owner) then raise exception 'Reservation identity mismatch'; end if;
  return v_id;
 end if;
 -- Missing or inconsistent settlement must retain the full reservation.
 select coalesce(sum(case when status in ('completed','failed') and actual_charge_cents is not null then greatest(actual_charge_cents,0) else greatest(max_charge_cents,coalesce(actual_charge_cents,0)) end),0) into v_used from public.studio_paid_jobs where production_id=p_production_id;
 if v_used+p_max_cents>v_budget then raise exception 'Production spending cap exceeded'; end if;
 insert into public.studio_paid_jobs(production_id,owner_id,idempotency_key,provider,max_charge_cents) values(p_production_id,v_owner,p_key,p_provider,p_max_cents) returning id into v_id;
 return v_id;
end $$;
revoke all on function studio_internal.reserve_job(uuid,text,text,integer) from public,anon,authenticated;
grant execute on function studio_internal.reserve_job(uuid,text,text,integer) to service_role;
commit;
