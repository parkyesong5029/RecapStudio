#!/usr/bin/env python3
"""
도움말 캡처 이미지 점검 (지시서 2-3, 2-4)

문서(gui/help/content/*.md)가 참조하는 그림마다 아래를 확인한다.
  1. 짝 파일      : <단계ID>.webp(확대 캡처)와 <단계ID>-full.webp(전체 화면)가 둘 다 있음
  2. 확대 캡처 여부: 확대본이 전체본과 같은 그림이 아님 (해시·크기 비교)
  3. 확대본 크기  : 폭 1200px 이상 2000px 이하 (2x로 찍은 1000 CSS px 이하 영역), 비율 16:10 ±3%
  4. 전체본 크기  : 폭 1440px 이상
  5. 용량         : 1장 400KB 이하, 전체 25MB 이하
  6. 빈 화면      : 그림의 80% 이상이 거의 흰색이면 실패 (로딩 중·빈 화면 캡처)
  7. 흰 덩어리 경고: 그림 1/16 크기 창 중 하나라도 97% 이상 흰색이면 경고 (로딩 중 미리보기 의심, 눈으로 확인)

예외: 그림 줄 끝에 <!-- img-exception: 이유 --> 를 달면 3번(크기·비율)만 건너뛴다. 이유는 보고서에 남는다.

필요 패키지: Pillow  (pip install pillow)
실행 예:
  python scripts/checks/help_image_check.py
  python scripts/checks/help_image_check.py --root C:/work/recap-studio --json img_report.json
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # 안내 후 종료
    print("[ERROR] Pillow가 필요해요: pip install pillow", file=sys.stderr)
    sys.exit(2)

# Windows 콘솔·파이프(cp949)에서 한글·기호가 깨지지 않도록 UTF-8로 출력
for _s in (sys.stdout, sys.stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")

DEFAULT_ROOT = Path(__file__).resolve().parents[2]
IMG_REF_RE = re.compile(r"!\[[^\]]*\]\(([^)]+\.webp)\)(.*)$")
EXC_RE = re.compile(r"<!--\s*img-exception:\s*(.+?)\s*-->")

MAX_KB = 400
MAX_TOTAL_MB = 25
CROP_MIN_W, CROP_MAX_W = 1200, 2000
FULL_MIN_W = 1440
RATIO, RATIO_TOL = 16 / 10, 0.03
WHITE_LEVEL = 240          # RGB 모두 이 값 이상이면 '거의 흰색'
BLANK_FAIL_RATIO = 0.80    # 전체의 80% 이상 흰색이면 실패
TILE_WARN_RATIO = 0.97     # 4x4 칸 하나가 97% 이상 흰색이면 경고


def _white_mask(img: Image.Image, size=(160, 100)) -> tuple[list[int], int, int]:
    """작게 줄인 그림에서 '거의 흰색' 픽셀을 1, 나머지를 0으로 돌려준다."""
    g = img.convert("RGB").resize(size)
    raw = g.tobytes()
    mask = [1 if min(raw[i], raw[i + 1], raw[i + 2]) >= WHITE_LEVEL else 0 for i in range(0, len(raw), 3)]
    return mask, size[0], size[1]


def white_ratio(img: Image.Image) -> float:
    mask, _, _ = _white_mask(img)
    return sum(mask) / len(mask)


def white_tiles(img: Image.Image) -> list[str]:
    """그림의 1/16 크기 창을 10px씩 밀면서, 흰색이 97% 이상인 창의 위치를 찾는다."""
    mask, w, h = _white_mask(img)
    tw, th, step = w // 4, h // 4, 10
    hits = []
    for y in range(0, h - th + 1, step):
        for x in range(0, w - tw + 1, step):
            cnt = sum(mask[(y + dy) * w + x + dx] for dy in range(th) for dx in range(tw))
            if cnt / (tw * th) >= TILE_WARN_RATIO:
                hits.append(f"x {x / w:.0%}~{(x + tw) / w:.0%}, y {y / h:.0%}~{(y + th) / h:.0%}")
    return hits[:3]


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser(description="도움말 캡처 이미지 점검")
    ap.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    ap.add_argument("--json", type=Path)
    args = ap.parse_args()

    root = args.root.resolve()
    content = root / "gui/help/content"
    img_dir = root / "gui/help/img"
    if not content.is_dir():
        print(f"[ERROR] 폴더가 없어요: {content}", file=sys.stderr)
        return 2

    errors, warns, exceptions = [], [], []
    seen = set()
    for md in sorted(content.glob("*.md")):
        for lineno, line in enumerate(md.read_text(encoding="utf-8").splitlines(), 1):
            m = IMG_REF_RE.search(line)
            if not m:
                continue
            ref = m.group(1)
            stem = Path(ref).stem
            if stem.endswith("-full") or stem in seen:
                continue
            seen.add(stem)
            where = f"{md.name}:{lineno}"
            exc = EXC_RE.search(m.group(2) or "")
            crop_p, full_p = img_dir / f"{stem}.webp", img_dir / f"{stem}-full.webp"

            if not crop_p.is_file():
                errors.append(f"{where} 확대본 없음: {crop_p.name}")
                continue
            if not full_p.is_file():
                errors.append(f"{where} 전체본 없음: {full_p.name}")

            crop = Image.open(crop_p)
            cw, ch = crop.size
            if full_p.is_file():
                full = Image.open(full_p)
                fw, _ = full.size
                if sha(crop_p) == sha(full_p) or crop.size == full.size:
                    errors.append(f"{where} 확대본이 전체본과 같아요 (영역을 잘라내지 않음): {crop_p.name}")
                if fw < FULL_MIN_W:
                    errors.append(f"{where} 전체본 폭 {fw}px < {FULL_MIN_W}px: {full_p.name}")

            if exc:
                exceptions.append(f"{where} {crop_p.name}: {exc.group(1)}")
            else:
                if not (CROP_MIN_W <= cw <= CROP_MAX_W):
                    errors.append(f"{where} 확대본 폭 {cw}px (기준 {CROP_MIN_W}~{CROP_MAX_W}px): {crop_p.name}")
                if abs((cw / ch) / RATIO - 1) > RATIO_TOL:
                    errors.append(f"{where} 확대본 비율 {cw}x{ch} (기준 16:10 ±3%): {crop_p.name}")

            wr = white_ratio(crop)
            if wr >= BLANK_FAIL_RATIO:
                errors.append(f"{where} 거의 흰 화면이에요 ({wr:.0%}): {crop_p.name}")
            tiles = white_tiles(crop)
            if tiles:
                warns.append(f"{where} 흰 덩어리(로딩 중 의심) {', '.join(tiles)}: {crop_p.name}")

    total = 0
    for p in sorted(img_dir.glob("*.webp")):
        sz = p.stat().st_size
        total += sz
        if sz > MAX_KB * 1024:
            errors.append(f"용량 {sz // 1024}KB > {MAX_KB}KB: {p.name}")
    if total > MAX_TOTAL_MB * 1024 * 1024:
        errors.append(f"전체 용량 {total / 1048576:.1f}MB > {MAX_TOTAL_MB}MB")

    print("=== 도움말 캡처 이미지 점검 (지시서 2-3·2-4) ===")
    print(f"점검한 단계 그림: {len(seen)}개 / 전체 용량 {total / 1048576:.1f}MB")
    for e in errors:
        print(f"[ERR]  {e}")
    for w in warns:
        print(f"[WARN] {w}")
    for x in exceptions:
        print(f"[EXC]  {x}")
    if args.json:
        args.json.write_text(json.dumps({"errors": errors, "warnings": warns, "exceptions": exceptions}, ensure_ascii=False, indent=2), encoding="utf-8")
    if errors:
        print(f"\n[FAIL] 오류 {len(errors)}건 (경고 {len(warns)}건은 눈으로 확인)")
        return 1
    print(f"\n[PASS] 이미지 점검 통과 (경고 {len(warns)}건은 눈으로 확인)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
