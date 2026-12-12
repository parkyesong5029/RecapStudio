#!/usr/bin/env python3
"""
Media Indexer & Contact Sheet Builder for Recap Studio.
- Scans input/media/ for photos (JPG, PNG, WEBP, HEIC/HEIF) and videos (MP4, MOV, MKV, WEBM).
- Sorts chronologically by EXIF DateTimeOriginal (fallback: file mtime) and groups into Day 1, Day 2, ...
- Normalizes images (EXIF rotation, HEIC->JPG, resize >2400px) and copies videos into video-engine/public/media/.
- Computes face focus coordinates (focusX, focusY) via OpenCV if installed.
- Extracts 4 representative keyframes per video and builds labeled 4x3 contact sheets in work/sheets/.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except ImportError:
    pass

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".m4v"}
ROOT_DIR = Path(__file__).resolve().parent.parent


def find_ffmpeg_tool(name: str) -> list[str] | None:
    exe = shutil.which(name)
    if exe:
        return [exe]
    npx = shutil.which("npx.cmd" if os.name == "nt" else "npx")
    if npx and (ROOT_DIR / "video-engine" / "node_modules").exists():
        return [npx, "remotion", name]
    return None


def parse_exif_datetime(img: Image.Image) -> dt.datetime | None:
    try:
        exif = img.getexif()
        if not exif:
            return None
        # 36867: DateTimeOriginal, 36868: DateTimeDigitized, 306: DateTime
        for tag_id in (36867, 36868, 306):
            val = exif.get(tag_id)
            if isinstance(val, str):
                cleaned = val.strip().replace("-", ":").split("+")[0].strip()
                try:
                    return dt.datetime.strptime(cleaned, "%Y:%m:%d %H:%M:%S")
                except ValueError:
                    pass
    except Exception:
        pass
    return None


def detect_face_focus(img_path: Path) -> tuple[float, float]:
    """Return normalized (focusX, focusY) in [0.1, 0.9]. Defaults to (0.5, 0.42)."""
    try:
        import cv2
        import numpy as np

        cascade_path = Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml"
        if not cascade_path.exists():
            return 0.5, 0.42
        classifier = cv2.CascadeClassifier(str(cascade_path))
        data = np.fromfile(str(img_path), dtype=np.uint8)
        bgr = cv2.imdecode(data, cv2.IMREAD_COLOR)
        if bgr is None:
            return 0.5, 0.42
        h, w = bgr.shape[:2]
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        faces = classifier.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(40, 40))
        if len(faces) == 0:
            return 0.5, 0.42
        cx = sum(x + fw / 2.0 for (x, _, fw, _) in faces) / (len(faces) * w)
        cy = sum(y + fh / 2.0 for (_, y, _, fh) in faces) / (len(faces) * h)
        return round(min(0.85, max(0.15, cx)), 3), round(min(0.85, max(0.15, cy)), 3)
    except Exception:
        return 0.5, 0.42


def probe_video(video_path: Path) -> dict[str, Any]:
    ffprobe_cmd = find_ffmpeg_tool("ffprobe")
    if not ffprobe_cmd:
        return {"width": 1920, "height": 1080, "durationSec": 5.0, "fps": 30.0, "hasAudio": True}

    cwd = str(ROOT_DIR / "video-engine") if ffprobe_cmd[0].endswith(("npx", "npx.cmd")) else None
    res = subprocess.run(
        ffprobe_cmd + ["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(video_path)],
        capture_output=True,
        text=True,
        cwd=cwd,
    )
    if res.returncode != 0 or not res.stdout.strip():
        return {"width": 1920, "height": 1080, "durationSec": 5.0, "fps": 30.0, "hasAudio": True}

    info = json.loads(res.stdout)
    streams = info.get("streams", [])
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
    has_audio = any(s.get("codec_type") == "audio" for s in streams)

    w = int(v_stream.get("width", 1920))
    h = int(v_stream.get("height", 1080))
    # Handle rotation metadata if present
    tags = v_stream.get("tags", {})
    side_data = v_stream.get("side_data_list", [])
    rot = abs(int(tags.get("rotate", 0))) if str(tags.get("rotate", "0")).lstrip("-").isdigit() else 0
    for sd in side_data:
        if "rotation" in sd:
            rot = abs(int(sd["rotation"]))
    if rot in (90, 270):
        w, h = h, w

    dur = float(info.get("format", {}).get("duration") or v_stream.get("duration") or 5.0)
    fps_str = str(v_stream.get("r_frame_rate", "30/1"))
    try:
        num, den = fps_str.split("/")
        fps = float(num) / max(1.0, float(den))
    except Exception:
        fps = 30.0

    creation_dt = None
    ct = info.get("format", {}).get("tags", {}).get("creation_time") or tags.get("creation_time")
    if isinstance(ct, str):
        try:
            creation_dt = dt.datetime.fromisoformat(ct.replace("Z", "+00:00")).replace(tzinfo=None)
        except Exception:
            pass

    return {
        "width": w,
        "height": h,
        "durationSec": round(dur, 2),
        "fps": round(fps, 2),
        "hasAudio": has_audio,
        "creationDt": creation_dt,
    }


def extract_video_keyframes(video_path: Path, out_dir: Path, vid_id: str, duration_sec: float) -> list[tuple[float, Path]]:
    ffmpeg_cmd = find_ffmpeg_tool("ffmpeg")
    if not ffmpeg_cmd:
        return []
    cwd = str(ROOT_DIR / "video-engine") if ffmpeg_cmd[0].endswith(("npx", "npx.cmd")) else None
    out_dir.mkdir(parents=True, exist_ok=True)
    frames: list[tuple[float, Path]] = []
    for idx, pct in enumerate((0.15, 0.40, 0.65, 0.85), start=1):
        ts = round(max(0.05, min(max(0.1, duration_sec - 0.1), duration_sec * pct)), 2)
        thumb = out_dir / f"{vid_id}_kf{idx}.jpg"
        cmd = ffmpeg_cmd + [
            "-y", "-ss", str(ts), "-i", str(video_path),
            "-frames:v", "1", "-q:v", "3", str(thumb),
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=cwd)
        if res.returncode == 0 and thumb.exists():
            frames.append((ts, thumb))
    return frames


def load_font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    candidates = [
        "C:/Windows/Fonts/malgunbd.ttf",
        "C:/Windows/Fonts/malgun.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]
    for c in candidates:
        if Path(c).exists():
            try:
                return ImageFont.truetype(c, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_contact_sheets(tiles: list[dict[str, Any]], sheets_dir: Path) -> list[str]:
    """Render 4x3 labeled contact sheets (1920x1080) into sheets_dir."""
    sheets_dir.mkdir(parents=True, exist_ok=True)
    for old in sheets_dir.glob("sheet_*.jpg"):
        old.unlink()

    if not tiles:
        return []

    cols, rows = 4, 3
    per_page = cols * rows
    sheet_w, sheet_h = 1920, 1080
    pad = 16
    cell_w = (sheet_w - pad * (cols + 1)) // cols
    cell_h = (sheet_h - pad * (rows + 1)) // rows
    header_h = 34
    font = load_font(18)

    created_paths: list[str] = []
    for page_idx in range(0, len(tiles), per_page):
        chunk = tiles[page_idx:page_idx + per_page]
        canvas = Image.new("RGB", (sheet_w, sheet_h), (24, 26, 32))
        draw = ImageDraw.Draw(canvas)

        for idx, tile in enumerate(chunk):
            r = idx // cols
            c = idx % cols
            x0 = pad + c * (cell_w + pad)
            y0 = pad + r * (cell_h + pad)

            # Cell card
            draw.rectangle([x0, y0, x0 + cell_w, y0 + cell_h], fill=(38, 42, 52), outline=(70, 78, 95), width=2)
            draw.rectangle([x0, y0, x0 + cell_w, y0 + header_h], fill=(18, 22, 30))
            draw.text((x0 + 10, y0 + 7), tile["label"], fill=(248, 245, 236), font=font)

            thumb_path = Path(tile["thumbPath"])
            if thumb_path.exists():
                with Image.open(thumb_path) as im:
                    im = im.convert("RGB")
                    avail_w = cell_w - 8
                    avail_h = cell_h - header_h - 8
                    fitted = ImageOps.contain(im, (avail_w, avail_h), Image.Resampling.LANCZOS)
                    px = x0 + 4 + (avail_w - fitted.width) // 2
                    py = y0 + header_h + 4 + (avail_h - fitted.height) // 2
                    canvas.paste(fitted, (px, py))

        sheet_num = (page_idx // per_page) + 1
        out_path = sheets_dir / f"sheet_{sheet_num:02d}.jpg"
        canvas.save(out_path, format="JPEG", quality=88)
        created_paths.append(str(out_path.relative_to(ROOT_DIR)).replace("\\", "/"))

    return created_paths


def main() -> None:
    parser = argparse.ArgumentParser(description="Index media and generate contact sheets for Recap Studio.")
    parser.add_argument("--input", type=Path, default=ROOT_DIR / "input" / "media")
    parser.add_argument("--out", type=Path, default=ROOT_DIR / "work" / "media_manifest.json")
    parser.add_argument("--sheets-dir", type=Path, default=ROOT_DIR / "work" / "sheets")
    parser.add_argument("--public-dir", type=Path, default=ROOT_DIR / "video-engine" / "public" / "media")
    parser.add_argument("--max-image-px", type=int, default=2400)
    parser.add_argument("--python-fallback", action="store_true", help="Force Python indexer instead of Rust recap-core")
    args = parser.parse_args()

    rust_bin = ROOT_DIR / "bin" / ("recap-core.exe" if os.name == "nt" else "recap-core")
    if not args.python_fallback and rust_bin.is_file():
        cmd = [
            str(rust_bin), "index-media",
            "--input", str(args.input),
            "--out", str(args.out),
            "--sheets-dir", str(args.sheets_dir),
            "--public-dir", str(args.public_dir),
            "--max-image-px", str(args.max_image_px),
        ]
        raise SystemExit(subprocess.run(cmd, cwd=str(ROOT_DIR)).returncode)

    if not args.input.exists():
        raise FileNotFoundError(f"Media directory does not exist: {args.input}")

    raw_files = sorted(
        p for p in args.input.rglob("*")
        if p.is_file() and p.suffix.lower() in (IMAGE_EXTS | VIDEO_EXTS)
    )
    if not raw_files:
        raise FileNotFoundError(f"No photos or videos found in {args.input}")

    # Clean public media dir (keep .gitkeep)
    args.public_dir.mkdir(parents=True, exist_ok=True)
    for old in args.public_dir.iterdir():
        if old.is_file() and old.name != ".gitkeep":
            old.unlink()

    kf_dir = ROOT_DIR / "work" / "keyframes"
    if kf_dir.exists():
        shutil.rmtree(kf_dir)
    kf_dir.mkdir(parents=True, exist_ok=True)

    pre_items: list[dict[str, Any]] = []
    for src in raw_files:
        ext = src.suffix.lower()
        mtime_dt = dt.datetime.fromtimestamp(src.stat().st_mtime)
        if ext in IMAGE_EXTS:
            with Image.open(src) as im:
                capture_dt = parse_exif_datetime(im) or mtime_dt
                transposed = ImageOps.exif_transpose(im)
                w, h = transposed.size
            pre_items.append({
                "kind": "image",
                "src": src,
                "captureDt": capture_dt,
                "width": w,
                "height": h,
            })
        else:
            meta = probe_video(src)
            capture_dt = meta.pop("creationDt", None) or mtime_dt
            pre_items.append({
                "kind": "video",
                "src": src,
                "captureDt": capture_dt,
                **meta,
            })

    # Sort chronologically
    pre_items.sort(key=lambda x: (x["captureDt"], str(x["src"].name)))

    # Group into Day 1, Day 2, ...
    unique_dates: list[dt.date] = []
    for item in pre_items:
        d = item["captureDt"].date()
        if d not in unique_dates:
            unique_dates.append(d)

    p_idx = 0
    v_idx = 0
    manifest_items: list[dict[str, Any]] = []
    tiles: list[dict[str, Any]] = []

    for item in pre_items:
        d_index = unique_dates.index(item["captureDt"].date()) + 1
        time_str = item["captureDt"].strftime("%H:%M")
        date_str = item["captureDt"].strftime("%Y-%m-%d")

        if item["kind"] == "image":
            p_idx += 1
            item_id = f"P{p_idx:02d}"
            src_path: Path = item["src"]

            with Image.open(src_path) as im:
                im = ImageOps.exif_transpose(im)
                has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
                out_ext = ".png" if (src_path.suffix.lower() == ".png" and has_alpha) else ".jpg"
                if max(im.size) > args.max_image_px:
                    im.thumbnail((args.max_image_px, args.max_image_px), Image.Resampling.LANCZOS)
                w, h = im.size
                out_file = args.public_dir / f"{item_id}{out_ext}"
                if out_ext == ".png":
                    im.convert("RGBA").save(out_file, format="PNG")
                else:
                    im.convert("RGB").save(out_file, format="JPEG", quality=92)

            focus_x, focus_y = detect_face_focus(out_file)
            aspect = round(w / max(1, h), 3)
            is_portrait = h > w
            orient_tag = "9:16" if is_portrait else ("1:1" if abs(aspect - 1.0) < 0.08 else "16:9")

            entry = {
                "id": item_id,
                "kind": "image",
                "originalFile": str(src_path.relative_to(ROOT_DIR)).replace("\\", "/"),
                "publicSrc": f"media/{out_file.name}",
                "captureTime": item["captureDt"].isoformat(timespec="seconds"),
                "date": date_str,
                "dayIndex": d_index,
                "width": w,
                "height": h,
                "aspectRatio": aspect,
                "isPortrait": is_portrait,
                "focusX": focus_x,
                "focusY": focus_y,
            }
            manifest_items.append(entry)
            tiles.append({
                "label": f"{item_id} | Day{d_index} {time_str} | {orient_tag}",
                "thumbPath": str(out_file),
            })
        else:
            v_idx += 1
            item_id = f"V{v_idx:02d}"
            src_path = item["src"]
            out_ext = src_path.suffix.lower()
            out_file = args.public_dir / f"{item_id}{out_ext}"
            shutil.copy2(src_path, out_file)

            w, h = item["width"], item["height"]
            aspect = round(w / max(1, h), 3)
            is_portrait = h > w
            orient_tag = "9:16" if is_portrait else "16:9"
            dur = item["durationSec"]

            keyframes = extract_video_keyframes(out_file, kf_dir, item_id, dur)
            focus_x, focus_y = (0.5, 0.42)
            if keyframes:
                focus_x, focus_y = detect_face_focus(keyframes[0][1])

            entry = {
                "id": item_id,
                "kind": "video",
                "originalFile": str(src_path.relative_to(ROOT_DIR)).replace("\\", "/"),
                "publicSrc": f"media/{out_file.name}",
                "captureTime": item["captureDt"].isoformat(timespec="seconds"),
                "date": date_str,
                "dayIndex": d_index,
                "width": w,
                "height": h,
                "aspectRatio": aspect,
                "isPortrait": is_portrait,
                "durationSec": dur,
                "fps": item["fps"],
                "hasAudio": item["hasAudio"],
                "focusX": focus_x,
                "focusY": focus_y,
                "keyframesSec": [kf[0] for kf in keyframes],
            }
            manifest_items.append(entry)
            if keyframes:
                for ts, kf_path in keyframes:
                    tiles.append({
                        "label": f"{item_id}@{ts:.1f}s | Day{d_index} {time_str} | {orient_tag} ({dur:.0f}s)",
                        "thumbPath": str(kf_path),
                    })
            else:
                tiles.append({
                    "label": f"{item_id} | Day{d_index} {time_str} | {orient_tag} ({dur:.0f}s)",
                    "thumbPath": "",
                })

    sheets = build_contact_sheets(tiles, args.sheets_dir)
    manifest = {
        "totalItems": len(manifest_items),
        "photoCount": p_idx,
        "videoCount": v_idx,
        "days": [{"dayIndex": i + 1, "date": d.isoformat()} for i, d in enumerate(unique_dates)],
        "contactSheets": sheets,
        "items": manifest_items,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] Indexed {p_idx} photos, {v_idx} videos across {len(unique_dates)} day(s).")
    print(f"[OK] Generated {len(sheets)} contact sheet(s): {sheets}")


if __name__ == "__main__":
    main()
