#!/usr/bin/env python3
"""Build Windows ICO, NSIS BMP bitmaps, and Studio GUI web assets from Nano Banana 3 images."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/c2cc4fb6-bb58-4108-97f8-3ace020a69c0"
)

ASSETS_DIR = ROOT / "assets"
GUI_ASSETS_DIR = ROOT / "gui" / "assets"


def find_latest(prefix: str) -> Path:
    matches = sorted(ARTIFACT_DIR.glob(f"{prefix}_*.jpg")) + sorted(
        ARTIFACT_DIR.glob(f"{prefix}_*.png")
    )
    if not matches:
        raise FileNotFoundError(f"Missing Nano Banana 3 image for prefix: {prefix}")
    return matches[-1]


def detect_icon_tile_bbox(im: Image.Image) -> tuple[int, int, int, int]:
    """Find tight bounding box of the metallic bezel around the rounded-square tile."""
    rgb = im.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    mid_x, mid_y = w // 2, h // 2

    def is_rim(c):
        return c[0] > 95 and (c[0] - c[2]) > 14

    xs = [x for x in range(w) if is_rim(px[x, mid_y])]
    ys = [y for y in range(h) if is_rim(px[mid_x, y])]

    if len(xs) >= 2 and len(ys) >= 2 and (xs[-1] - xs[0]) > w // 3 and (ys[-1] - ys[0]) > h // 3:
        x0, x1 = xs[0], xs[-1]
        y0, y1 = ys[0], ys[-1]
        side = min(x1 - x0, y1 - y0)
        cx = (x0 + x1) // 2
        cy = (y0 + y1) // 2
        half = side // 2
        return (max(0, cx - half), max(0, cy - half), min(w, cx + half), min(h, cy + half))

    margin_x = int(w * 0.195)
    margin_y = int(h * 0.195)
    return (margin_x, margin_y, w - margin_x, h - margin_y)


def make_rounded_icon(src_path: Path) -> Image.Image:
    raw = Image.open(src_path).convert("RGBA")
    bbox = detect_icon_tile_bbox(raw)
    cropped = raw.crop(bbox).resize((512, 512), Image.Resampling.LANCZOS)

    # Center on 512x512 transparent canvas with clean Windows 11 margin (16px)
    canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    inner = 480
    offset = (512 - inner) // 2
    tile = cropped.resize((inner, inner), Image.Resampling.LANCZOS)

    # Supersampled rounded-square alpha mask matching the bezel curve cleanly
    mask_hi = Image.new("L", (inner * 4, inner * 4), 0)
    draw = ImageDraw.Draw(mask_hi)
    r = int(inner * 4 * 0.195)
    draw.rounded_rectangle((0, 0, inner * 4 - 1, inner * 4 - 1), radius=r, fill=255)
    mask = mask_hi.resize((inner, inner), Image.Resampling.LANCZOS)

    tile.putalpha(mask)
    canvas.paste(tile, (offset, offset), tile)
    return canvas


def fit_cover(im: Image.Image, target_w: int, target_h: int) -> Image.Image:
    src_w, src_h = im.size
    src_ratio = src_w / src_h
    dst_ratio = target_w / target_h
    if src_ratio > dst_ratio:
        new_w = int(src_h * dst_ratio)
        left = (src_w - new_w) // 2
        cropped = im.crop((left, 0, left + new_w, src_h))
    else:
        new_h = int(src_w / dst_ratio)
        top = (src_h - new_h) // 2
        cropped = im.crop((0, top, src_w, top + new_h))
    return cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)


def main() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    GUI_ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. App Icon -> multi-res ICO + logo.png + NSIS header BMP
    icon_src = find_latest("recap_app_icon")
    icon_512 = make_rounded_icon(icon_src)

    ico_path = ASSETS_DIR / "recap_studio.ico"
    icon_512.resize((256, 256), Image.Resampling.LANCZOS).save(
        ico_path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)],
    )

    logo_path = GUI_ASSETS_DIR / "logo.png"
    icon_512.resize((128, 128), Image.Resampling.LANCZOS).save(
        logo_path, format="PNG", optimize=True
    )

    # 2. NSIS Header BMP (exact 150x57 24-bit RGB, MUI_HEADERIMAGE_RIGHT sits on pure white header)
    header = Image.new("RGB", (150, 57), (255, 255, 255))
    badge_size = 45
    badge = icon_512.resize((badge_size, badge_size), Image.Resampling.LANCZOS)
    header.paste(badge, (150 - badge_size - 12, (57 - badge_size) // 2), badge)
    header.save(ASSETS_DIR / "installer_header.bmp", format="BMP")

    # 3. NSIS Welcome/Finish Sidebar BMP (exact 164x314 24-bit RGB)
    sidebar_src = Image.open(find_latest("recap_installer_sidebar")).convert("RGB")
    sidebar = fit_cover(sidebar_src, 164, 314)
    sidebar.save(ASSETS_DIR / "installer_sidebar.bmp", format="BMP")

    # 4. Studio Hero JPEG (1280x720)
    hero_src = Image.open(find_latest("studio_hero")).convert("RGB")
    fit_cover(hero_src, 1280, 720).save(
        GUI_ASSETS_DIR / "studio_hero.jpg", format="JPEG", quality=84, optimize=True
    )

    # 5. Four Theme JPEGs (480x270)
    for slug in ("blue_letter", "warm_retreat", "sunny_travel", "autumn_memory"):
        img = Image.open(find_latest(f"theme_{slug}")).convert("RGB")
        fit_cover(img, 480, 270).save(
            GUI_ASSETS_DIR / f"theme_{slug}.jpg", format="JPEG", quality=82, optimize=True
        )

    # 6. Twelve Template Preview JPEGs (560x315)
    tpl_map = {
        "blue_postcard": "tpl_blue_postcard",
        "cinematic_letterbox": "tpl_cinematic_letterbox",
        "super8_film": "tpl_super8_film",
        "reels_beat_drop": "tpl_reels_beat",
        "editorial_magazine": "tpl_editorial_mag",
        "diary_scrapbook": "tpl_diary_scrapbook",
        "warm_worship": "tpl_warm_worship",
        "summer_coastal": "tpl_summer_coastal",
        "city_night_neon": "tpl_city_neon",
        "minimal_lookbook": "tpl_minimal_lookbook",
        "pastel_wes": "tpl_pastel_wes",
        "dynamic_highlights": "tpl_dynamic_highlights",
    }
    for target_slug, artifact_prefix in tpl_map.items():
        img = Image.open(find_latest(artifact_prefix)).convert("RGB")
        fit_cover(img, 560, 315).save(
            GUI_ASSETS_DIR / f"tpl_{target_slug}.jpg", format="JPEG", quality=82, optimize=True
        )

    print("Generated all assets successfully:")
    for p in sorted(list(ASSETS_DIR.glob("*")) + list(GUI_ASSETS_DIR.glob("*"))):
        print(f"  {p.relative_to(ROOT)} ({p.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
