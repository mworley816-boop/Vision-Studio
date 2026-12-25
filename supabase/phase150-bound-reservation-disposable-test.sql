-- Run ONLY on a fresh disposable PostgreSQL database. CI creates it with no secrets.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
create table storage.objects(bucket_id text,name text);
create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
\ir phase9-schema.sql
\ir phase11-sync.sql
\ir phase22-queue.sql
\ir phase107-reservation-hardening.sql
grant all on all tables in schema public to service_role;
\ir phase150-bound-runway-reservation.sql

do $$ begin
 if has_function_privilege('anon','studio_internal.reserve_bound_runway_clip(jsonb,jsonb,jsonb)','execute') or has_function_privilege('authenticated','studio_internal.reserve_bound_runway_clip(jsonb,jsonb,jsonb)','execute') or has_table_privilege('authenticated','studio_internal.runway_clip_reservations','insert') then raise exception 'Browser role can reserve'; end if;
end $$;
insert into auth.users values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000009');
insert into public.studio_owners values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000009');
insert into public.studio_projects(id,owner_id,title,kind,visual_bible,revision) values('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Test project','music','{}',3);
insert into public.studio_productions(id,owner_id,project_id,title,kind,budget_cents,revision,storyboard) values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Test production','music',500,6,'{"scenes":[{"id":"s1","description":"Scene one","duration":15,"approved":true,"referenceAssetId":"00000000-0000-4000-8000-000000000004","referenceSnapshot":{"sceneReferenceAssetId":"00000000-0000-4000-8000-000000000004"}}]}');
insert into public.studio_assets(id,owner_id,project_id,production_id,storage_path,media_type) values('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002/start.png','image/png');

begin;
set local role service_role;
do $$
declare
 p uuid='00000000-0000-4000-8000-000000000003'; story jsonb; bible jsonb='{}'; a jsonb; q jsonb; prior uuid; replay uuid; second uuid; patch jsonb; blocked boolean;
begin
 select storyboard into story from public.studio_productions where id=p;
 a=jsonb_build_object('decision','approve_paid_clip','ownerId','00000000-0000-4000-8000-000000000001','projectId','00000000-0000-4000-8000-000000000002','productionId',p,'projectRevision',3,'productionRevision',6,'maximumClipSeconds',5,'clipIndex',0,'sceneId','s1','sceneOffsetSeconds',0,'durationSeconds',5,'clipBinding','vision-clip-v1:'||repeat('a',64)||':0','prompt','Scene one','referenceAssetId','00000000-0000-4000-8000-000000000004','referenceSha256',repeat('b',64),'resolution','480p','model','grok_imagine_1_5_lite','quoteId','quote-0001','currency','USD','maximumCostCents',300,'expiresAt',clock_timestamp()+interval '1 hour');
 prior=studio_internal.reserve_bound_runway_clip(a,bible,story);
 replay=studio_internal.reserve_bound_runway_clip(a,bible,story);
 if prior is null or prior is distinct from replay then raise exception 'Idempotent reservation failed'; end if;
 if not exists(select 1 from public.studio_paid_jobs where id=prior and max_charge_cents=300 and status='queued') then raise exception 'Ledger row missing'; end if;
 if not exists(select 1 from studio_internal.runway_clip_reservations where job_id=prior and approval=a) then raise exception 'Approval row missing'; end if;
 for patch in select value from jsonb_array_elements(jsonb_build_array(
  '{"decision":"reviewed_only"}'::jsonb,'{"ownerId":"00000000-0000-4000-8000-000000000009"}'::jsonb,'{"projectRevision":2}'::jsonb,'{"productionRevision":5}'::jsonb,'{"sceneOffsetSeconds":5}'::jsonb,'{"maximumCostCents":299}'::jsonb,
  jsonb_build_object('expiresAt',clock_timestamp()-interval '1 second'),
  jsonb_build_object('clipIndex',1,'sceneOffsetSeconds',5,'clipBinding','vision-clip-v1:'||repeat('a',64)||':1','quoteId','quote-0002','maximumCostCents',201)
 )) loop
  blocked=false;
  begin perform studio_internal.reserve_bound_runway_clip(a||patch,bible,story); exception when others then blocked=true; end;
  if not blocked then raise exception 'Invalid reservation was accepted: %',patch; end if;
 end loop;
 blocked=false;
 begin perform studio_internal.reserve_bound_runway_clip(a,bible,story||'{"changed":true}'::jsonb); exception when others then blocked=true; end;
 if not blocked then raise exception 'Stale snapshot was accepted'; end if;
 q=a||jsonb_build_object('clipIndex',1,'sceneOffsetSeconds',5,'clipBinding','vision-clip-v1:'||repeat('a',64)||':1','quoteId','quote-0002','maximumCostCents',200);
 second=studio_internal.reserve_bound_runway_clip(q,bible,story);
 if second is null or second=prior then raise exception 'Second exact slot failed'; end if;
 if (select sum(max_charge_cents) from public.studio_paid_jobs where production_id=p)<>500 then raise exception 'Production cap math incorrect'; end if;
 if (select count(*) from studio_internal.runway_clip_reservations)<>2 then raise exception 'Unexpected approval rows'; end if;
 q=a||jsonb_build_object('clipIndex',2,'sceneOffsetSeconds',10,'clipBinding','vision-clip-v1:'||repeat('a',64)||':2','quoteId','quote-0003','maximumCostCents',1);
 blocked=false;
 begin perform studio_internal.reserve_bound_runway_clip(q,bible,story); exception when others then blocked=true; end;
 if not blocked then raise exception 'Over-cap reservation accepted'; end if;
end $$;
rollback;
select 'Phase 150 disposable transaction checks passed' as result;
