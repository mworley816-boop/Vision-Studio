# Local video rendering

The local renderer runs on a trusted computer with Node.js, FFmpeg and FFprobe on PATH. It does not run inside the Cloudflare Worker or contact an AI provider.

From the repository root, create a folder named media and place opening.mp4 and closing.mp4 (at least one second each) and music.wav (at least two seconds) inside it. Use only media you have permission to use.

Run:

    node scripts/render-local-video.mjs examples/local-render-manifest.json media finished.mp4

The output is media/finished.mp4. The output must not already exist. The example renders two seconds at 720p, 30 fps, H.264 and AAC. Source clip audio is discarded; the separate audio placements supply the soundtrack.

For your own production, update scenes, results, assets and audioTracks together. Scene durations are integer seconds. Clips split at 15 seconds by default. Results must match the manifest's clip index, scene ID, offset and duration. Asset paths are relative to the media folder. Audio placement values are milliseconds. The renderer checks declared durations and probes source streams.

Use trusted local media only. Do not expose this CLI directly to public uploads. A failed render may leave a partial output; inspect and remove it before retrying. Cloud rendering, automatic AI generation and website downloads are not implemented by this CLI.

No provider charges are initiated by local rendering; local compute and storage still have costs.
