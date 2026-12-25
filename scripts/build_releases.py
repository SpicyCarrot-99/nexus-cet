#!/usr/bin/env python3
"""Package NEXUS-CET v5.2.0 Windows Lite and Full release archives into release_dist/."""

import argparse
from contextlib import contextmanager
import hashlib
import os
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
RELEASE_DIR = ROOT_DIR / "release_dist"

LITE_ZIP_NAME = "NEXUS-CET-v5.2.0-Windows-Lite.zip"
FULL_ZIP_NAME = "NEXUS-CET-v5.2.0-Windows-Full.zip"
SHA256_NAME = "SHA256SUMS.txt"

LITE_ITEMS = [
    "NEXUS-CET.exe",
    "04_本地离线刷题器",
    "README.md",
    "00_刷题总览与打卡计划.md",
]

USAGE_TEXT = """\
======================================================================
  NEXUS CET 四六级全能精研台 v5.2.0 — Windows 离线版使用说明
======================================================================

【零依赖一键启动】
1. 解压本压缩包到任意文件夹（不要直接在压缩包内双击运行）。
2. 双击运行 NEXUS-CET.exe：
   - 无需安装 Python、Node.js 或任何运行库。
   - 程序会在后台启动本地 HTTP 服务（默认端口 8765，支持听力 MP3 进度条拖拽），
     并在 Windows 右下角系统托盘显示图标，同时自动打开默认浏览器进入刷题台。
3. 右键点击右下角托盘图标可进行以下操作：
   - 打开 NEXUS CET 刷题台
   - 复制本地网址
   - 创建桌面快捷方式（在桌面生成“NEXUS CET 四六级刷题台.lnk”）
   - 退出后台服务

【版本说明】
- Lite 版：包含桌面启动器与本地离线刷题器全部题库与交互功能，体积小巧。
- Full 版：在 Lite 版基础上额外内置 01_整套真题PDF、02_题型专项训练、
  03_听力音频MP3 与 03_六级听力音频MP3，支持完全断网刷听力与查看原卷 PDF。

【注意事项】
- 刷题进度、错题本与生词本保存在浏览器本地存储（localStorage）中，
  建议定期使用右上角或设置中的“导出备份”功能保存学习记录。
- 更多功能说明与快捷键请参阅同目录下的 README.md。
"""

FULL_EXTRA_ITEMS = [
    "01_整套真题PDF",
    "02_题型专项训练",
    "03_听力音频MP3",
    "03_六级听力音频MP3",
]

EXCLUDED_DIR_NAMES = {"__pycache__", ".git"}
EXCLUDED_FILE_NAMES = {"recovered_progress.json", ".DS_Store", "Thumbs.db"}
EXCLUDED_SUFFIXES = {".pyc", ".pyo"}


def should_exclude(path: Path) -> bool:
    if path.name in EXCLUDED_FILE_NAMES:
        return True
    if path.suffix.lower() in EXCLUDED_SUFFIXES:
        return True
    for part in path.parts:
        if part in EXCLUDED_DIR_NAMES:
            return True
    return False


def iter_files_for_items(items: list[str]) -> list[Path]:
    files: list[Path] = []
    missing: list[str] = []

    for rel in items:
        target = ROOT_DIR / rel
        if not target.exists():
            missing.append(rel)
            continue
        if target.is_file():
            if not should_exclude(target.relative_to(ROOT_DIR)):
                files.append(target)
        elif target.is_dir():
            for root, dirs, filenames in os.walk(target):
                dirs[:] = sorted(d for d in dirs if d not in EXCLUDED_DIR_NAMES)
                for fname in sorted(filenames):
                    fpath = Path(root) / fname
                    if not should_exclude(fpath.relative_to(ROOT_DIR)):
                        files.append(fpath)

    if missing:
        raise FileNotFoundError(
            "Missing required release inputs: " + ", ".join(missing)
        )
    return files


def build_zip(zip_path: Path, items: list[str]) -> int:
    files = iter_files_for_items(items)
    tmp_path = zip_path.with_suffix(".zip.tmp")
    if tmp_path.exists():
        tmp_path.unlink()

    print(f"[release] Building {zip_path.name} ({len(files) + 1} files)...")
    with zipfile.ZipFile(
        tmp_path,
        mode="w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=6,
    ) as zf:
        for fpath in files:
            arcname = fpath.relative_to(ROOT_DIR).as_posix()
            if arcname == "04_本地离线刷题器/index.html":
                source = fpath.read_bytes()
                marker = b'data-audio-edition="web"'
                if source.count(marker) != 1:
                    raise ValueError("Missing or ambiguous audio edition marker")
                edition = b"full" if "03_听力音频MP3" in items else b"lite"
                zf.writestr(arcname, source.replace(marker, b'data-audio-edition="' + edition + b'"'))
            else:
                zf.write(fpath, arcname=arcname)
        zf.writestr("使用说明.txt", USAGE_TEXT.encode("utf-8"))

    if zip_path.exists():
        zip_path.unlink()
    tmp_path.rename(zip_path)
    size = zip_path.stat().st_size
    print(f"[release] Created {zip_path.name}: {size / (1024 * 1024):.2f} MB ({size:,} bytes)")
    return len(files) + 1


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def verified_sibling(name: str) -> dict[str, str]:
    """Retain an unbuilt ZIP only if our existing manifest still matches its bytes."""
    path = RELEASE_DIR / name
    if not path.exists():
        return {}
    digest = sha256_file(path)
    manifest = RELEASE_DIR / SHA256_NAME
    lines = manifest.read_text(encoding="utf-8").splitlines() if manifest.is_file() else []
    matches = [line for line in lines if line.endswith(f"  {name}")]
    if matches != [f"{digest}  {name}"]:
        raise ValueError(
            f"{name} exists but is not verified by {SHA256_NAME}; "
            "rerun without --lite-only or --full-only to rebuild both archives"
        )
    return {name: digest}


@contextmanager
def single_writer():
    # mkdir is exclusive on both Windows and Linux. A killed process leaves a
    # stale lock deliberately: never guess that another publisher has exited.
    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    lock = RELEASE_DIR / ".build.lock"
    try:
        lock.mkdir()
    except FileExistsError as error:
        raise ValueError(
            f"Another build may be active ({lock}). Retry when it finishes; "
            "after a crash, verify no builder is running before removing the empty lock directory."
        ) from error
    try:
        yield
    finally:
        lock.rmdir()


def main() -> int:
    parser = argparse.ArgumentParser(description="Build NEXUS-CET Windows release zips.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--lite-only", action="store_true", help="Build only the Lite zip")
    mode.add_argument("--full-only", action="store_true", help="Build only the Full zip")
    args = parser.parse_args()

    variants = {LITE_ZIP_NAME: LITE_ITEMS, FULL_ZIP_NAME: LITE_ITEMS + FULL_EXTRA_ITEMS}
    selected = [LITE_ZIP_NAME] if args.lite_only else [FULL_ZIP_NAME] if args.full_only else list(variants)
    try:
        with single_writer():
            digests = {}
            for name in variants:
                if name not in selected:
                    digests.update(verified_sibling(name))
            # Prepare all archives and hashes before touching a previous good build.
            # Stage on the same filesystem so each final replace is atomic.
            with tempfile.TemporaryDirectory(dir=RELEASE_DIR) as tmp:
                stage = Path(tmp)
                for name in selected:
                    path = stage / name
                    build_zip(path, variants[name])
                    digests[name] = sha256_file(path)
                lines = [f"{digests[n]}  {n}" for n in variants if n in digests]
                manifest = stage / SHA256_NAME
                manifest.write_text("\n".join(lines) + "\n", encoding="utf-8")
                # This directory is not an atomic snapshot. Withdraw the previous
                # completion marker before replacing anything it authenticates.
                # If interrupted, no valid release is advertised; rebuild both.
                (RELEASE_DIR / SHA256_NAME).unlink(missing_ok=True)
                for name in selected:
                    (stage / name).replace(RELEASE_DIR / name)
                manifest.replace(RELEASE_DIR / SHA256_NAME)
                for line in lines:
                    print(f"[sha256] {line}")
                print(f"[release] Wrote {RELEASE_DIR / SHA256_NAME}")
    except (OSError, ValueError) as error:
        print(f"[release] {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
