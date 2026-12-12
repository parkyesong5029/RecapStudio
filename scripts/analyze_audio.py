#!/usr/bin/env python3
"""
BGM Audio Analyzer for Recap Studio.
Extracts duration, BPM, beat timestamps, downbeats, energy curve, structural sections,
and optional lyrics (.lrc parsing or local faster-whisper GPU transcription).
Outputs work/audio_map.json and optionally syncs BGM into video-engine/public/bgm/.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac"}
ROOT_DIR = Path(__file__).resolve().parent.parent


def find_bgm(bgm_dir: Path) -> Path:
    if not bgm_dir.exists():
        raise FileNotFoundError(f"BGM directory does not exist: {bgm_dir}")
    candidates = sorted(
        p for p in bgm_dir.iterdir()
        if p.is_file() and p.suffix.lower() in AUDIO_EXTS
    )
    if not candidates:
        raise FileNotFoundError(
            f"No audio files found in {bgm_dir}. Supported: {', '.join(sorted(AUDIO_EXTS))}"
        )
    return candidates[0]


def find_ffmpeg_tool(name: str) -> list[str] | None:
    exe = shutil.which(name)
    if exe:
        return [exe]
    # Check npx remotion ffmpeg/ffprobe fallback
    npx = shutil.which("npx.cmd" if os.name == "nt" else "npx")
    if npx and (ROOT_DIR / "video-engine" / "node_modules").exists():
        return [npx, "remotion", name]
    return None


def parse_lrc(lrc_path: Path) -> list[dict[str, Any]]:
    lines: list[dict[str, Any]] = []
    pattern = re.compile(r"\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)")
    text_content = lrc_path.read_text(encoding="utf-8", errors="ignore")
    parsed: list[tuple[float, str]] = []
    for raw_line in text_content.splitlines():
        matches = list(pattern.finditer(raw_line))
        if not matches:
            continue
        lyric_text = raw_line[matches[-1].end():].strip()
        if not lyric_text:
            continue
        for m in matches:
            mins = int(m.group(1))
            secs = float(m.group(2))
            parsed.append((mins * 60.0 + secs, lyric_text))
    parsed.sort(key=lambda x: x[0])
    for idx, (start_t, text) in enumerate(parsed):
        end_t = parsed[idx + 1][0] if idx + 1 < len(parsed) else start_t + 4.0
        lines.append({
            "startSec": round(start_t, 2),
            "endSec": round(end_t, 2),
            "text": text,
        })
    return lines


def label_sections(
    boundaries: list[float],
    duration: float,
    energy_curve: list[dict[str, float]],
) -> list[dict[str, Any]]:
    """Assign meaningful musical section labels (intro/verse/pre-chorus/chorus/bridge/outro)."""
    if len(boundaries) < 2:
        boundaries = [0.0, duration]
    clean_bounds = [0.0]
    for b in boundaries:
        if 1.5 < b < duration - 1.5 and (b - clean_bounds[-1]) >= 2.0:
            clean_bounds.append(float(b))
    clean_bounds.append(float(duration))

    raw_sections: list[dict[str, Any]] = []
    for i in range(len(clean_bounds) - 1):
        s = clean_bounds[i]
        e = clean_bounds[i + 1]
        vals = [p["energy"] for p in energy_curve if s <= p["timeSec"] < e]
        avg_e = sum(vals) / len(vals) if vals else 0.5
        raw_sections.append({
            "startSec": round(s, 2),
            "endSec": round(e, 2),
            "avgEnergy": round(avg_e, 3),
        })

    if not raw_sections:
        return [{"label": "main", "startSec": 0.0, "endSec": round(duration, 2), "avgEnergy": 0.5}]

    energies = sorted(sec["avgEnergy"] for sec in raw_sections)
    high_thresh = energies[max(0, int(len(energies) * 0.6) - 1)]
    n = len(raw_sections)
    verse_num = 0
    chorus_num = 0

    for idx, sec in enumerate(raw_sections):
        if idx == 0 and n >= 3 and sec["avgEnergy"] <= high_thresh:
            sec["label"] = "intro"
        elif idx == n - 1 and n >= 3 and sec["avgEnergy"] <= high_thresh:
            sec["label"] = "outro"
        elif sec["avgEnergy"] >= high_thresh and sec["avgEnergy"] >= 0.55:
            chorus_num += 1
            sec["label"] = "chorus" if chorus_num == 1 else f"chorus_{chorus_num}"
        elif idx == n - 2 and n >= 5 and chorus_num >= 1 and sec["avgEnergy"] < high_thresh:
            sec["label"] = "bridge"
        else:
            verse_num += 1
            sec["label"] = "verse" if verse_num == 1 else f"verse_{verse_num}"

    return raw_sections


def analyze_with_librosa(bgm_path: Path) -> dict[str, Any]:
    import librosa
    import numpy as np

    y, sr = librosa.load(str(bgm_path), sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    if hasattr(tempo, "__len__"):
        tempo = float(tempo[0]) if len(tempo) > 0 else 100.0
    else:
        tempo = float(tempo) if tempo > 0 else 100.0
    beats_sec = [round(float(t), 3) for t in librosa.frames_to_time(beat_frames, sr=sr)]
    downbeats_sec = beats_sec[::4]

    # 0.5s RMS energy bins
    hop = int(sr * 0.5)
    frame_len = int(sr * 0.5)
    rms_vals: list[float] = []
    for start_idx in range(0, max(1, len(y)), hop):
        chunk = y[start_idx:start_idx + frame_len]
        if len(chunk) == 0:
            continue
        rms_vals.append(float(np.sqrt(np.mean(chunk ** 2))))
    max_rms = max(rms_vals) if rms_vals and max(rms_vals) > 0 else 1.0
    energy_curve = [
        {"timeSec": round(i * 0.5, 2), "energy": round(val / max_rms, 3)}
        for i, val in enumerate(rms_vals)
    ]

    # Structural segmentation
    if duration >= 20.0:
        chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
        k = max(3, min(8, int(round(duration / 25.0))))
        bound_frames = librosa.segment.agglomerative(chroma, k)
        bound_times = [float(t) for t in librosa.frames_to_time(bound_frames, sr=sr)]
    else:
        bound_times = [0.0, round(duration * 0.2, 2), round(duration * 0.65, 2), duration]

    sections = label_sections(bound_times, duration, energy_curve)
    return {
        "engine": "librosa",
        "durationSec": round(duration, 3),
        "bpm": round(tempo, 1),
        "beatsSec": beats_sec,
        "downbeatsSec": downbeats_sec,
        "energyCurve": energy_curve,
        "sections": sections,
    }


def _read_wav_mono(wav_path: Path) -> tuple[list[float], int]:
    import array

    with wave.open(str(wav_path), "rb") as wf:
        n_channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)

    if sampwidth != 2:
        raise ValueError(f"Fallback WAV analyzer supports 16-bit PCM WAV; got sampwidth={sampwidth}")

    samples = array.array("h")
    samples.frombytes(raw)
    mono: list[float] = []
    if n_channels == 1:
        mono = [s / 32768.0 for s in samples]
    else:
        for i in range(0, len(samples), n_channels):
            chunk = samples[i:i + n_channels]
            mono.append(sum(chunk) / (len(chunk) * 32768.0))
    return mono, framerate


def analyze_fallback(bgm_path: Path) -> dict[str, Any]:
    """Pure-Python + optional ffmpeg fallback when librosa is not installed."""
    tmp_wav: Path | None = None
    wav_path = bgm_path
    try:
        if bgm_path.suffix.lower() != ".wav":
            ffmpeg_cmd = find_ffmpeg_tool("ffmpeg")
            if not ffmpeg_cmd:
                raise RuntimeError(
                    "librosa is not installed and ffmpeg was not found to decode non-WAV audio. "
                    "Install requirements.txt or provide a .wav file."
                )
            fd, tmp_name = tempfile.mkstemp(suffix=".wav")
            os.close(fd)
            tmp_wav = Path(tmp_name)
            subprocess.run(
                ffmpeg_cmd + ["-y", "-i", str(bgm_path), "-ac", "1", "-ar", "22050", str(tmp_wav)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                cwd=str(ROOT_DIR / "video-engine") if ffmpeg_cmd[0].endswith(("npx", "npx.cmd")) else None,
            )
            wav_path = tmp_wav

        mono, sr = _read_wav_mono(wav_path)
    finally:
        if tmp_wav and tmp_wav.exists():
            tmp_wav.unlink(missing_ok=True)

    duration = len(mono) / float(sr) if sr > 0 else 0.0

    # 0.5s energy curve
    bin_size = max(1, int(sr * 0.5))
    rms_vals: list[float] = []
    for i in range(0, len(mono), bin_size):
        seg = mono[i:i + bin_size]
        if seg:
            rms_vals.append(math.sqrt(sum(x * x for x in seg) / len(seg)))
    max_rms = max(rms_vals) if rms_vals and max(rms_vals) > 0 else 1.0
    energy_curve = [
        {"timeSec": round(idx * 0.5, 2), "energy": round(v / max_rms, 3)}
        for idx, v in enumerate(rms_vals)
    ]

    # Simple onset-based beat grid estimation (50ms energy windows)
    win = max(1, int(sr * 0.05))
    short_rms = [
        math.sqrt(sum(x * x for x in mono[i:i + win]) / max(1, len(mono[i:i + win])))
        for i in range(0, len(mono), win)
    ]
    onsets: list[float] = []
    for idx in range(1, len(short_rms) - 1):
        diff = short_rms[idx] - short_rms[idx - 1]
        if diff > 0.05 and short_rms[idx] >= short_rms[idx + 1]:
            t = idx * 0.05
            if not onsets or (t - onsets[-1]) >= 0.35:
                onsets.append(t)

    # Estimate dominant IOI (inter-onset interval) -> BPM in 70..150 range
    bpm = 100.0
    if len(onsets) >= 4:
        intervals = [onsets[i + 1] - onsets[i] for i in range(len(onsets) - 1)]
        valid = [iv for iv in intervals if 0.35 <= iv <= 0.95]
        if valid:
            valid.sort()
            median_iv = valid[len(valid) // 2]
            bpm = round(60.0 / median_iv, 1)
    beat_period = 60.0 / max(40.0, bpm)
    first_beat = onsets[0] if onsets and onsets[0] < 1.5 else 0.0
    beats_sec: list[float] = []
    t = first_beat
    while t < duration - 0.1:
        beats_sec.append(round(t, 3))
        t += beat_period
    downbeats_sec = beats_sec[::4]

    if duration >= 20.0:
        step = duration / 4.0
        bounds = [0.0, step, step * 2.2, step * 3.3, duration]
    else:
        bounds = [0.0, round(duration * 0.2, 2), round(duration * 0.68, 2), duration]

    sections = label_sections(bounds, duration, energy_curve)
    return {
        "engine": "fallback-wave",
        "durationSec": round(duration, 3),
        "bpm": round(bpm, 1),
        "beatsSec": beats_sec,
        "downbeatsSec": downbeats_sec,
        "energyCurve": energy_curve,
        "sections": sections,
    }


def transcribe_lyrics(bgm_path: Path, model_name: str) -> list[dict[str, Any]]:
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("[WARN] faster-whisper not installed; skipping automatic transcription.")
        return []

    device = "cpu"
    compute_type = "int8"
    try:
        import onnxruntime as ort
        if "CUDAExecutionProvider" in ort.get_available_providers():
            device = "cuda"
            compute_type = "float16"
    except Exception:
        pass

    print(f"[INFO] Running faster-whisper ({model_name}) on {device}...")
    model = WhisperModel(model_name, device=device, compute_type=compute_type)
    segments, _ = model.transcribe(str(bgm_path), vad_filter=True)
    lyrics: list[dict[str, Any]] = []
    for seg in segments:
        txt = seg.text.strip()
        if txt:
            lyrics.append({
                "startSec": round(float(seg.start), 2),
                "endSec": round(float(seg.end), 2),
                "text": txt,
            })
    return lyrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyze BGM audio for Recap Studio.")
    parser.add_argument("--bgm", type=Path, default=None, help="Path to BGM file (auto-detects input/bgm/* if omitted)")
    parser.add_argument("--out", type=Path, default=ROOT_DIR / "work" / "audio_map.json", help="Output JSON path")
    parser.add_argument("--transcribe", action="store_true", help="Transcribe vocals using local faster-whisper")
    parser.add_argument("--whisper-model", default="medium", help="faster-whisper model size")
    parser.add_argument("--sync-public", action="store_true", help="Copy BGM to video-engine/public/bgm/")
    parser.add_argument("--python-fallback", action="store_true", help="Force Python analyzer instead of Rust recap-core")
    args = parser.parse_args()

    rust_bin = ROOT_DIR / "bin" / ("recap-core.exe" if os.name == "nt" else "recap-core")
    if not args.python_fallback and rust_bin.is_file():
        cmd = [str(rust_bin), "analyze-audio", "--out", str(args.out), "--whisper-model", args.whisper_model]
        if args.bgm is not None:
            cmd.extend(["--bgm", str(args.bgm)])
        if args.sync_public:
            cmd.append("--sync-public")
        if args.transcribe:
            cmd.append("--transcribe")
        raise SystemExit(subprocess.run(cmd, cwd=str(ROOT_DIR)).returncode)

    bgm_path = args.bgm if args.bgm else find_bgm(ROOT_DIR / "input" / "bgm")
    bgm_path = bgm_path.resolve()
    if not bgm_path.exists():
        raise FileNotFoundError(f"BGM file not found: {bgm_path}")

    print(f"[INFO] Analyzing BGM: {bgm_path.name}")
    try:
        import librosa  # noqa: F401
        analysis = analyze_with_librosa(bgm_path)
    except ImportError:
        print("[INFO] librosa not installed; using built-in WAV/onset fallback analyzer.")
        analysis = analyze_fallback(bgm_path)

    # Check matching .lrc or any single .lrc in input/bgm
    lyrics: list[dict[str, Any]] = []
    lrc_candidate = bgm_path.with_suffix(".lrc")
    if not lrc_candidate.exists():
        lrc_files = sorted(bgm_path.parent.glob("*.lrc"))
        if lrc_files:
            lrc_candidate = lrc_files[0]
    if lrc_candidate.exists():
        print(f"[INFO] Parsing LRC lyrics: {lrc_candidate.name}")
        lyrics = parse_lrc(lrc_candidate)
    elif args.transcribe:
        lyrics = transcribe_lyrics(bgm_path, args.whisper_model)

    public_src = f"bgm/{bgm_path.name}"
    if args.sync_public:
        public_bgm_dir = ROOT_DIR / "video-engine" / "public" / "bgm"
        public_bgm_dir.mkdir(parents=True, exist_ok=True)
        # Clean previous bgm files except .gitkeep
        for old in public_bgm_dir.iterdir():
            if old.is_file() and old.name != ".gitkeep":
                old.unlink()
        safe_name = f"bgm{bgm_path.suffix.lower()}"
        dest = public_bgm_dir / safe_name
        shutil.copy2(bgm_path, dest)
        public_src = f"bgm/{safe_name}"
        print(f"[INFO] Synced BGM -> video-engine/public/{public_src}")

    payload = {
        "sourceFile": str(bgm_path),
        "fileName": bgm_path.name,
        "publicSrc": public_src,
        **analysis,
        "lyrics": lyrics,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"[OK] Saved {args.out} | duration={payload['durationSec']}s, "
        f"bpm={payload['bpm']}, beats={len(payload['beatsSec'])}, "
        f"sections={len(payload['sections'])}"
    )


if __name__ == "__main__":
    main()
