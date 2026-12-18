# Revision-bound Runway clip job identities

The render workspace can now prefill matching completed Runway jobs. It never guesses scene identity from job order, dates or price.

- Choose the exact saved production and clip split (5, 10 or 15 seconds). Download the clip job plan for future reservation integration.
- Keys have the form vision-clip-v1:<sha256>:<zero-based clip index>. The SHA-256 covers project ID, production ID, saved revision, clip split and the ordered scene IDs, descriptions and durations. A revision or split change invalidates them.
- The existing privileged reservation ledger has a unique (production_id,idempotency_key) constraint. No new database column or migration is needed. A future trusted reservation adapter must recompute the key from the current saved storyboard, bind it to its matching approved clip, and pass the key to the atomic reservation function. It must independently validate approval, quote, budget and provider contract. A downloaded plan or matching key is not authority to spend.
- The owner-scoped completed-only job-history route exposes only recognized clip identifiers, never unrelated raw keys. The browser preselects a unique eligible exact match for each slot. Older untagged jobs require explicit matching; linked jobs for a different snapshot or slot cannot be assigned. Duplicate exact matches are not automatically selected.
- Batch recovery continues to verify the saved storyboard before and after importing, and the server rechecks each completed job's ownership, settlement, budget, provider output and private storage. A matching key is a ledger correlation, not visual validation or proof of provider request contents.
- No actual reservation or submission service is enabled by this phase. Existing untagged jobs do not acquire a binding retroactively. Do not mutate production jobs to attach keys; old jobs can be manually reviewed in the renderer.
