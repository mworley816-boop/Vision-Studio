import json
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as directory, sync_playwright() as p:
    root = Path(directory)
    browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(accept_downloads=True)
    for seconds in (180, 420):
        clips = []
        for index, color in enumerate(("red", "blue")):
            path = root / f"{seconds}-{index}.webm"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                f"color={color}:s=160x90:r=30:d={seconds//2}", "-c:v", "libvpx",
                str(path)], check=True)
            clips.append(str(path))
        tone = root / f"{seconds}.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
            f"sine=frequency=440:duration={seconds+1}", str(tone)], check=True)
        page.goto(os.environ["VISION_NEXT_TEST_URL"] + "/render")
        page.get_by_label("Preview video clips").set_input_files(clips)
        page.get_by_label("Preview soundtrack").set_input_files(str(tone))
        with page.expect_download(timeout=(seconds+120)*1000) as pending:
            page.get_by_role("button", name="Render and download with soundtrack").click()
        output = root / f"finished-{seconds}.webm"
        pending.value.save_as(str(output))
        probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error",
            "-count_frames", "-show_streams", "-show_packets",
            "-show_entries", "stream=index,codec_name,width,height,nb_read_frames:packet=stream_index,pts_time,duration_time",
            "-of", "json", str(output)]))
        video = next(s for s in probe["streams"] if s["codec_name"] == "vp8")
        audio = next(s for s in probe["streams"] if s["codec_name"] == "opus")
        assert (video["width"], video["height"]) == (1280, 720)
        assert int(video["nb_read_frames"]) >= seconds*15, video
        starts, ends = {}, {}
        for packet in probe["packets"]:
            if "pts_time" not in packet:
                continue
            i = packet["stream_index"]
            pts = float(packet["pts_time"])
            starts[i] = min(starts.get(i, pts), pts)
            ends[i] = max(ends.get(i, pts), pts+float(packet.get("duration_time", 0)))
        for i in (video["index"], audio["index"]):
            assert abs(ends[i]-starts[i]-seconds) <= 1, (seconds, starts, ends)
        assert max(ends.values())-min(ends.values()) <= 0.5, ends
        subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(output),
            "-f", "null", "-"], check=True)
        print(f"PASS: {seconds}-second browser export decoded", flush=True)
    browser.close()
