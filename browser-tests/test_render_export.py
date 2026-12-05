import json
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    clips = []
    for color in ("red", "blue"):
        path = root / (color + ".webm")
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                        f"color={color}:s=160x90:r=30:d=2", "-c:v", "libvpx",
                        str(path)], check=True)
        clips.append(str(path))
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        page = browser.new_page(accept_downloads=True)
        page.goto(os.environ["VISION_NEXT_TEST_URL"] + "/render")
        page.get_by_label("Preview video clips").set_input_files(clips)
        with page.expect_download(timeout=60000) as pending:
            page.get_by_role("button", name="Render and download silent preview").click()
        output = root / "preview.webm"
        pending.value.save_as(str(output))
        tone = root / "music.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                        "sine=frequency=440:duration=5", str(tone)], check=True)
        page.get_by_label("Preview soundtrack").set_input_files(str(tone))
        with page.expect_download(timeout=60000) as pending:
            page.get_by_role("button", name="Render and download with soundtrack").click()
        mixed = root / "mixed.webm"
        pending.value.save_as(str(mixed))
        browser.close()
    mixed_probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error",
        "-show_streams", "-of", "json", str(mixed)]))
    assert any(s["codec_name"] == "opus" for s in mixed_probe["streams"])
    assert any(s["codec_name"] == "vp8" for s in mixed_probe["streams"])
    subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(mixed),
                    "-f", "null", "-"], check=True)
    probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error",
        "-count_frames", "-show_streams", "-of", "json", str(output)]))
    video = next(s for s in probe["streams"] if s["codec_type"] == "video")
    assert video["codec_name"] == "vp8", video
    assert (video["width"], video["height"]) == (1280, 720), video
    assert int(video["nb_read_frames"]) >= 60, video
    assert not any(s["codec_type"] == "audio" for s in probe["streams"])
    subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(output),
                    "-f", "null", "-"], check=True)
    print("Browser WebM download decoded successfully")
