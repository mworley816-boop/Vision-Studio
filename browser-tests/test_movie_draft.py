"""Real Kokoro, depth, animation, assembly and IndexedDB. Only ComfyUI is simulated."""
import json
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with tempfile.TemporaryDirectory() as directory, sync_playwright() as playwright:
    output = Path(directory) / "movie.webm"
    browser = playwright.chromium.launch(executable_path=os.getenv("VISION_CHROMIUM_PATH"))
    page = browser.new_page()
    page.on("console", lambda msg: print(msg.text[:180], flush=True) if msg.type in ("warning","error") else None)
    page.on("pageerror", lambda e: print(e, flush=True))
    jobs = []

    def comfy(route):
        req = route.request
        headers = {"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"content-type"}
        if req.method == "OPTIONS":
            return route.fulfill(headers=headers)
        if "/object_info" in req.url:
            data = {name:{} for name in ["KSampler","CLIPTextEncode","VAEDecode","EmptyLatentImage","SaveImage"]}
            data["CheckpointLoaderSimple"] = {"input":{"required":{"ckpt_name":[["sd_xl_base_1.0.safetensors"]]}}}
        elif "/prompt" in req.url:
            jobs.append(req.post_data_json["prompt"])
            data = {"prompt_id":"local"}
        elif "/history" in req.url:
            data = {"local":{"status":{"completed":True,"status_str":"success"},
                             "outputs":{"11":{"images":[{"filename":"VisionStudio_1.png","type":"output"}]}}}}
        else:
            png = subprocess.check_output(["ffmpeg","-v","error","-f","lavfi","-i",
                "testsrc=s=480x270","-frames:v","1","-f","image2pipe","-vcodec","png","-"])
            return route.fulfill(headers=headers, body=png, content_type="image/png")
        route.fulfill(headers=headers, json=data)

    page.route("http://127.0.0.1:8188/**", comfy)
    page.goto(os.environ["VISION_NEXT_TEST_URL"] + "/generate")
    studio = page.locator(".deviceStudio").first
    studio.get_by_label("One idea").fill("Garden | Pip: Look!\nFlower | Petal: It opened!")
    studio.get_by_label("Video source").select_option("still")
    studio.get_by_label("Recurring characters").fill("Watercolor rabbits")
    studio.get_by_label("Workflow").select_option("auto")
    studio.get_by_text("Plan shots").click()
    studio.get_by_text("Produce automatically").click()
    link = studio.get_by_text("Download vision-movie")
    try:
        expect(link).to_be_visible(timeout=240000)
    finally:
        print(studio.get_by_role("status").inner_text(), flush=True)
    expect(studio.get_by_text("Saved in this browser.")).to_be_visible()
    page.reload()
    expect(link).to_be_visible()
    assert len(jobs) == 2 and all(j["2"]["inputs"]["text"].startswith("Watercolor rabbits") for j in jobs)
    with page.expect_download() as result:
        link.click()
    result.value.save_as(output)
    probe = json.loads(subprocess.check_output(["ffprobe","-v","error","-count_packets","-show_streams","-of","json",output]))
    streams = {s["codec_type"]:int(s["nb_read_packets"]) for s in probe["streams"]}
    print(streams)
    assert streams["video"] > 10 and streams["audio"] > 10
    browser.close()
