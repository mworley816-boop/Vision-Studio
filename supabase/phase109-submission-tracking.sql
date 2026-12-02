-- Review-only additive patch; no provider calls or automatic scheduling.
begin;
alter table public.studio_paid_jobs add column submission_started_at timestamptz;
-- A successful call consumes the single submission opportunity before network I/O.
create function studio_internal.begin_provider_submission(p_job uuid,p_worker text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.studio_paid_jobs set submission_started_at=clock_timestamp(),updated_at=clock_timestamp()
 where id=p_job and worker_id=p_worker and status='running' and provider='runway'
 and attempts=1 and lease_expires_at>clock_timestamp()
 and submission_started_at is null and provider_request_id is null;
 return found;
end $$;
create function studio_internal.record_provider_submission(p_job uuid,p_worker text,p_request text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_request is null or p_request !~ '^[A-Za-z0-9_.:-]{8,200}$' then return false; end if;
 update public.studio_paid_jobs set provider_request_id=p_request,updated_at=clock_timestamp()
 where id=p_job and worker_id=p_worker and status in ('running','needs_reconciliation')
 and submission_started_at is not null and (provider_request_id is null or provider_request_id=p_request);
 return found;
end $$;
revoke all on function studio_internal.begin_provider_submission(uuid,text),studio_internal.record_provider_submission(uuid,text,text) from public,anon,authenticated;
grant execute on function studio_internal.begin_provider_submission(uuid,text),studio_internal.record_provider_submission(uuid,text,text) to service_role;
commit;
