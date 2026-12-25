"""Exercise the real build CLI against a small synthetic release tree (no downloads)."""

import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from textwrap import dedent
import zipfile
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/build_releases.py"


class ReleasePackagingTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "scripts").mkdir()
        self.script = self.root / "scripts" / SCRIPT.name
        shutil.copyfile(SCRIPT, self.script)
        for name in ["04_本地离线刷题器", "01_整套真题PDF", "02_题型专项训练",
                     "03_听力音频MP3", "03_六级听力音频MP3"]:
            (self.root / name).mkdir()
            (self.root / name / "fixture.txt").write_text("fixture", encoding="utf-8")
        for name in ["NEXUS-CET.exe", "README.md", "00_刷题总览与打卡计划.md"]:
            (self.root / name).write_text("fixture", encoding="utf-8")
        self.dist = self.root / "release_dist"
        self.manifest = self.dist / "SHA256SUMS.txt"

    def build(self, *args, ok=True):
        proc = subprocess.run([sys.executable, str(self.script), *args], cwd=self.root,
                              capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(proc.returncode == 0, ok, proc.stdout + proc.stderr)
        return proc

    def check_manifest(self, variants):
        paths = sorted(self.dist.glob("*.zip"))
        self.assertEqual({p.stem.rsplit("-", 1)[-1] for p in paths}, set(variants))
        expected = {f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}" for p in paths}
        lines = self.manifest.read_text(encoding="utf-8").splitlines()
        self.assertCountEqual(lines, expected)
        for path in paths:
            with zipfile.ZipFile(path) as zf:
                self.assertIsNone(zf.testzip())
                self.assertIn("使用说明.txt", zf.namelist())
                self.assertEqual("01_整套真题PDF/fixture.txt" in zf.namelist(),
                                 path.name.endswith("-Full.zip"))

    def hooked_env(self, hook):
        # Exercise the real CLI in another interpreter. Only that subprocess
        # loads the test hook; no special switches in the production builder.
        hooks = self.root / "test-hooks"
        hooks.mkdir(exist_ok=True)
        (hooks / "sitecustomize.py").write_text(dedent(hook), encoding="utf-8")
        return dict(os.environ, PYTHONPATH=str(hooks), PYTHONUTF8="1")

    def test_competing_build_refused_then_retry_succeeds(self):
        env = self.hooked_env("""
            import time, zipfile
            from pathlib import Path
            real_write = zipfile.ZipFile.write
            def pause_first_write(self, *args, **kwargs):
                zipfile.ZipFile.write = real_write
                Path("writer-ready").touch()
                deadline = time.monotonic() + 20
                while not Path("writer-release").exists():
                    if time.monotonic() >= deadline:
                        raise TimeoutError("fixture barrier timed out")
                    time.sleep(0.01)
                return real_write(self, *args, **kwargs)
            zipfile.ZipFile.write = pause_first_write
        """)
        with subprocess.Popen([sys.executable, str(self.script), "--lite-only"],
                              cwd=self.root, env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, text=True, encoding="utf-8") as first:
            try:
                deadline = time.monotonic() + 10
                while not (self.root / "writer-ready").exists():
                    self.assertIsNone(first.poll())
                    self.assertLess(time.monotonic(), deadline)
                    time.sleep(0.01)
                second = self.build("--full-only", ok=False)
                self.assertIn("build.lock", second.stderr)
                self.assertFalse(any(self.dist.glob("*.zip")))
                self.assertFalse(self.manifest.exists())
            finally:
                (self.root / "writer-release").touch()
                log, _ = first.communicate(timeout=10)
            self.assertEqual(first.returncode, 0, log)
        self.check_manifest(["Lite"])
        self.build("--full-only")
        self.check_manifest(["Lite", "Full"])

    def assert_interrupted_install_is_unmarked(self, target_suffix):
        self.build()
        (self.root / "README.md").write_text("changed", encoding="utf-8")
        env = self.hooked_env("""
            import os
            from pathlib import Path
            real_replace = os.replace
            def fail_once(src, dst, *args, **kwargs):
                dst = Path(dst)
                if dst.parent.name == "release_dist" and dst.name.endswith(os.environ["FAIL_SUFFIX"]):
                    os.replace = real_replace
                    raise OSError("injected publish failure")
                return real_replace(src, dst, *args, **kwargs)
            os.replace = fail_once
        """)
        result = subprocess.run([sys.executable, str(self.script)], cwd=self.root,
                                env=dict(env, FAIL_SUFFIX=target_suffix),
                                capture_output=True, text=True, encoding="utf-8")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("injected publish failure", result.stderr)
        self.assertFalse(self.manifest.exists(), "incomplete release must not have a completion marker")
        self.build("--lite-only", ok=False)  # Cannot re-bless unverified sibling.
        self.build()
        self.check_manifest(["Lite", "Full"])

    def test_manifest_publish_failure_is_unmarked(self):
        self.assert_interrupted_install_is_unmarked("SHA256SUMS.txt")

    def test_second_archive_publish_failure_is_unmarked(self):
        self.assert_interrupted_install_is_unmarked("-Full.zip")

    def test_lite_then_full(self):
        self.build("--lite-only")
        self.check_manifest(["Lite"])
        self.build("--full-only")
        self.check_manifest(["Full", "Lite"])

    def test_full_then_lite(self):
        self.build("--full-only")
        self.check_manifest(["Full"])
        self.build("--lite-only")
        self.check_manifest(["Full", "Lite"])

    def test_conflicting_flags_do_not_touch_previous_release(self):
        self.build()
        old = self.manifest.read_bytes()
        self.build("--lite-only", "--full-only", ok=False)
        self.assertEqual(self.manifest.read_bytes(), old)
        self.check_manifest(["Lite", "Full"])

    def test_failed_full_build_preserves_previous_lite_zip_and_checksums(self):
        self.build()
        old = {p.name: p.read_bytes() for p in self.dist.iterdir()}
        (self.root / "README.md").write_text("changed", encoding="utf-8")
        (self.root / "03_听力音频MP3").rename(self.root / "temporarily_missing")
        self.build(ok=False)
        self.assertEqual(old, {p.name: p.read_bytes() for p in self.dist.iterdir()})

    def test_modified_sibling_cannot_be_silently_blessed(self):
        self.build()
        old_manifest = self.manifest.read_bytes()
        sibling = next(self.dist.glob("*-Full.zip"))
        sibling.write_bytes(b"modified after build")
        self.build("--lite-only", ok=False)
        self.assertEqual(self.manifest.read_bytes(), old_manifest)

    def test_orphan_sibling_requires_a_clean_full_build(self):
        self.build()
        self.manifest.unlink()
        self.build("--lite-only", ok=False)
        self.assertFalse(self.manifest.exists())
        self.build()
        self.check_manifest(["Lite", "Full"])


if __name__ == "__main__":
    unittest.main()
