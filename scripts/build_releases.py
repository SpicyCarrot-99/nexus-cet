#!/usr/bin/env python3
"""Package NEXUS-CET v5.2.0 Windows Lite and Full release archives into release_dist/."""

import argparse
import hashlib
import os
import sys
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


def write_sha256sums(zip_paths: list[Path]) -> Path:
    out_path = RELEASE_DIR / SHA256_NAME
    lines = []
    for zp in zip_paths:
        if zp.is_file():
            digest = sha256_file(zp)
            lines.append(f"{digest}  {zp.name}")
            print(f"[sha256] {digest}  {zp.name}")
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"[release] Wrote {out_path}")
    return out_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Build NEXUS-CET Windows release zips.")
    parser.add_argument("--lite-only", action="store_true", help="Build only the Lite zip")
    parser.add_argument("--full-only", action="store_true", help="Build only the Full zip")
    args = parser.parse_args()

    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    built: list[Path] = []

    if not args.full_only:
        lite_path = RELEASE_DIR / LITE_ZIP_NAME
        build_zip(lite_path, LITE_ITEMS)
        built.append(lite_path)

    if not args.lite_only:
        full_path = RELEASE_DIR / FULL_ZIP_NAME
        build_zip(full_path, LITE_ITEMS + FULL_EXTRA_ITEMS)
        built.append(full_path)

    write_sha256sums(built)
    return 0


if __name__ == "__main__":
    sys.exit(main())
