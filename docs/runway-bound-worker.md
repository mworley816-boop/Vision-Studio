# Bound Runway submission worker

Phase 151 connects the Phase 150 reservation records to a dedicated worker state machine and the existing single-submission ledger. This is internal code; no live Runway transport or scheduled worker is installed.

- The reservation confirmation and independently verified quote must now include the SHA-256 of the exact private starting image. The worker reads the private bytes and verifies the hash again. Older approvals without byte identity cannot run; do not retrofit them by guessing. The actual future transport must deliver these exact bytes without substituting a mutable signed URL.
- The worker is disabled by default and requires a trusted adapter with independently verified idempotency, maximum charge, and exact image delivery. It claims only owner-approved bound jobs. Legacy generic claim/submission functions expressly exclude them.
- The one-way private database gate locks the current project and production, compares full saved snapshot digests and the persisted approval, verifies quote expiry, lease, asset and total reserved budget, and marks submission started before network I/O. An uncertain gate response must never result in a provider call.
- After a single transport attempt, a verified Runway task identifier is recorded with the existing service-only receipt function. Any ambiguous outcome is quarantined for manual reconciliation, retaining the reservation. Nothing retries automatically.
- CI runs the Phase 150 transaction tests and the new worker integration tests on disposable PostgreSQL. These are not production migrations.

Next: a trusted owner-facing exact-quote confirmation endpoint and an independently verified provider transport; don't enable the worker merely by changing a flag.
