#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Download 12 unique CET-4 listening audio streams (m3u8 -> MP3) using ffmpeg.
"""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
AUDIO_MAP_PATH = ROOT / "scripts" / "data" / "audio_map.json"
OUT_DIR = ROOT / "03_听力音频MP3"
FFMPEG = r"C:\Users\honor\AppData\Local\Programs\ffmpeg\bin\ffmpeg.exe"


def sec_to_mmss(sec: float) -> str:
    m = int(sec // 60)
    s = int(round(sec % 60))
    if s == 60:
        m += 1
        s = 0
    return f"{m:02d}:{s:02d}"


def download_one(source_id: str, m3u8: str, out_file: Path) -> tuple[str, bool, str]:
    if out_file.exists() and out_file.stat().st_size > 5_000_000:
        return source_id, True, "already exists"
    cmd = [
        FFMPEG,
        "-y",
        "-loglevel",
        "error",
        "-i",
        m3u8,
        "-vn",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        str(out_file),
    ]
    for attempt in range(2):
        try:
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
            if res.returncode == 0 and out_file.exists() and out_file.stat().st_size > 5_000_000:
                mb = out_file.stat().st_size / (1024 * 1024)
                return source_id, True, f"OK ({mb:.1f} MB)"
            err = res.stderr.strip() or f"exit {res.returncode}"
        except Exception as e:
            err = str(e)
    return source_id, False, err


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_map = json.loads(AUDIO_MAP_PATH.read_text(encoding="utf-8"))

    unique_jobs = {}
    for pid, info in audio_map.items():
        sid = info["audioSourceId"]
        if sid not in unique_jobs:
            unique_jobs[sid] = (info["m3u8"], OUT_DIR / info["mp3File"])

    print(f"Downloading {len(unique_jobs)} unique listening MP3s with 4 workers...")
    failures = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(download_one, sid, m3u8, out_f) for sid, (m3u8, out_f) in sorted(unique_jobs.items())]
        for fut in as_completed(futs):
            sid, ok, msg = fut.result()
            print(f"  [{sid}] {msg}")
            if not ok:
                failures.append((sid, msg))

    # Write shared mapping markdown
    lines = [
        "# 听力音频与共用套次说明",
        "",
        "说明：根据大学英语四级统考规律，每次考试的**第3套**与第1或第2套共用同一套听力录音。本目录已去重，仅保留 **12 个独立 MP3**。",
        "",
        "| 试卷套次 | 对应音频文件 | 听力来源 | Section A (1-7) | Section B (8-15) | Section C (16-25) |",
        "| :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for pid in sorted(audio_map.keys(), reverse=True):
        info = audio_map[pid]
        y, m, s = pid.split("-")
        src = "独立音频" if not info["sharedWith"] else f"共用 {info['sharedWith']}"
        pieces = info.get("pieces", [])
        sec_a = f"{sec_to_mmss(pieces[0]['start'])}–{sec_to_mmss(pieces[2]['end'])}" if len(pieces) >= 3 else "-"
        sec_b = f"{sec_to_mmss(pieces[3]['start'])}–{sec_to_mmss(pieces[4]['end'])}" if len(pieces) >= 5 else "-"
        sec_c = f"{sec_to_mmss(pieces[5]['start'])}–{sec_to_mmss(pieces[7]['end'])}" if len(pieces) >= 8 else "-"
        lines.append(f"| {y}年{m}月 第{s}套 | `{info['mp3File']}` | {src} | {sec_a} | {sec_b} | {sec_c} |")

    (OUT_DIR / "听力共用套次说明.md").write_text("\n".join(lines), encoding="utf-8")

    if failures:
        raise RuntimeError(f"Audio download failures: {failures}")
    print("All 12 MP3s downloaded successfully.")


if __name__ == "__main__":
    main()
