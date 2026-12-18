# Import an already settled Runway video

This is a recovery path for an existing settled job, not a generation submission or automatic scene assignment.

1. Open a cloud production, then its Runway job monitor.
2. A completed Runway job with a valid recorded actual charge within its reservation offers **Import completed video into private storage**.
3. The server verifies owner and production, reads the recorded Runway task (GET), and downloads a single MP4 result over HTTPS. No API secret is sent to the media CDN. The result is stored in the existing private bucket and registered against the production.
4. Open Render Workspace, select that production, and match the imported video to a storyboard scene. The ledger has no persisted scene/clip index, so no association is guessed.

The default allowed output hostname is the exact CloudFront hostname shown in the Runway [output documentation](https://docs.dev.runwayml.com/assets/outputs/). If Runway supplies another verified distribution hostname, configure a server-only comma-separated `RUNWAY_OUTPUT_HOSTS` allowlist of exact CloudFront distribution hostnames (no wildcard). Redirects, unexpected content types, multiple outputs, and output larger than 25 MiB fail closed. Signed URLs can expire; no URL is exposed to the user or stored. A content-addressed non-overwriting object and read-back SHA-256 verification permit recovery if registration was interrupted. The verification is against downloaded bytes, not an independently supplied provider checksum.

Live provider and cloud storage round-trip testing requires an existing settled task and a valid configured secret. No generation is enabled by this change.
