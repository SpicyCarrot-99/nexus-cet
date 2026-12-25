"""HTTP-level checks using the documented cross-platform source launcher."""
import http.client
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = bytes(range(64))


class SourceMediaRanges(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        root = Path(tmp.name)
        server = next(ROOT.glob("04_*/server.py"))
        (root / server.parent.name).mkdir()
        shutil.copy2(server, root / server.parent.name / "server.py")
        shutil.copy2(ROOT / "start_server.py", root)
        (root / "fixture.bin").write_bytes(PAYLOAD)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            cls.port = listener.getsockname()[1]
        proc = subprocess.Popen(
            [sys.executable, str(root / "start_server.py"), "--no-open",
             "--port", str(cls.port)], cwd=root,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        cls.addClassCleanup(proc.wait, 5)
        cls.addClassCleanup(proc.terminate)
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and proc.poll() is None:
            try:
                status, _, data = cls.fetch()
                if status == 200 and data == PAYLOAD:
                    return
            except OSError:
                pass
            time.sleep(.05)
        raise RuntimeError("source launcher did not serve the test fixture")

    @classmethod
    def fetch(cls, byte_range=None):
        conn = http.client.HTTPConnection("127.0.0.1", cls.port, timeout=2)
        try:
            conn.request("GET", "/fixture.bin", headers=(
                {"Range": byte_range} if byte_range else {}
            ))
            response = conn.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            conn.close()

    def test_single_ranges(self):
        for header, first, last in [
            ("bytes=5-10", 5, 10), ("bytes=50-", 50, 63),
            ("bytes=60-85", 60, 63), ("bytes=-7", 57, 63),
            ("bytes=-999", 0, 63),
        ]:
            with self.subTest(header=header):
                status, headers, data = self.fetch(header)
                self.assertEqual(status, 206)
                self.assertEqual(headers["Content-Range"], f"bytes {first}-{last}/64")
                self.assertEqual(int(headers["Content-Length"]), last - first + 1)
                self.assertEqual(data, PAYLOAD[first:last + 1])

    def test_unsatisfiable_ranges(self):
        for header in ["bytes=64-", "bytes=-0"]:
            with self.subTest(header=header):
                status, headers, data = self.fetch(header)
                self.assertEqual(status, 416)
                self.assertEqual(headers["Content-Range"], "bytes */64")
                self.assertEqual(data, b"")


if __name__ == "__main__":
    unittest.main()
