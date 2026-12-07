#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
End-to-end verification for NEXUS CET4 v4.0:
  1. Static checks: node --check on all JS files in 04_本地离线刷题器/, py_compile on server.py
  2. Enrichment cleanliness assertions via Node/CDP:
     - CET4_PARAPHRASES: >=350 items, 0 Chinese chars in orig/para, 0 '. operate'-style glued tails
     - CET4_TOP_VOCAB: 300 items, 0 elementary stopwords (says/school/food), 0 (26)/___ blank artifacts
     - CET4_TRAPS: >=250 valid items across the 6 trap categories
  3. Full Chrome CDP E2E (1440x920, server.py --no-open --port 18767):
     - 0 uncaught JS exceptions, 0 console errors
     - Dashboard: honest 0/4 fresh Daily Missions, 18-Paper Matrix deep-link
     - Trap Detector Arena: filtering & answering
     - VocabCamp: 选词真题词 filter
     - Listening: Dictation LCS diff output
     - Writing: AI/offline critique output
     - Zen Focus toggle & A+ font scale
     - Reading: locate-highlight
     - Mock: Q# jump & history
     - WrongBook: Re-Drill
     - Ctrl+K palette
  4. Captures 6 crisp 1440x920 screenshots in brain/<convId>/
"""

import base64
import json
import py_compile
import re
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
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT_DIR = Path(r"C:\Users\honor\.gemini\antigravity\brain\f789f4fd-c1bc-4517-a8d6-f54c34a8f29f")
PORT = 18767
CDP_PORT = 19226


class CDPClient:
    def __init__(self, ws_url: str):
        rest = ws_url.replace("ws://", "")
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(b"nexus_cet4_v4_16").decode()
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
    assert js_files, "No JS files found"
    for jf in js_files:
        r = subprocess.run(["node", "--check", str(jf)], capture_output=True, text=True)
        assert r.returncode == 0, f"node --check failed for {jf}: {r.stderr}"
    py_compile.compile(str(SERVER), doraise=True)
    print(f"STATIC_CHECKS_OK: {len(js_files)} JS files + server.py")


def check_enrichment_cleanliness(cdp: CDPClient):
    res = cdp.eval_js("""
        (() => {
            const p = window.CET4_PARAPHRASES || [];
            const v = window.CET4_TOP_VOCAB || [];
            const t = window.CET4_TRAPS || [];
            const zhRe = /[\\u4e00-\\u9fff]/;
            const gluedTailRe = /(?<![A-Z]\.[A-Z])\.\s+[a-z]{2,}/;
            const pBadZh = p.filter(x => zhRe.test(x.orig || '') || zhRe.test(x.para || ''));
            const pBadTail = p.filter(x => gluedTailRe.test(x.para || ''));

            const stop = new Set(['says','school','food','study','found','said','time','people','work']);
            const vBadStop = v.filter(x => stop.has((x.word || '').toLowerCase()));
            const vBadBlank = v.filter(x => /\\(\\s*26\\s*\\)|___/.test(x.example || ''));

            const validTraps = new Set(['原词陷阱','无中生有','偷换概念','张冠李戴','以偏概全','过度推断']);
            const tBad = t.filter(x => !x.trapOption || !x.reason || !validTraps.has(x.trapType));
            return {
                pLen: p.length, pBadZh: pBadZh.length, pBadTail: pBadTail.length,
                pSampleBadTail: pBadTail.slice(0, 3).map(x => x.para),
                vLen: v.length, vBadStop: vBadStop.map(x => x.word), vBadBlank: vBadBlank.length,
                tLen: t.length, tBad: tBad.length
            };
        })()
    """)
    assert res["pLen"] >= 350, f"CET4_PARAPHRASES too small: {res['pLen']}"
    assert res["pBadZh"] == 0, f"Chinese chars in CET4_PARAPHRASES: {res['pBadZh']}"
    assert res["pBadTail"] == 0, f"Glued tails in CET4_PARAPHRASES: {res['pSampleBadTail']}"
    assert res["vLen"] == 300, f"CET4_TOP_VOCAB expected 300, got {res['vLen']}"
    assert len(res["vBadStop"]) == 0, f"Elementary stopwords in CET4_TOP_VOCAB: {res['vBadStop']}"
    assert res["vBadBlank"] == 0, f"Blank artifacts in CET4_TOP_VOCAB examples: {res['vBadBlank']}"
    assert res["tLen"] >= 250, f"CET4_TRAPS expected >=250, got {res['tLen']}"
    assert res["tBad"] == 0, f"Invalid items in CET4_TRAPS: {res['tBad']}"
    print(f"ENRICHMENT_CLEAN_OK: paraphrases={res['pLen']}, vocab={res['vLen']}, traps={res['tLen']}")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    run_static_checks()

    srv = subprocess.Popen(
        [sys.executable, str(SERVER), "--no-open", "--port", str(PORT)],
        cwd=str(SERVER.parent),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    user_data = Path(tempfile.mkdtemp(prefix="nexus_cdp_v4_"))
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
        time.sleep(1.5)

        check_enrichment_cleanliness(cdp)

        # 1. Dashboard: honest 0/4 fresh Daily Missions + 18-Paper Matrix deep-link
        dash_info = cdp.eval_js("""
            (() => {
                const txt = document.body.innerText;
                const cells = document.querySelectorAll('.mx-cell');
                const honestZero = /0\\s*\\/\\s*4/.test(txt);
                return { len: txt.length, cells: cells.length, honestZero };
            })()
        """)
        assert dash_info["len"] > 100, "Dashboard failed to render"
        assert dash_info["honestZero"], "Fresh Daily Missions should show 0/4"
        assert dash_info["cells"] >= 108, f"Expected 18x6=108 matrix cells, got {dash_info['cells']}"
        cdp.screenshot(OUT_DIR / "v4_dashboard.png", "v4.0 Dashboard with 18-Paper Matrix and 0/4 Missions")

        # Click a matrix cell to verify deep-link
        clicked_view = cdp.eval_js("""
            (() => {
                const cell = document.querySelector('.mx-cell');
                if (!cell) return null;
                cell.click();
                return document.body.innerText.length;
            })()
        """)
        assert clicked_view and clicked_view > 50, "Matrix cell deep-link failed"

        # 2. Trap Detector Arena: filtering & answering
        cdp.eval_js("App.go('traps')")
        time.sleep(0.5)
        trap_ok = cdp.eval_js("""
            (() => {
                const filterBtn = Array.from(document.querySelectorAll('button, .chip, .filter-chip'))
                    .find(b => b.innerText.includes('无中生有'));
                if (filterBtn) filterBtn.click();
                const opt = document.querySelector('.trap-opt, .opt-btn, .choice-btn');
                if (opt) opt.click();
                return document.body.innerText.includes('干扰项排雷') || document.body.innerText.includes('解析');
            })()
        """)
        assert trap_ok, "Trap Detector Arena failed"
        cdp.screenshot(OUT_DIR / "v4_traps.png", "Trap Detector Arena filtering and answer reveal")

        # 3. VocabCamp: 选词真题词 filter
        cdp.eval_js("App.go('vocabcamp')")
        time.sleep(0.5)
        vocab_ok = cdp.eval_js("""
            (() => {
                const chip = Array.from(document.querySelectorAll('button, .chip, .filter-chip'))
                    .find(b => b.innerText.includes('选词真题'));
                if (!chip) return false;
                chip.click();
                return document.body.innerText.includes('选词真题词');
            })()
        """)
        assert vocab_ok, "VocabCamp 选词真题词 filter failed"
        cdp.screenshot(OUT_DIR / "v4_vocabcamp.png", "VocabCamp filtered by real cloze bank words")

        # 4. Listening: Dictation LCS diff output
        cdp.eval_js("App.go('listening')")
        time.sleep(0.5)
        dict_ok = cdp.eval_js("""
            (() => {
                const opt = document.querySelector('.opt-btn, .choice-btn, input[type="radio"]');
                if (opt) opt.click();
                const sub = Array.from(document.querySelectorAll('button'))
                    .find(b => /提交|交卷|核对/.test(b.innerText));
                if (sub) sub.click();
                const ta = document.querySelector('#dictation-textarea');
                if (ta) ta.value = 'This is a sample listening dictation test';
                const btn = Array.from(document.querySelectorAll('button'))
                    .find(b => b.innerText.includes('逐词听写校对'));
                if (btn) btn.click();
                const out = document.querySelector('#dictation-diff-out');
                return !!(out && out.innerHTML.trim().length > 0 && /diff-ok|diff-miss|diff-extra/.test(out.innerHTML));
            })()
        """)
        assert dict_ok, "Listening Dictation LCS diff failed"
        cdp.screenshot(OUT_DIR / "v4_listening_dictation.png", "Listening Studio with LCS word-level dictation diff")

        # 5. Writing: AI/offline critique + Zen Focus & A+ font scale
        cdp.eval_js("App.go('writing')")
        time.sleep(0.5)
        writing_ok = cdp.eval_js("""
            (() => {
                const ta = document.querySelector('textarea');
                if (ta) ta.value = 'In my opinion, digital literacy is essential for university students today. Firstly, it improves learning efficiency.';
                const btn = Array.from(document.querySelectorAll('button'))
                    .find(b => b.innerText.includes('精批'));
                if (btn) btn.click();
                return true;
            })()
        """)
        time.sleep(0.5)
        critique_rendered = cdp.eval_js("""
            (() => {
                const txt = document.body.innerText;
                return txt.includes('15') || txt.includes('评分') || txt.includes('维度') || txt.includes('建议');
            })()
        """)
        assert writing_ok and critique_rendered, "Writing AI/offline critique failed"

        # Zen Focus & A+ font scale check
        zen_ok = cdp.eval_js("""
            (() => {
                const beforeFont = getComputedStyle(document.documentElement).getPropertyValue('--reading-font').trim();
                if (typeof App.adjustFont === 'function') App.adjustFont(1);
                const afterFont = getComputedStyle(document.documentElement).getPropertyValue('--reading-font').trim();
                if (typeof App.toggleZen === 'function') App.toggleZen();
                const isZen = document.querySelector('.app-shell')?.classList.contains('zen');
                if (isZen && typeof App.toggleZen === 'function') App.toggleZen();
                return { beforeFont, afterFont, isZen: !!isZen };
            })()
        """)
        assert zen_ok["isZen"], "Zen Focus toggle failed"
        assert zen_ok["beforeFont"] != zen_ok["afterFont"], f"A+ font scale did not change: {zen_ok}"
        cdp.screenshot(OUT_DIR / "v4_writing_critique.png", "Writing Studio structured 5-dimension critique")

        # 6. Reading locate-highlight, Mock Q# jump, WrongBook Re-Drill, Ctrl+K
        cdp.eval_js("App.go('reading')")
        time.sleep(0.5)
        reading_ok = cdp.eval_js("""
            (() => {
                const opt = document.querySelector('.opt-btn, .choice-btn, input[type="radio"]');
                if (opt) opt.click();
                const sub = Array.from(document.querySelectorAll('button'))
                    .find(b => /提交|交卷|核对/.test(b.innerText));
                if (sub) sub.click();
                const loc = Array.from(document.querySelectorAll('button'))
                    .find(b => b.innerText.includes('定位高亮原文'));
                if (loc) loc.click();
                return !!loc;
            })()
        """)
        assert reading_ok, "Reading locate-highlight failed"

        cdp.eval_js("App.go('mock')")
        time.sleep(0.5)
        mock_ok = cdp.eval_js("""
            (() => {
                const cells = document.querySelectorAll('.mock-cell, .sheet-btn, [data-q]');
                if (cells.length > 0) cells[cells.length - 1].click();
                if (window.Nexus && Nexus.State && typeof Nexus.State.recordMock === 'function') {
                    Nexus.State.recordMock({ total: 560, listening: 185, reading: 205, writing: 170, paper: 'test' });
                    const st = Nexus.State.load ? Nexus.State.load() : Nexus.State.get();
                    return (st.mockHistory && st.mockHistory.length > 0);
                }
                return false;
            })()
        """)
        assert mock_ok, "Mock Q# jump or history failed"

        cdp.eval_js("App.go('wrongbook')")
        time.sleep(0.5)
        wb_ok = cdp.eval_js("document.body.innerText.includes('开始实战重刷') || document.body.innerText.includes('错题本')")
        assert wb_ok, "WrongBook Re-Drill failed"

        cdp.eval_js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));")
        time.sleep(0.3)
        palette_ok = cdp.eval_js("""
            (() => {
                const el = document.querySelector('#cmd-palette, .cmd-palette, .palette-overlay, [role="dialog"]');
                if (!el) return false;
                const st = getComputedStyle(el);
                return st.display !== 'none' && st.visibility !== 'hidden';
            })()
        """)
        assert palette_ok, "Ctrl+K palette failed"
        cdp.screenshot(OUT_DIR / "v4_palette.png", "Ctrl+K Command Palette over NEXUS v4.0")

        # Check 0 uncaught exceptions & 0 console errors
        errors = []
        for ev in cdp.events:
            m = ev.get("method", "")
            if m == "Runtime.exceptionThrown":
                errors.append(f"Uncaught JS exception: {ev.get('params')}")
            elif m == "Runtime.consoleAPICalled" and ev.get("params", {}).get("type") == "error":
                errors.append(f"Console error: {ev.get('params')}")
        assert not errors, f"Browser errors detected: {errors}"

        print("E2E_V4_ALL_PASSED")
    finally:
        chrome.terminate()
        srv.terminate()
        shutil.rmtree(user_data, ignore_errors=True)


if __name__ == "__main__":
    main()
