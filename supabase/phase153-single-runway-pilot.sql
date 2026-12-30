-- One private permit per production. No client may issue or reset permits.
create table studio_internal.runway_pilot(
 production_id uuid primary key references public.studio_productions(id),
 project_revision integer not null, production_revision integer not null,
 scene_id text not null, image_id uuid not null, expires_at timestamptz not null,
 job_id uuid unique references public.studio_paid_jobs(id), receipt_hash text
);
alter table studio_internal.runway_pilot enable row level security;
revoke all on studio_internal.runway_pilot from public,anon,authenticated;
create function public.studio_start_pilot(p_production uuid,p_binding text,p_hash text,p_receipt_hash text,p_project_rev integer,p_prod_rev integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); permit studio_internal.runway_pilot%rowtype; prod public.studio_productions%rowtype;
 bible jsonb; scene jsonb; approval jsonb; job uuid; worker text:='pilot-'||gen_random_uuid()::text;
begin
 if u is null or p_receipt_hash is null or p_receipt_hash !~ '^[0-9a-f]{64}$' then raise exception 'Missing credentials'; end if;
 select * into strict permit from studio_internal.runway_pilot where production_id=p_production and job_id is null and expires_at>clock_timestamp() and project_revision=p_project_rev and production_revision=p_prod_rev for update;
 select * into strict prod from public.studio_productions where id=p_production and owner_id=u and revision=p_prod_rev and kind='episode' and mode='approval' and budget_cents=2000;
 select visual_bible into strict bible from public.studio_projects where id=prod.project_id and owner_id=u and revision=p_project_rev;
 scene:=prod.storyboard->'scenes'->0;
 if scene->>'id' is distinct from permit.scene_id or scene->>'referenceAssetId' is distinct from permit.image_id::text or scene->>'duration' is distinct from '5' then raise exception 'Pilot changed'; end if;
 approval:=jsonb_build_object('decision','approve_paid_clip','ownerId',u,'projectId',prod.project_id,'productionId',p_production,
  'projectRevision',p_project_rev,'productionRevision',p_prod_rev,'maximumClipSeconds',5,'clipIndex',0,'sceneId',permit.scene_id,
  'sceneOffsetSeconds',0,'durationSeconds',5,'clipBinding',p_binding,'prompt',scene->>'description','referenceAssetId',permit.image_id,
  'referenceSha256',p_hash,'resolution','720p','model','grok_imagine_1_5_lite','quoteId',worker,'currency','USD',
  'maximumCostCents',25,'expiresAt',least(permit.expires_at,clock_timestamp()+interval '45 seconds'),'router','vision-grok-lite-25');
 job:=studio_internal.reserve_bound_runway_clip(approval,bible,prod.storyboard);
 if exists(select 1 from public.studio_paid_jobs where production_id=p_production and id<>job) then raise exception 'Not first job'; end if;
 update public.studio_paid_jobs set status='running',worker_id=worker,attempts=1,lease_expires_at=clock_timestamp()+interval '120 seconds'
 where id=job and status='queued' and attempts=0 and submission_started_at is null and provider_request_id is null;
 if not found then raise exception 'Already claimed'; end if;
 if studio_internal.begin_bound_runway_submission(job,worker,approval,p_hash) is distinct from true then raise exception 'Gate refused'; end if;
 update studio_internal.runway_pilot set job_id=job,receipt_hash=p_receipt_hash where production_id=p_production;
 return job;
end $$;
create function public.studio_finish_pilot(p_job uuid,p_nonce text,p_task text)
returns boolean language plpgsql security definer set search_path='' as $$
declare worker text; ok boolean;
begin
 select j.worker_id into strict worker from studio_internal.runway_pilot p join public.studio_paid_jobs j on j.id=p.job_id
 where p.job_id=p_job and j.owner_id=auth.uid() and p.receipt_hash=encode(sha256(convert_to(p_nonce,'UTF8')),'hex') for update of p;
 if p_task is null then
  ok:=studio_internal.quarantine_bound_runway_job(p_job,worker);
 elsif p_task ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' then
  ok:=studio_internal.record_provider_submission(p_job,worker,p_task);
 end if;
 if ok is distinct from true then raise exception 'Invalid receipt'; end if;
 update studio_internal.runway_pilot set receipt_hash=null where job_id=p_job;
 return true;
end $$;
revoke all on function public.studio_start_pilot(uuid,text,text,text,integer,integer),public.studio_finish_pilot(uuid,text,text) from public,anon,authenticated;
grant execute on function public.studio_start_pilot(uuid,text,text,text,integer,integer),public.studio_finish_pilot(uuid,text,text) to authenticated;
