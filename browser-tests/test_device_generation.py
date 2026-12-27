"""Opt-in integration: real browser inference on a synthetic test pattern. No paid endpoints."""
import json
import os
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

url = os.environ["VISION_NEXT_TEST_URL"]
with tempfile.TemporaryDirectory() as directory, sync_playwright() as playwright:
    root = Path(directory)
    image = root / "test.png"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=480x270", "-frames:v", "1", str(image)], check=True)
    browser = playwright.chromium.launch(executable_path=os.getenv("VISION_CHROMIUM_PATH"), args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width":390, "height":844}, accept_downloads=True)
    requests = []
    page.context.on("request", lambda r: requests.append((r.method,urlparse(r.url).hostname,urlparse(r.url).path)))
    page.on("pageerror", lambda error: print("Page error", error, flush=True))
    page.on("console", lambda msg: print(msg.text[:180],flush=True) if "Local inference" in msg.text else None)
    page.goto(url + "/generate",timeout=90000)
    field = page.get_by_label("What do you want to make?")
    field.select_option("voice")
    page.get_by_label("Dialogue").fill("Welcome to Vision Studio.")
    page.get_by_role("button", name="Generate voice").click()
    for format_name in ["WAV","WEBM"]:
        if format_name == "WEBM":
            field.select_option("motion")
            page.get_by_label("Starting image").set_input_files(image)
            page.get_by_role("button", name="Create motion video").click()
        download = page.get_by_role("link",name="Download "+format_name)
        try:
            expect(download.or_(page.get_by_text('Could not run the',exact=False))).to_be_visible(timeout=300000)
            expect(download).to_be_visible(timeout=1000)
        except AssertionError:
            print(page.locator('body').inner_text(),flush=True)
            raise
        assert page.evaluate("document.body.scrollWidth") == 390
        path = root / ("out."+format_name.lower())
        with page.expect_download() as item:
            download.click()
        item.value.save_as(path)
        result = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(path)]))
        types = [s['codec_type'] for s in result['streams']]
        assert 'audio' in types
        if format_name == "WEBM":
            assert 'video' in types
            frames = subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-vf","fps=1,scale=64:36","-f","framemd5","-"])
            hashes = {line.split(b',')[-1] for line in frames.splitlines() if not line.startswith(b'#')}
            assert len(hashes)>1
        pcm = subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-map","0:a","-f","s16le","-"])
        assert len(pcm)>20000 and len(set(pcm))>64
        print("PASS",format_name,types,path.stat().st_size,flush=True)
    assert not any(host and ('runwayml.com' in host or path.endswith('/prompt')) for _,host,path in requests)
    assert not any(method=='POST' and host!=urlparse(url).hostname for method,host,_ in requests)
    assert not any(host and 'huggingface.co' in host for _,host,_ in requests)
    browser.close()
