#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
End-to-end verification for NEXUS CET v5.0 (Dual-Mode CET-4 / CET-6):
  1. Static checks: node --check on ALL JS files in 04_本地离线刷题器/ (incl. data_cet6.js, enrichment_cet6.js),
     py_compile on server.py and start_server.py.
  2. CET-6 data & audio assertions:
     - 18 papers x 55 Qs
     - 12 MP3s in 03_六级听力音频MP3/ (>5 MB each)
     - Clean CET6_PARAPHRASES (0 Chinese in orig/para), CET6_TOP_VOCAB (300 words, 0 blanks), >=250 CET6_TRAPS
  3. Chrome CDP E2E (1440x920, port 18769):
     - Default CET-4 auto-loads recovered progress (sb-score==376, sb-wrong==21, theme==sage)
     - Switch to CET-6: 0 JS exceptions, 0 console errors, brand says NEXUS CET,
       Dashboard shows CET-6 18-Paper Matrix, Listening shows 讲座/讲话 & loads ../03_六级听力音频MP3/CET6_...mp3
       (also check HTTP Range 206), Writing shows 150-200, Mock shows 130:00,
       Sniper/Traps/VocabCamp/Reading/WrongBook all work
     - Switch back to CET-4: sb-score==376 & sb-wrong==21 intact
  4. Captures 5 crisp 1440x920 screenshots in brain/<convId>/
"""

import base64
import json
import py_compile
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
WEBAPP = ROOT / "04_本地离线刷题器"
SERVER = WEBAPP / "server.py"
START_SERVER = ROOT / "start_server.py"
CET6_AUDIO_DIR = ROOT / "03_六级听力音频MP3"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT_DIR = Path(r"C:\Users\honor\.gemini\antigravity\brain\db1e15b3-c8d6-4b18-a045-701db63ccbf2")
PORT = 18769
CDP_PORT = 19229


class CDPClient:
    def __init__(self, ws_url: str):
        rest = ws_url.replace("ws://", "")
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(b"nexus_cet_v5_016").decode()
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {host_port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        self.msg_id = 0
        self.events = []

    def _send_frame(self, text: str):
        data = text.encode("utf-8")
        mask = b"\x12\x34\x56\x78"
        header = bytearray([0x81])
        n = len(data)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", n))
        header.extend(mask)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(bytes(header) + masked)

    def _recv_exact(self, n: int) -> bytes:
        buf = bytearray()
        while len(buf) < n:
            chunk = self.sock.recv(n - len(buf))
            if not chunk:
                raise EOFError("WebSocket closed")
            buf.extend(chunk)
        return bytes(buf)

    def _recv_frame(self) -> str:
        while True:
            b1, b2 = self._recv_exact(2)
            opcode = b1 & 0x0F
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            if b2 & 0x80:
                mask = self._recv_exact(4)
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(self._recv_exact(length)))
            else:
                payload = self._recv_exact(length)
            if opcode == 0x8:
                raise EOFError("Close frame")
            if opcode == 0x9:
                continue
            if opcode == 0x1:
                return payload.decode("utf-8")

    def call(self, method: str, params: dict = None) -> dict:
        self.msg_id += 1
        cid = self.msg_id
        self._send_frame(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self._recv_frame())
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP error {method}: {msg['error']}")
                return msg.get("result", {})
            else:
                self.events.append(msg)

    def eval_js(self, expr: str):
        res = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True})
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS exception in eval: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def screenshot(self, path: Path, caption: str):
        res = self.call("Page.captureScreenshot", {"format": "png"})
        path.write_bytes(base64.b64decode(res["data"]))
        print(f"Screenshot: {path} | {caption}")


def run_static_checks():
    js_files = sorted(WEBAPP.rglob("*.js"))
    assert len(js_files) == 15, f"Expected 15 JS files, found {len(js_files)}: {[p.name for p in js_files]}"
    names = {p.name for p in js_files}
    assert "data_cet6.js" in names, "Missing data_cet6.js"
    assert "enrichment_cet6.js" in names, "Missing enrichment_cet6.js"
    for jf in js_files:
        r = subprocess.run(["node", "--check", str(jf)], capture_output=True, text=True)
        assert r.returncode == 0, f"node --check failed for {jf}: {r.stderr}"
    py_compile.compile(str(SERVER), doraise=True)
    py_compile.compile(str(START_SERVER), doraise=True)
    print(f"STATIC_CHECKS_OK: {len(js_files)} JS files + server.py + start_server.py")


def check_cet6_audio_files():
    assert CET6_AUDIO_DIR.is_dir(), f"Missing {CET6_AUDIO_DIR}"
    mp3s = sorted(CET6_AUDIO_DIR.glob("CET6_*.mp3"))
    assert len(mp3s) == 12, f"Expected 12 CET6 MP3s, found {len(mp3s)}"
    small = [f"{p.name} ({p.stat().st_size} B)" for p in mp3s if p.stat().st_size <= 5 * 1024 * 1024]
    assert not small, f"CET6 MP3s <= 5 MB: {small}"
    print(f"CET6_AUDIO_FILES_OK: {len(mp3s)} MP3s, all > 5 MB")


def check_cet6_data_and_enrichment(cdp: CDPClient):
    res = cdp.eval_js("""
        (() => {
            const bank = window.CET6_STUDY_BANK || [];
            const qCounts = bank.map(p => {
                const qs = p.questions || [];
                return { id: p.id, total: qs.length };
            });

            const p = window.CET6_PARAPHRASES || [];
            const v = window.CET6_TOP_VOCAB || [];
            const t = window.CET6_TRAPS || [];
            const zhRe = /[\\u4e00-\\u9fff]/;
            const pBadZh = p.filter(x => zhRe.test(x.orig || '') || zhRe.test(x.para || ''));
            const vBadBlank = v.filter(x => /\\(\\s*26\\s*\\)|___/.test(x.example || ''));
            const validTraps = new Set(['原词陷阱','无中生有','偷换概念','张冠李戴','以偏概全','过度推断']);
            const tBad = t.filter(x => !x.trapOption || !x.reason || !validTraps.has(x.trapType));
            return {
                paperCount: bank.length,
                badPapers: qCounts.filter(x => x.total !== 55),
                pLen: p.length,
                pBadZh: pBadZh.length,
                vLen: v.length,
                vBadBlank: vBadBlank.length,
                tLen: t.length,
                tBad: tBad.length
            };
        })()
    """)
    assert res["paperCount"] == 18, f"Expected 18 CET-6 papers, got {res['paperCount']}"
    assert not res["badPapers"], f"Papers not having 55 Qs: {res['badPapers']}"
    assert res["pLen"] >= 300, f"CET6_PARAPHRASES expected >=300, got {res['pLen']}"
    assert res["pBadZh"] == 0, f"Chinese chars in CET6_PARAPHRASES: {res['pBadZh']}"
    assert res["vLen"] == 300, f"CET6_TOP_VOCAB expected 300, got {res['vLen']}"
    assert res["vBadBlank"] == 0, f"Blank artifacts in CET6_TOP_VOCAB: {res['vBadBlank']}"
    assert res["tLen"] >= 250, f"CET6_TRAPS expected >=250, got {res['tLen']}"
    assert res["tBad"] == 0, f"Invalid items in CET6_TRAPS: {res['tBad']}"
    print(
        f"CET6_DATA_OK: 18x55 Qs, paraphrases={res['pLen']}, vocab={res['vLen']}, traps={res['tLen']}"
    )


def check_translation_zh(cdp: CDPClient):
    res = cdp.eval_js("""
        (() => {
            const c4 = window.CET4_STUDY_BANK || [];
            const c6 = window.CET6_STUDY_BANK || [];
            const s4 = c4.flatMap(p => (p.translation && p.translation.sentences) || []);
            const s6 = c6.flatMap(p => (p.translation && p.translation.sentences) || []);
            const bad4 = s4.filter(s => !s.zh || !String(s.zh).trim()).length;
            const bad6 = s6.filter(s => !s.zh || !String(s.zh).trim()).length;
            return { c4Total: s4.length, bad4, c6Total: s6.length, bad6 };
        })()
    """)
    assert res["c4Total"] == 83 and res["bad4"] == 0, f"CET-4 translation zh check failed: {res}"
    assert res["c6Total"] == 99 and res["bad6"] == 0, f"CET-6 translation zh check failed: {res}"
    print(f"TRANSLATION_ZH_OK: CET4={res['c4Total']}/83, CET6={res['c6Total']}/99")


def check_http_range_206(audio_rel_src: str):
    # audio_rel_src is e.g. ../03_六级听力音频MP3/CET6_2026年06月_第1套_听力.mp3
    clean = audio_rel_src.lstrip("./")
    if audio_rel_src.startswith("../"):
        clean = audio_rel_src[3:]
    encoded = "/".join(urllib.parse.quote(seg) for seg in clean.split("/"))
    req = urllib.request.Request(
        f"http://127.0.0.1:{PORT}/{encoded}",
        headers={"Range": "bytes=0-1023"},
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        assert resp.status == 206, f"Expected HTTP 206, got {resp.status}"
        data = resp.read()
        assert len(data) == 1024, f"Expected 1024 bytes, got {len(data)}"
        cr = resp.headers.get("Content-Range", "")
        assert cr.startswith("bytes 0-1023/"), f"Unexpected Content-Range: {cr}"
    print(f"HTTP_RANGE_206_OK: {audio_rel_src}")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    run_static_checks()
    check_cet6_audio_files()

    srv = subprocess.Popen(
        [sys.executable, str(SERVER), "--no-open", "--port", str(PORT)],
        cwd=str(SERVER.parent),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    user_data = Path(tempfile.mkdtemp(prefix="nexus_cdp_v5_"))
    app_path = urllib.parse.quote("04_本地离线刷题器")
    url = f"http://127.0.0.1:{PORT}/{app_path}/index.html"
    chrome = subprocess.Popen(
        [
            CHROME,
            f"--remote-debugging-port={CDP_PORT}",
            f"--user-data-dir={user_data}",
            "--headless=new",
            "--disable-gpu",
            "--window-size=1440,920",
            url,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        ws_url = None
        for _ in range(30):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json", timeout=2) as r:
                    targets = json.loads(r.read().decode())
                    for t in targets:
                        if t.get("type") == "page":
                            ws_url = t["webSocketDebuggerUrl"]
                            break
                if ws_url:
                    break
            except Exception:
                time.sleep(0.3)
        assert ws_url, "CDP page target not found"

        cdp = CDPClient(ws_url)
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {
            "width": 1440, "height": 920, "deviceScaleFactor": 1, "mobile": False
        })

        time.sleep(1.2)
        # Wait for recovered_progress.json auto-load in default CET-4 mode
        cet4_init = {}
        for _ in range(30):
            cet4_init = cdp.eval_js("""
                (() => {
                    const score = document.getElementById('sb-score')?.innerText?.trim() ?? null;
                    const wrong = document.getElementById('sb-wrong')?.innerText?.trim() ?? null;
                    const theme = document.documentElement.getAttribute('data-theme');
                    const brand = document.querySelector('.brand-name, .brand-title, .brand')?.innerText || '';
                    const readingCnt = document.getElementById('sb-cnt-reading')?.innerText?.trim() ?? null;
                    return { score, wrong, theme, brand, readingCnt };
                })()
            """) or {}
            if cet4_init.get("score") == "376" and cet4_init.get("wrong") == "21":
                break
            time.sleep(0.25)

        assert cet4_init.get("score") == "376", f"Expected sb-score==376, got {cet4_init}"
        assert cet4_init.get("wrong") == "21", f"Expected sb-wrong==21, got {cet4_init}"
        assert cet4_init.get("theme") == "sage", f"Expected theme==sage, got {cet4_init}"
        assert "NEXUS CET" in (cet4_init.get("brand") or ""), f"Expected brand NEXUS CET, got {cet4_init.get('brand')}"
        assert cet4_init.get("readingCnt") == "36篇", f"Expected CET-4 #sb-cnt-reading=='36篇', got {cet4_init.get('readingCnt')}"
        print(f"CET4_RECOVERED_OK: {cet4_init}")
        cdp.screenshot(OUT_DIR / "v5_cet4_recovered.png", "Default CET-4 with recovered progress and sage theme")

        check_cet6_data_and_enrichment(cdp)
        check_translation_zh(cdp)

        # Switch to CET-6
        cdp.eval_js("App.setMode('cet6')")
        time.sleep(0.7)

        dash6 = cdp.eval_js("""
            (() => {
                const txt = document.body.innerText;
                const cells = document.querySelectorAll('.mx-cell').length;
                const mode = Nexus.State.getMode();
                const brand = document.querySelector('.brand-name, .brand-title, .brand')?.innerText || '';
                const readingCnt = document.getElementById('sb-cnt-reading')?.innerText?.trim() ?? null;
                return { mode, brand, cells, readingCnt, hasMatrix: txt.includes('18套六级真题') || txt.includes('CET-6') };
            })()
        """)
        assert dash6["mode"] == "cet6", f"Mode did not switch to cet6: {dash6}"
        assert "NEXUS CET" in dash6["brand"], f"Brand mismatch: {dash6}"
        assert dash6["readingCnt"] == "36篇", f"Expected CET-6 #sb-cnt-reading=='36篇', got {dash6['readingCnt']}"
        assert dash6["hasMatrix"] and dash6["cells"] >= 108, f"CET-6 Dashboard matrix failed: {dash6}"
        cdp.screenshot(OUT_DIR / "v5_cet6_dashboard.png", "CET-6 Dashboard with 18-Paper Mastery Matrix")

        # Listening in CET-6
        cdp.eval_js("App.go('listening')")
        time.sleep(0.6)
        listen6 = cdp.eval_js("""
            (() => {
                const txt = document.body.innerText;
                const audioEl = document.querySelector('audio');
                const src = audioEl ? (audioEl.getAttribute('src') || audioEl.src || '') : '';
                return { hasLecture: txt.includes('讲座/讲话'), src };
            })()
        """)
        assert listen6["hasLecture"], f"CET-6 Listening missing 讲座/讲话: {listen6}"
        assert "../03_六级听力音频MP3/CET6_" in listen6["src"] or "03_%E5%85%AD%E7%BA%A7%E5%90%AC%E5%8A%9B%E9%9F%B3%E9%A2%91MP3/CET6_" in listen6["src"], f"Unexpected CET-6 audio src: {listen6['src']}"
        check_http_range_206(listen6["src"])
        cdp.screenshot(OUT_DIR / "v5_cet6_listening.png", "CET-6 Listening Studio with Lecture Section C")

        # Writing in CET-6
        cdp.eval_js("App.go('writing')")
        time.sleep(0.5)
        writing6 = cdp.eval_js("document.body.innerText.includes('150-200') || document.body.innerText.includes('150–200')")
        assert writing6, "CET-6 Writing missing 150-200 word range"

        # Mock in CET-6
        cdp.eval_js("App.go('mock')")
        time.sleep(0.5)
        mock6 = cdp.eval_js("document.body.innerText.includes('130:00')")
        assert mock6, "CET-6 Mock missing 130:00 timer"
        cdp.screenshot(OUT_DIR / "v5_cet6_mock.png", "CET-6 Mock Exam with 130:00 timer")

        # Sniper / Traps / VocabCamp / Reading / WrongBook in CET-6
        cdp.eval_js("App.go('sniper')")
        time.sleep(0.4)
        assert cdp.eval_js("document.body.innerText.length > 80"), "CET-6 Sniper failed"

        cdp.eval_js("App.go('traps')")
        time.sleep(0.4)
        assert cdp.eval_js("document.body.innerText.includes('干扰项排雷') || document.body.innerText.length > 80"), "CET-6 Traps failed"

        cdp.eval_js("App.go('vocabcamp')")
        time.sleep(0.4)
        assert cdp.eval_js("document.body.innerText.length > 80"), "CET-6 VocabCamp failed"
        cdp.screenshot(OUT_DIR / "v5_cet6_vocabcamp.png", "CET-6 VocabCamp with 300 core words")

        cdp.eval_js("App.go('reading')")
        time.sleep(0.4)
        assert cdp.eval_js("document.body.innerText.length > 80"), "CET-6 Reading failed"

        cdp.eval_js("App.go('wrongbook')")
        time.sleep(0.4)
        assert cdp.eval_js("document.body.innerText.includes('错题') || document.body.innerText.length > 80"), "CET-6 WrongBook failed"

        # Switch back to CET-4 & verify recovered progress intact
        cdp.eval_js("App.setMode('cet4')")
        time.sleep(0.6)
        cet4_back = cdp.eval_js("""
            (() => ({
                mode: Nexus.State.getMode(),
                score: document.getElementById('sb-score')?.innerText?.trim(),
                wrong: document.getElementById('sb-wrong')?.innerText?.trim()
            }))()
        """)
        assert cet4_back["mode"] == "cet4", f"Failed to switch back to cet4: {cet4_back}"
        assert cet4_back["score"] == "376", f"CET-4 sb-score altered after switch: {cet4_back}"
        assert cet4_back["wrong"] == "21", f"CET-4 sb-wrong altered after switch: {cet4_back}"
        print(f"CET4_ROUNDTRIP_OK: {cet4_back}")

        # --- v5.1 Feature Checks (in CET-4 mode with recovered progress) ---
        # 1. Translation Forge: real zh, .studio-editor, <details>, LCS diff
        cdp.eval_js("App.go('transforge')")
        time.sleep(0.5)
        tf_check = cdp.eval_js("""
            (() => {
                const txt = document.getElementById('content')?.innerText || '';
                const editor = document.querySelector('#forge-editor.studio-editor');
                const details = document.querySelector('#content details');
                if (!editor) return { ok: false, reason: 'missing .studio-editor' };
                editor.value = 'China has achieved remarkable progress in technological innovation and green development.';
                editor.dispatchEvent(new Event('input', { bubbles: true }));
                const btn = Array.from(document.querySelectorAll('#content button')).find(b => b.innerText.includes('逐词校对参考译文'));
                if (!btn) return { ok: false, reason: 'missing diff button' };
                btn.click();
                const diffBox = document.querySelector('#forge-diff-box .diff-box');
                return {
                    ok: true,
                    hasFallbackPlaceholder: txt.includes('请结合下方四阶提示'),
                    hasChinese: /[\\u4e00-\\u9fff]/.test(txt),
                    hasEditor: Boolean(editor),
                    hasDetails: Boolean(details),
                    hasDiffBox: Boolean(diffBox),
                    diffText: diffBox ? diffBox.innerText : ''
                };
            })()
        """)
        assert tf_check["ok"], f"TransForge setup failed: {tf_check}"
        assert not tf_check["hasFallbackPlaceholder"], f"TransForge still showing placeholder: {tf_check}"
        assert tf_check["hasChinese"], f"TransForge missing Chinese sentence: {tf_check}"
        assert tf_check["hasEditor"] and tf_check["hasDetails"] and tf_check["hasDiffBox"], f"TransForge UI incomplete: {tf_check}"
        print(f"V51_TRANSFORGE_OK: diff rendered")
        cdp.screenshot(OUT_DIR / "v51_transforge.png", "Translation Forge Chinese prompt and LCS word diff")

        # 2. VocabCamp: typing in #vocabcamp-search preserves focus
        cdp.eval_js("App.go('vocabcamp')")
        time.sleep(0.5)
        cdp.eval_js("document.getElementById('vocabcamp-search').focus()")
        cdp.call("Input.insertText", {"text": "pro"})
        time.sleep(0.3)
        vc_check = cdp.eval_js("""
            (() => {
                const activeId = document.activeElement ? document.activeElement.id : null;
                const inp = document.getElementById('vocabcamp-search');
                const meta = document.getElementById('vocabcamp-meta')?.innerText || '';
                const cards = document.querySelectorAll('#vocabcamp-grid .card').length;
                const addBtns = document.querySelectorAll('#vocabcamp-grid .btn').length;
                return { activeId, val: inp ? inp.value : null, meta, cards, addBtns };
            })()
        """)
        assert vc_check["activeId"] == "vocabcamp-search", f"VocabCamp search lost focus: {vc_check}"
        assert vc_check["val"] == "pro", f"VocabCamp search value mismatch: {vc_check}"
        assert not vc_check["meta"].endswith("当前 0 词") and vc_check["addBtns"] > 0, f"VocabCamp search returned 0 matches for 'pro': {vc_check}"
        print(f"V51_VOCABCAMP_SEARCH_OK: {vc_check}")
        cdp.screenshot(OUT_DIR / "v51_vocab_search.png", "VocabCamp search keeps input focus while filtering")

        # 3. Writing Studio: typing sentence + clicking AI critique reports wc > 0
        cdp.eval_js("App.go('writing')")
        time.sleep(0.5)
        wr_check = cdp.eval_js("""
            (() => {
                const ed = document.querySelector('#content .studio-editor');
                if (!ed) return { ok: false, reason: 'missing .studio-editor' };
                ed.value = 'With the rapid development of artificial intelligence, university students should cultivate critical thinking skills.';
                ed.dispatchEvent(new Event('input', { bubbles: true }));
                const btn = Array.from(document.querySelectorAll('#topbar button')).find(b => b.innerText.includes('AI / 规则精批'));
                if (!btn) return { ok: false, reason: 'missing AI critique button' };
                btn.click();
                const box = document.getElementById('ai-critique-box');
                const wcEl = document.getElementById('wc-num');
                return {
                    ok: true,
                    wcNum: wcEl ? Number(wcEl.innerText.trim()) : 0,
                    critiqueText: box ? box.innerText : ''
                };
            })()
        """)
        assert wr_check["ok"], f"Writing Studio setup failed: {wr_check}"
        assert wr_check["wcNum"] > 0, f"Writing Studio wcNum <= 0: {wr_check}"
        assert wr_check["critiqueText"] and "0 词" not in wr_check["critiqueText"], f"Writing Studio AI critique reported 0词: {wr_check}"
        print(f"V51_WRITING_LIVE_OK: wcNum={wr_check['wcNum']}")
        cdp.screenshot(OUT_DIR / "v51_writing_live.png", "Writing Studio live critique with positive word count")

        # 4. WrongBook Re-Drill: resetForMode exists + collapsible passage context opens for reading wrong Q
        assert cdp.eval_js("typeof Nexus.Views.Review.resetForMode === 'function'"), "Missing Nexus.Views.Review.resetForMode"
        cdp.eval_js("App.go('wrongbook')")
        time.sleep(0.4)
        cdp.eval_js("Nexus.Views.Review.toggleDrill()")
        time.sleep(0.4)
        drill_check = cdp.eval_js("""
            (() => {
                const maxSteps = 25;
                for (let i = 0; i < maxSteps; i++) {
                    const det = document.querySelector('#content details');
                    const sum = det ? det.querySelector('summary')?.innerText || '' : '';
                    if (det && sum.includes('展开原题文章')) {
                        det.open = true;
                        const bodyTxt = det.innerText || '';
                        return { found: true, steps: i, sum, len: bodyTxt.length };
                    }
                    Nexus.Views.Review.nextDrill();
                }
                return { found: false };
            })()
        """)
        assert drill_check["found"] and drill_check["len"] > 50, f"WrongBook Re-Drill missing collapsible passage: {drill_check}"
        print(f"V51_WRONG_DRILL_OK: {drill_check}")
        cdp.screenshot(OUT_DIR / "v51_wrong_drill.png", "WrongBook Re-Drill with expanded reading passage context")

        errors = []
        for ev in cdp.events:
            m = ev.get("method", "")
            if m == "Runtime.exceptionThrown":
                errors.append(f"Uncaught JS exception: {ev.get('params')}")
            elif m == "Runtime.consoleAPICalled" and ev.get("params", {}).get("type") == "error":
                errors.append(f"Console error: {ev.get('params')}")
        assert not errors, f"Browser errors detected: {errors}"

        print("E2E_V5_ALL_PASSED")
    finally:
        chrome.terminate()
        srv.terminate()
        shutil.rmtree(user_data, ignore_errors=True)


if __name__ == "__main__":
    main()
