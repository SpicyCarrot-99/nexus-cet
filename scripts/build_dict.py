#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fetch 19,999-word CET dictionary from luohui1/CETPath and bundle into
04_本地离线刷题器/dict.js as window.CET4_DICT.
"""

import json
import subprocess
import urllib.request
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
OUT_JS = ROOT / "04_本地离线刷题器" / "dict.js"
URL = "https://raw.githubusercontent.com/luohui1/CETPath/main/public/dict-core.json"


def main():
    print("Fetching dict-core.json...")
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
    raw = urllib.request.urlopen(req, timeout=25).read().decode("utf-8")
    data = json.loads(raw)
    assert isinstance(data, dict) and len(data) > 15000, f"Unexpected dict size: {len(data)}"
    OUT_JS.write_text(
        "window.CET4_DICT=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    subprocess.run(["node", "--check", str(OUT_JS)], check=True)
    print(f"SUCCESS: {len(data)} entries written to {OUT_JS} ({OUT_JS.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
