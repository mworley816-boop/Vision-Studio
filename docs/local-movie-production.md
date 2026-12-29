# Producing a local episode

In Cloud, save the storyboard and Visual Bible. Open Preview, load the saved production and expand **Create video or voice**. The standalone **Make a movie** editor at `/generate` also accepts one shot per line, for example `A seed sprouts | Pip: Look!`.

1. Choose **Animate saved scene references** for exact source artwork when all scenes have images. For new pictures, select **AI illustrations + motion**. Use a trusted local ComfyUI installation on loopback port 8188 with the SDXL base 1.0 checkpoint named `sd_xl_base_1.0.safetensors`. Restrict its allowed origin to the studio origin. Allow browser local network access only for your trusted studio.
2. Set recurring details before planning. The SDXL prompt includes the Visual Bible style, assigned characters and wardrobe, and the recurring details within a combined 500-character limit. A fixed seed helps consistency but does not lock faces. Review each shot when identity matters.
3. Plan shots. Saved dialogue, narration and timed storyboard lines use local synthesis. Confirm the displayed voices. Verified local locks use the saved speed. Unassigned speakers default to a matching storybook name or Heart. External or unavailable locks require a new local assignment. Singing cues are spoken. Fix overruns in the storyboard and reload.
4. Start rendering. Keep the tab visible, including during real-time assembly. Download the final movie for long-term storage. No paid provider fallback exists. ComfyUI retains its outputs separately.
5. IndexedDB stores standalone work in one slot and saved projects by project, production, revisions and clip length. Reopen the same revision and split to resume. Start over removes the current slot. Clearing site data removes all local drafts. Use a private browser profile and one editing tab. Storage depends on available browser quota and does not sync between devices.

## Verification

With a built app running locally, run `VISION_NEXT_TEST_URL=http://127.0.0.1:3000 python browser-tests/test_movie_draft.py`. Requires Playwright Chromium and FFmpeg. Set VISION_CHROMIUM_PATH for a system Chromium executable. Only the ComfyUI image service is simulated. This exercises real local speech and depth models, browser recording, assembly, persistence after reload and downloaded media inspection.
