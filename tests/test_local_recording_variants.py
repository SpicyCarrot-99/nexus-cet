"""Verify both release editions use their own audio marker without packaging real recordings."""
import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
APP = "04_本地离线刷题器"
spec = importlib.util.spec_from_file_location("pack", ROOT / "scripts/build_releases.py")
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)


class LocalRecordingEditions(unittest.TestCase):
    def check_edition(self, edition):
        original = (ROOT / APP / "index.html").read_bytes()
        marker = b'data-audio-edition="web"'
        self.assertEqual(original.count(marker), 1)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / APP).mkdir()
            (root / APP / "index.html").write_bytes(original)
            (root / "03_听力音频MP3").mkdir()
            items = [APP]
            if edition == "full":
                items.append("03_听力音频MP3")
            archive = root / f"{edition}.zip"
            with patch.object(pack, "ROOT_DIR", root):
                pack.build_zip(archive, items)
            with zipfile.ZipFile(archive) as zf:
                result = zf.read(f"{APP}/index.html")
            corrected = f'data-audio-edition="{edition}"'.encode()
            self.assertEqual(result, original.replace(marker, corrected))

    def test_lite(self):
        self.check_edition("lite")

    def test_full(self):
        self.check_edition("full")
