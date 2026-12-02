import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('../supabase/phase109-submission-tracking.sql',import.meta.url),'utf8');
test('submission tracking requires fresh first lease and unused marker',()=>{for(const s of ["status='running'","attempts=1","lease_expires_at>clock_timestamp()","submission_started_at is null","provider_request_id is null","worker_id=p_worker","return found"])assert.ok(sql.includes(s),s)});
test('provider identity cannot be overwritten and functions remain private',()=>{for(const s of ['provider_request_id=p_request','submission_started_at is not null','from public,anon,authenticated','to service_role','security invoker'])assert.ok(sql.includes(s),s)});
