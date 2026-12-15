#!/usr/bin/env python3
"""
요소 id · data 속성 회귀 점검 (지시서 4-2)

JS는 요소의 id와 data-* 속성으로 버튼을 찾는다. 작업 중에 이 값이 지워지거나 이름이 바뀌면
버튼이 조용히 동작하지 않게 된다. 이 스크립트는 작업 전 기준(baseline)과 지금 코드를 비교한다.

점검 내용:
  1. 기준에 있던 id가 사라졌는가            → 1건이라도 있으면 실패
  2. 기준에 있던 data-* 속성 이름이 사라졌는가 → 1건이라도 있으면 실패
  3. JS가 찾는 id( $('x'), getElementById('x') ) 중 HTML·JS 어디에도 없는 id가 기준보다 늘었는가 → 늘면 실패
  새로 추가된 id·data 속성은 정보로만 보여준다.

실행 예:
  # 작업 시작 전에 한 번: 기준 저장
  python scripts/checks/check_ids.py --save-baseline scripts/checks/baseline/ids_before.json
  # 작업 후: 비교
  python scripts/checks/check_ids.py --baseline scripts/checks/baseline/ids_before.json

기준 파일은 코드를 고치기 전에 --save-baseline으로 직접 만든다.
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

ID_RE = re.compile(r"""(?<![-\w])id\s*=\s*["']([^"'$<>{}\s]+)["']""")
DATA_RE = re.compile(r"""\b(data-[a-z0-9-]+)\s*=""")
JS_LOOKUP_RE = re.compile(r"""(?:\$|getElementById)\(\s*['"]([A-Za-z0-9_-]+)['"]\s*\)""")
JS_QS_ID_RE = re.compile(r"""querySelector(?:All)?\(\s*['"]#([A-Za-z0-9_-]+)""")
JS_DATASET_RE = re.compile(r"""dataset\.([a-zA-Z0-9]+)""")


def camel_to_data(name: str) -> str:
    """dataset.helpId → data-help-id"""
    return "data-" + re.sub(r"([A-Z])", lambda m: "-" + m.group(1).lower(), name)


def extract(root: Path) -> dict:
    gui = root / "gui"
    html = (gui / "index.html").read_text(encoding="utf-8")
    js = (gui / "app.js").read_text(encoding="utf-8")
    both = html + "\n" + js
    ids = sorted(set(ID_RE.findall(both)))
    data_attrs = set(DATA_RE.findall(both))
    data_attrs |= {camel_to_data(n) for n in JS_DATASET_RE.findall(js)}
    lookups = set(JS_LOOKUP_RE.findall(js)) | set(JS_QS_ID_RE.findall(js))
    dangling = sorted(lookups - set(ids))
    return {"ids": ids, "dataAttrs": sorted(data_attrs), "danglingLookups": dangling}


def main() -> int:
    ap = argparse.ArgumentParser(description="요소 id · data 속성 회귀 점검")
    ap.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="저장소 루트")
    ap.add_argument("--save-baseline", type=Path, help="지금 상태를 기준 파일로 저장하고 끝냄")
    ap.add_argument("--baseline", type=Path, help="비교할 기준 파일")
    args = ap.parse_args()

    cur = extract(args.root.resolve())

    if args.save_baseline:
        args.save_baseline.parent.mkdir(parents=True, exist_ok=True)
        args.save_baseline.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[OK] 기준 저장: {args.save_baseline} (id {len(cur['ids'])}개, data 속성 {len(cur['dataAttrs'])}개)")
        return 0

    if not args.baseline:
        print("[ERROR] --baseline 또는 --save-baseline 중 하나를 지정하세요.", file=sys.stderr)
        return 2

    base = json.loads(args.baseline.read_text(encoding="utf-8"))
    removed_ids = sorted(set(base["ids"]) - set(cur["ids"]))
    removed_data = sorted(set(base["dataAttrs"]) - set(cur["dataAttrs"]))
    added_ids = sorted(set(cur["ids"]) - set(base["ids"]))
    added_data = sorted(set(cur["dataAttrs"]) - set(base["dataAttrs"]))
    new_dangling = sorted(set(cur["danglingLookups"]) - set(base.get("danglingLookups", [])))

    print("=== 요소 id · data 속성 회귀 점검 (지시서 4-2) ===")
    print(f"기준: id {len(base['ids'])}개 / data 속성 {len(base['dataAttrs'])}개")
    print(f"현재: id {len(cur['ids'])}개 / data 속성 {len(cur['dataAttrs'])}개")
    failed = False
    for label, items in (("삭제된 id", removed_ids), ("삭제된 data 속성", removed_data), ("새로 생긴 '찾을 수 없는 id' 참조", new_dangling)):
        status = "PASS" if not items else "FAIL"
        failed |= bool(items)
        print(f"[{status}] {label}: {len(items)}건" + (f" → {items}" if items else ""))
    print(f"[INFO] 추가된 id: {len(added_ids)}건" + (f" → {added_ids[:30]}" if added_ids else ""))
    print(f"[INFO] 추가된 data 속성: {len(added_data)}건" + (f" → {added_data}" if added_data else ""))
    print("\n[FAIL] 기존 요소가 사라졌거나 끊어진 참조가 생겼어요" if failed else "\n[PASS] id · data 속성 회귀 없음")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
