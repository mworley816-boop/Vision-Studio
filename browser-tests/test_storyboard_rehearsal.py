import json
import os
from pathlib import Path
import subprocess
import tempfile
from playwright.sync_api import sync_playwright, expect

with tempfile.TemporaryDirectory() as directory, sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(accept_downloads=True)
    url = os.environ["VISION_NEXT_TEST_URL"] + "/rehearsal"
    for mode in ("approval", "auto"):
        page.goto(url)
        page.get_by_label("Rehearsal mode").select_option(mode)
        render = page.get_by_role("button", name="Render and download storyboard rehearsal")
        if mode == "approval":
            expect(render).to_be_disabled()
            checks = page.get_by_role("checkbox")
            expect(checks).to_have_count(2)
            checks.nth(0).check()
            expect(render).to_be_disabled()
            checks.nth(1).check()
        expect(render).to_be_enabled()
        with page.expect_download(timeout=30000) as pending:
            render.click()
        output = Path(directory) / (mode + ".webm")
        pending.value.save_as(str(output))
        expect(page.get_by_role("status")).to_contain_text("No AI jobs or payments created")
        info = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(output)]))
        assert len(info["streams"]) == 1 and info["streams"][0]["codec_name"] == "vp8", info
        assert info["streams"][0]["width"] == 960 and info["streams"][0]["height"] == 540
        packets = json.loads(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_packets","-show_entries","packet=pts_time","-of","json",str(output)]))["packets"]
        times = [float(packet["pts_time"]) for packet in packets]
        assert 3.5 <= times[-1] - times[0] <= 4.5, times
        subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(output),"-f","null","-"],check=True)
        print("PASS: " + mode + " silent storyboard rehearsal download, duration, dimensions and decoding")
    browser.close()
