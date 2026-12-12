#!/usr/bin/env python3
"""
Foreground Subject Cutout Generator for Recap Studio.
Uses rembg (default: birefnet-general, fallback: u2net) with RTX 3060 CUDA when available.
Optionally bakes a clean white sticker outline onto the PNG.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image, ImageFilter

ROOT_DIR = Path(__file__).resolve().parent.parent


def resolve_input_from_manifest(item_id: str, manifest_path: Path) -> Path:
    if not manifest_path.exists():
        raise FileNotFoundError(
            f"Manifest not found: {manifest_path}. Run 'python scripts/index_media.py' first."
        )
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    for item in data.get("items", []):
        if item["id"].lower() == item_id.lower():
            return ROOT_DIR / "video-engine" / "public" / item["publicSrc"]
    raise ValueError(f"Item ID '{item_id}' not found in {manifest_path}")


def add_white_outline(rgba_img: Image.Image, px: int) -> Image.Image:
    if px <= 0:
        return rgba_img
    alpha = rgba_img.split()[3]
    expanded = alpha.filter(ImageFilter.MaxFilter(px * 2 + 1))
    outline = Image.new("RGBA", rgba_img.size, (255, 255, 255, 0))
    outline.putalpha(expanded)
    white_layer = Image.new("RGBA", rgba_img.size, (255, 255, 255, 255))
    bg = Image.new("RGBA", rgba_img.size, (0, 0, 0, 0))
    bg.paste(white_layer, (0, 0), mask=expanded)
    bg.alpha_composite(rgba_img)
    return bg


def main() -> None:
    parser = argparse.ArgumentParser(description="Create transparent cutout PNG for CutoutHeroScene.")
    parser.add_argument("--id", help="Media ID from work/media_manifest.json (e.g. P05)")
    parser.add_argument("--input", type=Path, help="Direct input image path")
    parser.add_argument("--out", type=Path, help="Output PNG path under video-engine/public/cutouts/")
    parser.add_argument("--model", default="birefnet-general", help="rembg model name")
    parser.add_argument("--outline-px", type=int, default=0, help="Optional baked white outline pixels (0 = handled by Remotion)")
    args = parser.parse_args()

    if not args.id and not args.input:
        parser.error("Provide either --id PXX or --input <path>.")

    if args.id:
        src_path = resolve_input_from_manifest(args.id, ROOT_DIR / "work" / "media_manifest.json")
        default_name = f"{args.id.upper()}_cutout.png"
    else:
        src_path = args.input.resolve()
        default_name = f"{src_path.stem}_cutout.png"

    out_path = args.out if args.out else (ROOT_DIR / "video-engine" / "public" / "cutouts" / default_name)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    try:
        from rembg import new_session, remove
    except ImportError as exc:
        raise SystemExit(
            "[ERROR] 'rembg' is not installed in this Python environment.\n"
            "On Windows 11 + RTX 3060, run: pip install rembg[gpu] onnxruntime-gpu"
        ) from exc

    providers = None
    try:
        import onnxruntime as ort
        avail = ort.get_available_providers()
        if "CUDAExecutionProvider" in avail:
            providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
            print("[INFO] Using RTX 3060 CUDAExecutionProvider for cutout.")
        else:
            providers = ["CPUExecutionProvider"]
    except Exception:
        providers = ["CPUExecutionProvider"]

    try:
        session = new_session(args.model, providers=providers)
    except Exception:
        print(f"[WARN] Could not initialize '{args.model}'; falling back to 'u2net'.")
        session = new_session("u2net", providers=providers)

    with Image.open(src_path) as im:
        rgba = im.convert("RGBA")
        cut = remove(rgba, session=session)
        if args.outline_px > 0:
            cut = add_white_outline(cut, args.outline_px)
        cut.save(out_path, format="PNG")

    rel = out_path.relative_to(ROOT_DIR / "video-engine" / "public").as_posix() if out_path.is_relative_to(ROOT_DIR / "video-engine" / "public") else str(out_path)
    print(f"[OK] Saved cutout PNG -> {out_path} (timeline cutoutSrc: '{rel}')")


if __name__ == "__main__":
    main()
