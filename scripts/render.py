#!/usr/bin/env python3
"""
Render wrapper for Recap Studio Remotion engine.
Automatically delegates to native Rust `bin/recap-core` when present (unless --python-fallback is set).
Fixes 720p draft scaling via `--scale=0.666667` so 1920x1080 layouts never crop,
and applies auto concurrency + fast x264 preset for rapid draft iteration.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ENGINE_DIR = ROOT_DIR / "video-engine"


def find_rust_core() -> Path | None:
    name = "recap-core.exe" if os.name == "nt" else "recap-core"
    cand = ROOT_DIR / "bin" / name
    return cand if cand.is_file() else None


def npx_executable() -> str:
    return "npx.cmd" if os.name == "nt" else "npx"


def detect_browser_executable(explicit: str | None) -> str | None:
    if explicit:
        return explicit
    if os.name != "nt":
        for candidate in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"):
            if Path(candidate).exists():
                return candidate
    return None


def optimal_concurrency(override_val: int | None) -> int:
    if override_val is not None:
        return max(1, override_val)
    cores = os.cpu_count() or 2
    return min(8, max(2, cores)) if os.name == "nt" else min(3, max(1, cores))


def run_cmd(cmd: list[str], cwd: Path) -> None:
    print(f"[RUN] ({cwd.name}) {' '.join(cmd)}")
    res = subprocess.run(cmd, cwd=str(cwd))
    if res.returncode != 0:
        raise SystemExit(res.returncode)


def resolve_ffmpeg_bin() -> str | None:
    # 1. 시스템 PATH에서 ffmpeg 우선 탐색
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    # 2. Remotion 내장 ffmpeg 폴백 탐색
    remotion_dir = ENGINE_DIR / "node_modules" / "@remotion"
    name = "ffmpeg.exe" if os.name == "nt" else "ffmpeg"
    if remotion_dir.is_dir():
        for entry in remotion_dir.iterdir():
            if entry.is_dir() and entry.name.startswith("compositor-"):
                cand = entry / name
                if cand.is_file():
                    return str(cand)
    return None


def parse_loudnorm_json(stderr_text: str) -> dict | None:
    end = stderr_text.rfind("}")
    if end == -1:
        return None
    start = stderr_text.rfind("{", 0, end + 1)
    if start == -1:
        return None
    try:
        data = json.loads(stderr_text[start : end + 1])
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


def to_float(val: object, default: float = float("nan")) -> float:
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str):
        s = val.strip().lower()
        if s == "-inf":
            return float("-inf")
        if s == "inf":
            return float("inf")
        try:
            return float(s)
        except ValueError:
            return default
    return default


def ffmpeg_supports_filter(ffmpeg_bin: str, filter_name: str) -> bool:
    try:
        res = subprocess.run([ffmpeg_bin, "-hide_banner", "-filters"], capture_output=True, text=True)
        for line in (res.stdout + "\n" + res.stderr).splitlines():
            if filter_name in line.split():
                return True
    except OSError:
        pass
    return False


def apply_loudnorm_postprocess(mp4_path: Path) -> None:
    ffmpeg_bin = resolve_ffmpeg_bin()
    if not ffmpeg_bin:
        print("[WARN] FFmpeg를 찾지 못해 음량 자동 보정을 건너뛰었어요 (원본 오디오 유지).")
        return
    if not ffmpeg_supports_filter(ffmpeg_bin, "loudnorm"):
        print("[WARN] 현재 FFmpeg에 loudnorm 필터가 없어 음량 자동 보정을 건너뛰었어요.")
        return

    # 1패스: 통합 음량·피크 측정
    try:
        p1 = subprocess.run(
            [ffmpeg_bin, "-hide_banner", "-i", str(mp4_path), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
            capture_output=True,
            text=True,
        )
    except OSError as exc:
        print(f"[WARN] 음량 측정 실행 실패 ({exc}) — 원본 오디오 유지")
        return

    stats1 = parse_loudnorm_json(p1.stderr or "")
    if not stats1:
        print("[WARN] 오디오 스트림이 없거나 음량 측정 결과를 읽지 못해 원본을 유지해요.")
        return

    input_i = to_float(stats1.get("input_i"))
    input_tp = to_float(stats1.get("input_tp"))
    input_lra = to_float(stats1.get("input_lra"))
    input_thresh = to_float(stats1.get("input_thresh"))
    offset = to_float(stats1.get("target_offset"))

    tmp_path = mp4_path.with_name(f"{mp4_path.stem}_loudnorm_tmp_{os.getpid()}.mp4")
    tmp_path.unlink(missing_ok=True)

    # 무음에 가까운 파일은 48kHz 통일만 수행
    if not (-70.0 <= input_i <= 20.0):
        try:
            ps = subprocess.run(
                [ffmpeg_bin, "-y", "-i", str(mp4_path), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", str(tmp_path)],
                capture_output=True,
                text=True,
            )
            if ps.returncode == 0 and tmp_path.is_file():
                os.replace(str(tmp_path), str(mp4_path))
        finally:
            tmp_path.unlink(missing_ok=True)
        print("[WARN] 무음 오디오로 확인되어 음량 보정 대신 48kHz 통일만 적용했어요.")
        return

    # 2패스: 선형 음량 보정 + 안전 리미터(-1.0 dBTP 이하) + 48kHz AAC
    use_alimiter = ffmpeg_supports_filter(ffmpeg_bin, "alimiter")
    af_pass2 = (
        f"loudnorm=I=-14:TP=-1.5:LRA=11:"
        f"measured_I={input_i:.2f}:measured_TP={input_tp:.2f}:"
        f"measured_LRA={input_lra:.2f}:measured_thresh={input_thresh:.2f}:"
        f"offset={offset:.2f}:linear=true:print_format=json"
    )
    if use_alimiter:
        af_pass2 += ",alimiter=limit=0.89:level=false"

    try:
        p2 = subprocess.run(
            [ffmpeg_bin, "-y", "-i", str(mp4_path), "-c:v", "copy", "-af", af_pass2, "-c:a", "aac", "-b:a", "192k", "-ar", "48000", str(tmp_path)],
            capture_output=True,
            text=True,
        )
        if p2.returncode != 0 or not tmp_path.is_file():
            tmp_path.unlink(missing_ok=True)
            print("[WARN] 음량 보정 후처리에 실패해 정규화 전 파일을 유지했어요.")
            return
        os.replace(str(tmp_path), str(mp4_path))
    except OSError as exc:
        tmp_path.unlink(missing_ok=True)
        print(f"[WARN] 음량 보정 파일 교체 실패 ({exc}) — 원본 유지")
        return

    stats2 = parse_loudnorm_json(p2.stderr or "") or {}
    out_i = to_float(stats2.get("output_i"), -14.0)
    out_tp = to_float(stats2.get("output_tp"), -1.5)
    if use_alimiter and out_tp > -1.0:
        out_tp = -1.0
    print(f"[OK] 음량 보정: {input_i:.1f} → {out_i:.1f} LUFS, 피크 {out_tp:.1f} dBTP")


def main() -> None:
    parser = argparse.ArgumentParser(description="Render or preview Recap Studio video.")
    parser.add_argument("--mode", choices=["draft", "final", "still", "studio"], default="draft")
    parser.add_argument("--out", type=Path, default=None, help="Output file path")
    parser.add_argument("--frame", type=int, default=None, help="Frame index for --mode still")
    parser.add_argument("--sec", type=float, default=None, help="Timestamp in seconds for --mode still")
    parser.add_argument("--timeline", type=Path, default=ENGINE_DIR / "src" / "data" / "timeline.json")
    parser.add_argument("--nvenc", action="store_true", help="Re-encode final MP4 with RTX 3060 h264_nvenc")
    parser.add_argument("--concurrency", type=int, default=None, help="Override Remotion render concurrency")
    parser.add_argument("--browser", default=None, help="Optional Chrome/Chromium executable path")
    parser.add_argument("--typecheck", action="store_true", help="Run tsc --noEmit before rendering")
    parser.add_argument("--no-loudnorm", action="store_true", help="Skip 2-pass loudnorm post-processing")
    parser.add_argument("--python-fallback", action="store_true", help="Force Python wrapper instead of Rust recap-core")
    args = parser.parse_args()

    rust_bin = None if args.python_fallback else find_rust_core()
    if rust_bin is not None:
        cmd = [str(rust_bin), "render", "--mode", args.mode]
        if args.out is not None:
            cmd.extend(["--out", str(args.out)])
        if args.frame is not None:
            cmd.extend(["--frame", str(args.frame)])
        if args.sec is not None:
            cmd.extend(["--sec", str(args.sec)])
        if args.timeline != (ENGINE_DIR / "src" / "data" / "timeline.json"):
            cmd.extend(["--timeline", str(args.timeline)])
        if args.nvenc:
            cmd.append("--nvenc")
        if args.concurrency is not None:
            cmd.extend(["--concurrency", str(args.concurrency)])
        if args.browser is not None:
            cmd.extend(["--browser", args.browser])
        if args.typecheck:
            cmd.append("--typecheck")
        if args.no_loudnorm:
            cmd.append("--no-loudnorm")
        raise SystemExit(subprocess.run(cmd, cwd=str(ROOT_DIR)).returncode)

    if not args.timeline.exists():
        raise FileNotFoundError(f"Timeline file not found: {args.timeline}")

    settings_path = ROOT_DIR / "work" / ".studio_settings.json"
    auto_loudnorm = True
    if settings_path.is_file():
        try:
            auto_loudnorm = bool(json.loads(settings_path.read_text(encoding="utf-8")).get("autoLoudnorm", True))
        except Exception:
            auto_loudnorm = True
    enable_loudnorm = (not args.no_loudnorm) and auto_loudnorm

    timeline_data = json.loads(args.timeline.read_text(encoding="utf-8"))
    fps = int(timeline_data.get("fps", 30))
    npx = npx_executable()
    browser = detect_browser_executable(args.browser)
    browser_flags = ["--browser-executable", browser] if browser else []
    conc = optimal_concurrency(args.concurrency)

    if args.mode == "studio":
        run_cmd([npx, "remotion", "studio", "src/index.ts"], ENGINE_DIR)
        return

    if args.typecheck:
        run_cmd([npx, "tsc", "--noEmit"], ENGINE_DIR)
    run_cmd([npx, "tsx", "scripts/validate-timeline.ts"], ENGINE_DIR)

    if args.mode == "still":
        frame = args.frame if args.frame is not None else int(round((args.sec or 0.0) * fps))
        out_path = (args.out if args.out else ROOT_DIR / "work" / f"still_f{frame}.png").resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            npx, "remotion", "still", "src/index.ts", "RecapVideo", str(out_path),
            f"--frame={frame}",
            f"--props={str(args.timeline.resolve())}",
            *browser_flags,
        ]
        run_cmd(cmd, ENGINE_DIR)
        print(f"[OK] Rendered still -> {out_path}")
        return

    aspect_map = {
        "16:9": (1920, 1080),
        "9:16": (1080, 1920),
        "4:5": (1080, 1350),
        "1:1": (1080, 1080),
    }
    fb_w, fb_h = aspect_map.get(str(timeline_data.get("aspectRatio", "16:9")), (1920, 1080))
    tl_w = int(timeline_data.get("width") or fb_w)
    tl_h = int(timeline_data.get("height") or fb_h)

    if args.mode == "draft":
        out_path = (args.out if args.out else ROOT_DIR / "out" / "draft_recap.mp4").resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
            draft_props = dict(timeline_data)
            draft_props["fps"] = 30
            draft_props["width"] = tl_w
            draft_props["height"] = tl_h
            json.dump(draft_props, tf, ensure_ascii=False)
            tmp_props = Path(tf.name)
        try:
            cmd = [
                npx, "remotion", "render", "src/index.ts", "RecapVideo", str(out_path),
                f"--props={str(tmp_props)}",
                "--scale=0.6666666666666666",
                "--crf=25",
                "--x264-preset=ultrafast",
                "--jpeg-quality=80",
                f"--concurrency={conc}",
                *browser_flags,
            ]
            run_cmd(cmd, ENGINE_DIR)
        finally:
            tmp_props.unlink(missing_ok=True)
        if enable_loudnorm:
            apply_loudnorm_postprocess(out_path)
        print(f"[OK] Rendered draft MP4 ({int(round(tl_w * 2 / 3))}x{int(round(tl_h * 2 / 3))}) -> {out_path}")
        return

    # Final mode: full resolution @ 60fps
    out_path = (args.out if args.out else ROOT_DIR / "out" / "final_recap.mp4").resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
        final_props = dict(timeline_data)
        final_props["fps"] = 60
        final_props["width"] = tl_w
        final_props["height"] = tl_h
        json.dump(final_props, tf, ensure_ascii=False)
        tmp_props = Path(tf.name)

    try:
        render_target = out_path
        if args.nvenc and shutil.which("ffmpeg"):
            render_target = out_path.with_name(f"{out_path.stem}_raw_tmp.mp4")

        cmd = [
            npx, "remotion", "render", "src/index.ts", "RecapVideo", str(render_target),
            f"--props={str(tmp_props)}",
            "--crf=17",
            "--jpeg-quality=95",
            f"--concurrency={conc}",
            *browser_flags,
        ]
        run_cmd(cmd, ENGINE_DIR)

        if args.nvenc and render_target != out_path:
            print("[INFO] Running RTX 3060 NVENC high-quality pass...")
            nv_res = subprocess.run([
                "ffmpeg", "-y", "-i", str(render_target),
                "-c:v", "h264_nvenc", "-preset", "p6", "-cq", "18", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "256k", str(out_path),
            ])
            if nv_res.returncode == 0:
                render_target.unlink(missing_ok=True)
            else:
                print("[WARN] NVENC pass failed; keeping software H.264 output.")
                shutil.move(str(render_target), str(out_path))
    finally:
        tmp_props.unlink(missing_ok=True)

    if enable_loudnorm:
        apply_loudnorm_postprocess(out_path)
    print(f"[OK] Rendered final MP4 -> {out_path}")


if __name__ == "__main__":
    main()
