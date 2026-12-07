#!/usr/bin/env python3
"""Populate translation.sentences[i]['zh'] and clean intra-CJK spaces in CET-4 & CET-6 banks."""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "scripts" / "data"
APP_DIR = ROOT / "04_本地离线刷题器"

SENTENCE_RE = re.compile(r'[^。！？]+[。！？][”’"）)]*')
INTRA_CJK_SPACE_RE = re.compile(r'(?<=[\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])')


def split_zh_sentences(src: str) -> list[str]:
    """Split Chinese translation source passage into sentences."""
    parts: list[str] = []
    last_end = 0
    for m in SENTENCE_RE.finditer(src):
        part = m.group(0).strip()
        if part:
            parts.append(part)
        last_end = m.end()
    rem = src[last_end:].strip()
    if rem:
        parts.append(rem)
    return parts


def process_bank(json_path: Path, expected_papers: int, expected_sentences: int) -> list[dict]:
    """Process one exam bank JSON in-place and return the updated data."""
    with json_path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    assert len(data) == expected_papers, f"{json_path.name}: expected {expected_papers} papers, got {len(data)}"

    total_sentences = 0
    cleaned_fields = 0

    for paper in data:
        tr = paper.get("translation") or {}
        src = tr.get("source", "")
        sentences = tr.get("sentences") or []
        zh_parts = split_zh_sentences(src)

        assert len(zh_parts) == len(sentences), (
            f"{json_path.name} paper {paper.get('id')}: "
            f"zh_parts={len(zh_parts)} != sentences={len(sentences)}"
        )

        for i, s in enumerate(sentences):
            s["zh"] = zh_parts[i]
            assert isinstance(s["zh"], str) and s["zh"].strip(), (
                f"{json_path.name} paper {paper.get('id')} sentence {i}: empty zh"
            )
            for field in ("trunk", "downgrade", "grammar"):
                val = s.get(field)
                if isinstance(val, str):
                    new_val = INTRA_CJK_SPACE_RE.sub("", val)
                    if new_val != val:
                        s[field] = new_val
                        cleaned_fields += 1
            total_sentences += 1

    assert total_sentences == expected_sentences, (
        f"{json_path.name}: expected {expected_sentences} sentences, got {total_sentences}"
    )

    with json_path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(
        f"[OK] {json_path.name}: {len(data)} papers, {total_sentences} sentences populated, "
        f"{cleaned_fields} fields cleaned of intra-CJK spaces."
    )
    return data


def write_js_bank(data: list[dict], js_path: Path, global_name: str) -> None:
    """Write compact JS global bank file."""
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with js_path.open("w", encoding="utf-8") as f:
        f.write(f"window.{global_name}={payload};\n")
    print(f"[OK] Wrote {js_path.name} ({js_path.stat().st_size} bytes)")


def main() -> None:
    cet4 = process_bank(DATA_DIR / "cet4_bank.json", expected_papers=18, expected_sentences=83)
    cet6 = process_bank(DATA_DIR / "cet6_bank.json", expected_papers=18, expected_sentences=99)

    write_js_bank(cet4, APP_DIR / "data.js", "CET4_STUDY_BANK")
    write_js_bank(cet6, APP_DIR / "data_cet6.js", "CET6_STUDY_BANK")


if __name__ == "__main__":
    main()
