#!/usr/bin/env python3
"""Compile NEXUS-CET.exe and run an HTTP smoke test against it."""

import http.client
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
CSC_PATH = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")
SOURCE_REL = Path("launcher") / "NexusCetLauncher.cs"
ICON_REL = Path("launcher") / "nexus-cet.ico"
EXE_PATH = ROOT_DIR / "NEXUS-CET.exe"
TEST_PORT = 18771


def compile_launcher() -> None:
    if not CSC_PATH.is_file():
        raise FileNotFoundError(f"csc.exe not found at {CSC_PATH}")
    if not (ROOT_DIR / SOURCE_REL).is_file():
        raise FileNotFoundError(f"Source file not found at {ROOT_DIR / SOURCE_REL}")
    if not (ROOT_DIR / ICON_REL).is_file():
        raise FileNotFoundError(f"Icon file not found at {ROOT_DIR / ICON_REL}")

    cmd = [
        str(CSC_PATH),
        "/nologo",
        "/target:winexe",
        "/optimize+",
        f"/win32icon:{ICON_REL}",
        "/reference:System.Windows.Forms.dll",
        "/reference:System.Drawing.dll",
        "/out:NEXUS-CET.exe",
        str(SOURCE_REL),
    ]
    print("[build] Compiling:", " ".join(cmd))
    res = subprocess.run(cmd, cwd=str(ROOT_DIR), capture_output=True, text=True)
    if res.stdout.strip():
        print(res.stdout.strip())
    if res.stderr.strip():
        print(res.stderr.strip(), file=sys.stderr)
    if res.returncode != 0:
        raise RuntimeError(f"csc.exe failed with exit code {res.returncode}")
    if not EXE_PATH.is_file():
        raise RuntimeError("NEXUS-CET.exe was not produced")
    print(f"[build] OK: {EXE_PATH} ({EXE_PATH.stat().st_size:,} bytes)")


def wait_for_port(host: str, port: int, timeout: float = 5.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection((host, port), timeout=0.3):
                return
        except OSError:
            time.sleep(0.1)
    raise TimeoutError(f"Server did not start listening on {host}:{port} within {timeout}s")


def find_sample_mp3() -> Path:
    audio_dir = ROOT_DIR / "03_听力音频MP3"
    if audio_dir.is_dir():
        mp3s = sorted(audio_dir.rglob("*.mp3"))
        if mp3s:
            return mp3s[0]
    raise FileNotFoundError("No sample .mp3 file found under 03_听力音频MP3 for Range test")


def smoke_test() -> None:
    proc = subprocess.Popen(
        [str(EXE_PATH), "--no-open", "--port", str(TEST_PORT)],
        cwd=str(ROOT_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        wait_for_port("127.0.0.1", TEST_PORT, timeout=6.0)
        print(f"[test] Server listening on 127.0.0.1:{TEST_PORT}")

        # 1. GET / -> redirects to index.html -> HTTP 200
        with urllib.request.urlopen(f"http://127.0.0.1:{TEST_PORT}/", timeout=5) as resp:
            status = resp.getcode()
            final_url = resp.geturl()
            body = resp.read(256)
            assert status == 200, f"Expected HTTP 200 on /, got {status}"
            assert len(body) > 0, "Empty response body on /"
            print(f"[test] GET / -> HTTP {status} (final URL: {final_url})")

        # 2. Range: bytes=0-1023 on an MP3 -> HTTP 206, 1024 bytes
        sample_mp3 = find_sample_mp3()
        rel_mp3 = sample_mp3.relative_to(ROOT_DIR).as_posix()
        encoded_mp3 = "/" + "/".join(urllib.parse.quote(part) for part in rel_mp3.split("/"))
        req = urllib.request.Request(
            f"http://127.0.0.1:{TEST_PORT}{encoded_mp3}",
            headers={"Range": "bytes=0-1023"},
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            status = resp.getcode()
            accept_ranges = resp.headers.get("Accept-Ranges")
            content_range = resp.headers.get("Content-Range", "")
            data = resp.read()
            assert status == 206, f"Expected HTTP 206, got {status}"
            assert accept_ranges == "bytes", f"Expected Accept-Ranges: bytes, got {accept_ranges}"
            assert content_range.startswith("bytes 0-1023/"), f"Unexpected Content-Range: {content_range}"
            assert len(data) == 1024, f"Expected 1024 bytes, got {len(data)}"
            print(f"[test] Range MP3 ({rel_mp3}) -> HTTP {status}, {len(data)} bytes, {content_range}")

        # 3. Path traversal guard -> HTTP 403 or 404
        for bad_path in (
            "/../../Windows/System32/drivers/etc/hosts",
            "/%2e%2e/%2e%2e/Windows/win.ini",
        ):
            conn = http.client.HTTPConnection("127.0.0.1", TEST_PORT, timeout=5)
            conn.request("GET", bad_path)
            resp = conn.getresponse()
            resp.read()
            conn.close()
            assert resp.status in (403, 404), f"Expected 403/404 for {bad_path}, got {resp.status}"
            print(f"[test] Traversal {bad_path} -> HTTP {resp.status}")

        print("[test] All smoke tests PASSED.")
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=3)


def main() -> int:
    compile_launcher()
    smoke_test()
    return 0


if __name__ == "__main__":
    sys.exit(main())
