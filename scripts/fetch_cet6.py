#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fetch, merge, clean, and cross-check 18 CET-6 papers (2023-12 to 2026-06)
from 123xzw999/cet6-exam-quiz (primary) and gongyining0601/cet6 (secondary).
Outputs:
  - scripts/data/cet6_bank.json
  - scripts/data/cet6_audio_map.json
  - scripts/data/cet6_answer_diff_report.md
  - 04_本地离线刷题器/data_cet6.js
"""

import copy
import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
DATA_DIR = ROOT / "scripts" / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
APP_DIR = ROOT / "04_本地离线刷题器"
DATA_JS_PATH = APP_DIR / "data_cet6.js"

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

PRIMARY_BASE = "https://raw.githubusercontent.com/123xzw999/cet6-exam-quiz/main/data"
SECONDARY_BASE = "https://raw.githubusercontent.com/gongyining0601/cet6/main/bank"

SCRAPE_NOISE_RE = re.compile(r"\s*英语[四六]级\s*\d{4}年\d+月[\s\S]*?全卷构成[\s\S]*$")
LISTEN_GLUE_RE = re.compile(r"\s+1\s+[A-Z][\s\S]*$")
GLUED_OPT_RE = re.compile(r"\b(46|47|48|49|50|51|52|53|54|55)\.\s+[A-Z][\s\S]*$")
TRANS_TAIL_RE = re.compile(r"\s+\d+\.\s*(?:(?![.?!]\s+[A-Z])[\s\S])*?[\u4e00-\u9fff][\s\S]*$")
TRANS_PURE_ZH_TAIL_RE = re.compile(r"(?<=[.?!\"”’])\s*[\u4e00-\u9fff][\s\S]*$")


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
    txt = fetch_text(f"{SECONDARY_BASE}/cet6-{pid}.js").strip()
    idx = txt.find(".push(")
    if idx == -1:
        raise ValueError(f"Unexpected secondary JS format for {pid}")
    return json.loads(txt[idx + 6:].rstrip("); \n\r"))


def split_matching_paragraphs(raw_passage: str):
    """Parse matching passage text into [{label: 'A', text: '...'}, ...]."""
    if not raw_passage:
        return []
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
    if 1 <= no <= 8:
        return "Section A"
    if 9 <= no <= 15:
        return "Section B"
    return "Section C"


def mp3_filename(pid: str) -> str:
    y, m, s = pid.split("-")
    return f"CET6_{y}年{m}月_第{s}套_听力.mp3"


def parse_secondary_matching_analysis(analysis: str):
    """Parse 【锚点】【定位】【改写】【辨邻】 from secondary analysis string."""
    anchor = ""
    explain = {}
    if not analysis:
        return anchor, explain
    sections = re.split(r"【([^】]+)】", analysis)
    # sections = [pre, tag1, body1, tag2, body2, ...]
    for i in range(1, len(sections) - 1, 2):
        tag = sections[i].strip()
        body = sections[i + 1].strip()
        if not body:
            continue
        if tag == "锚点":
            anchor = body
        elif tag in ("定位", "改写", "辨邻"):
            explain[tag] = body
    return anchor, explain


def build_matching_q_from_secondary(sec_q: dict, template_q: dict, raw_match_passage: str) -> dict:
    anchor, explain = parse_secondary_matching_analysis(sec_q.get("analysis", ""))
    ans = (sec_q.get("answer") or "").strip().upper()
    para_opts = template_q.get("paraOptions") or template_q.get("options") or [chr(c) for c in range(ord("A"), ord("O") + 1)]
    return {
        "no": int(sec_q["qno"]),
        "part": "matching",
        "partName": template_q.get("partName", "信息匹配"),
        "stem": (sec_q.get("stem") or "").strip(),
        "stemZh": "",
        "options": template_q.get("options") or para_opts,
        "answer": ans,
        "answerText": f"{ans} 段" if ans else "",
        "anchor": anchor,
        "explain": explain,
        "passage": raw_match_passage,
        "paraOptions": para_opts,
    }


def main():
    print("Fetching CET-6 primary index and audio metadata...")
    idx_list = parse_primary_index()
    idx_map = {item["id"]: item for item in idx_list}
    audio_raw = parse_primary_audio()

    primary_papers = {}
    secondary_papers = {}

    print("Fetching 18 CET-6 papers from primary & secondary sources...")
    with ThreadPoolExecutor(max_workers=8) as pool:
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
        y, m, s = pid.split("-")

        # Determine listeningSharedWith for Set 3 (*-3)
        shared_with = ""
        if s == "3":
            shared_with = (sec.get("listeningSharedWith") or "").strip()
            if not shared_with or shared_with not in primary_papers:
                shared_with = f"{y}-{m}-1"

        # Audio mapping
        audio_source_id = shared_with if shared_with else pid
        aud_info = audio_raw.get(audio_source_id, {})
        audio_src_url = aud_info.get("src", "") or aud_info.get("m3u8", "")
        pieces = aud_info.get("pieces", [])
        assert audio_src_url, f"{pid}: missing audio src for {audio_source_id}"
        assert len(pieces) == 7, f"{pid}: expected 7 audio pieces, got {len(pieces)}"

        audio_map[pid] = {
            "paperId": pid,
            "audioSourceId": audio_source_id,
            "sharedWith": shared_with,
            "mp3File": mp3_filename(audio_source_id),
            "m3u8": audio_src_url,
            "pieces": pieces,
        }

        # Top-level passages from primary
        passages = p.get("passages") or {}
        raw_cloze_passage = passages.get("cloze", "")
        raw_match_passage = passages.get("matching", "")
        raw_r1_passage = passages.get("reading-1", "")
        raw_r2_passage = passages.get("reading-2", "")

        # Questions: start with primary's questions
        questions = copy.deepcopy(p["questions"])

        # For Set 3, copy 25 listening questions from shared_with
        if shared_with:
            existing_nos = {int(q["no"]) for q in questions}
            shared_listening = [
                copy.deepcopy(q)
                for q in primary_papers[shared_with]["questions"]
                if q.get("part") == "listening" and int(q["no"]) not in existing_nos
            ]
            questions = shared_listening + questions

        # Fill missing matching questions (e.g. 2025-12-3, 2026-06-3) from secondary
        existing_nos = {int(q["no"]) for q in questions}
        match_templates = [q for q in questions if q.get("part") == "matching"]
        match_template = match_templates[0] if match_templates else {}
        sec_q_map = {int(q["qno"]): q for q in sec.get("questions", []) if "qno" in q}
        for qno in range(36, 46):
            if qno not in existing_nos:
                assert qno in sec_q_map, f"{pid}: Q{qno} missing in both primary and secondary"
                new_q = build_matching_q_from_secondary(sec_q_map[qno], match_template, raw_match_passage)
                questions.append(new_q)
                diffs.append(f"- `{pid}` Q{qno} (matching): missing in primary, filled from secondary (answer=`{new_q['answer']}`)")

        questions.sort(key=lambda q: int(q["no"]))
        assert len(questions) == 55, f"{pid}: expected 55 questions, got {len(questions)}"
        assert [int(q["no"]) for q in questions] == list(range(1, 56)), f"{pid}: non-contiguous question numbers"

        # Secondary answer lookup (for non-shared sets, or shared set's 26-55)
        sec_ans = {int(q["qno"]): q["answer"].strip().upper() for q in sec.get("questions", []) if "qno" in q and "answer" in q}

        for q in questions:
            no = int(q["no"])
            ans = str(q.get("answer", "")).strip().upper()
            if not ans and no in sec_ans:
                q["answer"] = sec_ans[no]
                ans = sec_ans[no]
                diffs.append(f"- `{pid}` Q{no}: primary blank, filled from secondary (`{ans}`)")
            elif not (shared_with and no <= 25) and no in sec_ans and sec_ans[no] != ans:
                diffs.append(f"- `{pid}` Q{no} ({q.get('part')}): primary=`{ans}` vs secondary=`{sec_ans[no]}` (kept primary)")

            if q["part"] == "listening":
                q["section"] = listening_section_for_no(no)
                if q.get("options"):
                    cleaned_opts = []
                    for opt in q["options"]:
                        if len(opt) > 160 or LISTEN_GLUE_RE.search(opt):
                            opt = LISTEN_GLUE_RE.sub("", opt).strip()
                        cleaned_opts.append(opt)
                    q["options"] = cleaned_opts

            # Clean explain dict: glued reading explain['选项'] & drop empty strings
            ex = q.get("explain")
            if isinstance(ex, dict):
                if q.get("part") == "reading" and isinstance(ex.get("选项"), str):
                    ex["选项"] = GLUED_OPT_RE.sub("", ex["选项"]).rstrip()
                empty_keys = [k for k, v in ex.items() if v == ""]
                for k in empty_keys:
                    del ex[k]

        # Extract canonical cloze
        cloze_qs = [q for q in questions if q["part"] == "cloze"]
        cloze_passage = raw_cloze_passage or cloze_qs[0].get("passage") or sec.get("clozePassage", "")
        cloze_word_bank = cloze_qs[0].get("wordBank", {})
        assert cloze_passage and len(cloze_word_bank) == 15, f"{pid}: invalid cloze (wb={len(cloze_word_bank)})"

        # Extract canonical matching
        matching_title = sec.get("matchIntro", "").strip()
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
                "paragraphs": split_reading_passage(raw_r1_passage or p1_qs[0].get("passage", "")),
            },
            {
                "passageNo": 2,
                "qRange": "51-55",
                "paragraphs": split_reading_passage(raw_r2_passage or p2_qs[0].get("passage", "")),
            },
        ]
        assert reading_passages[0]["paragraphs"] and reading_passages[1]["paragraphs"], f"{pid}: empty reading passage"

        # Subjective
        writing = p["subjective"]["writing"]
        translation = p["subjective"]["translation"]
        assert writing.get("directions") and writing.get("model"), f"{pid}: missing writing"
        assert translation.get("source") and translation.get("reference"), f"{pid}: missing translation"

        # Clean translation sentences[].target Chinese tails
        for st in translation.get("sentences", []):
            if isinstance(st, dict) and st.get("target"):
                t = TRANS_TAIL_RE.sub("", st["target"]).strip()
                t = TRANS_PURE_ZH_TAIL_RE.sub("", t).strip()
                st["target"] = t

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
    bank_path = DATA_DIR / "cet6_bank.json"
    audio_path = DATA_DIR / "cet6_audio_map.json"
    diff_path = DATA_DIR / "cet6_answer_diff_report.md"

    bank_json = json.dumps(bank, ensure_ascii=False, indent=2)
    assert "全卷构成" not in bank_json, "Scraping noise '全卷构成' still present!"

    bank_path.write_text(bank_json, encoding="utf-8")
    audio_path.write_text(json.dumps(audio_map, ensure_ascii=False, indent=2), encoding="utf-8")
    DATA_JS_PATH.write_text(
        "window.CET6_STUDY_BANK=" + json.dumps(bank, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )

    diff_lines = [
        "# CET-6 双源答案交叉校验报告",
        "",
        f"- 校验范围：`2023-12` 至 `2026-06` 共 {len(bank)} 套真题",
        f"- 独立听力套数：{len({x['audioSourceId'] for x in audio_map.values()})} 套",
        f"- 发现差异/补全数：{len(diffs)} 处",
        "",
    ] + (diffs if diffs else ["- 所有客观题答案双源完全一致。"])
    diff_path.write_text("\n".join(diff_lines), encoding="utf-8")

    print(f"SUCCESS: {len(bank)} papers saved to {bank_path} and {DATA_JS_PATH}")
    print(f"Unique listening sets: {len({x['audioSourceId'] for x in audio_map.values()})}")
    print(f"Answer diffs/fills: {len(diffs)} (see {diff_path})")


if __name__ == "__main__":
    main()
