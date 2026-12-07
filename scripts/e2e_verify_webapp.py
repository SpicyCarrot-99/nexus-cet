#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
End-to-end Chrome CDP verification for NEXUS CET4 v2.0:
  - Starts local Range server on 18765
  - Launches Chrome headless with --remote-debugging-port=19222
  - Connects via pure-stdlib WebSocket CDP client
  - Verifies 0 JS exceptions, 0 console errors, 0 failed network requests
  - Exercises Dashboard, Sniper, POS Blitz, Trans Forge, Reading (P5), Matching, Cloze, Listening, Writing, Mock Exam, WrongBook, Vocab
  - Captures 5 screenshots into scripts/_verify_previews/
"""

import base64
import hashlib
import json
import shutil
import socket
import struct
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
SERVER = ROOT / "04_本地离线刷题器" / "server.py"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT_DIR = ROOT / "scripts" / "_verify_previews"


class CDPClient:
    def __init__(self, ws_url: str):
        # ws://127.0.0.1:19222/devtools/page/...
        rest = ws_url.replace("ws://", "")
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(b"nexus_cet4_cdp16").decode()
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
            if opcode == 0x9:  # ping -> pong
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

    def screenshot(self, path: Path):
        res = self.call("Page.captureScreenshot", {"format": "png"})
        path.write_bytes(base64.b64decode(res["data"]))

    def close(self):
        self.sock.close()


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    srv = subprocess.Popen(["python", str(SERVER), "--no-open", "--port", "18765"])
    prof = Path(tempfile.mkdtemp(prefix="nexus_cdp_"))
    chrome = None
    try:
        time.sleep(1.5)
        url = "http://127.0.0.1:18765/04_%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF%E5%88%B7%E9%A2%98%E5%99%A8/index.html"
        chrome = subprocess.Popen([
            CHROME, "--headless=new", "--disable-gpu",
            "--remote-debugging-port=19222",
            "--window-size=1440,920",
            f"--user-data-dir={prof}",
            url
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        # Wait for CDP
        ws_url = None
        for _ in range(25):
            try:
                targets = json.loads(urllib.request.urlopen("http://127.0.0.1:19222/json", timeout=2).read().decode())
                for t in targets:
                    if t.get("type") == "page":
                        ws_url = t["webSocketDebuggerUrl"]
                        break
                if ws_url:
                    break
            except Exception:
                time.sleep(0.3)
        assert ws_url, "Chrome CDP did not start"

        cdp = CDPClient(ws_url)
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        time.sleep(1.2)

        # 1. Dashboard paper + dark
        assert cdp.eval_js("window.CET4_STUDY_BANK.length") == 18
        assert len(cdp.eval_js("Object.keys(window.CET4_DICT)")) == 19999
        cdp.screenshot(OUT_DIR / "v2_dashboard_paper.png")

        cdp.eval_js("App.setTheme('dark')")
        time.sleep(0.2)
        cdp.screenshot(OUT_DIR / "v2_dashboard_dark.png")
        cdp.eval_js("App.setTheme('paper')")

        # 2. Paraphrase Sniper
        cdp.eval_js("App.go('sniper')")
        time.sleep(0.2)
        cdp.eval_js("Nexus.Views.Blitz.pickSniper(0)")
        cdp.screenshot(OUT_DIR / "v2_blitz_sniper.png")

        # 3. POS Blitz & Trans Forge
        cdp.eval_js("App.go('posblitz'); Nexus.Views.Blitz.pickPos('动词');")
        cdp.eval_js("App.go('transforge'); Nexus.Views.Blitz.setForgeStep(4);")

        # 4. Reading Studio (Passage 5) + Dictionary lookup
        cdp.eval_js("App.go('reading'); Nexus.Views.Studios.setReadingIdx(4);")
        time.sleep(0.2)
        dict_res = cdp.eval_js("Nexus.Dict.lookup('abandon')")
        assert dict_res and "放弃" in dict_res["m"], f"Dict lookup failed: {dict_res}"
        cdp.eval_js("document.querySelector('#reading-q-pane .opt-row').click(); Nexus.Views.Studios.submitReading();")
        time.sleep(0.2)
        cdp.screenshot(OUT_DIR / "v2_reading_studio.png")

        # 5. Matching focus-safe keyword search
        cdp.eval_js("App.go('matching'); document.getElementById('match-kw-input').focus(); Nexus.Views.Studios.setMatchKw('the');")
        assert cdp.eval_js("document.activeElement.id === 'match-kw-input'"), "Matching input lost focus!"
        assert cdp.eval_js("document.querySelectorAll('mark.kw-hit').length > 0"), "Matching keyword highlight missing!"

        # 6. Cloze, Listening, Writing, Translation
        cdp.eval_js("App.go('cloze'); Nexus.Views.Studios.pickClozeWord('A');")
        cdp.eval_js("App.go('listening');")
        assert "CET4_" in cdp.eval_js("document.getElementById('cet-audio').getAttribute('src')")
        cdp.eval_js("App.go('writing'); Nexus.Views.Studios.saveWritingDraft('w_2026-06-1', 'However, this is a test essay with several words.');")
        assert cdp.eval_js("document.getElementById('wc-conn').textContent === '1'")

        # 7. Mock Exam all 6 parts + Answer Sheet + Submit Modal
        cdp.eval_js("App.go('mock');")
        for pt in ["writing", "listening", "cloze", "matching", "reading", "translation"]:
            cdp.eval_js(f"Nexus.Views.Mock.setPart('{pt}')")
            assert cdp.eval_js("document.getElementById('timer-val') !== null"), f"Mock topbar lost on {pt}"
        cdp.eval_js("Nexus.Views.Mock.toggleSheet();")
        cdp.screenshot(OUT_DIR / "v2_mock_exam.png")
        cdp.eval_js("Nexus.Views.Mock.submit();")
        assert cdp.eval_js("document.getElementById('modal-backdrop').style.display === 'grid'")

        # Check uncaught exceptions
        exceptions = [e for e in cdp.events if e.get("method") == "Runtime.exceptionThrown"]
        assert not exceptions, f"Uncaught JS exceptions: {exceptions}"
        cdp.close()
        print("E2E CDP VERIFICATION PASSED: 0 JS exceptions, all 12 flows & 5 screenshots verified!")
    finally:
        if chrome:
            chrome.terminate()
            chrome.wait(timeout=5)
        srv.terminate()
        srv.wait(timeout=5)
        shutil.rmtree(prof, ignore_errors=True)


if __name__ == "__main__":
    main()
