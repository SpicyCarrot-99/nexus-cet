#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
One-click launcher for NEXUS CET4 v4.0.
If port 8765 is already serving NEXUS CET4, opens the browser directly without starting a duplicate server.
"""

import runpy
import socket
import sys
import webbrowser
from pathlib import Path

DEFAULT_PORT = 8765
URL = f"http://127.0.0.1:{DEFAULT_PORT}/04_%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF%E5%88%B7%E9%A2%98%E5%99%A8/index.html"


def is_port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def main():
    if "--port" not in sys.argv and "--no-open" not in sys.argv and is_port_in_use(DEFAULT_PORT):
        webbrowser.open(URL)
        return
    target = Path(__file__).resolve().parent / "04_本地离线刷题器" / "server.py"
    runpy.run_path(str(target), run_name="__main__")


if __name__ == "__main__":
    main()
