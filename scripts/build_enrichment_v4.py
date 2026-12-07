#!/usr/bin/env python3
"""Build 04_本地离线刷题器/enrichment.js from scripts/data/cet4_bank.json and dict.js."""

import json
import os
import re
from collections import Counter

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANK_PATH = os.path.join(BASE_DIR, "scripts", "data", "cet4_bank.json")
DICT_PATH = os.path.join(BASE_DIR, "04_本地离线刷题器", "dict.js")
OUT_PATH = os.path.join(BASE_DIR, "04_本地离线刷题器", "enrichment.js")

ZH_RE = re.compile(r"[\u4e00-\u9fff]")
ZH_PUNCT_RE = re.compile(r"[，。！？；：（）【】《》]")
INLINE_ZH_GLOSS_RE = re.compile(r"\\?[\(（]\s*[\u4e00-\u9fff][^()（）\n]{0,24}[\)）]")
SENT_END_RE = re.compile(
    r"(?<!U\.S)(?<!e\.g)(?<!i\.e)(?<!Mr)(?<!Ms)(?<!Mrs)(?<!Dr)(?<![A-Z]\.[A-Z])(?<![0-9])[.?!](?=\s|$|[\"”’'\u4e00-\u9fff])"
)

ELEMENTARY_EXCLUDE = {
    "study", "found", "says", "said", "school", "food", "time", "people", "work",
    "year", "years", "make", "made", "many", "much", "more", "most", "also", "well",
    "good", "great", "help", "life", "world", "part", "place", "thing", "things",
    "women", "men", "children", "students", "learning", "using", "going", "being",
    "having", "doing", "know", "think", "want", "need", "take", "give", "find",
    "come", "look", "feel", "keep", "become", "show", "seem", "tell", "ask", "try",
    "call", "live", "believe", "bring", "happen", "write", "provide", "sit", "stand",
    "lose", "pay", "meet", "include", "continue", "set", "learn", "change", "lead",
    "understand", "watch", "follow", "stop", "create", "speak", "read", "allow",
    "add", "spend", "grow", "open", "walk", "win", "offer", "remember", "love",
    "consider", "appear", "buy", "wait", "serve", "die", "send", "expect", "build",
    "stay", "fall", "cut", "reach", "kill", "remain", "suggest", "raise", "pass",
    "sell", "require", "report", "decide", "pull",
    # Function words & basic high-frequency words
    "about", "above", "across", "after", "again", "against", "almost", "alone",
    "along", "already", "although", "always", "among", "another", "answer", "around",
    "asked", "away", "because", "became", "before", "began", "begin", "behind",
    "below", "between", "better", "black", "books", "both", "bought", "called",
    "came", "cannot", "carry", "cause", "certain", "changed", "child", "class",
    "clear", "close", "comes", "coming", "common", "could", "country", "course",
    "different", "doing", "during", "early", "earth", "either", "enough", "every",
    "everyone", "everything", "example", "family", "father", "fewer", "first",
    "found", "friends", "given", "gives", "going", "great", "group", "groups",
    "hands", "happened", "happy", "having", "heard", "heart", "helps", "higher",
    "hours", "house", "however", "human", "important", "inside", "instead", "known",
    "knows", "large", "later", "least", "leave", "level", "light", "likely",
    "little", "lived", "lives", "living", "local", "longer", "looked", "looking",
    "looks", "lower", "major", "makes", "making", "matter", "maybe", "means",
    "meant", "might", "minutes", "money", "month", "months", "morning", "mother",
    "moved", "music", "names", "natural", "nearly", "neither", "never", "night",
    "nothing", "number", "often", "older", "order", "other", "others", "outside",
    "paper", "parents", "parts", "person", "personal", "phone", "place", "places",
    "plans", "plant", "plants", "played", "playing", "point", "points", "possible",
    "power", "present", "problem", "problems", "public", "quite", "rather", "really",
    "reason", "reasons", "right", "rooms", "rules", "saying", "schools", "second",
    "seems", "sense", "several", "shall", "short", "should", "shown", "shows",
    "sides", "simple", "simply", "since", "single", "small", "social", "someone",
    "something", "sometimes", "sound", "space", "special", "spent", "start",
    "started", "state", "states", "still", "story", "student", "studies", "study",
    "stuff", "system", "taken", "takes", "taking", "talked", "talking", "teacher",
    "teachers", "tells", "thank", "their", "there", "these", "thing", "think",
    "thinking", "third", "those", "though", "thought", "three", "through", "times",
    "today", "together", "told", "towards", "tried", "tries", "truly", "trying",
    "turned", "turns", "under", "until", "using", "usually", "various", "water",
    "weeks", "where", "whether", "which", "while", "white", "whole", "whose",
    "without", "woman", "words", "worked", "working", "works", "would", "write",
    "writing", "written", "wrong", "young", "yours",
}

TRAP_CATEGORIES = (
    "原词陷阱",
    "无中生有",
    "偷换概念",
    "张冠李戴",
    "以偏概全",
    "过度推断",
)


def load_dict():
    with open(DICT_PATH, encoding="utf-8") as f:
        txt = f.read()
    start = txt.find("{")
    end = txt.rfind("}") + 1
    return json.loads(txt[start:end])


def lookup_dict(word, cet_dict):
    """Look up word or simple English inflections in cet_dict."""
    w = word.lower()
    if w in cet_dict:
        return cet_dict[w]
    candidates = []
    if w.endswith("ing") and len(w) > 5:
        base = w[:-3]
        candidates.extend([base, base + "e"])
        if len(base) >= 2 and base[-1] == base[-2]:
            candidates.append(base[:-1])
    if w.endswith("ed") and len(w) > 4:
        base = w[:-2]
        candidates.extend([base, base + "e"])
        if base.endswith("i"):
            candidates.append(base[:-1] + "y")
        if len(base) >= 2 and base[-1] == base[-2]:
            candidates.append(base[:-1])
    if w.endswith("ies") and len(w) > 4:
        candidates.append(w[:-3] + "y")
    if w.endswith("es") and len(w) > 4:
        candidates.extend([w[:-2], w[:-1]])
    if w.endswith("s") and len(w) > 3:
        candidates.append(w[:-1])
    if w.endswith("ly") and len(w) > 4:
        candidates.append(w[:-2])
    # British vs American spelling
    if "ce" in w:
        candidates.append(w.replace("ce", "se"))
    if "se" in w:
        candidates.append(w.replace("se", "ce"))
    for c in candidates:
        if c in cet_dict:
            return cet_dict[c]
    return None


def clean_eng(s):
    s = s.replace("\\", "")
    s = re.sub(r"\s+", " ", s).strip()
    s = s.strip("“”\"'‘’`,;:-—– ")
    if s.startswith(")") or s.startswith("）"):
        s = s[1:].strip()
    if s.endswith("(") or s.endswith("（"):
        s = s[:-1].strip()
    return s.strip()


def extract_para_and_method(raw):
    s = INLINE_ZH_GLOSS_RE.sub("", raw)
    # Cut off any pasted passage/question block like " K) ..." or " 36. ..."
    s = re.split(r"\s+(?:[A-Z]\)|[0-9]{1,2}\.)\s+[A-Z]", s)[0]
    # Cut before Chinese, quote+Chinese, or English=English commentary
    m_cut = re.search(
        r"[\u4e00-\u9fff]|[“\"][^”\"\n]{0,30}[\u4e00-\u9fff]|\s+[a-zA-Z0-9\s'\-\.,]+\s*[=≈→]",
        s,
    )
    commentary = ""
    if m_cut:
        commentary = s[m_cut.start():].strip()
        s = s[: m_cut.start()]
    # Trim at the first sentence-ending punctuation (. ? !)
    m_end = SENT_END_RE.search(s)
    if m_end:
        tail = s[m_end.end():].strip()
        s = s[: m_end.end()]
        if tail:
            commentary = (tail + " " + commentary).strip()
    para = clean_eng(s)
    # Clean method: keep concise Chinese explanation
    method = re.sub(r"\s+", " ", commentary).strip()
    # Strip stray leading quotes/punctuation from method
    method = method.strip("“”\"' ")
    if len(method) > 80:
        method = method[:80].rstrip()
    return para, method


def extract_orig(raw, is_first):
    s = INLINE_ZH_GLOSS_RE.sub("", raw)
    if not is_first:
        zh_matches = list(ZH_RE.finditer(s))
        if zh_matches:
            s = s[zh_matches[-1].end():]
        else:
            m_dots = list(re.finditer(r"[.?!]\s+", s))
            if m_dots:
                s = s[m_dots[-1].end():]
            else:
                m_eq = list(re.finditer(r"[=≈→]\s*[a-zA-Z'\-\s]+?\s+(?=[A-Z])", s))
                if m_eq:
                    s = s[m_eq[-1].end():]
        s = re.sub(r"^\s*(?:[0-9]{1,2}\.|[A-Z]\))\s*", "", s)
    return clean_eng(s)


def build_paraphrases(papers):
    items = []
    seen = set()
    for p in papers:
        pid = p["id"]
        lbl = f"{p['label']} {p['setLabel']}"
        shared = bool(p.get("listeningSharedWith"))
        for q in p.get("questions", []):
            if shared and q.get("part") == "listening":
                continue
            ex = q.get("explain") or {}
            part = q.get("section") or q.get("part") or ""
            for key in ("替换", "改写"):
                txt = ex.get(key, "")
                if "↔" not in txt:
                    continue
                segs = txt.split("↔")
                for i in range(len(segs) - 1):
                    orig = extract_orig(segs[i], i == 0)
                    para, method = extract_para_and_method(segs[i + 1])
                    if not (6 <= len(orig) <= 130 and 6 <= len(para) <= 130):
                        continue
                    if ZH_RE.search(orig) or ZH_RE.search(para):
                        continue
                    if ZH_PUNCT_RE.search(orig) or ZH_PUNCT_RE.search(para):
                        continue
                    if any(ch in orig + para for ch in "=≈→↔"):
                        continue
                    if not re.search(r"[a-zA-Z]{2,}", orig) or not re.search(r"[a-zA-Z]{2,}", para):
                        continue
                    k = (orig.lower(), para.lower())
                    if k in seen:
                        continue
                    seen.add(k)
                    items.append({
                        "id": pid,
                        "label": lbl,
                        "part": part,
                        "orig": orig,
                        "para": para,
                        "method": method,
                    })
    return items


def collect_sentences_and_counts(papers):
    """Collect clean English sentences (no blanks, no Chinese) and word counts."""
    word_counts = Counter()
    sentences = []  # list of (pid, sentence)
    seen_sent = set()

    def add_text_block(pid, text):
        if not text:
            return
        for w in re.findall(r"\b[a-z]{2,}\b", text.lower()):
            word_counts[w] += 1
        # Split into sentences
        clean_t = re.sub(r"\s+", " ", text).strip()
        for sent in re.split(r"(?<=[.?!])\s+", clean_t):
            sent = sent.strip()
            if not (30 <= len(sent) <= 250):
                continue
            if ZH_RE.search(sent):
                continue
            if "___" in sent or re.search(r"\(\s*\d{1,2}\s*\)", sent) or re.search(r"__\d+__", sent):
                continue
            if not re.match(r"^[A-Z\"“]", sent) or not sent.endswith((".", "!", "?", '"', "”")):
                continue
            if sent in seen_sent:
                continue
            seen_sent.add(sent)
            sentences.append((pid, sent))

    for p in papers:
        pid = p["id"]
        shared = bool(p.get("listeningSharedWith"))
        for rp in p.get("readingPassages", []):
            for para in rp.get("paragraphs", []):
                add_text_block(pid, para)
        for mp in p.get("matching", {}).get("paragraphs", []):
            add_text_block(pid, mp.get("text", ""))
        cloze_p = p.get("cloze", {}).get("passage", "")
        if cloze_p:
            # Count words and use only sentences without blanks as examples
            add_text_block(pid, cloze_p)
        for q in p.get("questions", []):
            if shared and q.get("part") == "listening":
                continue
            if q.get("stem"):
                add_text_block(pid, q["stem"])
            ex = q.get("explain") or {}
            for k in ("定位", "依据"):
                loc = ex.get(k, "")
                if loc:
                    eng_loc = ZH_RE.split(loc)[0].strip()
                    eng_loc = INLINE_ZH_GLOSS_RE.sub("", eng_loc).strip()
                    add_text_block(pid, eng_loc)

    return word_counts, sentences


def build_top_vocab(papers, cet_dict):
    word_counts, sentences = collect_sentences_and_counts(papers)

    cloze_words = []
    cloze_set = set()
    for p in papers:
        wb = p.get("cloze", {}).get("wordBank", {})
        for v in wb.values():
            w = v.strip().lower()
            if re.fullmatch(r"[a-z]+", w) and w not in ELEMENTARY_EXCLUDE and w not in cloze_set:
                cloze_set.add(w)
                cloze_words.append(w)

    # Sort cloze words by corpus count desc, then dictFreq desc
    def cloze_sort_key(w):
        entry = lookup_dict(w, cet_dict)
        df = entry.get("n", 0) if entry else 0
        return (word_counts.get(w, 0), df, w)

    cloze_words.sort(key=cloze_sort_key, reverse=True)

    # Index sentences by word for fast lookup
    word_to_example = {}
    for pid, sent in sentences:
        for w in set(re.findall(r"\b[a-z]{3,}\b", sent.lower())):
            if w not in word_to_example:
                word_to_example[w] = (sent, pid)

    vocab = []
    used = set()

    def make_entry(w, is_cloze):
        entry = lookup_dict(w, cet_dict)
        if not entry:
            return None
        ex_pair = word_to_example.get(w)
        if not ex_pair:
            return None
        return {
            "word": w,
            "count": word_counts.get(w, 1),
            "dictFreq": entry.get("n", 0),
            "mean": entry.get("m", ""),
            "example": ex_pair[0],
            "source": ex_pair[1],
            "isClozeWord": is_cloze,
        }

    for w in cloze_words:
        if len(vocab) >= 300:
            break
        item = make_entry(w, True)
        if item:
            vocab.append(item)
            used.add(w)

    # Track mid-sentence capitalized words to filter proper nouns like "ventura"
    proper_counts = Counter()
    lower_mid_counts = Counter()
    for _, sent in sentences:
        for m in re.finditer(r"(?<=\s)([A-Za-z]{4,})\b", sent):
            tok = m.group(1)
            if tok[0].isupper() and tok[1:].islower():
                proper_counts[tok.lower()] += 1
            elif tok.islower():
                lower_mid_counts[tok] += 1

    # Fill remaining slots up to 300 with genuine CET-4 academic words (len >= 5, in dict.js)
    candidates = []
    for w, cnt in word_counts.most_common():
        if len(w) < 5 or w in used or w in ELEMENTARY_EXCLUDE:
            continue
        if w not in cet_dict:
            continue
        if proper_counts[w] > lower_mid_counts[w] * 2 and proper_counts[w] >= 2:
            continue
        entry = cet_dict[w]
        mean = entry.get("m", "")
        # Skip proper nouns / names / abbreviations
        if "人名" in mean or "地名" in mean or "男子名" in mean or "女子名" in mean:
            continue
        if w in word_to_example:
            candidates.append(w)

    for w in candidates:
        if len(vocab) >= 300:
            break
        item = make_entry(w, False)
        if item:
            vocab.append(item)
            used.add(w)

    return vocab


def normalize_trap_type(raw_label, reason_text):
    combined = (raw_label + " " + reason_text[:60]).strip()
    if "原词" in raw_label or "盗用" in raw_label:
        return "原词陷阱"
    if "张冠李戴" in raw_label or "人物错位" in combined or "张冠李戴" in combined:
        return "张冠李戴"
    if "以偏概全" in raw_label or "以偏概全" in combined or "范围" in combined:
        return "以偏概全"
    if "过度推断" in raw_label or "过度推断" in combined or "拔高" in combined or "强行" in combined:
        return "过度推断"
    if "无中生有" in raw_label or "未提及" in raw_label or "未提及" in combined or "无中生有" in combined or "没提" in combined:
        return "无中生有"
    if "偷换概念" in raw_label or "相反" in raw_label or "答非所问" in raw_label or "偷换" in combined or "相反" in combined:
        return "偷换概念"
    if "原词" in combined or "借用原文" in combined:
        return "原词陷阱"
    return "偷换概念"


def clean_locate(loc_raw):
    if not loc_raw:
        return ""
    s = INLINE_ZH_GLOSS_RE.sub("", loc_raw)
    # Take English part before Chinese
    m = ZH_RE.search(s)
    if m:
        s = s[: m.start()]
    s = re.sub(r"\s+", " ", s).strip().strip("“”\"' ")
    if len(s) > 220:
        m_end = SENT_END_RE.search(s[:220])
        if m_end:
            s = s[: m_end.end()]
    return s


def build_traps(papers):
    traps = []
    seen = set()
    opt_split_re = re.compile(r"(?:^|\s)([A-D])\)\s*")

    for p in papers:
        pid = p["id"]
        lbl = f"{p['label']} {p['setLabel']}"
        shared = bool(p.get("listeningSharedWith"))
        for q in p.get("questions", []):
            if shared and q.get("part") == "listening":
                continue
            ans = (q.get("answer") or "").strip().upper()
            opts = q.get("options") or []
            if not opts or not ans:
                continue
            ex = q.get("explain") or {}
            part = q.get("section") or q.get("part") or ""
            qno = q.get("no")
            stem = (q.get("stem") or "").strip()
            if not stem:
                stem = f"Listening Q{qno}"
            locate = clean_locate(ex.get("定位", ""))

            for key in ("排除", "选项"):
                txt = ex.get(key, "")
                if not txt:
                    continue
                parts = opt_split_re.split(txt)
                # parts = [prefix, letter1, body1, letter2, body2, ...]
                for idx in range(1, len(parts) - 1, 2):
                    letter = parts[idx].upper()
                    body = parts[idx + 1].strip()
                    if letter == ans or body.startswith("✓"):
                        continue
                    opt_idx = ord(letter) - ord("A")
                    if not (0 <= opt_idx < len(opts)):
                        continue
                    trap_opt = opts[opt_idx].strip()
                    if not trap_opt:
                        continue
                    # Extract first token as raw_label if it's a known tag
                    tokens = body.split(None, 1)
                    raw_label = tokens[0] if tokens else ""
                    reason_raw = tokens[1] if len(tokens) > 1 else body
                    # If raw_label starts with a known tag glued to text (e.g. 未提及录音只说...)
                    for known in ("原词陷阱", "无中生有识别", "无中生有", "偷换概念", "张冠李戴", "以偏概全", "过度推断识别", "过度推断", "与原文相反识别", "与原文相反", "答非所问识别", "答非所问", "未提及选项", "未提及"):
                        if body.startswith(known):
                            raw_label = known
                            reason_raw = body[len(known):].strip()
                            break
                    trap_type = normalize_trap_type(raw_label, reason_raw)
                    # Clean reason: strip trailing "借用原文：..." if it's just repeating locate, or keep concise
                    reason = re.sub(r"\s+", " ", reason_raw).strip()
                    reason = re.sub(r"\s*借用原文[：:].*$", "", reason).strip()
                    if len(reason) < 8:
                        reason = re.sub(r"\s+", " ", body).strip()
                    if not reason:
                        continue
                    k = (pid, qno, letter)
                    if k in seen:
                        continue
                    seen.add(k)
                    traps.append({
                        "id": pid,
                        "label": lbl,
                        "part": part,
                        "qNo": qno,
                        "stem": stem,
                        "trapOption": trap_opt,
                        "trapType": trap_type,
                        "reason": reason,
                        "locate": locate,
                    })
    return traps


def main():
    with open(BANK_PATH, encoding="utf-8") as f:
        papers = json.load(f)
    cet_dict = load_dict()

    paraphrases = build_paraphrases(papers)
    top_vocab = build_top_vocab(papers, cet_dict)
    traps = build_traps(papers)

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        f.write("window.CET4_PARAPHRASES=")
        json.dump(paraphrases, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\nwindow.CET4_TOP_VOCAB=")
        json.dump(top_vocab, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\nwindow.CET4_TRAPS=")
        json.dump(traps, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    print(f"CET4_PARAPHRASES: {len(paraphrases)}")
    print(f"CET4_TOP_VOCAB:   {len(top_vocab)} (isClozeWord={sum(1 for x in top_vocab if x['isClozeWord'])})")
    print(f"CET4_TRAPS:       {len(traps)}")


if __name__ == "__main__":
    main()
