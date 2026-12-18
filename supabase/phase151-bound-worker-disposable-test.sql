-- CI-only disposable database; includes and re-runs Phase 150 checks.
\set ON_ERROR_STOP on
\ir phase150-bound-reservation-disposable-test.sql
\ir phase109-submission-tracking.sql
\ir phase151-bound-runway-worker.sql
do $$ begin
 if has_function_privilege('anon','studio_internal.claim_bound_runway_job(text,integer)','execute') or has_function_privilege('authenticated','studio_internal.begin_bound_runway_submission(uuid,text,jsonb,text)','execute') or has_function_privilege('authenticated','studio_internal.quarantine_bound_runway_job(uuid,text)','execute') then raise exception 'Public worker execution is allowed'; end if;
end $$;
begin;
set local role service_role;
do $$
declare
 p uuid='00000000-0000-4000-8000-000000000003'; story jsonb; a jsonb; q jsonb; first uuid; second uuid; claim1 jsonb; claim2 jsonb; j1 uuid; j2 uuid; a1 jsonb; a2 jsonb; legacy uuid; h text=repeat('b',64);
begin
 select storyboard into story from public.studio_productions where id=p;
 a=jsonb_build_object('decision','approve_paid_clip','ownerId','00000000-0000-4000-8000-000000000001','projectId','00000000-0000-4000-8000-000000000002','productionId',p,'projectRevision',3,'productionRevision',6,'maximumClipSeconds',5,'clipIndex',0,'sceneId','s1','sceneOffsetSeconds',0,'durationSeconds',5,'clipBinding','vision-clip-v1:'||repeat('a',64)||':0','prompt','Scene one','referenceAssetId','00000000-0000-4000-8000-000000000004','referenceSha256',h,'resolution','480p','model','grok_imagine_1_5_lite','quoteId','quote-0001','currency','USD','maximumCostCents',100,'expiresAt',clock_timestamp()+interval '1 hour');
 q=a||jsonb_build_object('clipIndex',1,'sceneOffsetSeconds',5,'clipBinding','vision-clip-v1:'||repeat('a',64)||':1','quoteId','quote-0002');
 first=studio_internal.reserve_bound_runway_clip(a,'{}',story);
 second=studio_internal.reserve_bound_runway_clip(q,'{}',story);
 if first is null or second is null or first=second then raise exception 'Fixture reservation failed'; end if;
 if studio_internal.claim_job('legacy-worker',120) is not null then raise exception 'Legacy claim stole bound job'; end if;
 legacy=studio_internal.reserve_job(p,'legacy-key-test','runway',20);
 if studio_internal.claim_job('legacy-worker',120) is distinct from legacy or not studio_internal.begin_provider_submission(legacy,'legacy-worker') then raise exception 'Legacy queue broke'; end if;
 claim1=studio_internal.claim_bound_runway_job('bound-worker-1',120);
 claim2=studio_internal.claim_bound_runway_job('bound-worker-2',120);
 j1=(claim1->'job'->>'id')::uuid; j2=(claim2->'job'->>'id')::uuid; a1=claim1->'approval'; a2=claim2->'approval';
 if j1 is null or j2 is null or j1=j2 or j1 not in (first,second) or j2 not in (first,second) or claim1->>'kind' is distinct from 'music' then raise exception 'Bound claim failed'; end if;
 if studio_internal.claim_bound_runway_job('bound-worker-3',120) is not null then raise exception 'Claimed job twice'; end if;
 if studio_internal.begin_provider_submission(j1,'bound-worker-1') then raise exception 'Legacy submission bypassed paid approval'; end if;
 if studio_internal.begin_bound_runway_submission(j1,'bound-worker-2',a1,h) then raise exception 'Wrong worker accepted'; end if;
 if studio_internal.begin_bound_runway_submission(j1,'bound-worker-1',a1,repeat('c',64)) then raise exception 'Wrong image digest accepted'; end if;
 if studio_internal.begin_bound_runway_submission(j1,'bound-worker-1',a1||'{"maximumCostCents":101}',h) then raise exception 'Altered approval accepted'; end if;
 if not studio_internal.begin_bound_runway_submission(j1,'bound-worker-1',a1,h) then raise exception 'Valid atomic begin refused'; end if;
 if studio_internal.begin_bound_runway_submission(j1,'bound-worker-1',a1,h) then raise exception 'Second submission accepted'; end if;
 if not studio_internal.record_provider_submission(j1,'bound-worker-1','00000000-0000-4000-8000-000000000005') then raise exception 'Provider receipt not recorded'; end if;
 -- Full digest rejects changed content even when a browser did not advance revision.
 update public.studio_productions set storyboard=story||'{"tampered":true}'::jsonb where id=p;
 if studio_internal.begin_bound_runway_submission(j2,'bound-worker-2',a2,h) then raise exception 'Stale snapshot accepted'; end if;
 if not studio_internal.quarantine_bound_runway_job(j2,'bound-worker-2') then raise exception 'Quarantine failed'; end if;
 if not exists(select 1 from public.studio_paid_jobs where id=j2 and status='needs_reconciliation' and submission_started_at is null and max_charge_cents=100) then raise exception 'Quarantine released or submitted reserved charge'; end if;
end $$;
rollback;
select 'Phase 151 disposable worker transaction checks passed' as result;
