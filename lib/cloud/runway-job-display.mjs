/** Safe, URL-free labels for owner-visible Runway ledger/task state. */
/**
 * @param {{ledgerStatus?: string, taskCheck?: string, manualReconciliationRequired?: boolean}} options
 */
export function describeRunwayJobStatus({ledgerStatus,taskCheck,manualReconciliationRequired=false}={}) {
 if(manualReconciliationRequired||taskCheck==='submission_unconfirmed')return 'Submission uncertain · manual reconciliation required';
 if(taskCheck==='pending')return 'Runway task pending';
 if(taskCheck==='running')return 'Runway task running';
 if(taskCheck==='succeeded')return 'Runway task completed';
 if(taskCheck==='cancelled')return 'Runway task cancelled · verify final charge';
 if(taskCheck==='failed')return 'Runway task failed';
 if(taskCheck==='not_found')return 'Runway task not found · reconcile ledger';
 if(taskCheck==='authentication_rejected')return 'Runway credentials rejected';
 if(taskCheck==='rate_limited')return 'Runway rate limited · check again later';
 if(taskCheck==='provider_error'||taskCheck==='network_unavailable'||taskCheck==='timed_out'||taskCheck==='unavailable'||taskCheck==='unverified')return 'Runway status unavailable · no automatic retry';
 if(taskCheck==='invalid_task_id'||taskCheck==='not_configured')return 'Runway status cannot be checked · configuration required';
 if(taskCheck==='ledger_settled')return ledgerStatus==='completed'?'Completed · ledger settled':'Failed · ledger settled';
 if(taskCheck==='not_submitted')return ledgerStatus==='queued'?'Queued · not submitted to provider':'Not submitted to provider';
 if(ledgerStatus==='needs_reconciliation')return 'Manual reconciliation required';
 if(ledgerStatus==='running')return 'Submission recorded · status not checked';
 if(ledgerStatus==='queued')return 'Queued · not submitted to provider';
 if(ledgerStatus==='completed')return 'Completed · ledger settled';
 if(ledgerStatus==='failed')return 'Failed · ledger settled';
 return 'Status unavailable · verify ledger';
}
