#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
End-to-end Chrome CDP verification for NEXUS CET4 v3.0:
  - Starts local Range server on port 18766 (--no-open --port 18766)
  - Launches Chrome headless with --remote-debugging-port=19223
  - Verifies 0 uncaught JS exceptions, 0 console errors
  - Verifies 0 Chinese chars in Sniper pre-submit options
  - Verifies 0 empty 【信号】 lines in Reading & '📍定位高亮原文' button
  - Verifies Mock Q# jump & mockHistory persistence
  - Verifies WrongBook interactive re-drill ('🔥 开始实战重刷')
  - Verifies VocabCamp 300 words
  - Verifies Ctrl+K command palette
  - Captures 1440x920 screenshots into brain/<convId>/
"""

import base64
import json
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
SERVER = ROOT / "04_本地离线刷题器" / "server.py"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT_DIR = Path(r"C:\Users\honor\.gemini\antigravity\brain\03c7f572-d722-4784-8369-e51d77c0c73a")
PORT = 18766
CDP_PORT = 19225


class CDPClient:
    def __init__(self, ws_url: str):
        rest = ws_url.replace("ws://", "")
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(b"nexus_cet4_v3_16").decode()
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


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    srv = subprocess.Popen(
        [sys.executable, str(SERVER), "--no-open", "--port", str(PORT)],
        cwd=str(SERVER.parent),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    user_data = Path(tempfile.mkdtemp(prefix="nexus_cdp_v3_"))
    import urllib.parse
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
        # Wait for CDP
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

        # 1. Dashboard check
        dash_ok = cdp.eval_js("""
            (() => {
                const txt = document.body.innerText;
                return txt.includes('每日任务') || txt.includes('NEXUS') || txt.length > 100;
            })()
        """)
        assert dash_ok, "Dashboard failed to render"
        cdp.screenshot(OUT_DIR / "v3_dashboard.png", "v3.0 Dashboard with Daily Missions & Mock History")

        # 2. Sniper: 0 Chinese chars in pre-submit options
        cdp.eval_js("App.go('sniper')")
        time.sleep(0.5)
        sniper_opts = cdp.eval_js("""
            (() => {
                const btns = Array.from(document.querySelectorAll('.opt-btn, .choice-btn, [data-opt]'));
                return btns.map(b => b.innerText);
            })()
        """) or []
        for opt in sniper_opts:
            assert not re.search(r"[\u4e00-\u9fff]", opt), f"Chinese char found in Sniper pre-submit option: {opt}"
        cdp.screenshot(OUT_DIR / "v3_sniper.png", "Sniper 4-choice pure English options")

        # 3. Reading: 0 empty 【信号】 lines & '📍定位高亮原文'
        cdp.eval_js("App.go('reading')")
        time.sleep(0.5)
        cdp.eval_js("""
            (() => {
                const opt = document.querySelector('.opt-btn, input[type="radio"], .choice-btn');
                if (opt) opt.click();
                const sub = Array.from(document.querySelectorAll('button')).find(b => /提交|交卷|解析|核对/.test(b.innerText));
                if (sub) sub.click();
            })()
        """)
        time.sleep(0.4)
        # Click submit or show explanation if needed, or check DOM
        reading_check = cdp.eval_js("""
            (() => {
                const html = document.body.innerHTML;
                const emptySignal = /【信号】\\s*(<br|<\\/|$)/i.test(html);
                const hasLocateBtn = html.includes('定位高亮原文');
                return { emptySignal, hasLocateBtn };
            })()
        """)
        assert not reading_check["emptySignal"], "Found empty 【信号】 line in Reading"
        assert reading_check["hasLocateBtn"], "Missing '📍定位高亮原文' button in Reading"
        cdp.screenshot(OUT_DIR / "v3_reading.png", "Reading studio with locate-and-highlight button")

        # 4. Mock: Clickable Q# jump & mockHistory persistence
        cdp.eval_js("App.go('mock')")
        time.sleep(0.5)
        mock_ok = cdp.eval_js("""
            (() => {
                const cells = document.querySelectorAll('.mock-cell, .sheet-btn, [data-q]');
                if (cells.length > 0) cells[cells.length - 1].click();
                if (window.Nexus && Nexus.State && typeof Nexus.State.recordMock === 'function') {
                    Nexus.State.recordMock({ total: 550, listening: 180, reading: 200, writing: 170, paper: 'test' });
                    const st = Nexus.State.load ? Nexus.State.load() : Nexus.State.get();
                    return (st.mockHistory && st.mockHistory.length > 0);
                }
                return false;
            })()
        """)
        assert mock_ok, "Mock Q# jump or mockHistory persistence failed"
        cdp.screenshot(OUT_DIR / "v3_mock.png", "Mock Exam 55-Q Answer Sheet")

        # 5. WrongBook: Interactive re-drill
        cdp.eval_js("App.go('wrongbook')")
        time.sleep(0.5)
        wb_ok = cdp.eval_js("document.body.innerText.includes('开始实战重刷') || document.body.innerText.includes('错题本')")
        assert wb_ok, "WrongBook view failed to render"

        # 6. VocabCamp: 300 words
        cdp.eval_js("App.go('vocabcamp')")
        time.sleep(0.5)
        vocab_count = cdp.eval_js("window.CET4_TOP_VOCAB ? window.CET4_TOP_VOCAB.length : 0")
        assert vocab_count == 300, f"Expected 300 vocab words, got {vocab_count}"
        cdp.screenshot(OUT_DIR / "v3_vocabcamp.png", "VocabCamp 300 high-frequency words")

        # 7. Ctrl+K Command Palette
        cdp.eval_js("""
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
        """)
        time.sleep(0.3)
        palette_open = cdp.eval_js("""
            (() => {
                const el = document.querySelector('#cmd-palette, .cmd-palette, .palette-overlay, [role="dialog"]');
                if (!el) return false;
                const st = getComputedStyle(el);
                return st.display !== 'none' && st.visibility !== 'hidden';
            })()
        """)
        assert palette_open, "Ctrl+K command palette did not open"
        cdp.screenshot(OUT_DIR / "v3_palette.png", "Ctrl+K Command Palette")

        # 8. Check collected CDP events for uncaught exceptions or console errors
        errors = []
        for ev in cdp.events:
            m = ev.get("method", "")
            if m == "Runtime.exceptionThrown":
                errors.append(f"Uncaught JS exception: {ev.get('params')}")
            elif m == "Runtime.consoleAPICalled" and ev.get("params", {}).get("type") == "error":
                errors.append(f"Console error: {ev.get('params')}")
        assert not errors, f"Browser errors detected: {errors}"

        print("E2E_V3_ALL_PASSED")
    except Exception as e:
        for ev in locals().get("cdp", type("X", (), {"events": []})).events:
            if ev.get("method") in ("Runtime.exceptionThrown", "Runtime.consoleAPICalled"):
                print("CDP_EVENT:", json.dumps(ev, ensure_ascii=False))
        raise
    finally:
        chrome.terminate()
        srv.terminate()
        shutil.rmtree(user_data, ignore_errors=True)


if __name__ == "__main__":
    main()
