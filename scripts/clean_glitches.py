#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Clean two verified source glitches in cet4_bank.json:
  1. 13 abnormally long listening Option D items with trailing next-passage transcript
  2. Translation sentences[i].target trailing next-sentence Chinese text
Then regenerate 04_本地离线刷题器/data.js and remove affected PDFs so build_pdfs.py refreshes them.
"""

import json
import re
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
BANK_PATH = ROOT / "scripts" / "data" / "cet4_bank.json"
DATA_JS_PATH = ROOT / "04_本地离线刷题器" / "data.js"

LISTEN_GLUE_RE = re.compile(r"\s+1\s+[A-Z][\s\S]*$")
TRANS_TAIL_RE = re.compile(r"\s+\d+\.\s*[\u4e00-\u9fff][\s\S]*$")


def main():
    bank = json.loads(BANK_PATH.read_text(encoding="utf-8"))
    fixed_listen = 0
    fixed_trans = 0
    affected_pids = set()

    for p in bank:
        pid = p["id"]
        for q in p["questions"]:
            if q["part"] == "listening" and q.get("options"):
                new_opts = []
                for opt in q["options"]:
                    if len(opt) > 160 or LISTEN_GLUE_RE.search(opt):
                        cleaned = LISTEN_GLUE_RE.sub("", opt).strip()
                        if cleaned != opt:
                            fixed_listen += 1
                            affected_pids.add(pid)
                        assert len(cleaned) < 150, f"{pid} Q{q['no']} still long: {cleaned}"
                        new_opts.append(cleaned)
                    else:
                        new_opts.append(opt)
                q["options"] = new_opts

        for st in p["translation"].get("sentences", []):
            if isinstance(st, dict) and st.get("target"):
                orig = st["target"]
                cleaned = TRANS_TAIL_RE.sub("", orig).strip()
                if cleaned != orig:
                    fixed_trans += 1
                    st["target"] = cleaned

    BANK_PATH.write_text(json.dumps(bank, ensure_ascii=False, indent=2), encoding="utf-8")
    DATA_JS_PATH.write_text(
        "window.CET4_STUDY_BANK = " + json.dumps(bank, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )

    # Remove affected pure exam PDFs & listening topic PDFs so build_pdfs.py refreshes them
    removed = 0
    for pid in affected_pids:
        y, m, s = pid.split("-")
        fp = ROOT / "01_整套真题PDF" / "纯试题卷" / f"CET4_{y}年{m}月_第{s}套_试题卷.pdf"
        if fp.exists():
            fp.unlink()
            removed += 1
    for lp in (ROOT / "02_题型专项训练" / "02_听力专项_Listening").glob("*.pdf"):
        lp.unlink()
        removed += 1

    print(f"Cleaned listening options: {fixed_listen}, translation targets: {fixed_trans}")
    print(f"Removed {removed} affected PDFs for refresh.")


if __name__ == "__main__":
    main()
