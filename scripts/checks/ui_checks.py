#!/usr/bin/env python3
"""
UI 디자인 규칙 자동 점검 (지시서 4-2)

점검 항목 (모두 0건이어야 통과):
  1. 이모지          : gui/index.html, gui/app.js 안의 이모지
  2. font-size       : styles.css·app.js에서 토큰(var(--fs-*)) 대신 숫자로 쓴 글자 크기
  3. border-radius   : 토큰(var(--r-*)) 또는 50% 대신 숫자로 쓴 라운드
  4. gradient        : styles.css의 그라데이션
  5. 인라인 스타일   : app.js 템플릿 문자열의 style="..." 안에 color·font-·background 하드코딩

:root { ... } 블록 안의 토큰 정의는 점검에서 제외한다.
app.js의 영상 팔레트 데이터(객체 안 hex 값)는 style="..." 밖에 있으므로 점검 대상이 아니다.

실행 예:
  python scripts/checks/ui_checks.py
  python scripts/checks/ui_checks.py --root C:/work/recap-studio --json ui_report.json
"""
import argparse
import json
import re
import sys
from pathlib import Path

# Windows 콘솔·파이프(cp949)에서 한글·기호가 깨지지 않도록 UTF-8로 출력
for _s in (sys.stdout, sys.stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")

DEFAULT_ROOT = Path(__file__).resolve().parents[2]

# 이모지 범위: 그림 문자, 기호·화살표 장식, 체크/엑스 표시, 변형 선택자
EMOJI_RE = re.compile(
    "[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U00002B50\U00002B55\U0001F000-\U0001F2FF\uFE0F]"
)
FONT_SIZE_RE = re.compile(r"font-size\s*:\s*[0-9.]+\s*(?:px|rem|em)\b")
RADIUS_RE = re.compile(r"border-radius\s*:\s*([^;\"'}]+)")
GRADIENT_RE = re.compile(r"gradient\s*\(")
INLINE_STYLE_RE = re.compile(r"style=\"([^\"]*)\"")
INLINE_BAD_RE = re.compile(r"(?:^|;)\s*(?:color|background(?:-color)?|font-[a-z-]+)\s*:")
# 인라인 스타일에서 허용하는 값: 토큰(var(--...)) 또는 템플릿 변수(${...})만 쓴 경우
INLINE_ALLOWED_VALUE_RE = re.compile(r":\s*(?:var\(--[a-z0-9-]+\)|\$\{[^}]+\})\s*$")


def strip_root_blocks(css: str) -> str:
    """:root { ... } 블록을 같은 줄 수의 빈 줄로 바꿔서 줄 번호를 유지한다."""
    out = []
    depth = 0
    in_root = False
    for line in css.splitlines():
        if not in_root and re.match(r"\s*:root\s*\{", line):
            in_root = True
            depth = line.count("{") - line.count("}")
            out.append("")
            if depth <= 0:
                in_root = False
            continue
        if in_root:
            depth += line.count("{") - line.count("}")
            out.append("")
            if depth <= 0:
                in_root = False
            continue
        out.append(line)
    return "\n".join(out)


def scan(path: Path, text: str, pattern: re.Pattern, ok=None):
    """패턴에 걸린 줄을 (파일, 줄 번호, 내용)으로 돌려준다. ok(match)가 True면 통과로 본다."""
    hits = []
    for i, line in enumerate(text.splitlines(), 1):
        for m in pattern.finditer(line):
            if ok and ok(m):
                continue
            hits.append({"file": path.name, "line": i, "text": line.strip()[:160]})
            break
    return hits


def radius_ok(m: re.Match) -> bool:
    val = m.group(1).strip()
    parts = val.split()
    return all(p.startswith("var(--r-") or p in ("50%", "0", "inherit", "unset", "initial", "none") or p.startswith("${") for p in parts)


def check(root: Path) -> dict:
    gui = root / "gui"
    html_p, css_p, js_p = gui / "index.html", gui / "styles.css", gui / "app.js"
    for p in (html_p, css_p, js_p):
        if not p.is_file():
            print(f"[ERROR] 파일이 없어요: {p}", file=sys.stderr)
            sys.exit(2)
    html = html_p.read_text(encoding="utf-8")
    css = strip_root_blocks(css_p.read_text(encoding="utf-8"))
    js = js_p.read_text(encoding="utf-8")

    results = {}
    results["1_emoji"] = scan(html_p, html, EMOJI_RE) + scan(js_p, js, EMOJI_RE)
    results["2_font_size"] = scan(css_p, css, FONT_SIZE_RE) + scan(js_p, js, FONT_SIZE_RE)
    results["3_radius"] = scan(css_p, css, RADIUS_RE, ok=radius_ok) + scan(js_p, js, RADIUS_RE, ok=radius_ok)
    results["4_gradient"] = scan(css_p, css, GRADIENT_RE)

    inline_hits = []
    for i, line in enumerate(js.splitlines(), 1):
        for m in INLINE_STYLE_RE.finditer(line):
            for decl in m.group(1).split(";"):
                decl = decl.strip()
                if not decl:
                    continue
                if INLINE_BAD_RE.search(";" + decl) and not INLINE_ALLOWED_VALUE_RE.search(decl):
                    inline_hits.append({"file": js_p.name, "line": i, "text": decl[:160]})
    results["5_inline_style"] = inline_hits
    return results


def main() -> int:
    ap = argparse.ArgumentParser(description="UI 디자인 규칙 자동 점검 (지시서 4-2)")
    ap.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="저장소 루트 (기본: 이 파일 기준 두 단계 위)")
    ap.add_argument("--json", type=Path, help="결과를 JSON 파일로도 저장")
    ap.add_argument("--show", type=int, default=10, help="항목마다 보여줄 위반 줄 수 (기본 10)")
    args = ap.parse_args()

    results = check(args.root.resolve())
    labels = {
        "1_emoji": "이모지",
        "2_font_size": "토큰 밖 font-size",
        "3_radius": "토큰 밖 border-radius",
        "4_gradient": "gradient",
        "5_inline_style": "app.js 인라인 색상·글꼴",
    }
    print("=== UI 디자인 규칙 자동 점검 (지시서 4-2) ===")
    failed = False
    for key, hits in results.items():
        status = "PASS" if not hits else "FAIL"
        failed |= bool(hits)
        print(f"[{status}] {labels[key]}: {len(hits)}건")
        for h in hits[: args.show]:
            print(f"    - {h['file']}:{h['line']}  {h['text']}")
        if len(hits) > args.show:
            print(f"    … 외 {len(hits) - args.show}건")

    if args.json:
        args.json.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n[FAIL] UI 규칙 위반이 있어요" if failed else "\n[PASS] UI 규칙 자동 점검 통과")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
