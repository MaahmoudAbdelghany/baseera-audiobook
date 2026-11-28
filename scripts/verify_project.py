#!/usr/bin/env python3
"""
فحص آلي شامل لسلامة ملفات مشروع «بصيرة تتحدى الظلام» ومعايير إمكانية الوصول الأساسية.
"""

import json
import re
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ERRORS = []


def check(cond, msg):
    if not cond:
        ERRORS.append(msg)
        print(f"[FAIL] {msg}")
    else:
        print(f"[PASS] {msg}")


def main():
    # 1. Verify manifest.json
    manifest_path = ROOT / "manifest.json"
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        check(manifest.get("dir") == "rtl" and manifest.get("lang") == "ar", "manifest.json configured for Arabic RTL")
    except Exception as e:
        check(False, f"manifest.json invalid: {e}")

    # 2. Verify chapters-data.js & audio files
    node_code = (
        f"global.window = {{}}; "
        f"require({json.dumps(str(ROOT / 'js' / 'chapters-data.js'))}); "
        f"console.log(JSON.stringify(window.BOOK_CHAPTERS));"
    )
    chapters = json.loads(subprocess.check_output(["node", "-e", node_code], text=True))
    check(len(chapters) == 11, f"Expected 11 chapters, found {len(chapters)}")

    total_sec = 0
    for ch in chapters:
        mp3 = ROOT / ch["audioFile"]
        if not mp3.exists():
            check(False, f"Missing MP3: {ch['audioFile']}")
            continue
        dur = float(
            subprocess.check_output(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(mp3)],
                text=True,
            ).strip()
        )
        total_sec += dur
        check(dur > 45 and mp3.stat().st_size > 100_000, f"Valid MP3 {mp3.name}: {int(dur)//60}:{int(dur)%60:02d} ({mp3.stat().st_size//1024} KB)")

    print(f"[INFO] Total audiobook duration: {int(total_sec)//60}m {int(total_sec)%60}s")

    # 3. Verify ZIP archive
    zip_path = ROOT / "audio" / "baseera-audiobook-mp3.zip"
    if zip_path.exists():
        with zipfile.ZipFile(zip_path) as zf:
            names = [n for n in zf.namelist() if n.endswith(".mp3")]
            check(len(names) == 11, f"ZIP bundle contains {len(names)}/11 MP3 files ({zip_path.stat().st_size / (1024*1024):.2f} MB)")
    else:
        check(False, "Missing audio/baseera-audiobook-mp3.zip")

    # 4. Verify index.html accessibility landmarks & structure
    index_html = (ROOT / "index.html").read_text(encoding="utf-8")
    check('lang="ar" dir="rtl"' in index_html, "index.html sets lang=ar and dir=rtl")
    h1_count = len(re.findall(r"<h1\b", index_html))
    check(h1_count == 1, f"index.html has single <h1> (found {h1_count})")
    check('aria-live="polite"' in index_html and 'aria-live="assertive"' in index_html, "ARIA live regions present")
    check('class="skip-link"' in index_html, "Skip links present")

    # 5. Verify companion deliverables
    for rel in [
        "assets/cover.jpg",
        "book-text/baseera-book.html",
        "book-text/baseera-book.md",
        "docs/academic-documentation.html",
        "docs/academic-documentation.md",
        "README.md",
    ]:
        p = ROOT / rel
        check(p.exists() and p.stat().st_size > 500, f"Deliverable present: {rel}")

    if ERRORS:
        print(f"\nVerification FAILED with {len(ERRORS)} error(s).")
        raise SystemExit(1)
    print("\nALL VERIFICATION CHECKS PASSED!")


if __name__ == "__main__":
    main()
