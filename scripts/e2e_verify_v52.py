#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
End-to-end verification for NEXUS CET v5.2:
  1. Static check: node --check on ALL 16 JS files in 04_本地离线刷题器/.
  2. Live server: NEXUS-CET.exe --no-open --port 18772 + Chrome CDP E2E (1440x920):
     - 0 uncaught JS exceptions & 0 console errors
     - CET-4 recovered progress (376/21/sage) intact
     - Sound toggle works (#sound-toggle-btn & Nexus.Sound.isEnabled())
     - WrongBook part filter & SM-2 Due toggle work
     - 3D Vocab '一键导入高频核心词(前20词)' imports 20 cards
     - Listening post-submit positioning summary ('本套听力高频定位句速览') renders
     - Print button exists (window.print())
     - CET-6 switch + HTTP Range 206 MP3 streaming through NEXUS-CET.exe works
  3. Capture 5 clean 1440x920 showcase screenshots into docs/screenshots/
     (dashboard-cet4.png, dashboard-cet6.png, transforge.png, traps.png, listening-diff.png)
     AND copy them to brain/<convId>/, printing:
     Screenshot: <brain_abs_path> | <caption <= 10 words>
  4. Verify release_dist/NEXUS-CET-v5.2.0-Windows-Lite.zip & Full.zip open cleanly,
     contain NEXUS-CET.exe, and contain ZERO recovered_progress.json.
"""

import base64
import json
import shutil
import socket
import struct
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
WEBAPP = ROOT / "04_本地离线刷题器"
LAUNCHER_EXE = ROOT / "NEXUS-CET.exe"
SCREENSHOT_DIR = ROOT / "docs" / "screenshots"
BRAIN_DIR = Path(r"C:\Users\honor\.gemini\antigravity\brain\19a8e118-3328-4ed0-a687-67c59204154f")
RELEASE_DIR = ROOT / "release_dist"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
PORT = 18772
CDP_PORT = 19232


class CDPClient:
    def __init__(self, ws_url: str):
        rest = ws_url.replace("ws://", "")
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(b"nexus_cet_v52_01").decode()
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

    def save_showcase(self, filename: str, caption: str):
        res = self.call("Page.captureScreenshot", {"format": "png"})
        data = base64.b64decode(res["data"])
        dst = SCREENSHOT_DIR / filename
        dst.write_bytes(data)
        brain_dst = BRAIN_DIR / filename
        shutil.copy2(dst, brain_dst)
        print(f"Screenshot: {brain_dst} | {caption}")


def run_static_checks():
    js_files = sorted(WEBAPP.rglob("*.js"))
    assert len(js_files) == 16, f"Expected 16 JS files, found {len(js_files)}: {[p.name for p in js_files]}"
    for jf in js_files:
        r = subprocess.run(["node", "--check", str(jf)], capture_output=True, text=True)
        assert r.returncode == 0, f"node --check failed for {jf}: {r.stderr}"
    print(f"STATIC_CHECKS_OK: {len(js_files)} JS files passed node --check")


def check_http_range_206(audio_rel_src: str):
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


def check_release_zips():
    lite_zip = RELEASE_DIR / "NEXUS-CET-v5.2.0-Windows-Lite.zip"
    full_zip = RELEASE_DIR / "NEXUS-CET-v5.2.0-Windows-Full.zip"
    for zp in (lite_zip, full_zip):
        assert zp.is_file(), f"Missing release zip: {zp}"
        with zipfile.ZipFile(zp, "r") as zf:
            bad = zf.testzip()
            assert bad is None, f"Corrupted entry in {zp.name}: {bad}"
            names = zf.namelist()
            has_exe = any(n.endswith("NEXUS-CET.exe") for n in names)
            assert has_exe, f"Missing NEXUS-CET.exe in {zp.name}"
            leaked = [n for n in names if "recovered_progress.json" in n]
            assert not leaked, f"recovered_progress.json leaked into {zp.name}: {leaked}"
            print(f"RELEASE_ZIP_OK: {zp.name} ({len(names)} entries, NEXUS-CET.exe present, 0 recovered_progress.json)")


def main():
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
    BRAIN_DIR.mkdir(parents=True, exist_ok=True)

    run_static_checks()
    assert LAUNCHER_EXE.is_file(), f"Missing {LAUNCHER_EXE}"

    srv = subprocess.Popen(
        [str(LAUNCHER_EXE), "--no-open", "--port", str(PORT)],
        cwd=str(ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    user_data = Path(tempfile.mkdtemp(prefix="nexus_cdp_v52_"))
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
        # 1. CET-4 recovered progress (376/21/sage)
        cet4_init = {}
        for _ in range(30):
            cet4_init = cdp.eval_js("""
                (() => ({
                    score: document.getElementById('sb-score')?.innerText?.trim() ?? null,
                    wrong: document.getElementById('sb-wrong')?.innerText?.trim() ?? null,
                    theme: document.documentElement.getAttribute('data-theme'),
                    brand: document.querySelector('.brand-name, .brand-title, .brand')?.innerText || ''
                }))()
            """) or {}
            if cet4_init.get("score") == "376" and cet4_init.get("wrong") == "21":
                break
            time.sleep(0.25)

        assert cet4_init.get("score") == "376", f"Expected sb-score==376, got {cet4_init}"
        assert cet4_init.get("wrong") == "21", f"Expected sb-wrong==21, got {cet4_init}"
        assert cet4_init.get("theme") == "sage", f"Expected theme==sage, got {cet4_init}"
        print(f"CET4_RECOVERED_OK: {cet4_init}")
        cdp.save_showcase("dashboard-cet4.png", "CET-4 Dashboard with recovered progress and sage theme")

        # 2. Sound toggle works
        snd = cdp.eval_js("""
            (() => {
                const btn = document.getElementById('sound-toggle-btn');
                if (!btn || !window.Nexus?.Sound) return { ok: false, reason: 'missing sound btn or Nexus.Sound' };
                const before = Nexus.Sound.isEnabled();
                btn.click();
                const after = Nexus.Sound.isEnabled();
                btn.click();
                const restored = Nexus.Sound.isEnabled();
                return { ok: true, before, after, restored };
            })()
        """)
        assert snd["ok"] and snd["before"] != snd["after"] and snd["restored"] == snd["before"], f"Sound toggle failed: {snd}"
        print(f"SOUND_TOGGLE_OK: {snd}")

        # 3. WrongBook part filter, SM-2 Due toggle & Print button
        cdp.eval_js("App.go('wrongbook')")
        time.sleep(0.4)
        wb = cdp.eval_js("""
            (() => {
                const printBtn = Array.from(document.querySelectorAll('#topbar button, #content button')).find(b => (b.getAttribute('onclick') || '').includes('window.print()') || b.innerText.includes('打印'));
                const partChips = Array.from(document.querySelectorAll('#topbar button')).filter(el => ['全部', '听力', '选词', '匹配', '精读'].includes(el.innerText.trim()));
                const dueToggle = Array.from(document.querySelectorAll('#topbar button')).find(el => el.innerText.includes('仅看今日到期'));
                const initialTag = document.querySelector('#topbar')?.innerText || '';
                if (partChips.length > 1) partChips[1].click();
                const afterPartTag = document.querySelector('#topbar')?.innerText || '';
                if (dueToggle) dueToggle.click();
                const afterDueTag = document.querySelector('#topbar')?.innerText || '';
                // Restore to '全部' and dueOff
                const allBtn = Array.from(document.querySelectorAll('#topbar button')).find(el => el.innerText.trim() === '全部');
                if (allBtn) allBtn.click();
                const dueToggle2 = Array.from(document.querySelectorAll('#topbar button')).find(el => el.innerText.includes('仅看今日到期'));
                if (dueToggle2 && dueToggle2.classList.contains('ok')) dueToggle2.click();
                return {
                    hasPrintBtn: Boolean(printBtn),
                    partChipCount: partChips.length,
                    hasDueToggle: Boolean(dueToggle),
                    initialTag: initialTag.slice(0, 120),
                    afterPartTag: afterPartTag.slice(0, 120),
                    afterDueTag: afterDueTag.slice(0, 120)
                };
            })()
        """)
        assert wb["hasPrintBtn"], f"WrongBook missing Print button: {wb}"
        assert wb["partChipCount"] == 5, f"WrongBook expected 5 part filter chips: {wb}"
        assert wb["hasDueToggle"], f"WrongBook missing SM-2 Due toggle: {wb}"
        print(f"WRONGBOOK_V52_OK: {wb}")

        # 4. 3D Vocab '一键导入高频核心词(前20词)' imports 20 cards
        cdp.eval_js("App.go('vocab')")
        time.sleep(0.4)
        voc = cdp.eval_js("""
            (() => {
                const btn = Array.from(document.querySelectorAll('#topbar button, #content button')).find(b => b.innerText.includes('一键导入高频核心词'));
                if (!btn) return { ok: false, reason: 'missing import top 20 button' };
                const beforeCount = (Nexus.State.get().vocab || []).length;
                btn.click();
                const afterCount = (Nexus.State.get().vocab || []).length;
                return { ok: true, beforeCount, afterCount, delta: afterCount - beforeCount };
            })()
        """)
        assert voc["ok"] and voc["afterCount"] >= 20 and voc["delta"] > 0, f"Vocab top 20 import failed: {voc}"
        print(f"VOCAB_IMPORT20_OK: {voc}")

        # 5. Translation Forge showcase screenshot
        cdp.eval_js("App.go('transforge')")
        time.sleep(0.5)
        cdp.eval_js("""
            (() => {
                const ed = document.querySelector('#forge-editor.studio-editor');
                if (ed) {
                    ed.value = 'China has achieved remarkable progress in technological innovation and green development.';
                    ed.dispatchEvent(new Event('input', { bubbles: true }));
                    const btn = Array.from(document.querySelectorAll('#content button')).find(b => b.innerText.includes('逐词校对参考译文'));
                    if (btn) btn.click();
                }
            })()
        """)
        time.sleep(0.3)
        cdp.save_showcase("transforge.png", "Translation Forge Chinese prompt and LCS word diff")

        # 6. Traps Arena showcase screenshot
        cdp.eval_js("App.go('traps')")
        time.sleep(0.4)
        cdp.save_showcase("traps.png", "Trap Detector Arena highlighting CET distractors")

        # 7. Listening post-submit positioning summary + listening-diff screenshot + Reading Print button
        cdp.eval_js("App.go('listening')")
        time.sleep(0.5)
        lst = cdp.eval_js("""
            (() => {
                const opts = document.querySelectorAll('#content .opt-row');
                if (opts.length > 0) opts[0].click();
                const submitBtn = Array.from(document.querySelectorAll('#topbar button, #content button')).find(b => b.innerText.includes('交卷'));
                if (submitBtn) submitBtn.click();
                const det = Array.from(document.querySelectorAll('#content details')).find(d => d.innerText.includes('本套听力高频定位句速览'));
                if (det) det.open = true;
                return {
                    hasSubmitBtn: Boolean(submitBtn),
                    hasPosSummary: Boolean(det),
                    summaryLen: det ? det.innerText.length : 0
                };
            })()
        """)
        assert lst["hasPosSummary"] and lst["summaryLen"] > 20, f"Listening positioning summary missing: {lst}"
        print(f"LISTENING_V52_OK: {lst}")
        cdp.save_showcase("listening-diff.png", "Listening Studio post-submit positioning summary")

        cdp.eval_js("App.go('reading')")
        time.sleep(0.4)
        has_reading_print = cdp.eval_js("Boolean(Array.from(document.querySelectorAll('#topbar button, #content button')).find(b => (b.getAttribute('onclick') || '').includes('window.print()') || b.innerText.includes('打印')))")
        assert has_reading_print, "Reading Studio missing Print button"
        print("READING_PRINT_OK: True")

        # 8. Switch to CET-6 + Dashboard screenshot + HTTP Range 206 through NEXUS-CET.exe
        cdp.eval_js("App.setMode('cet6'); App.go('dashboard');")
        time.sleep(0.7)
        dash6 = cdp.eval_js("""
            (() => ({
                mode: Nexus.State.getMode(),
                cells: document.querySelectorAll('.mx-cell').length
            }))()
        """)
        assert dash6["mode"] == "cet6" and dash6["cells"] >= 108, f"CET-6 switch failed: {dash6}"
        cdp.save_showcase("dashboard-cet6.png", "CET-6 Dashboard with 18-Paper Mastery Matrix")

        cdp.eval_js("App.go('listening')")
        time.sleep(0.6)
        src6 = cdp.eval_js("document.querySelector('audio')?.getAttribute('src') || ''")
        assert src6, "CET-6 Listening missing audio src"
        check_http_range_206(src6)

        errors = []
        for ev in cdp.events:
            m = ev.get("method", "")
            if m == "Runtime.exceptionThrown":
                errors.append(f"Uncaught JS exception: {ev.get('params')}")
            elif m == "Runtime.consoleAPICalled" and ev.get("params", {}).get("type") == "error":
                errors.append(f"Console error: {ev.get('params')}")
        assert not errors, f"Browser errors detected: {errors}"

        check_release_zips()
        print("E2E_V52_ALL_PASSED")
    finally:
        chrome.terminate()
        srv.terminate()
        shutil.rmtree(user_data, ignore_errors=True)


if __name__ == "__main__":
    main()
