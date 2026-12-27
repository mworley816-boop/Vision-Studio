# Video and voice without metered inference

Open /generate, or open a saved production, choose Preview, load the saved production, and expand Create video or voice. Generation starts only when you click a generation button. Download results before closing or changing tools. These files stay on the device and are not uploaded to the cloud project.

## Provider cost and limitations

- Voice uses [Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) to synthesize English dialogue. It exports WAV.
- Image motion uses [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) for depth and a camera move over a still. Optional Kokoro narration extends the clip to fit. It does not generate new character actions or lip sync. Use a current browser with WebAssembly, sufficient memory, and MediaRecorder. Keep the tab visible during recording.
- Text to video uses the [ComfyUI Wan 2.2 5B workflow](https://docs.comfy.org/tutorials/video/wan/wan2_2) with a fixed native graph. It needs a separate installation on your own GPU computer, at 127.0.0.1:8188. Use the setup command on the page and grant local network permission only on your trusted device. Use local models, no remote forwarder and no paid compute. The web client only submits once, polls that job and downloads its MP4. If disconnected, check the local queue before submitting again. Stopping polling cannot stop the GPU.
- With local hardware there is no per-generation provider charge, metered API key or paid fallback. Data, electricity and hardware costs are outside the provider budget. The build downloads pinned models from Hugging Face. The browser receives checksum-verified static files from Vision Studio. The browser processes the image and speech text locally. WAN sends the prompt to local ComfyUI. Initial model downloads can exceed 100 MB. Use Wi-Fi.

## Runway

The [task API](https://docs.dev.runwayml.com/api/) documents final cost.credits on terminal tasks. Pending estimates are ignored. The monitor displays final credits, including zero refunds. The settlement verifier requires those credits to match an independently verified receipt when present. [Published pricing](https://docs.dev.runwayml.com/guides/pricing/) does not establish a tax-inclusive USD ceiling. Router maxCreditsPerGeneration filters estimated costs. Neither that option nor a prepaid credit balance proves an enforceable all-in charge limit and safe retry semantics. [fal pricing](https://docs.fal.ai/model-apis/pricing) likewise describes estimates and prepaid credits. The metered transports remain off. All previous production caps remain in place.

## Validation

Use npm run dev or npm run build to package the browser worker and its WebAssembly runtime. Run browser-tests/test_device_generation.py with VISION_NEXT_TEST_URL set to a running instance, Playwright, Chromium, FFmpeg and FFprobe. It downloads open models and runs local inference on test inputs. Tests in tests/local-wan.test.mjs use mocked loopback responses. A real GPU render requires a configured local installation.

## Make a movie

Open /generate or load a saved production. One idea expands into four camera prompts using a fixed template. For precise control, enter one shot per line and use a vertical bar before optional English dialogue. A saved production supplies its own mode, descriptions and durations. Longer scenes split into shots of up to five seconds. Dialogue must fit the shot. Only local Wan generates new action. The photo option uses depth motion and allows a different image on each shot.

Automatic mode renders sequentially and assembles once all media is available. Review mode pauses for each take. Editing a shot invalidates its approval. Regenerating replaces the footage on success. Downloads, edits and take approvals are local to the tab and do not modify the saved storyboard or authorize provider jobs.

Use a soundtrack you own for music videos. It loops or trims to the timeline. Export records in real time at 832 × 480 with fades, voice and a quieter music bed when dialogue is present. Keep the tab active and download before closing. A stopped local Wan task may remain queued in ComfyUI.
