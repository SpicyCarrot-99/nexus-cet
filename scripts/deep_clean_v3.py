#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Deep clean cet4_bank.json, regenerate data.js, and generate enrichment.js
(CET4_PARAPHRASES + CET4_TOP_VOCAB).
"""

import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK_PATH = ROOT / "scripts" / "data" / "cet4_bank.json"
APP_DIR = ROOT / "04_本地离线刷题器"
DATA_JS_PATH = APP_DIR / "data.js"
DICT_JS_PATH = APP_DIR / "dict.js"
ENRICHMENT_JS_PATH = APP_DIR / "enrichment.js"

GLUED_OPT_RE = re.compile(r"\b(46|47|48|49|50|51|52|53|54|55)\.\s+[A-Z][\s\S]*$")
CJK_RE = re.compile(r"[\u4e00-\u9fff]")

STOPWORDS = {
    "the", "and", "that", "for", "with", "are", "was", "were", "have", "has", "had",
    "this", "from", "they", "not", "but", "can", "will", "you", "your", "their",
    "its", "his", "her", "she", "our", "all", "one", "two", "three", "more", "most",
    "some", "such", "than", "then", "them", "these", "those", "what", "which", "who",
    "whom", "whose", "when", "where", "why", "how", "into", "onto", "upon", "about",
    "after", "before", "between", "through", "during", "without", "within", "under",
    "over", "above", "below", "each", "every", "other", "another", "many", "much",
    "few", "little", "own", "same", "too", "very", "just", "only", "also", "even",
    "still", "well", "back", "out", "off", "down", "way", "like", "make", "made",
    "get", "got", "take", "took", "see", "saw", "know", "knew", "think", "thought",
    "come", "came", "say", "said", "use", "used", "could", "would", "should",
    "may", "might", "must", "shall", "being", "been", "did", "does", "doing",
    "there", "here", "because", "while", "since", "until", "unless", "although",
    "though", "whether", "both", "either", "neither", "nor", "yet", "already",
    "however", "therefore", "thus", "hence", "instead", "rather", "quite", "almost",
    "always", "never", "often", "sometimes", "usually", "really", "actually",
    "anything", "something", "nothing", "everything", "anyone", "someone", "everyone",
    "people", "person", "time", "year", "years", "day", "days", "world", "life",
    "work", "part", "good", "new", "first", "last", "long", "great", "old", "right",
    "big", "high", "different", "small", "large", "next", "early", "young", "important",
    "public", "bad", "able", "best", "better", "sure", "less", "least", "around",
    "along", "across", "behind", "beyond", "against", "among", "toward", "towards",
    "per", "via", "etc", "mrs", "mr", "ms", "dr",
}


def strip_cjk(text: str) -> str:
    """Remove any CJK characters and surrounding Chinese punctuation."""
    cleaned = re.sub(r"[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+", " ", text)
    return re.sub(r"\s+", " ", cleaned).strip(" \t\r\n,;:-—\"'()[]")


def extract_paraphrases_from_text(text: str, paper_id: str, label: str, part: str):
    """Extract {id, label, part, orig, para, method} items from explain['替换']/['改写']."""
    items = []
    if "↔" not in text:
        return items

    # Split into segments around ↔
    parts = text.split("↔")
    for i in range(len(parts) - 1):
        left = parts[i].strip()
        right = parts[i + 1].strip()

        # If i > 0, `left` may start with the previous pair's Chinese method
        if i > 0:
            # Find last CJK char in left; everything after it is the new `orig`
            matches = list(CJK_RE.finditer(left))
            if matches:
                left = left[matches[-1].end():].strip()

        # In `right`, everything up to the first CJK char (or passage marker like `K) ` / `36. `) is `para`
        m_cjk = CJK_RE.search(right)
        if m_cjk:
            para_raw = right[: m_cjk.start()].strip()
            rest = right[m_cjk.start():].strip()
            # If there is another ↔ later, `method` ends before the next English `orig`
            if i + 1 < len(parts) - 1:
                # Take up to the last CJK char in `rest`
                cjk_all = list(CJK_RE.finditer(rest))
                method = rest[: cjk_all[-1].end()].strip() if cjk_all else ""
            else:
                # Last segment: trim any trailing passage dump like `K) ...` or `36. ...`
                m_dump = re.search(r"\s+(?:[A-Z]\)|\d{2}\.)\s+[A-Z]", rest)
                method = rest[: m_dump.start()].strip() if m_dump else rest
        else:
            para_raw = right
            method = ""

        orig = strip_cjk(left)
        para = strip_cjk(para_raw)

        # Ensure 100% pure English (zero CJK) and meaningful length
        if len(orig) >= 3 and len(para) >= 3 and not CJK_RE.search(orig) and not CJK_RE.search(para):
            items.append({
                "id": paper_id,
                "label": label,
                "part": part,
                "orig": orig,
                "para": para,
                "method": method,
            })
    return items


def collect_english_texts(obj, paper_id: str, out: list):
    """Recursively collect English text strings from a paper object."""
    if isinstance(obj, str):
        if len(obj) > 15 and re.search(r"[a-zA-Z]{3,}", obj):
            out.append((paper_id, obj))
    elif isinstance(obj, list):
        for item in obj:
            collect_english_texts(item, paper_id, out)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            # Skip Chinese-heavy explain/translation keys to focus on English corpus
            if k in ("explain", "translation", "audio"):
                continue
            collect_english_texts(v, paper_id, out)


def main():
    with open(BANK_PATH, "r", encoding="utf-8") as f:
        papers = json.load(f)

    glued_cleaned = 0
    empty_dropped = 0
    paraphrases = []

    for p in papers:
        paper_id = p.get("id", "")
        label = p.get("label", "")
        if p.get("setLabel"):
            label = f"{label} {p['setLabel']}".strip()

        for q in p.get("questions", []):
            exp = q.get("explain")
            if not isinstance(exp, dict):
                continue

            # 1a. Clean glued reading explain['选项']
            if "选项" in exp and isinstance(exp["选项"], str):
                new_val, n = GLUED_OPT_RE.subn("", exp["选项"])
                if n > 0:
                    exp["选项"] = new_val.rstrip()
                    glued_cleaned += 1

            # 1b. Drop empty-string values in explain dicts
            empty_keys = [k for k, v in exp.items() if v == ""]
            for k in empty_keys:
                del exp[k]
                empty_dropped += 1

            # Extract paraphrases from 替换 / 改写
            part = q.get("section") or q.get("part") or "reading"
            for key in ("替换", "改写"):
                if key in exp and isinstance(exp[key], str) and exp[key]:
                    paraphrases.extend(extract_paraphrases_from_text(exp[key], paper_id, label, part))

    # Save cleaned cet4_bank.json
    with open(BANK_PATH, "w", encoding="utf-8") as f:
        json.dump(papers, f, ensure_ascii=False, indent=2)

    # Regenerate 04_本地离线刷题器/data.js
    with open(DATA_JS_PATH, "w", encoding="utf-8") as f:
        f.write("window.CET4_STUDY_BANK=")
        json.dump(papers, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    # Build CET4_TOP_VOCAB
    with open(DICT_JS_PATH, "r", encoding="utf-8") as f:
        dict_raw = f.read().strip()
    if dict_raw.startswith("window.CET4_DICT="):
        dict_raw = dict_raw[len("window.CET4_DICT="):]
    if dict_raw.endswith(";"):
        dict_raw = dict_raw[:-1]
    cet4_dict = json.loads(dict_raw)

    texts = []
    for p in papers:
        collect_english_texts(p, p.get("id", ""), texts)

    word_counts = Counter()
    word_examples = {}

    for paper_id, text in texts:
        # Split into sentences for example extraction
        sentences = re.split(r"(?<=[.!?])\s+", text)
        for sent in sentences:
            words = re.findall(r"\b[a-z]{3,}\b", sent.lower())
            for w in words:
                if w in STOPWORDS or w not in cet4_dict:
                    continue
                entry = cet4_dict[w]
                if not entry.get("m"):
                    continue
                word_counts[w] += 1
                if w not in word_examples:
                    clean_sent = re.sub(r"\s+", " ", sent).strip()
                    if 20 <= len(clean_sent) <= 180:
                        word_examples[w] = (clean_sent, paper_id)

    top_vocab = []
    for w, cnt in word_counts.most_common(300):
        entry = cet4_dict[w]
        ex, src = word_examples.get(w, ("", ""))
        top_vocab.append({
            "word": w,
            "count": cnt,
            "dictFreq": entry.get("n", 0),
            "mean": entry.get("m", ""),
            "example": ex,
            "source": src,
        })

    # Write 04_本地离线刷题器/enrichment.js
    with open(ENRICHMENT_JS_PATH, "w", encoding="utf-8") as f:
        f.write("window.CET4_PARAPHRASES=")
        json.dump(paraphrases, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
        f.write("window.CET4_TOP_VOCAB=")
        json.dump(top_vocab, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    print(f"glued_cleaned={glued_cleaned}")
    print(f"empty_dropped={empty_dropped}")
    print(f"paraphrases={len(paraphrases)}")
    print(f"top_vocab={len(top_vocab)}")


if __name__ == "__main__":
    main()
