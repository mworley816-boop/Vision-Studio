import json
import math
import struct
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
        page.get_by_label("Preview export format").select_option("mp4")
        supported = page.evaluate("""() => ['video/mp4;codecs=avc1.42001f,mp4a.40.2',
            'video/mp4;codecs=avc1,mp4a.40.2'].some(m => MediaRecorder.isTypeSupported(m))""")
        if supported:
            with page.expect_download(timeout=60000) as pending:
                page.get_by_role("button", name="Render and download with soundtrack").click()
            assert pending.value.suggested_filename.endswith(".mp4")
            mp4 = root / "native.mp4"
            pending.value.save_as(str(mp4))
            info = json.loads(subprocess.check_output(["ffprobe", "-v", "error",
                "-show_format", "-show_streams", "-of", "json", str(mp4)]))
            assert "mp4" in info["format"]["format_name"]
            assert any(s["codec_name"] == "h264" for s in info["streams"])
            assert any(s["codec_name"] == "aac" for s in info["streams"])
            subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(mp4),
                "-f", "null", "-"], check=True)
            print("PASS: native MP4 with AAC decoded")
        else:
            page.get_by_role("button", name="Render and download with soundtrack").click()
            page.get_by_role("status").filter(has_text="H.264 MP4 recording is unavailable").wait_for()
            print("Native MP4 unavailable: fallback guidance verified, MP4 encoding not tested")
        page.reload()
        manifest = root / "production.json"
        manifest.write_text(json.dumps({
            "scenes": [{"id": "blue", "duration": 1}, {"id": "red", "duration": 1}],
            "results": [
                {"clipIndex": i, "sceneId": color, "sceneOffsetSeconds": 0,
                 "durationSeconds": 1, "status": "completed", "assetId": color}
                for i, color in enumerate(("blue", "red"))
            ],
            "assets": {"blue": "blue.webm", "red": "red.webm"}
        }))
        page.get_by_label("Preview production manifest").set_input_files(str(manifest))
        page.get_by_text("Manifest timeline: 2 clips", exact=False).wait_for()
        page.get_by_label("Preview video clips").set_input_files(clips[:1])
        page.get_by_role("button", name="Render and download silent preview").click()
        page.get_by_role("status").filter(has_text="Select exactly one file named blue.webm").wait_for()
        page.get_by_label("Preview video clips").set_input_files(clips)
        with page.expect_download(timeout=60000) as pending:
            page.get_by_role("button", name="Render and download silent preview").click()
        assembled = root / "assembled.webm"
        pending.value.save_as(str(assembled))
        browser.close()
    frames = json.loads(subprocess.check_output(["ffprobe", "-v", "error",
        "-select_streams", "v:0", "-show_frames", "-show_entries",
        "frame=best_effort_timestamp_time", "-of", "json", str(assembled)]))["frames"]
    times = [float(frame["best_effort_timestamp_time"]) for frame in frames]
    assert 1.7 <= times[-1]-times[0] <= 2.3, times
    for at, expected in ((0.4, "blue"), (1.4, "red")):
        rgb = subprocess.check_output(["ffmpeg", "-v", "error", "-ss", str(at),
            "-i", str(assembled), "-frames:v", "1", "-vf", "scale=1:1",
            "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])
        assert len(rgb) == 3, rgb
        red, green, blue = rgb
        assert (blue > red+100 if expected == "blue" else red > blue+100), (at, rgb)
    print("PASS: manifest order, missing asset rejection and planned trimming verified")
    mixed_probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error",
        "-show_streams", "-of", "json", str(mixed)]))
    assert any(s["codec_name"] == "opus" for s in mixed_probe["streams"])
    assert any(s["codec_name"] == "vp8" for s in mixed_probe["streams"])
    subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(mixed),
                    "-f", "null", "-"], check=True)
    pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(mixed),
        "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"])
    samples = [v[0] for v in struct.iter_unpack("<h", pcm)]
    assert 3.5 <= len(samples) / 16000 <= 4.5, "Unexpected audio duration"
    for start in (0.5, 1.5, 2.0, 2.5, 3.0):
        window = samples[int(start*16000):int((start+0.25)*16000)]
        assert len(window) == 4000
        rms = math.sqrt(sum(v*v for v in window)/len(window))
        assert rms > 300, (start, rms, "Missing audible soundtrack")
        # Check that the expected 440 Hz tone dominates nearby frequencies.
        def power(hz):
            return sum(sum(v*fn(2*math.pi*hz*i/16000)
                for i,v in enumerate(window))**2 for fn in (math.sin,math.cos))
        assert power(440) > 10*max(power(330),power(550),1), start
    packets = json.loads(subprocess.check_output(["ffprobe", "-v", "error",
        "-show_packets", "-show_entries", "packet=stream_index,pts_time,duration_time",
        "-of", "json", str(mixed)]))["packets"]
    ends = {}
    starts = {}
    for packet in packets:
        if "pts_time" not in packet:
            continue
        index = packet["stream_index"]
        pts = float(packet["pts_time"])
        starts[index] = min(starts.get(index, pts), pts)
        ends[index] = max(ends.get(index, pts), pts+float(packet.get("duration_time", 0)))
    assert len(ends) == 2, ends
    assert max(starts.values())-min(starts.values()) < 0.25, starts
    assert max(ends.values())-min(ends.values()) < 0.35, ends
    assert all(3.5 <= ends[i]-starts[i] <= 4.5 for i in ends), ends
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
