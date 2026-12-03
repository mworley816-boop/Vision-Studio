import test from 'node:test';
import assert from 'node:assert/strict';
import {describeRunwayJobStatus} from '../lib/cloud/runway-job-display.mjs';

test('maps provider task states to safe dashboard labels',()=>{
 assert.equal(describeRunwayJobStatus({ledgerStatus:'running',taskCheck:'pending'}),'Runway task pending');
 assert.equal(describeRunwayJobStatus({ledgerStatus:'running',taskCheck:'running'}),'Runway task running');
 assert.equal(describeRunwayJobStatus({ledgerStatus:'running',taskCheck:'succeeded'}),'Runway task completed');
 assert.equal(describeRunwayJobStatus({ledgerStatus:'running',taskCheck:'failed'}),'Runway task failed');
});

test('uncertain submissions always require manual reconciliation',()=>{
 assert.match(describeRunwayJobStatus({ledgerStatus:'needs_reconciliation',taskCheck:'submission_unconfirmed',manualReconciliationRequired:true}),/manual reconciliation required/);
});

test('ledger-only states do not imply a provider task was submitted',()=>{
 assert.match(describeRunwayJobStatus({ledgerStatus:'queued',taskCheck:'not_submitted'}),/not submitted to provider/);
 assert.match(describeRunwayJobStatus({ledgerStatus:'completed',taskCheck:'ledger_settled'}),/Completed/);
 assert.match(describeRunwayJobStatus({ledgerStatus:'failed',taskCheck:'ledger_settled'}),/Failed/);
});

test('provider errors fail closed and never recommend an automatic retry',()=>{
 for(const taskCheck of ['not_found','authentication_rejected','rate_limited','provider_error','network_unavailable','timed_out','unavailable','unverified']){
  const label=describeRunwayJobStatus({ledgerStatus:'running',taskCheck});
  assert.match(label,/Runway|reconcile/);
  assert.doesNotMatch(label,/retry now|automatically retry/i);
 }
});
