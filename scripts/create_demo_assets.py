#!/usr/bin/env python3
"""
Synthetic Demo Asset Generator for Recap Studio.
Generates 8 picturesque travel/church-retreat sample images (including 1 vertical 9:16 photo
and 1 transparent silhouette cutout PNG) + an 18-second 100 BPM stereo WAV BGM
so the entire pipeline can be tested out-of-the-box without external files.
"""

from __future__ import annotations

import datetime as dt
import math
import os
import struct
import wave
from pathlib import Path

from PIL import Image, ImageDraw

ROOT_DIR = Path(__file__).resolve().parent.parent


def lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
    )


def gradient_bg(w: int, h: int, top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    im = Image.new("RGB", (w, h))
    draw = ImageDraw.Draw(im)
    for y in range(h):
        t = y / max(1, h - 1)
        draw.line([(0, y), (w, y)], fill=lerp_color(top, bottom, t))
    return im


def draw_cloud(draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float, fill: tuple[int, int, int]) -> None:
    r = int(42 * scale)
    draw.ellipse([cx - r * 2, cy - r, cx, cy + r], fill=fill)
    draw.ellipse([cx - r, cy - int(r * 1.4), cx + r, cy + int(r * 0.8)], fill=fill)
    draw.ellipse([cx, cy - r, cx + r * 2, cy + r], fill=fill)


def draw_person_silhouette(
    draw: ImageDraw.ImageDraw,
    cx: int,
    foot_y: int,
    height: int,
    color: tuple[int, int, int] | tuple[int, int, int, int],
    arm_up: bool = False,
) -> None:
    head_r = int(height * 0.11)
    head_cy = foot_y - height + head_r
    draw.ellipse([cx - head_r, head_cy - head_r, cx + head_r, head_cy + head_r], fill=color)
    torso_top = head_cy + head_r + 2
    torso_bot = foot_y - int(height * 0.35)
    tw = int(height * 0.14)
    draw.rounded_rectangle([cx - tw, torso_top, cx + tw, torso_bot], radius=tw // 2, fill=color)
    lw = max(4, int(height * 0.045))
    draw.line([(cx - tw // 2, torso_bot), (cx - tw // 2 - 4, foot_y)], fill=color, width=lw)
    draw.line([(cx + tw // 2, torso_bot), (cx + tw // 2 + 4, foot_y)], fill=color, width=lw)
    if arm_up:
        draw.line([(cx - tw, torso_top + 10), (cx - tw * 2, torso_top - 30)], fill=color, width=lw)
        draw.line([(cx + tw, torso_top + 10), (cx + tw * 2, torso_top - 30)], fill=color, width=lw)
    else:
        draw.line([(cx - tw, torso_top + 10), (cx - tw - 16, torso_bot - 6)], fill=color, width=lw)
        draw.line([(cx + tw, torso_top + 10), (cx + tw + 16, torso_bot - 6)], fill=color, width=lw)


def set_mtime(path: Path, dt_val: dt.datetime) -> None:
    ts = dt_val.timestamp()
    os.utime(path, (ts, ts))


def generate_images(media_dir: Path) -> None:
    media_dir.mkdir(parents=True, exist_ok=True)
    for old in media_dir.iterdir():
        if old.is_file() and old.name != ".gitkeep":
            old.unlink()

    base_dt = dt.datetime(2026, 7, 15, 8, 30, 0)

    # 1. Morning sky & silhouettes watching airplane contrail (16:9)
    im1 = gradient_bg(1600, 900, (92, 165, 232), (226, 241, 252))
    d1 = ImageDraw.Draw(im1)
    d1.line([(120, 820), (1480, 40)], fill=(255, 255, 255), width=8)
    d1.line([(0, 460), (1600, 120)], fill=(248, 252, 255), width=4)
    draw_cloud(d1, 340, 260, 1.8, (250, 252, 255))
    draw_cloud(d1, 1180, 340, 1.5, (245, 249, 255))
    d1.rectangle([0, 770, 1600, 900], fill=(38, 52, 82))
    for i, px in enumerate((380, 470, 560, 650)):
        draw_person_silhouette(d1, px, 790, 220 + (i % 2) * 18, (26, 34, 56))
    p1 = media_dir / "01_morning_sky.jpg"
    im1.save(p1, quality=92)
    set_mtime(p1, base_dt)

    # 2. Sunny seaside road & bus departure (16:9)
    im2 = gradient_bg(1600, 900, (132, 206, 245), (255, 234, 188))
    d2 = ImageDraw.Draw(im2)
    d2.ellipse([1200, 110, 1380, 290], fill=(255, 238, 168))
    d2.polygon([(0, 600), (1600, 560), (1600, 900), (0, 900)], fill=(54, 152, 204))
    d2.polygon([(0, 680), (1600, 760), (1600, 900), (0, 900)], fill=(104, 156, 88))
    d2.rounded_rectangle([540, 490, 980, 690], radius=28, fill=(248, 246, 238), outline=(42, 74, 138), width=6)
    for wx in (590, 700, 810):
        d2.rectangle([wx, 525, wx + 80, 595], fill=(158, 214, 246))
    d2.ellipse([600, 665, 660, 725], fill=(42, 46, 56))
    d2.ellipse([860, 665, 920, 725], fill=(42, 46, 56))
    p2 = media_dir / "02_bus_departure.jpg"
    im2.save(p2, quality=92)
    set_mtime(p2, base_dt + dt.timedelta(hours=2))

    # 3. Left split portrait-like warm portrait (16:9)
    im3 = gradient_bg(1600, 900, (246, 214, 132), (218, 232, 164))
    d3 = ImageDraw.Draw(im3)
    d3.ellipse([620, 210, 980, 570], fill=(255, 224, 198))
    d3.rounded_rectangle([570, 550, 1030, 900], radius=80, fill=(238, 128, 136))
    d3.ellipse([725, 345, 760, 390], fill=(48, 36, 36))
    d3.ellipse([840, 345, 875, 390], fill=(48, 36, 36))
    d3.arc([755, 415, 845, 470], start=15, end=165, fill=(180, 80, 80), width=5)
    p3 = media_dir / "03_smile_left.jpg"
    im3.save(p3, quality=92)
    set_mtime(p3, base_dt + dt.timedelta(hours=4))

    # 4. Vertical smartphone beach jump (9:16 portrait!)
    im4 = gradient_bg(900, 1600, (56, 148, 232), (186, 235, 252))
    d4 = ImageDraw.Draw(im4)
    draw_cloud(d4, 260, 320, 1.7, (255, 255, 255))
    draw_cloud(d4, 650, 480, 1.4, (250, 252, 255))
    d4.rectangle([0, 1180, 900, 1340], fill=(26, 132, 198))
    d4.rectangle([0, 1340, 900, 1600], fill=(246, 228, 186))
    draw_person_silhouette(d4, 340, 1210, 340, (42, 62, 98), arm_up=True)
    draw_person_silhouette(d4, 560, 1190, 340, (42, 62, 98), arm_up=True)
    p4 = media_dir / "04_beach_vertical.jpg"
    im4.save(p4, quality=92)
    set_mtime(p4, base_dt + dt.timedelta(hours=6))

    # 5. Starry night mountain worship / prayer scene (16:9)
    im5 = gradient_bg(1600, 900, (12, 24, 58), (28, 66, 128))
    d5 = ImageDraw.Draw(im5)
    for i in range(45):
        sx = (i * 197 + 70) % 1560
        sy = (i * 113 + 30) % 480
        r = 2 + (i % 3)
        d5.ellipse([sx - r, sy - r, sx + r, sy + r], fill=(235, 244, 255))
    d5.polygon([(0, 740), (380, 470), (760, 680), (1220, 430), (1600, 690), (1600, 900), (0, 900)], fill=(18, 34, 64))
    d5.ellipse([770, 560, 830, 620], fill=(255, 212, 112))
    draw_person_silhouette(d5, 710, 810, 210, (10, 18, 38))
    draw_person_silhouette(d5, 890, 810, 200, (10, 18, 38))
    p5 = media_dir / "05_starry_night.jpg"
    im5.save(p5, quality=92)
    set_mtime(p5, base_dt + dt.timedelta(hours=13))

    # 6. Day 2 Coastal church retreat walk (16:9)
    day2_dt = base_dt + dt.timedelta(days=1, hours=1)
    im6 = gradient_bg(1600, 900, (138, 198, 246), (252, 244, 218))
    d6 = ImageDraw.Draw(im6)
    d6.rectangle([0, 620, 1600, 900], fill=(122, 174, 108))
    # Simple chapel silhouette
    d6.polygon([(640, 410), (800, 280), (960, 410)], fill=(214, 108, 86))
    d6.rectangle([660, 410, 940, 640], fill=(250, 246, 236))
    d6.line([(800, 200), (800, 275)], fill=(255, 246, 214), width=8)
    d6.line([(775, 228), (825, 228)], fill=(255, 246, 214), width=8)
    p6 = media_dir / "06_day2_chapel.jpg"
    im6.save(p6, quality=92)
    set_mtime(p6, day2_dt)

    # 7. Day 2 Sunset acoustic guitar & fellowship (16:9)
    im7 = gradient_bg(1600, 900, (242, 134, 96), (255, 218, 132))
    d7 = ImageDraw.Draw(im7)
    d7.ellipse([680, 320, 920, 560], fill=(255, 244, 192))
    d7.rectangle([0, 650, 1600, 900], fill=(64, 46, 54))
    for i, px in enumerate((560, 720, 880, 1040)):
        draw_person_silhouette(d7, px, 720, 210 + (i % 2) * 20, (42, 28, 36))
    p7 = media_dir / "07_sunset_fellowship.jpg"
    im7.save(p7, quality=92)
    set_mtime(p7, day2_dt + dt.timedelta(hours=8))

    # 8. Group hug / farewell memory (16:9)
    im8 = gradient_bg(1600, 900, (176, 216, 248), (255, 236, 212))
    d8 = ImageDraw.Draw(im8)
    d8.rectangle([0, 670, 1600, 900], fill=(224, 214, 194))
    for idx, px in enumerate((520, 660, 800, 940, 1080)):
        col = [(56, 88, 152), (218, 96, 92), (76, 138, 114), (214, 148, 64), (72, 86, 132)][idx]
        draw_person_silhouette(d8, px, 720, 260, col, arm_up=(idx in (1, 3)))
    p8 = media_dir / "08_group_farewell.jpg"
    im8.save(p8, quality=92)
    set_mtime(p8, day2_dt + dt.timedelta(hours=10))


def generate_bgm_wav(bgm_path: Path, duration_sec: float = 18.0, bpm: float = 100.0) -> None:
    """Create a pleasant, gentle acoustic-chord demo WAV at 100 BPM (beat every 0.6s)."""
    bgm_path.parent.mkdir(parents=True, exist_ok=True)
    for old in bgm_path.parent.iterdir():
        if old.is_file() and old.name != ".gitkeep":
            old.unlink()

    sr = 22050
    total_samples = int(duration_sec * sr)
    beat_sec = 60.0 / bpm  # 0.6s

    # Warm nostalgic chord progression (Fmaj7 -> G6 -> Em7 -> Am7)
    chords = [
        (174.61, 220.00, 261.63, 329.63),
        (196.00, 246.94, 293.66, 329.63),
        (164.81, 196.00, 246.94, 293.66),
        (220.00, 261.63, 329.63, 392.00),
    ]
    melody = [523.25, 587.33, 659.25, 587.33, 493.88, 523.25, 659.25, 783.99]

    with wave.open(str(bgm_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)

        buf = bytearray()
        for i in range(total_samples):
            t = i / sr
            beat_idx = int(t / beat_sec)
            beat_pos = (t % beat_sec) / beat_sec
            chord = chords[(beat_idx // 4) % len(chords)]

            # Soft plucked pad + bell melody
            pad = sum(math.sin(2.0 * math.pi * f * t) for f in chord) * 0.11
            mel_f = melody[beat_idx % len(melody)]
            pluck_env = math.exp(-beat_pos * 4.5)
            mel = math.sin(2.0 * math.pi * mel_f * t) * pluck_env * 0.16

            # Subtle pulse kick on beats 1 and 3 for clear beat tracking
            kick = 0.0
            if beat_idx % 2 == 0 and beat_pos < 0.2:
                kick_f = 90.0 - 50.0 * (beat_pos / 0.2)
                kick = math.sin(2.0 * math.pi * kick_f * t) * math.exp(-beat_pos * 24.0) * 0.22

            # Global fade in/out
            env = 1.0
            if t < 1.0:
                env = t
            elif t > duration_sec - 1.5:
                env = max(0.0, (duration_sec - t) / 1.5)

            val_l = max(-0.95, min(0.95, (pad + mel * 0.9 + kick) * env))
            val_r = max(-0.95, min(0.95, (pad + mel * 1.1 + kick) * env))
            buf.extend(struct.pack("<hh", int(val_l * 32767), int(val_r * 32767)))

        wf.writeframes(bytes(buf))


def main() -> None:
    generate_images(ROOT_DIR / "input" / "media")
    generate_bgm_wav(ROOT_DIR / "input" / "bgm" / "demo_afterschool.wav", duration_sec=18.0, bpm=100.0)
    print("[OK] Created 8 demo images in input/media/ and 18s 100BPM BGM in input/bgm/demo_afterschool.wav")


if __name__ == "__main__":
    main()
