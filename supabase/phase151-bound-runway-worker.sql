-- REVIEW PATCH ONLY. Requires phases 9,11,22,107,109 and 150.
-- Service-only worker transitions. No transport, scheduler or provider activation.
begin;
-- Route bound jobs away from the legacy generic queue.
create or replace function studio_internal.claim_job(p_worker text,p_lease_seconds integer default 120)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if p_worker is null or length(p_worker) not between 8 and 120 or p_lease_seconds is null or p_lease_seconds not between 30 and 600 then raise exception 'Invalid worker lease'; end if;
 select j.id into v_id from public.studio_paid_jobs j where j.status='queued'
  and j.idempotency_key not like 'vision-clip-v1:%'
  and not exists(select 1 from studio_internal.runway_clip_reservations r where r.job_id=j.id)
  order by j.created_at,j.id for update of j skip locked limit 1;
 if v_id is null then return null; end if;
 update public.studio_paid_jobs set status='running',worker_id=p_worker,attempts=attempts+1,lease_expires_at=clock_timestamp()+make_interval(secs=>p_lease_seconds),updated_at=clock_timestamp() where id=v_id;
 return v_id;
end $$;
-- The legacy submission gate cannot consume a bound job's single opportunity.
create or replace function studio_internal.begin_provider_submission(p_job uuid,p_worker text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.studio_paid_jobs j set submission_started_at=clock_timestamp(),updated_at=clock_timestamp()
 where j.id=p_job and j.worker_id=p_worker and j.status='running' and j.provider='runway'
 and j.attempts=1 and j.lease_expires_at>clock_timestamp()
 and j.submission_started_at is null and j.provider_request_id is null
 and j.idempotency_key not like 'vision-clip-v1:%'
 and not exists(select 1 from studio_internal.runway_clip_reservations r where r.job_id=j.id);
 return found;
end $$;

create function studio_internal.claim_bound_runway_job(p_worker text,p_lease_seconds integer default 120)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_job public.studio_paid_jobs%rowtype; v_approval jsonb; v_kind text;
begin
 if p_worker is null or length(p_worker) not between 8 and 120 or p_lease_seconds is null or p_lease_seconds not between 30 and 600 then raise exception 'Invalid worker lease'; end if;
 select j.id into v_id from public.studio_paid_jobs j join studio_internal.runway_clip_reservations r on r.job_id=j.id
 where j.status='queued' and j.provider='runway' and j.attempts=0 and j.submission_started_at is null and j.provider_request_id is null
 order by j.created_at,j.id for update of j skip locked limit 1;
 if v_id is null then return null; end if;
 update public.studio_paid_jobs set status='running',worker_id=p_worker,attempts=1,lease_expires_at=clock_timestamp()+make_interval(secs=>p_lease_seconds),updated_at=clock_timestamp() where id=v_id returning * into v_job;
 select approval into v_approval from studio_internal.runway_clip_reservations where job_id=v_id;
 select kind into v_kind from public.studio_productions where id=v_job.production_id;
 return jsonb_build_object('job',to_jsonb(v_job),'approval',v_approval,'kind',v_kind);
end $$;

create function studio_internal.begin_bound_runway_submission(p_job uuid,p_worker text,p_approval jsonb,p_reference_sha256 text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_record studio_internal.runway_clip_reservations%rowtype; v_job public.studio_paid_jobs%rowtype; v_project_kind text; v_kind text; v_cap integer; v_bible jsonb; v_story jsonb; v_used bigint;
begin
 -- Do not lock the job before its project and production (same lock order as reserve/reconcile).
 select * into v_record from studio_internal.runway_clip_reservations where job_id=p_job;
 if not found or v_record.approval is distinct from p_approval or p_approval->>'decision' is distinct from 'approve_paid_clip' or p_reference_sha256 is null or p_reference_sha256 !~ '^[a-f0-9]{64}$' or p_reference_sha256 is distinct from p_approval->>'referenceSha256' then return false; end if;
 perform 1 from public.studio_owners where user_id=(p_approval->>'ownerId')::uuid for share;
 if not found then return false; end if;
 select visual_bible,kind into v_bible,v_project_kind from public.studio_projects where id=(p_approval->>'projectId')::uuid and owner_id=(p_approval->>'ownerId')::uuid and revision=(p_approval->>'projectRevision')::integer for share;
 if not found or encode(sha256(convert_to(v_bible::text,'UTF8')),'hex') is distinct from v_record.bible_digest then return false; end if;
 select storyboard,kind,budget_cents into v_story,v_kind,v_cap from public.studio_productions where id=(p_approval->>'productionId')::uuid and project_id=(p_approval->>'projectId')::uuid and owner_id=(p_approval->>'ownerId')::uuid and revision=(p_approval->>'productionRevision')::integer for update;
 if not found or encode(sha256(convert_to(v_story::text,'UTF8')),'hex') is distinct from v_record.storyboard_digest or not ((v_project_kind='music' and v_kind='music' and v_cap=500) or (v_project_kind='series' and v_kind='episode' and v_cap=2000)) then return false; end if;
 perform 1 from public.studio_assets where id=(p_approval->>'referenceAssetId')::uuid and owner_id=(p_approval->>'ownerId')::uuid and project_id=(p_approval->>'projectId')::uuid and media_type in ('image/png','image/jpeg','image/webp') for share;
 if not found then return false; end if;
 select coalesce(sum(case when status in ('completed','failed') and actual_charge_cents is not null then greatest(actual_charge_cents,0) else greatest(max_charge_cents,coalesce(actual_charge_cents,0)) end),0) into v_used from public.studio_paid_jobs where production_id=(p_approval->>'productionId')::uuid;
 if v_used>v_cap then return false; end if;
 -- This UPDATE is the one-way atomic submission barrier. It happens before any network I/O.
 update public.studio_paid_jobs set submission_started_at=clock_timestamp(),updated_at=clock_timestamp()
 where id=p_job and owner_id=(p_approval->>'ownerId')::uuid and production_id=(p_approval->>'productionId')::uuid
 and idempotency_key=p_approval->>'clipBinding' and max_charge_cents=(p_approval->>'maximumCostCents')::integer
 and provider='runway' and status='running' and worker_id=p_worker and attempts=1 and lease_expires_at>clock_timestamp()
 and submission_started_at is null and provider_request_id is null
 and (p_approval->>'expiresAt')::timestamptz>clock_timestamp();
 return found;
end $$;

create function studio_internal.quarantine_bound_runway_job(p_job uuid,p_worker text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.studio_paid_jobs j set status='needs_reconciliation',updated_at=clock_timestamp()
 where j.id=p_job and j.worker_id=p_worker and j.status='running' and exists(select 1 from studio_internal.runway_clip_reservations r where r.job_id=j.id);
 return found;
end $$;
revoke all on function studio_internal.claim_job(text,integer),studio_internal.begin_provider_submission(uuid,text),studio_internal.claim_bound_runway_job(text,integer),studio_internal.begin_bound_runway_submission(uuid,text,jsonb,text),studio_internal.quarantine_bound_runway_job(uuid,text) from public,anon,authenticated;
grant execute on function studio_internal.claim_job(text,integer),studio_internal.begin_provider_submission(uuid,text),studio_internal.claim_bound_runway_job(text,integer),studio_internal.begin_bound_runway_submission(uuid,text,jsonb,text),studio_internal.quarantine_bound_runway_job(uuid,text) to service_role;
commit;
