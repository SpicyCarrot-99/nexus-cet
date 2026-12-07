#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Verify all generated CET-4 study bank outputs:
  1. Exact file counts (18+18+14 PDFs, 12 MP3s, webapp, study plan)
  2. PDF integrity & zero-spoiler check via pymupdf
  3. Zero scraping residue ('全卷构成')
  4. Render 4 representative pages to PNG for visual inspection
  5. ffprobe check on all 12 MP3s + node --check on webapp JS
"""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pymupdf

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
PREVIEW_DIR = ROOT / "scripts" / "_verify_previews"
FFMPEG = r"C:\Users\honor\AppData\Local\Programs\ffmpeg\bin\ffmpeg.exe"

SPOILER_WORDS = ["参考答案", "【解析】", "答案定位", "【高分范文】", "全卷构成"]


def main():
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)

    exam_q = sorted((ROOT / "01_整套真题PDF" / "纯试题卷").glob("*.pdf"))
    exam_a = sorted((ROOT / "01_整套真题PDF" / "答案解析卷").glob("*.pdf"))
    topic_pdfs = sorted((ROOT / "02_题型专项训练").rglob("*.pdf"))
    mp3s = sorted((ROOT / "03_听力音频MP3").glob("*.mp3"))

    print(f"Counts -> pure_exam={len(exam_q)}, exam_ans={len(exam_a)}, topic_pdfs={len(topic_pdfs)}, mp3s={len(mp3s)}")
    assert len(exam_q) == 18, f"Expected 18 pure exam PDFs, got {len(exam_q)}"
    assert len(exam_a) == 18, f"Expected 18 exam analysis PDFs, got {len(exam_a)}"
    assert len(topic_pdfs) == 14, f"Expected 14 topic PDFs, got {len(topic_pdfs)}"
    assert len(mp3s) == 12, f"Expected 12 MP3s, got {len(mp3s)}"
    assert (ROOT / "00_刷题总览与打卡计划.md").exists()
    assert (ROOT / "04_本地离线刷题器" / "index.html").exists()
    assert (ROOT / "04_本地离线刷题器" / "data.js").exists()

    # Check pure exam PDFs
    for p in exam_q:
        doc = pymupdf.open(p)
        assert doc.page_count > 0, f"{p.name}: 0 pages"
        full_txt = "\n".join(page.get_text() for page in doc)
        for marker in ["Part I", "Part II", "Part III", "Part IV", "26", "36", "46", "55"]:
            assert marker in full_txt, f"{p.name}: missing marker {marker}"
        for sp in SPOILER_WORDS:
            assert sp not in full_txt, f"{p.name}: spoiler '{sp}' leaked!"
        doc.close()

    # Check exam analysis PDFs
    for p in exam_a:
        doc = pymupdf.open(p)
        assert doc.page_count > 0, f"{p.name}: 0 pages"
        full_txt = "\n".join(page.get_text() for page in doc)
        assert "全卷构成" not in full_txt, f"{p.name}: scraping noise found!"
        doc.close()

    # Check topic PDFs
    for p in topic_pdfs:
        doc = pymupdf.open(p)
        assert doc.page_count > 0, f"{p.name}: 0 pages"
        full_txt = "\n".join(page.get_text() for page in doc)
        assert "全卷构成" not in full_txt, f"{p.name}: scraping noise found!"
        if "刷题册" in p.name:
            for sp in SPOILER_WORDS:
                assert sp not in full_txt, f"{p.name}: spoiler '{sp}' leaked!"
        doc.close()

    # Render 4 representative pages for visual spot-check
    samples = [
        (ROOT / "01_整套真题PDF" / "纯试题卷" / "CET4_2026年06月_第1套_试题卷.pdf", 0, "pure_exam_p1.png"),
        (ROOT / "01_整套真题PDF" / "纯试题卷" / "CET4_2026年06月_第1套_试题卷.pdf", 3, "pure_exam_p4.png"),
        (ROOT / "02_题型专项训练" / "05_仔细阅读专项_SectionC" / "CET4近三年_仔细阅读专项_刷题册(36篇180题).pdf", 0, "topic_reading_p1.png"),
        (ROOT / "01_整套真题PDF" / "答案解析卷" / "CET4_2026年06月_第1套_答案解析.pdf", 0, "exam_ans_p1.png"),
    ]
    for pdf_p, pg_idx, out_name in samples:
        doc = pymupdf.open(pdf_p)
        idx = min(pg_idx, doc.page_count - 1)
        pix = doc[idx].get_pixmap(dpi=150)
        pix.save(PREVIEW_DIR / out_name)
        doc.close()

    # Check 12 MP3s via ffmpeg -i
    for m in mp3s:
        assert m.stat().st_size > 5_000_000, f"{m.name}: too small"
        res = subprocess.run([FFMPEG, "-i", str(m)], capture_output=True, text=True, timeout=30)
        dm = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", res.stderr)
        assert dm, f"{m.name}: cannot parse duration"
        dur = int(dm.group(1)) * 3600 + int(dm.group(2)) * 60 + float(dm.group(3))
        assert 1100 <= dur <= 2200, f"{m.name}: unexpected duration {dur}s"

    # Check JS syntax
    subprocess.run(["node", "--check", str(ROOT / "04_本地离线刷题器" / "data.js")], check=True)
    html_txt = (ROOT / "04_本地离线刷题器" / "index.html").read_text(encoding="utf-8")
    m = re.search(r"<script>\s*(const BANK[\s\S]*?)</script>", html_txt)
    assert m, "Inline script not found in index.html"
    tmp_js = PREVIEW_DIR / "_check_inline.js"
    tmp_js.write_text(m.group(1), encoding="utf-8")
    subprocess.run(["node", "--check", str(tmp_js)], check=True)
    tmp_js.unlink()

    # Clean HTML cache
    shutil.rmtree(ROOT / "scripts" / "_html_cache", ignore_errors=True)
    print("ALL VERIFICATION CHECKS PASSED!")


if __name__ == "__main__":
    main()
