#!/usr/bin/env python3
"""
완료 조건 자동 점검을 한 번에 실행한다.

  1. 검사기 자체 점검      : python scripts/help_lint.py --selftest
  2. 문서 규칙 (ASD-STE100) : python scripts/help_lint.py --check-images
  3. UI 디자인 규칙        : python scripts/checks/ui_checks.py
  4. id · data 속성 회귀   : python scripts/checks/check_ids.py --baseline <기준 파일>
  5. 도움말 캡처 이미지    : python scripts/checks/help_image_check.py

실행 예:
  python scripts/checks/run_all.py
  python scripts/checks/run_all.py --baseline scripts/checks/baseline/ids_before.json
  python scripts/checks/run_all.py --skip images      # 캡처를 다시 찍기 전이면 이미지 점검 건너뛰기

결과는 scripts/checks/reports/ 에 JSON으로 저장하고, 하나라도 실패하면 종료 코드 1을 돌려준다.
"""
import argparse
import subprocess
import sys
from pathlib import Path

# Windows 콘솔·파이프(cp949)에서 한글·기호가 깨지지 않도록 UTF-8로 출력
for _s in (sys.stdout, sys.stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parents[2]
CHECKS = Path(__file__).resolve().parent
REPORTS = CHECKS / "reports"
DEFAULT_BASELINE = CHECKS / "baseline" / "ids_before.json"  # 4-3의 1번에서 저장한 기준


def run(name: str, cmd: list[str]) -> bool:
    print(f"\n{'=' * 70}\n▶ {name}\n  $ {' '.join(cmd)}\n{'=' * 70}", flush=True)
    rc = subprocess.run(cmd, cwd=ROOT).returncode
    print(f"→ {'통과' if rc == 0 else '실패'} (종료 코드 {rc})", flush=True)
    return rc == 0


def main() -> int:
    ap = argparse.ArgumentParser(description="완료 조건 자동 점검 일괄 실행")
    ap.add_argument("--baseline", type=Path, default=DEFAULT_BASELINE, help="id·data 속성 기준 파일")
    ap.add_argument("--skip", nargs="*", default=[], choices=["selftest", "lint", "ui", "ids", "images"])
    args = ap.parse_args()

    REPORTS.mkdir(exist_ok=True)
    py = sys.executable
    plan = [
        ("selftest", "검사기 자체 점검", [py, "scripts/help_lint.py", "--selftest"]),
        ("lint", "문서 규칙 (ASD-STE100 한국어 적용판)", [py, "scripts/help_lint.py", "--check-images", "--json", str(REPORTS / "help_lint.json")]),
        ("ui", "UI 디자인 규칙 (지시서 4-2)", [py, str(CHECKS / "ui_checks.py"), "--json", str(REPORTS / "ui_checks.json")]),
        ("ids", "id · data 속성 회귀 (지시서 4-2)", [py, str(CHECKS / "check_ids.py"), "--baseline", str(args.baseline)]),
        ("images", "도움말 캡처 이미지 (지시서 2-4)", [py, str(CHECKS / "help_image_check.py"), "--json", str(REPORTS / "help_images.json")]),
    ]
    results = []
    for key, name, cmd in plan:
        if key in args.skip:
            results.append((name, None))
            continue
        results.append((name, run(name, cmd)))

    print(f"\n{'=' * 70}\n요약\n{'=' * 70}")
    failed = False
    for name, ok in results:
        mark = "건너뜀" if ok is None else ("통과" if ok else "실패")
        failed |= ok is False
        print(f"  [{mark}] {name}")
    print("\n[FAIL] 완료 조건을 만족하지 않아요" if failed else "\n[PASS] 자동 점검 모두 통과")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
