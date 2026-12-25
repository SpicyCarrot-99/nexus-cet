#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Local Range-capable HTTP server for NEXUS CET4.
Supports HTTP 206 Partial Content so HTML5 <audio> seeking and A-B looping work smoothly.
"""

import argparse
import os
import re
import socket
import urllib.parse
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB_DIR = Path(__file__).resolve().parent
ROOT_DIR = WEB_DIR.parent


class RangeRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in ("/", ""):
            self.send_response(302)
            self.send_header("Location", "/04_%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF%E5%88%B7%E9%A2%98%E5%99%A8/index.html")
            self.end_headers()
            return

        range_header = self.headers.get("Range")
        if not range_header:
            return super().do_GET()

        path = self.translate_path(self.path)
        if not os.path.isfile(path):
            return super().do_GET()

        file_size = os.path.getsize(path)
        m = re.fullmatch(r"bytes=([0-9]*)-([0-9]*)", range_header.strip(), re.I)
        if not m or not any(m.groups()):
            return super().do_GET()

        first, last = m.groups()
        if first:
            start = int(first)
            end = int(last) if last else file_size - 1
        else:
            # A suffix range counts backward from EOF, not from byte zero.
            start = max(0, file_size - int(last))
            end = file_size - 1
        if start >= file_size or end < start:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{file_size}")
            self.end_headers()
            return
        end = min(end, file_size - 1)
        length = end - start + 1

        ctype = self.guess_type(path)
        self.send_response(206)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.send_header("Content-Length", str(length))
        self.end_headers()

        with open(path, "rb") as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(65536, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
                    break
                remaining -= len(chunk)

    def log_message(self, format, *args):
        pass


def pick_port(start_port: int) -> int:
    for p in range(start_port, start_port + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    raise RuntimeError("No free port available")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()

    port = pick_port(args.port)
    server = ThreadingHTTPServer(("127.0.0.1", port), RangeRequestHandler)
    url = f"http://127.0.0.1:{port}/04_%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF%E5%88%B7%E9%A2%98%E5%99%A8/index.html"
    print(f"NEXUS CET4 running at: http://127.0.0.1:{port}/")
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
