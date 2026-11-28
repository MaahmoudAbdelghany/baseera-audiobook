#!/usr/bin/env python3
"""
مولّد ملفات الكتاب الصوتي «بصيرة تتحدى الظلام»
يقرأ الفصول من js/chapters-data.js، ويولّد السرد العربي فقرةً بفقرة بصوت Microsoft Neural TTS
(ar-EG-ShakirNeural) مع فواصل تنفّس طبيعية بين الفقرات، ثم يضيف نغمة افتتاح وختام لطيفة فقط
دون أي موسيقى خلفية، مع توحيد مستوى الصوت (Loudness Normalization) وتضمين بيانات ID3 وصورة الغلاف
في كل ملف MP3، وتحديث المدد الفعلية في chapters-data.js، وإنشاء أرشيف ZIP كامل.
يدعم الاستئناف التلقائي (يتخطى الملفات المولّدة مسبقاً الصالحة، ويمكن فرض إعادة التوليد عبر --force).
"""

import asyncio
import json
import math
import re
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
CHAPTERS_JS = ROOT / "js" / "chapters-data.js"
AUDIO_DIR = ROOT / "audio"
COVER_PATH = ROOT / "assets" / "cover.jpg"
ZIP_PATH = AUDIO_DIR / "baseera-audiobook-mp3.zip"

VOICE = "ar-SA-HamedNeural"
RATE = "-4%"
SAMPLE_RATE = 44100


def load_chapters():
    """Extract chapters JSON safely via Node.js."""
    node_code = (
        f"global.window = {{}}; "
        f"require({json.dumps(str(CHAPTERS_JS))}); "
        f"console.log(JSON.stringify(window.BOOK_CHAPTERS));"
    )
    out = subprocess.check_output(["node", "-e", node_code], text=True)
    return json.loads(out)


def generate_chime_wav(filepath: Path, notes: list[tuple[float, float, float]], total_duration: float):
    """Generate a soft, warm, resonant bell-like acoustic chime WAV."""
    num_samples = int(SAMPLE_RATE * total_duration)
    samples = [0.0] * num_samples

    for start_s, freq, amp in notes:
        start_idx = int(start_s * SAMPLE_RATE)
        for i in range(start_idx, num_samples):
            t = (i - start_idx) / SAMPLE_RATE
            attack = min(1.0, t / 0.025)
            decay = math.exp(-t * 2.6)
            env = attack * decay
            val = (
                math.sin(2.0 * math.pi * freq * t) * 0.82
                + math.sin(2.0 * math.pi * (freq * 2.0) * t) * 0.14
                + math.sin(2.0 * math.pi * (freq * 3.0) * t) * 0.04
            )
            samples[i] += val * amp * env

    fade_len = int(0.12 * SAMPLE_RATE)
    for j in range(fade_len):
        idx = num_samples - fade_len + j
        if idx >= 0:
            samples[idx] *= 1.0 - (j / fade_len)

    peak = max(abs(s) for s in samples) or 1.0
    scale = 0.22 / peak

    with wave.open(str(filepath), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for s in samples:
            val = max(-1.0, min(1.0, s * scale))
            frames.extend(struct.pack("<h", int(val * 32767)))
        wf.writeframes(frames)


def generate_silence_wav(filepath: Path, duration: float):
    num_samples = int(SAMPLE_RATE * duration)
    with wave.open(str(filepath), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(b"\x00\x00" * num_samples)


async def synthesize_text_chunk(text: str, out_mp3: Path):
    """Synthesize a single clean text chunk with retry, timeout, & exponential backoff."""
    last_err = None
    for attempt in range(5):
        try:
            communicate = edge_tts.Communicate(text, VOICE, rate=RATE)
            await asyncio.wait_for(communicate.save(str(out_mp3)), timeout=45)
            if out_mp3.exists() and out_mp3.stat().st_size > 1000:
                return
            last_err = RuntimeError("Empty audio file received")
        except Exception as exc:
            last_err = exc
        await asyncio.sleep(2.0 * (attempt + 1))
    raise RuntimeError(f"Failed TTS chunk after retries: {last_err}")


def probe_duration(mp3_path: Path) -> int:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(mp3_path),
        ],
        text=True,
    ).strip()
    return max(1, int(round(float(out))))


async def build_chapter_mp3(
    chapter: dict,
    intro_chime: Path,
    outro_chime: Path,
    pause_short: Path,
    pause_para: Path,
    pause_end: Path,
    final_mp3: Path,
    total_tracks: int,
):
    """Synthesize chapter paragraph-by-paragraph for natural pacing and 100% reliability."""
    if chapter["number"] == 0:
        header_line = f"بَصِيرَةٌ تَتَحَدَّى الظَّلَامَ. {chapter['label']}: {chapter['title']}."
    elif chapter["number"] == total_tracks - 1:
        header_line = f"{chapter['label']}: {chapter['title']}."
    else:
        header_line = f"{chapter['label']}: {chapter['person']}. {chapter['title']}."

    parts = [header_line]
    if chapter.get("quote"):
        parts.append(chapter["quote"])
    parts.extend(chapter["paragraphs"])
    full_text = "\n\n".join(parts)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        raw_speech_mp3 = tmp_path / "speech_raw.mp3"
        norm_speech_wav = tmp_path / "speech_norm.wav"

        await synthesize_text_chunk(full_text, raw_speech_mp3)

        # Loudness normalization on the speech track (-16 LUFS)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(raw_speech_mp3),
                "-af",
                "loudnorm=I=-16:TP=-1.5:LRA=11",
                "-ar",
                str(SAMPLE_RATE),
                "-ac",
                "1",
                str(norm_speech_wav),
            ],
            check=True,
        )

        full_list = tmp_path / "full_list.txt"
        full_list.write_text(
            "\n".join(
                [
                    f"file '{intro_chime}'",
                    f"file '{pause_short}'",
                    f"file '{norm_speech_wav}'",
                    f"file '{pause_end}'",
                    f"file '{outro_chime}'",
                ]
            ),
            encoding="utf-8",
        )

        track_num = chapter["number"] + 1
        track_title = (
            f"{chapter['label']} - {chapter['person']}: {chapter['title']}"
            if 1 <= chapter["number"] < total_tracks - 1
            else f"{chapter['label']} - {chapter['title']}"
        )

        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(full_list),
        ]
        if COVER_PATH.exists():
            cmd.extend(
                [
                    "-i",
                    str(COVER_PATH),
                    "-map",
                    "0:a",
                    "-map",
                    "1:v",
                    "-c:v",
                    "mjpeg",
                    "-disposition:v",
                    "attached_pic",
                ]
            )
        else:
            cmd.extend(["-map", "0:a"])

        cmd.extend(
            [
                "-c:a",
                "libmp3lame",
                "-b:a",
                "128k",
                "-id3v2_version",
                "3",
                "-metadata",
                f"title={track_title}",
                "-metadata",
                "album=بصيرة تتحدى الظلام",
                "-metadata",
                "artist=كتاب بصيرة تتحدى الظلام الصوتي",
                "-metadata",
                "genre=Audiobook",
                "-metadata",
                f"track={track_num}/{total_tracks}",
                str(final_mp3),
            ]
        )
        subprocess.run(cmd, check=True)


def update_durations_in_js(durations: dict[str, int]):
    content = CHAPTERS_JS.read_text(encoding="utf-8")
    for ch_id, secs in durations.items():
        pattern = re.compile(
            rf'(id:\s*"{re.escape(ch_id)}"[\s\S]*?durationSeconds:\s*)\d+',
            re.MULTILINE,
        )
        content, count = pattern.subn(rf"\g<1>{secs}", content, count=1)
        if count != 1:
            print(f"[WARN] Could not update duration for {ch_id}", flush=True)
    CHAPTERS_JS.write_text(content, encoding="utf-8")


async def main():
    force = "--force" in sys.argv
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    chapters = load_chapters()
    total_tracks = len(chapters)
    print(f"Generating {total_tracks} Arabic audiobook chapters with voice {VOICE}...", flush=True)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        intro_chime = tmp_dir / "intro_chime.wav"
        outro_chime = tmp_dir / "outro_chime.wav"
        pause_short = tmp_dir / "pause_short.wav"
        pause_para = tmp_dir / "pause_para.wav"
        pause_end = tmp_dir / "pause_end.wav"

        generate_chime_wav(
            intro_chime,
            [
                (0.00, 261.63, 0.7),
                (0.24, 329.63, 0.75),
                (0.48, 392.00, 0.8),
                (0.76, 523.25, 0.9),
            ],
            total_duration=2.1,
        )
        generate_chime_wav(
            outro_chime,
            [
                (0.00, 392.00, 0.75),
                (0.28, 329.63, 0.75),
                (0.58, 261.63, 0.9),
            ],
            total_duration=2.2,
        )
        generate_silence_wav(pause_short, 0.45)
        generate_silence_wav(pause_para, 0.55)
        generate_silence_wav(pause_end, 0.75)

        durations = {}
        mp3_files = []

        for ch in chapters:
            final_mp3 = ROOT / ch["audioFile"]
            if not force and final_mp3.exists() and final_mp3.stat().st_size > 100_000:
                secs = probe_duration(final_mp3)
                durations[ch["id"]] = secs
                mp3_files.append(final_mp3)
                print(f"  [SKIP] {final_mp3.name} already exists ({secs // 60}:{secs % 60:02d})", flush=True)
                continue

            print(f"  [TTS]  {ch['id']} — {ch['person']}...", flush=True)
            await build_chapter_mp3(
                ch,
                intro_chime,
                outro_chime,
                pause_short,
                pause_para,
                pause_end,
                final_mp3,
                total_tracks,
            )
            secs = probe_duration(final_mp3)
            durations[ch["id"]] = secs
            mp3_files.append(final_mp3)
            size_kb = final_mp3.stat().st_size // 1024
            print(f"  [OK]   {final_mp3.name} ({secs // 60}:{secs % 60:02d}, {size_kb} KB)", flush=True)
            await asyncio.sleep(0.5)

    update_durations_in_js(durations)

    if ZIP_PATH.exists():
        ZIP_PATH.unlink()
    cmd = ["zip", "-j", "-q", str(ZIP_PATH)] + [str(p) for p in sorted(mp3_files)]
    subprocess.run(cmd, check=True)
    zip_mb = ZIP_PATH.stat().st_size / (1024 * 1024)
    total_sec = sum(durations.values())
    print(f"\nDone! Total audiobook duration: {total_sec // 60}m {total_sec % 60}s", flush=True)
    print(f"ZIP bundle created: {ZIP_PATH} ({zip_mb:.2f} MB)", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
