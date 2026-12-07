#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fetch, merge, clean, and cross-check 18 CET-4 papers (2023-12 to 2026-06)
from 123xzw999/cet4-exam-quiz (primary) and gongyining0601/cet4 (secondary).
"""

import json
import os
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
DATA_DIR = ROOT / "scripts" / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

TARGET_IDS = [
    f"{y}-{m}-{s}"
    for y, m in [
        ("2023", "12"),
        ("2024", "06"),
        ("2024", "12"),
        ("2025", "06"),
        ("2025", "12"),
        ("2026", "06"),
    ]
    for s in ("1", "2", "3")
]

PRIMARY_BASE = "https://raw.githubusercontent.com/123xzw999/cet4-exam-quiz/main/data"
SECONDARY_BASE = "https://raw.githubusercontent.com/gongyining0601/cet4/main/bank"

SCRAPE_NOISE_RE = re.compile(r"\s*英语四级\s*\d{4}年\d+月[\s\S]*?全卷构成[\s\S]*$")


def fetch_text(url: str, retries: int = 3) -> str:
    last_err = None
    for _ in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read().decode("utf-8")
        except Exception as e:
            last_err = e
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def clean_value(val):
    if isinstance(val, str):
        s = val.replace("\r\n", "\n").replace("\r", "\n")
        s = SCRAPE_NOISE_RE.sub("", s)
        return s.strip()
    if isinstance(val, list):
        return [clean_value(x) for x in val]
    if isinstance(val, dict):
        return {k: clean_value(v) for k, v in val.items()}
    return val


def parse_primary_index():
    txt = fetch_text(f"{PRIMARY_BASE}/index.js").strip()
    return json.loads(txt[txt.find("["):].rstrip("; "))


def parse_primary_audio():
    txt = fetch_text(f"{PRIMARY_BASE}/audio.js").strip()
    return json.loads(txt[txt.find("{"):].rstrip("; "))


def parse_primary_paper(pid: str) -> dict:
    txt = fetch_text(f"{PRIMARY_BASE}/papers/{pid}.js").strip()
    idx = txt.find("]={")
    if idx == -1:
        raise ValueError(f"Unexpected primary JS format for {pid}")
    return json.loads(txt[idx + 2:].rstrip("; "))


def parse_secondary_paper(pid: str) -> dict:
    txt = fetch_text(f"{SECONDARY_BASE}/cet4-{pid}.js").strip()
    idx = txt.find(".push(")
    if idx == -1:
        raise ValueError(f"Unexpected secondary JS format for {pid}")
    return json.loads(txt[idx + 6:].rstrip("); \n\r"))


def split_matching_paragraphs(raw_passage: str):
    """Parse matching passage text into [{label: 'A', text: '...'}, ...]."""
    lines = [ln.strip() for ln in raw_passage.split("\n") if ln.strip()]
    paras = []
    cur_label = None
    cur_parts = []
    pat = re.compile(r"^([A-Z])\)\s*(.*)$")
    for ln in lines:
        m = pat.match(ln)
        if m:
            if cur_label is not None:
                paras.append({"label": cur_label, "text": " ".join(cur_parts).strip()})
            cur_label = m.group(1)
            cur_parts = [m.group(2).strip()] if m.group(2).strip() else []
        else:
            if cur_label is not None:
                cur_parts.append(ln)
            else:
                # Fallback if no A) prefix
                paras.append({"label": "", "text": ln})
    if cur_label is not None:
        paras.append({"label": cur_label, "text": " ".join(cur_parts).strip()})
    return paras


def split_reading_passage(raw_passage: str):
    """Split reading passage into clean paragraphs, stripping leading P1/P2 markers."""
    lines = [ln.strip() for ln in raw_passage.split("\n") if ln.strip()]
    cleaned = []
    for ln in lines:
        ln = re.sub(r"^P\d+\s+", "", ln)
        if ln:
            cleaned.append(ln)
    return cleaned


def listening_section_for_no(no: int) -> str:
    if 1 <= no <= 7:
        return "Section A"
    if 8 <= no <= 15:
        return "Section B"
    return "Section C"


def mp3_filename(pid: str) -> str:
    y, m, s = pid.split("-")
    return f"CET4_{y}年{m}月_第{s}套_听力.mp3"


def main():
    print("Fetching primary index and audio metadata...")
    idx_list = parse_primary_index()
    idx_map = {item["id"]: item for item in idx_list}
    audio_raw = parse_primary_audio()

    primary_papers = {}
    secondary_papers = {}

    print("Fetching 18 papers from primary & secondary sources...")
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = {}
        for pid in TARGET_IDS:
            futs[pool.submit(parse_primary_paper, pid)] = ("primary", pid)
            futs[pool.submit(parse_secondary_paper, pid)] = ("secondary", pid)
        for fut in as_completed(futs):
            src, pid = futs[fut]
            data = fut.result()
            if src == "primary":
                primary_papers[pid] = clean_value(data)
            else:
                secondary_papers[pid] = clean_value(data)

    diffs = []
    bank = []
    audio_map = {}

    for pid in TARGET_IDS:
        p = primary_papers[pid]
        sec = secondary_papers[pid]
        meta = idx_map[pid]
        shared_with = meta.get("share") or ""

        # Audio mapping
        audio_source_id = shared_with if shared_with else pid
        aud_info = audio_raw.get(audio_source_id, {})
        audio_map[pid] = {
            "paperId": pid,
            "audioSourceId": audio_source_id,
            "sharedWith": shared_with,
            "mp3File": mp3_filename(audio_source_id),
            "m3u8": aud_info.get("m3u8", ""),
            "pieces": aud_info.get("pieces", []),
        }

        # Secondary answer lookup
        sec_ans = {int(q["qno"]): q["answer"].strip().upper() for q in sec.get("questions", []) if "qno" in q and "answer" in q}

        questions = p["questions"]
        assert len(questions) == 55, f"{pid}: expected 55 questions, got {len(questions)}"

        # Cross-check answers
        for q in questions:
            no = int(q["no"])
            ans = str(q.get("answer", "")).strip().upper()
            if not ans and no in sec_ans:
                q["answer"] = sec_ans[no]
                ans = sec_ans[no]
                diffs.append(f"- `{pid}` Q{no}: primary blank, filled from secondary (`{ans}`)")
            elif no in sec_ans and sec_ans[no] != ans:
                diffs.append(f"- `{pid}` Q{no} ({q.get('part')}): primary=`{ans}` vs secondary=`{sec_ans[no]}` (kept primary)")
            if q["part"] == "listening":
                q["section"] = listening_section_for_no(no)

        # Extract canonical cloze
        cloze_qs = [q for q in questions if q["part"] == "cloze"]
        cloze_passage = cloze_qs[0].get("passage") or sec.get("clozePassage", "")
        cloze_word_bank = cloze_qs[0].get("wordBank", {})
        assert cloze_passage and len(cloze_word_bank) == 15, f"{pid}: invalid cloze"

        # Extract canonical matching
        match_qs = [q for q in questions if q["part"] == "matching"]
        matching_title = sec.get("matchIntro", "").strip()
        raw_match_passage = match_qs[0].get("passage", "")
        matching_paragraphs = split_matching_paragraphs(raw_match_passage)
        if not matching_paragraphs and sec.get("matchParagraphs"):
            matching_paragraphs = sec["matchParagraphs"]
        assert len(matching_paragraphs) >= 8, f"{pid}: matching paragraphs too few ({len(matching_paragraphs)})"

        # Extract canonical reading (2 passages)
        reading_qs = [q for q in questions if q["part"] == "reading"]
        p1_qs = [q for q in reading_qs if int(q.get("passageNo", 1 if int(q["no"]) <= 50 else 2)) == 1]
        p2_qs = [q for q in reading_qs if int(q.get("passageNo", 1 if int(q["no"]) <= 50 else 2)) == 2]
        assert len(p1_qs) == 5 and len(p2_qs) == 5, f"{pid}: reading split error"
        reading_passages = [
            {
                "passageNo": 1,
                "qRange": "46-50",
                "paragraphs": split_reading_passage(p1_qs[0]["passage"]),
            },
            {
                "passageNo": 2,
                "qRange": "51-55",
                "paragraphs": split_reading_passage(p2_qs[0]["passage"]),
            },
        ]
        assert reading_passages[0]["paragraphs"] and reading_passages[1]["paragraphs"], f"{pid}: empty reading passage"

        # Subjective
        writing = p["subjective"]["writing"]
        translation = p["subjective"]["translation"]
        assert writing.get("directions") and writing.get("model"), f"{pid}: missing writing"
        assert translation.get("source") and translation.get("reference"), f"{pid}: missing translation"

        y, m, s = pid.split("-")
        bank.append({
            "id": pid,
            "year": y,
            "month": m,
            "set": s,
            "label": f"{y}年{m}月",
            "setLabel": f"第{s}套",
            "listeningSharedWith": shared_with,
            "audio": audio_map[pid],
            "writing": writing,
            "translation": translation,
            "cloze": {
                "passage": cloze_passage,
                "wordBank": cloze_word_bank,
            },
            "matching": {
                "title": matching_title,
                "paragraphs": matching_paragraphs,
            },
            "readingPassages": reading_passages,
            "questions": questions,
        })

    # Write outputs
    bank_path = DATA_DIR / "cet4_bank.json"
    audio_path = DATA_DIR / "audio_map.json"
    diff_path = DATA_DIR / "answer_diff_report.md"

    bank_json = json.dumps(bank, ensure_ascii=False, indent=2)
    assert "全卷构成" not in bank_json, "Scraping noise '全卷构成' still present!"

    bank_path.write_text(bank_json, encoding="utf-8")
    audio_path.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2), encoding="utf-8")

    diff_lines = [
        "# 双源答案交叉校验报告",
        "",
        f"- 校验范围：`2023-12` 至 `2026-06` 共 {len(bank)} 套真题",
        f"- 独立听力套数：{len({x['audioSourceId'] for x in audio_map.values()})} 套",
        f"- 发现差异数：{len(diffs)} 处",
        "",
    ] + (diffs if diffs else ["- 所有客观题答案双源完全一致。"])
    diff_path.write_text("\n".join(diff_lines), encoding="utf-8")

    print(f"SUCCESS: {len(bank)} papers saved to {bank_path}")
    print(f"Unique listening sets: {len({x['audioSourceId'] for x in audio_map.values()})}")
    print(f"Answer diffs: {len(diffs)} (see {diff_path})")


if __name__ == "__main__":
    main()
