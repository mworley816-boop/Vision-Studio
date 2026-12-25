# Vision Studio MVP completion objective

Consolidated acceptance criteria, rather than adding a new planning phase for each small change.

- **Private workspace:** owner authentication, multiple independent projects, saved visual bible and approved storyboard, private starting images, production mode, and a persistent per-production budget ledger.
- **No-charge end-to-end rehearsal:** on the production's cloud screen, load the exact saved storyboard and render an actual silent WebM timing preview. Automatic rehearsal assembles all clips; approval-based rehearsal requires each clip to be reviewed. A public sample at /rehearsal demonstrates both without login. This is a local animatic, not generated AI footage; it never calls a model, creates a job, or authorizes payment.
- **Verified paid integration:** show an exact saved clip, revisions, prompt, image SHA-256, resolution and duration; confirm independently verified provider credentials, exact-image delivery, idempotency and maximum charge semantics before connecting any live transport. Do not claim that a published reference rate is a binding maximum-charge quote.
- **Automatic production:** after explicit owner permission to spend for a specific production, orchestrate the verified, budget-reserved clips without further user intervention; stop if the budget or verified provider contract cannot support the next clip. No automatic paid activation is permitted.
- **Approval-based production:** require exact owner approval for every paid clip, then reserve atomically, submit at most once, reconcile uncertain outcomes, collect verified clips and deliver the finished assembled video.
- **Hard caps:** USD 500 cents for music videos (up to 180 seconds); USD 2000 cents for episodes (up to 420 seconds). Count reservations and unresolved outcomes against the cap. Never silently increase a cap or substitute an unverified rate.
- **Deployment and verification:** pass unit, disposable database, browser export, and application-build checks; apply reviewed migrations to the owner-authorized environment; confirm deployed owner authentication, project isolation, saved rehearsal, and a full no-charge test. Only test real paid generation after express owner authorization.

## Current limitations

The internal reservation and submission state machine is not a live provider adapter. Exact clip review is read-only, returns no quote, and intentionally cannot reserve or authorize a paid job. A browser rehearsal is silent, uses image placeholders when references are unavailable, and runs in real time in a visible tab. The existing render workspace assembles local video clips and optional user-provided soundtrack. Do not describe the MVP as a working AI generator until real provider delivery and the complete authorized paid flow have been verified. No production database migration, generation flag, paid provider request, or payment is activated by this change.

## Production progress and dispatch

Loading a saved session reads all paid jobs for that production through owner RLS. The console shows settled spend, outstanding reservations and current clip status. A truncated ledger fails closed. Reload after settlement to refresh.

The internal advanceProduction function consumes trusted consent records. Automatic mode requires a single decision covering the entire ordered set of quoted clips. Approval mode requires a separate decision for the next slot. Each invocation can reserve one slot only. The database rechecks the cap under lock. Outstanding jobs pause advancement until settlement. Completed jobs still require output verification before assembly.

There is no public dispatch route. A trusted consent store, verified quote source, private database transport, settlement event handler and provider adapter are still required for live operation. The Runway API reference lists the model. Its deletion guidance does not establish idempotent task creation or a binding charge ceiling. Never reuse a rehearsal decision as payment consent.
