-- REVIEW PATCH ONLY. Requires phases 9, 11, 22, 107 and integration tests.
-- Private, service-only transaction. No scheduler, provider call or application route.
begin;
create table studio_internal.runway_clip_reservations (
 job_id uuid primary key references public.studio_paid_jobs(id) on delete restrict,
 approval jsonb not null check(jsonb_typeof(approval)='object'),
 bible_digest text not null check(bible_digest ~ '^[a-f0-9]{64}$'),
 storyboard_digest text not null check(storyboard_digest ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp()
);
alter table studio_internal.runway_clip_reservations enable row level security;
revoke all on studio_internal.runway_clip_reservations from public,anon,authenticated;
grant select,insert on studio_internal.runway_clip_reservations to service_role;

create function studio_internal.reserve_bound_runway_clip(p_approval jsonb,p_bible jsonb,p_storyboard jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 v_owner uuid; v_project uuid; v_production uuid; v_job uuid;
 v_project_rev integer; v_production_rev integer; v_split integer; v_index integer; v_offset integer; v_duration integer; v_max integer;
 v_key text; v_expiry timestamptz; v_project_kind text; v_kind text; v_cap integer;
 v_db_bible jsonb; v_db_story jsonb; v_scene jsonb; v_position bigint; v_expected_index bigint; v_used bigint;
 v_bible_digest text; v_story_digest text; v_prior jsonb;
begin
 if p_approval is null or jsonb_typeof(p_approval) is distinct from 'object' or p_approval->>'decision' is distinct from 'approve_paid_clip' or p_approval->>'currency' is distinct from 'USD' or p_approval->>'model' is distinct from 'grok_imagine_1_5_lite' or coalesce(p_approval->>'resolution','') not in ('480p','720p') or coalesce(p_approval->>'referenceSha256','') !~ '^[a-f0-9]{64} then raise exception 'Invalid paid clip approval'; end if;
 v_owner=(p_approval->>'ownerId')::uuid; v_project=(p_approval->>'projectId')::uuid; v_production=(p_approval->>'productionId')::uuid;
 v_project_rev=(p_approval->>'projectRevision')::integer; v_production_rev=(p_approval->>'productionRevision')::integer;
 v_split=(p_approval->>'maximumClipSeconds')::integer; v_index=(p_approval->>'clipIndex')::integer;
 v_offset=(p_approval->>'sceneOffsetSeconds')::integer; v_duration=(p_approval->>'durationSeconds')::integer; v_max=(p_approval->>'maximumCostCents')::integer;
 v_key=p_approval->>'clipBinding'; v_expiry=(p_approval->>'expiresAt')::timestamptz;
 if v_owner is null or v_project is null or v_production is null or v_project_rev is null or v_project_rev<0 or v_production_rev is null or v_production_rev<0 or v_split is null or v_split not in (5,10,15) or v_index is null or v_index not between 0 and 99 or v_offset is null or v_offset<0 or v_duration is null or v_duration not between 1 and v_split or v_max is null or v_max not between 1 and 2000 or v_key is null or v_key !~ ('^vision-clip-v1:[a-f0-9]{64}:'||v_index::text||'$') or v_expiry is null or v_expiry<=clock_timestamp() or v_expiry>clock_timestamp()+interval '24 hours' then raise exception 'Invalid or expired clip quote'; end if;
 perform 1 from public.studio_owners where user_id=v_owner for share;
 if not found then raise exception 'Owner not enrolled'; end if;
 -- Lock order: project then production; reserve_job takes the same production lock.
 select visual_bible,kind into v_db_bible,v_project_kind from public.studio_projects where id=v_project and owner_id=v_owner and revision=v_project_rev for share;
 if not found or v_db_bible is distinct from p_bible then raise exception 'Project snapshot stale'; end if;
 select storyboard,kind,budget_cents into v_db_story,v_kind,v_cap from public.studio_productions where id=v_production and owner_id=v_owner and project_id=v_project and revision=v_production_rev for update;
 if not found or v_db_story is distinct from p_storyboard then raise exception 'Production snapshot stale'; end if;
 if not ((v_project_kind='music' and v_kind='music' and v_cap=500) or (v_project_kind='series' and v_kind='episode' and v_cap=2000)) or v_max>v_cap then raise exception 'Invalid production budget'; end if;
 if jsonb_typeof(v_db_story->'scenes') is distinct from 'array' or jsonb_array_length(v_db_story->'scenes') not between 1 and 100 then raise exception 'Invalid storyboard'; end if;
 if exists(select 1 from jsonb_array_elements(v_db_story->'scenes') s where s->>'id' is null or jsonb_typeof(s->'duration') is distinct from 'number' or (s->>'duration')::integer not between 1 and 30 or s->'approved' is distinct from 'true'::jsonb) then raise exception 'Invalid or unapproved storyboard'; end if;
 if (select count(distinct s->>'id') from jsonb_array_elements(v_db_story->'scenes') s)<>jsonb_array_length(v_db_story->'scenes') then raise exception 'Duplicate storyboard scene'; end if;
 if (select sum((s->>'duration')::integer) from jsonb_array_elements(v_db_story->'scenes') s)>420 then raise exception 'Storyboard exceeds duration limit'; end if;
 select s,ordinality into v_scene,v_position from jsonb_array_elements(v_db_story->'scenes') with ordinality as a(s,ordinality) where s->>'id'=p_approval->>'sceneId';
 if not found or v_offset >= (v_scene->>'duration')::integer or v_offset%v_split<>0 or v_duration<>least(v_split,(v_scene->>'duration')::integer-v_offset) or v_scene->>'description' is distinct from p_approval->>'prompt' or v_scene->>'referenceAssetId' is distinct from p_approval->>'referenceAssetId' or v_scene->'referenceSnapshot'->>'sceneReferenceAssetId' is distinct from p_approval->>'referenceAssetId' then raise exception 'Clip differs from approved scene'; end if;
 select coalesce(sum(((s->>'duration')::integer+v_split-1)/v_split),0)+v_offset/v_split into v_expected_index from jsonb_array_elements(v_db_story->'scenes') with ordinality as a(s,ordinality) where ordinality<v_position;
 if v_expected_index<>v_index then raise exception 'Clip position differs'; end if;
 perform 1 from public.studio_assets where id=(p_approval->>'referenceAssetId')::uuid and owner_id=v_owner and project_id=v_project and media_type in ('image/png','image/jpeg','image/webp') and storage_path like v_owner::text||'/'||v_project::text||'/%' for share;
 if not found then raise exception 'Starting image unavailable'; end if;
 v_bible_digest=encode(sha256(convert_to(v_db_bible::text,'UTF8')),'hex');
 v_story_digest=encode(sha256(convert_to(v_db_story::text,'UTF8')),'hex');
 -- Existing slot may only replay the exact approved request, never adopt a bare legacy job.
 select j.id,r.approval into v_job,v_prior from public.studio_paid_jobs j left join studio_internal.runway_clip_reservations r on r.job_id=j.id and r.bible_digest=v_bible_digest and r.storyboard_digest=v_story_digest where j.production_id=v_production and j.idempotency_key=v_key;
 if found then
  if v_prior is distinct from p_approval or not exists(select 1 from public.studio_paid_jobs where id=v_job and owner_id=v_owner and provider='runway' and max_charge_cents=v_max) then raise exception 'Reservation identity conflict'; end if;
  return v_job;
 end if;
 -- Lock held: retain full reservation for every non-final or uncertain charge.
 select coalesce(sum(case when status in ('completed','failed') and actual_charge_cents is not null then greatest(actual_charge_cents,0) else greatest(max_charge_cents,coalesce(actual_charge_cents,0)) end),0) into v_used from public.studio_paid_jobs where production_id=v_production;
 if v_used+v_max>v_cap then raise exception 'Production spending cap exceeded'; end if;
 v_job=studio_internal.reserve_job(v_production,v_key,'runway',v_max);
 insert into studio_internal.runway_clip_reservations(job_id,approval,bible_digest,storyboard_digest) values(v_job,p_approval,v_bible_digest,v_story_digest);
 return v_job;
end $$;
revoke all on function studio_internal.reserve_bound_runway_clip(jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function studio_internal.reserve_bound_runway_clip(jsonb,jsonb,jsonb) to service_role;
commit;
 or length(coalesce(p_approval->>'quoteId','')) not between 8 and 200 then raise exception 'Invalid paid clip approval'; end if;
 v_owner=(p_approval->>'ownerId')::uuid; v_project=(p_approval->>'projectId')::uuid; v_production=(p_approval->>'productionId')::uuid;
 v_project_rev=(p_approval->>'projectRevision')::integer; v_production_rev=(p_approval->>'productionRevision')::integer;
 v_split=(p_approval->>'maximumClipSeconds')::integer; v_index=(p_approval->>'clipIndex')::integer;
 v_offset=(p_approval->>'sceneOffsetSeconds')::integer; v_duration=(p_approval->>'durationSeconds')::integer; v_max=(p_approval->>'maximumCostCents')::integer;
 v_key=p_approval->>'clipBinding'; v_expiry=(p_approval->>'expiresAt')::timestamptz;
 if v_owner is null or v_project is null or v_production is null or v_project_rev is null or v_project_rev<0 or v_production_rev is null or v_production_rev<0 or v_split is null or v_split not in (5,10,15) or v_index is null or v_index not between 0 and 99 or v_offset is null or v_offset<0 or v_duration is null or v_duration not between 1 and v_split or v_max is null or v_max not between 1 and 2000 or v_key is null or v_key !~ ('^vision-clip-v1:[a-f0-9]{64}:'||v_index::text||'$') or v_expiry is null or v_expiry<=clock_timestamp() or v_expiry>clock_timestamp()+interval '24 hours' then raise exception 'Invalid or expired clip quote'; end if;
 perform 1 from public.studio_owners where user_id=v_owner for share;
 if not found then raise exception 'Owner not enrolled'; end if;
 -- Lock order: project then production; reserve_job takes the same production lock.
 select visual_bible,kind into v_db_bible,v_project_kind from public.studio_projects where id=v_project and owner_id=v_owner and revision=v_project_rev for share;
 if not found or v_db_bible is distinct from p_bible then raise exception 'Project snapshot stale'; end if;
 select storyboard,kind,budget_cents into v_db_story,v_kind,v_cap from public.studio_productions where id=v_production and owner_id=v_owner and project_id=v_project and revision=v_production_rev for update;
 if not found or v_db_story is distinct from p_storyboard then raise exception 'Production snapshot stale'; end if;
 if not ((v_project_kind='music' and v_kind='music' and v_cap=500) or (v_project_kind='series' and v_kind='episode' and v_cap=2000)) or v_max>v_cap then raise exception 'Invalid production budget'; end if;
 if jsonb_typeof(v_db_story->'scenes') is distinct from 'array' or jsonb_array_length(v_db_story->'scenes') not between 1 and 100 then raise exception 'Invalid storyboard'; end if;
 if exists(select 1 from jsonb_array_elements(v_db_story->'scenes') s where s->>'id' is null or jsonb_typeof(s->'duration') is distinct from 'number' or (s->>'duration')::integer not between 1 and 30 or s->'approved' is distinct from 'true'::jsonb) then raise exception 'Invalid or unapproved storyboard'; end if;
 if (select count(distinct s->>'id') from jsonb_array_elements(v_db_story->'scenes') s)<>jsonb_array_length(v_db_story->'scenes') then raise exception 'Duplicate storyboard scene'; end if;
 if (select sum((s->>'duration')::integer) from jsonb_array_elements(v_db_story->'scenes') s)>420 then raise exception 'Storyboard exceeds duration limit'; end if;
 select s,ordinality into v_scene,v_position from jsonb_array_elements(v_db_story->'scenes') with ordinality as a(s,ordinality) where s->>'id'=p_approval->>'sceneId';
 if not found or v_offset >= (v_scene->>'duration')::integer or v_offset%v_split<>0 or v_duration<>least(v_split,(v_scene->>'duration')::integer-v_offset) or v_scene->>'description' is distinct from p_approval->>'prompt' or v_scene->>'referenceAssetId' is distinct from p_approval->>'referenceAssetId' or v_scene->'referenceSnapshot'->>'sceneReferenceAssetId' is distinct from p_approval->>'referenceAssetId' then raise exception 'Clip differs from approved scene'; end if;
 select coalesce(sum(((s->>'duration')::integer+v_split-1)/v_split),0)+v_offset/v_split into v_expected_index from jsonb_array_elements(v_db_story->'scenes') with ordinality as a(s,ordinality) where ordinality<v_position;
 if v_expected_index<>v_index then raise exception 'Clip position differs'; end if;
 perform 1 from public.studio_assets where id=(p_approval->>'referenceAssetId')::uuid and owner_id=v_owner and project_id=v_project and media_type in ('image/png','image/jpeg','image/webp') and storage_path like v_owner::text||'/'||v_project::text||'/%' for share;
 if not found then raise exception 'Starting image unavailable'; end if;
 v_bible_digest=encode(sha256(convert_to(v_db_bible::text,'UTF8')),'hex');
 v_story_digest=encode(sha256(convert_to(v_db_story::text,'UTF8')),'hex');
 -- Existing slot may only replay the exact approved request, never adopt a bare legacy job.
 select j.id,r.approval into v_job,v_prior from public.studio_paid_jobs j left join studio_internal.runway_clip_reservations r on r.job_id=j.id and r.bible_digest=v_bible_digest and r.storyboard_digest=v_story_digest where j.production_id=v_production and j.idempotency_key=v_key;
 if found then
  if v_prior is distinct from p_approval or not exists(select 1 from public.studio_paid_jobs where id=v_job and owner_id=v_owner and provider='runway' and max_charge_cents=v_max) then raise exception 'Reservation identity conflict'; end if;
  return v_job;
 end if;
 -- Lock held: retain full reservation for every non-final or uncertain charge.
 select coalesce(sum(case when status in ('completed','failed') and actual_charge_cents is not null then greatest(actual_charge_cents,0) else greatest(max_charge_cents,coalesce(actual_charge_cents,0)) end),0) into v_used from public.studio_paid_jobs where production_id=v_production;
 if v_used+v_max>v_cap then raise exception 'Production spending cap exceeded'; end if;
 v_job=studio_internal.reserve_job(v_production,v_key,'runway',v_max);
 insert into studio_internal.runway_clip_reservations(job_id,approval,bible_digest,storyboard_digest) values(v_job,p_approval,v_bible_digest,v_story_digest);
 return v_job;
end $$;
revoke all on function studio_internal.reserve_bound_runway_clip(jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function studio_internal.reserve_bound_runway_clip(jsonb,jsonb,jsonb) to service_role;
commit;
