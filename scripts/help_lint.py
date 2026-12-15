#!/usr/bin/env python3
"""
ASD-STE100 Issue 9 한국어 적용판 도움말 문서 규칙 검사기 (help_lint.py) — v2

규칙: R1~R5, R7~R12, R14, R15 자동 측정 및 보고서 출력.
기준: 전체 >= 80%, R1/R3/R11 >= 95%, 경고문 == 100%.

v2 변경 사항 (v2.8.0 설치본의 help_lint.py 기반):
  1. 높임 연결형 지시문 검출: "설정하시려면 … 누르시면 …"처럼 '~세요'로 끝나지 않는 지시도
     절차문으로 판정해 R1·R3를 적용한다.
  2. R12 모호 표현 보강: '~ㄹ 수도 있다' 일반형, '경우에 따라', '~하는 게 좋아요' 같은 권유형.
  3. R11 보강: 위험 내용(백업, 되돌릴 수 없음, 확인 없이 등)이 경고·주의 상자 밖에 있으면 위반.
  4. --selftest: 일부러 틀린 예문을 검사해서, 검사기가 위반을 놓치면 실패한다.
     (검사기를 느슨하게 고쳐서 통과시키는 것을 막기 위함)
  5. --root, --json, --max-img-kb, --max-total-mb 옵션 추가.

실행 예:
  python scripts/help_lint.py                 # 문서 검사
  python scripts/help_lint.py --check-images  # 이미지 크기·링크 함께 검사
  python scripts/help_lint.py --selftest      # 검사기 자체 점검
"""
import argparse
import json
import re
import sys
import tempfile
from pathlib import Path

# Windows 콘솔·파이프(cp949)에서 한글·기호가 깨지지 않도록 UTF-8로 출력
for _s in (sys.stdout, sys.stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
HELP_DIR = ROOT / "gui/help"
CONTENT_DIR = HELP_DIR / "content"
CATALOG_PATH = HELP_DIR / "catalog.json"
GLOSSARY_PATH = HELP_DIR / "glossary.md"
IMG_DIR = HELP_DIR / "img"

# 이미지 용량 기준 (지시서 2-3: 2x 확대 캡처 때문에 상향)
MAX_IMG_KB = 400
MAX_TOTAL_MB = 25


def set_root(root: Path) -> None:
    """검사 대상 저장소 루트를 바꾼다 (자체 점검·다른 폴더 검사용)."""
    global ROOT, HELP_DIR, CONTENT_DIR, CATALOG_PATH, GLOSSARY_PATH, IMG_DIR
    ROOT = root
    HELP_DIR = ROOT / "gui/help"
    CONTENT_DIR = HELP_DIR / "content"
    CATALOG_PATH = HELP_DIR / "catalog.json"
    GLOSSARY_PATH = HELP_DIR / "glossary.md"
    IMG_DIR = HELP_DIR / "img"

ALLOWED_SYSTEM_BUTTONS = {
    "폴더 선택",
    "열기",
    "설치 방법",
    "명령 복사",
    "다시 확인",
    "복사",
}

VAGUE_PATTERNS = [
    (r"적당히", "모호어 '적당히' 금지 (R12)"),
    (r"대부분", "모호어 '대부분' 금지 (R12)"),
    (r"약간", "모호어 '약간' 금지 (R12)"),
    (r"가능하면", "모호어 '가능하면' 금지 (R12)"),
    (r"할 수도 있", "불확실 표현 '~할 수도 있다' 금지 (R12)"),
    (r"여러\s*가지", "모호어 '여러 가지' 금지 (R12)"),
    (r"어느\s*정도", "모호어 '어느 정도' 금지 (R12)"),
    (r"(?<![가-힣a-zA-Z])등(?=[을를이가에의]|$|\s|[,.])", "열거어 '등' 대신 구체 대상을 쓰세요 (R12)"),
    # v2 보강
    (r"수도\s*있", "불확실 표현 '~ㄹ 수도 있다' 금지 (R12)"),
    (r"경우에\s*따라", "모호어 '경우에 따라' 대신 조건을 구체적으로 쓰세요 (R12)"),
    (r"(?:게|것이|편이)\s*(?:좋아요|좋습니다|좋겠|나아요|낫습니다)", "권유형 '~하는 게 좋아요' 대신 지시문 '~하세요'로 쓰세요 (R12)"),
]

# v2: '~세요'로 끝나지 않지만 실제로는 지시인 높임 연결형 (절차문으로 판정)
HONORIFIC_INSTRUCTION = re.compile(
    r"(?:하|누르|고르|선택하|입력하|설정하|클릭하|저장하|여|열|닫|확인하|실행하|설치하)"
    r"(?:시려면|시고|시면|신\s*(?:후|뒤|다음)|시기\s*바랍|시길)"
)
# v2: 한 문장 안에서 지시 동작을 잇는 연결 어미 (R3 보강)
CHAINED_INSTRUCTION = re.compile(
    r"(?:시고|신\s*(?:후|뒤)|하고|누르고|고르고|입력하고|연\s*뒤|열고|닫고|선택하고)\s+.*(?:세요|시면|십시오|됩니다|돼요)"
)
# v2: 경고 상자 밖에 나오면 안 되는 위험 내용 (R11 보강)
RISK_PATTERNS = [
    r"백업",
    r"되돌릴\s*수\s*없",
    r"복구할\s*수\s*없",
    r"확인\s*(?:을\s*)?(?:받지\s*않고|없이)",
    r"영구(?:적으로)?\s*(?:삭제|지워)",
    # 설치 프로그램 덮어쓰기는 제외하고, 사용자 데이터 덮어쓰기만 위험으로 본다
    r"(?:파일|프로젝트|영상|폴더|설정|소재|사진)\S*\s*(?:을|를|이|가)?\s*(?:덮어써|덮어쓰)",
]

PASSIVE_PATTERNS = [
    r"되어지",
    r"하게\s*되",
    r"됩니다",
    r"되어요",
    r"만들어지",
    r"바뀌게\s*되",
]

DOUBLE_NEG_PATTERNS = [
    r"않지\s*않",
    r"없지\s*않",
    r"못하지\s*않",
    r"아니지\s*않",
    r"불가능하지\s*않",
    r"않을\s*수\s*없",
]

PAST_TENSE_PATTERNS = [
    r"(?:했|됐|였|났|갔|봤|섰|줬)어요[.!?]?$",
    r"(?:했|됐|였|났|갔|봤|섰|줬)습니다[.!?]?$",
]

# R7 용어집의 주요 금지 동의어 (표 파싱 결과와 병합)
DEFAULT_FORBIDDEN_SYNONYMS = [
    ("클릭", "누르다"),
    ("탭하", "누르다"),
    ("프리뷰", "미리보기"),
    ("렌더링", "내보내기"),
    ("워크스페이스", "작업 폴더"),
    ("출력 폴더", "저장 위치"),
    ("아웃풋 경로", "저장 위치"),
    ("아스펙트", "화면 비율"),
    ("세이프 존", "안전 영역"),
    ("트랜지션", "전환 효과"),
    ("어시스턴트", "제작 도우미"),
    ("인스펙터", "버튼 설명 모드"),
]


def load_glossary_forbidden() -> list[tuple[str, str]]:
    pairs = list(DEFAULT_FORBIDDEN_SYNONYMS)
    seen = {p[0] for p in pairs}
    if not GLOSSARY_PATH.is_file():
        return pairs
    for line in GLOSSARY_PATH.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s.startswith("|") or s.startswith("| 쓸 말") or s.startswith("|---"):
            continue
        cols = [c.strip() for c in s.strip("|").split("|")]
        if len(cols) < 2:
            continue
        good = cols[0]
        raw_bad = re.sub(r"\([^)]*\)", "", cols[1])
        for tok in raw_bad.split(","):
            bad = tok.strip()
            # '선택하다', 'AI' 같은 다의어·고유어·영어 약어는 문맥 오탐이 큰 일반 단어만 제외하고 엄격 체크
            if not bad or len(bad) < 2 or bad in ("등", "저장", "출력", "자료"):
                continue
            stem = bad[:-1] if bad.endswith("다") and len(bad) >= 3 else bad
            if stem not in seen:
                seen.add(stem)
                pairs.append((stem, good))
    return pairs


def load_catalog_button_names() -> set[str]:
    if not CATALOG_PATH.is_file():
        return set(ALLOWED_SYSTEM_BUTTONS)
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    names = {v.get("name", "").strip() for v in data.values() if isinstance(v, dict)}
    return names | ALLOWED_SYSTEM_BUTTONS


def count_eojeols(sentence: str) -> int:
    # R1/R2: 명령어(`...`), 버튼명(**[... ]**), 이름(**...**), 숫자+단위를 각각 1어절로 계산
    s = re.sub(r"<!--.*?-->", "", sentence)
    s = re.sub(r"`[^`]+`", " CMD ", s)
    s = re.sub(r"\*\*\[[^\]]+\]\*\*", " BTN ", s)
    s = re.sub(r"\*\*[^*]+\*\*", " UI ", s)
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r" \1 ", s)
    s = re.sub(r"\d+(?:\.\d+)?\s*(?:초|분|px|KB|MB|ms|Hz|kHz|LUFS|dBTP|%|배|개|장|회|어절)", " NUM ", s)
    tokens = [t for t in s.split() if t.strip(".,!?:;()[]{}\"'")]
    return len(tokens)


def strip_code_and_urls(sentence: str) -> str:
    s = re.sub(r"`[^`]+`", "", sentence)
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    s = re.sub(r"https?://\S+", "", s)
    return s


def split_sentences(text: str) -> list[str]:
    # 약어/소수점/버전 번호 보호 후 문장 분리
    protected = text.replace("v2.8", "v2_8").replace("Node.js", "Node_js")
    parts = re.split(r"(?<=[.!?])\s+", protected.strip())
    out = []
    for p in parts:
        p = p.replace("v2_8", "v2.8").replace("Node_js", "Node.js").strip()
        if p:
            out.append(p)
    return out


def lint_file(md_path: Path, catalog_names: set[str], forbidden_syns: list[tuple[str, str]]):
    lines = md_path.read_text(encoding="utf-8").splitlines()
    rel_name = md_path.name
    rule_stats: dict[str, list[int]] = {
        r: [0, 0] for r in ["R1", "R2", "R3", "R4", "R5", "R7", "R8", "R9", "R10", "R11", "R12", "R14", "R15"]
    }
    violations = []
    exceptions = []
    warn_checks = [0, 0]  # [passed, total]

    def record(rule: str, passed: bool, lineno: int, msg: str, sent: str, exc_reason: str | None):
        rule_stats[rule][1] += 1
        if passed:
            rule_stats[rule][0] += 1
        else:
            violations.append({
                "file": rel_name,
                "line": lineno,
                "rule": rule,
                "message": msg,
                "sentence": sent,
                "exception": exc_reason,
            })
            if exc_reason:
                exceptions.append({
                    "file": rel_name,
                    "line": lineno,
                    "rule": rule,
                    "reason": exc_reason,
                    "sentence": sent,
                })

    in_code = False
    para_sentences = 0
    para_start_line = 0
    last_warn_line = -999
    has_seen_step_since_warn = False

    def flush_paragraph():
        nonlocal para_sentences, para_start_line
        if para_sentences > 0:
            record(
                "R9",
                para_sentences <= 6,
                para_start_line,
                f"문단이 {para_sentences}문장이에요 (6문장 이하 필요)",
                f"(문단 시작 줄 {para_start_line})",
                None,
            )
            para_sentences = 0
            para_start_line = 0

    for lineno, raw_line in enumerate(lines, 1):
        stripped = raw_line.strip()
        if stripped.startswith("```"):
            flush_paragraph()
            in_code = not in_code
            continue
        if in_code:
            continue
        if not stripped or stripped in ("---", "***") or stripped.startswith("<!--") or stripped.startswith("#") or stripped.startswith("|") or (stripped.startswith("![") and stripped.endswith(")")):
            flush_paragraph()
            continue

        # 예외 주석 추출
        exc_m = re.search(r"<!--\s*ste-exception:\s*(.+?)\s*-->", stripped)
        exc_reason = exc_m.group(1) if exc_m else None
        clean_line = re.sub(r"<!--\s*ste-exception:.*?-->", "", stripped).strip()

        is_blockquote_warn = stripped.startswith(">") and ("경고:" in stripped or "주의:" in stripped)
        if is_blockquote_warn:
            flush_paragraph()
            warn_body = re.sub(r"^>\s*\*\*(?:경고|주의):\*\*\s*", "", clean_line)
            warn_sents = split_sentences(warn_body)
            last_warn_line = lineno
            has_seen_step_since_warn = False
            # R11: 첫 문장은 ~하세요 명령형 + 둘째 문장은 이유(2문장 이상)
            r11_ok = len(warn_sents) >= 2 and warn_sents[0].rstrip(".!?").endswith("하세요")
            record("R11", r11_ok, lineno, "경고·주의는 첫 문장이 '~하세요' 짧은 명령이고 다음 문장이 이유여야 해요", warn_body, exc_reason)

            warn_all_ok = r11_ok
            for ws in warn_sents:
                eo = count_eojeols(ws)
                if eo > 25:
                    warn_all_ok = False
                plain = strip_code_and_urls(ws)
                for pat, _ in VAGUE_PATTERNS:
                    if re.search(pat, plain):
                        warn_all_ok = False
            warn_checks[1] += 1
            if warn_all_ok:
                warn_checks[0] += 1
            continue

        # 일반 인용문 > **참고:** 등
        if stripped.startswith(">"):
            clean_line = re.sub(r"^>\s*", "", clean_line)

        is_numbered = bool(re.match(r"^\d+\.\s+", clean_line))
        is_indented_result = raw_line.startswith("   ") and clean_line.startswith("결과:")
        is_bullet = clean_line.startswith("- ")

        if is_numbered:
            flush_paragraph()
            has_seen_step_since_warn = True
            step_body = re.sub(r"^\d+\.\s+", "", clean_line)
            step_sents = split_sentences(step_body)
            # R10: 번호 목록 한 단계 = 지시 1개 + 선택적 결과: 문장
            r10_ok = len(step_sents) == 1 or (len(step_sents) == 2 and step_sents[1].startswith("결과:"))
            record("R10", r10_ok, lineno, "번호 단계는 지시 1문장과 선택적 '결과:' 1문장만 쓰세요", step_body, exc_reason)
            target_sents = step_sents
        elif is_indented_result:
            has_seen_step_since_warn = True
            target_sents = split_sentences(clean_line)
        elif is_bullet:
            flush_paragraph()
            target_sents = split_sentences(clean_line[2:])
        else:
            target_sents = split_sentences(clean_line)
            if not para_sentences:
                para_start_line = lineno
            para_sentences += len(target_sents)

        # 경고 배치 역전 검사 (경고가 단계 바로 뒤 '주의:' 로 나온 경우 검출)
        if last_warn_line > 0 and has_seen_step_since_warn and ("**경고:**" in clean_line or "**주의:**" in clean_line):
            record("R11", False, lineno, "경고·주의는 해당 단계 앞에 두세요", clean_line, exc_reason)

        for sent in target_sents:
            # 1글자 이하 또는 URL 단독 줄 스킵
            if not sent or sent.startswith("http") or sent.startswith("!["):
                continue
            plain = strip_code_and_urls(sent)
            eo = count_eojeols(sent)
            ended = sent.rstrip(".!?\"'")
            # v2: 높임 연결형 지시("설정하시려면 … 누르시면 …")도 절차문으로 판정
            honorific_hits = HONORIFIC_INSTRUCTION.findall(plain)
            is_proc = ended.endswith("세요") or ended.endswith("십시오") or bool(honorific_hits)

            # R1 / R2: 어절 수
            if is_proc:
                record("R1", eo <= 20, lineno, f"절차 문장 {eo}어절 (20어절 이하 필요)", sent, exc_reason)
            else:
                record("R2", eo <= 25, lineno, f"설명 문장 {eo}어절 (25어절 이하 필요)", sent, exc_reason)

            # R3: 한 문장에 지시 1개
            if is_proc:
                multi_imp = (
                    len(re.findall(r"세요", plain)) >= 2
                    or bool(re.search(r"(?:하고|한 뒤|한 후|누르고|고르고|입력하고)\s+.*세요", plain))
                    or bool(CHAINED_INSTRUCTION.search(plain))
                    or len(honorific_hits) >= 2
                )
                record("R3", not multi_imp, lineno, "한 문장에 지시가 2개 이상 들어 있어요", sent, exc_reason)

            # R11 (v2): 위험 내용은 경고·주의 상자 안에 써야 한다
            risk_hit = next((p for p in RISK_PATTERNS if re.search(p, plain)), None)
            if risk_hit:
                record(
                    "R11",
                    False,
                    lineno,
                    "위험 내용(백업·되돌릴 수 없음·확인 없이 등)은 해당 단계 앞의 '> **경고:**' 상자로 옮기세요",
                    sent,
                    exc_reason,
                )

            # R4: 어조 일관성 (~하세요 / ~해요 / 결과:)
            if not (len(target_sents) == 1 and ":" in sent and not sent.endswith(".")):
                r4_bad = bool(re.search(r"(?:하십시오|바랍니다|합니다|습니다)[.!?]?$", plain))
                r4_ok = (not r4_bad) and (is_proc or ended.endswith(("해요", "돼요", "예요", "이에요", "어요", "아요", "나요", "죠", "져요", "줘요", "써요", "와요", "가요", "봐요")) or sent.startswith("결과:") or is_bullet)
                record("R4", r4_ok, lineno, "절차는 '~하세요', 설명은 '~해요'로 통일하세요", sent, exc_reason)

            # R5: 능동문
            r5_bad = any(re.search(p, plain) for p in PASSIVE_PATTERNS)
            record("R5", not r5_bad, lineno, "피동형 대신 능동형으로 쓰세요", sent, exc_reason)

            # R7: 용어집 금지어 (화면 UI 버튼/탭 이름 자체와 'OpenAI'/'Google AI' 고유 브랜드명 제외)
            plain_for_syn = re.sub(r"\*\*\[[^\]]+\]\*\*", " ", plain)
            plain_for_syn = re.sub(r"\*\*[^*]+\*\*", " ", plain_for_syn)
            plain_for_syn = re.sub(r"\bOpenAI\b|Google AI", " ", plain_for_syn)
            syn_hit = None
            for bad, good in forbidden_syns:
                if bad == "AI":
                    if re.search(r"(?<![A-Za-z])AI(?![A-Za-z])", plain_for_syn):
                        syn_hit = (bad, good)
                        break
                elif bad == "내보내":
                    # 설정/문서 저장을 '내보내'라고 쓸 때만 제한 (영상 파일 '내보내기' 제외)
                    continue
                elif bad in plain_for_syn:
                    syn_hit = (bad, good)
                    break
            record(
                "R7",
                syn_hit is None,
                lineno,
                f"용어집 금지어 '{syn_hit[0]}' 대신 '{syn_hit[1]}'를 쓰세요" if syn_hit else "",
                sent,
                exc_reason,
            )

            # R8: 버튼 이름 **[이름]** 확인
            btn_refs = re.findall(r"\*\*\[([^\]]+)\]\*\*", sent)
            unknown_btns = [b for b in btn_refs if b not in catalog_names]
            record(
                "R8",
                len(unknown_btns) == 0,
                lineno,
                f"catalog.json에 없는 버튼 이름 표기: {unknown_btns}" if unknown_btns else "",
                sent,
                exc_reason,
            )

            # R12: 모호어 금지
            vague_hit = None
            for pat, vmsg in VAGUE_PATTERNS:
                if re.search(pat, plain):
                    vague_hit = vmsg
                    break
            record("R12", vague_hit is None, lineno, vague_hit or "", sent, exc_reason)

            # R14: 이중 부정 금지
            dn_bad = any(re.search(p, plain) for p in DOUBLE_NEG_PATTERNS)
            record("R14", not dn_bad, lineno, "이중 부정을 긍정 표현으로 바꾸세요", sent, exc_reason)

            # R15: 현재형
            past_bad = any(re.search(p, plain) for p in PAST_TENSE_PATTERNS)
            record("R15", not past_bad, lineno, "시제는 현재형으로 쓰세요", sent, exc_reason)

    flush_paragraph()
    return rule_stats, warn_checks, violations, exceptions


def check_images() -> list[str]:
    errs = []
    if not IMG_DIR.is_dir():
        return [f"이미지 폴더가 없습니다: {IMG_DIR}"]
    webp_files = sorted(IMG_DIR.glob("*.webp"))
    if not webp_files:
        return ["gui/help/img/*.webp 파일이 0개입니다"]
    total_bytes = 0
    for p in webp_files:
        sz = p.stat().st_size
        total_bytes += sz
        hdr = p.read_bytes()[:12]
        if len(hdr) < 12 or hdr[:4] != b"RIFF" or hdr[8:12] != b"WEBP":
            errs.append(f"유효하지 않은 WebP 헤더: {p.name}")
        if sz > MAX_IMG_KB * 1024:
            errs.append(f"이미지 크기 {MAX_IMG_KB}KB 초과 ({sz // 1024}KB): {p.name}")
    if total_bytes > MAX_TOTAL_MB * 1024 * 1024:
        errs.append(f"전체 이미지 크기 {MAX_TOTAL_MB}MB 초과 ({total_bytes / (1024*1024):.2f}MB)")

    # 마크다운 내 모든 이미지 링크 검증
    for md in sorted(CONTENT_DIR.glob("*.md")):
        txt = md.read_text(encoding="utf-8")
        for m in re.finditer(r"!\[[^\]]*\]\(([^)]+)\)", txt):
            rel = m.group(1).strip()
            resolved = (md.parent / rel).resolve()
            if not resolved.is_file():
                errs.append(f"{md.name}: 깨진 이미지 링크 {rel}")
    return errs


SELFTEST_BAD = """# 자체 점검용 나쁜 예시

저장 위치를 설정하시려면 상단의 폴더 찾아보기 버튼을 클릭하신 후 원하시는 폴더를 선택하시고 확인을 누르시면 해당 경로가 자동으로 입력되게 됩니다.

1. **[폴더 찾아보기]**를 누르고 폴더를 고르세요.
2. 렌더링이 끝나면 대부분 결과가 저장됩니다.

자동 적용을 켜면 편리하지만 경우에 따라 파일이 바뀔 수도 있으니 가능하면 백업을 해두시는 게 좋습니다.

1. 내보내기 전에 저장 위치 칸의 경로를 확인하고 파일명 칸의 이름을 확인하고 화면 비율이 맞는지도 확인한 다음 마지막으로 오른쪽 위의 버튼을 찾아서 누르세요.
"""

SELFTEST_GOOD = """# 자체 점검용 좋은 예시

> **경고:** 자동 적용을 켜기 전에 작업 폴더를 백업하세요. 자동 적용이 켜져 있으면 에이전트가 확인 없이 파일을 바꿔요.

1. **[폴더 찾아보기]**를 누르세요.
2. 폴더 선택 창에서 영상을 저장할 폴더를 고르세요.
3. **[폴더 선택]**을 누르세요.
   결과: **저장 위치** 칸에 폴더 경로가 표시돼요.
"""

# 나쁜 예시에서 반드시 잡아야 하는 규칙
SELFTEST_MUST_CATCH = {"R1", "R3", "R4", "R5", "R7", "R11", "R12"}


def run_selftest() -> int:
    """검사기가 알려진 위반을 놓치지 않는지 확인한다."""
    ok = True
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        (tmp / "gui/help/content").mkdir(parents=True)
        (tmp / "gui/help/catalog.json").write_text(
            json.dumps({"x.browse": {"name": "폴더 찾아보기"}, "x.pick": {"name": "폴더 선택"}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (tmp / "gui/help/glossary.md").write_text("| 쓸 말 | 쓰지 않을 말 | 뜻 |\n|---|---|---|\n", encoding="utf-8")
        set_root(tmp)
        catalog_names = load_catalog_button_names()
        forbidden_syns = load_glossary_forbidden()

        bad = tmp / "gui/help/content/bad.md"
        bad.write_text(SELFTEST_BAD, encoding="utf-8")
        _, _, viols, _ = lint_file(bad, catalog_names, forbidden_syns)
        caught = {v["rule"] for v in viols}
        missed = SELFTEST_MUST_CATCH - caught
        print(f"[selftest] 나쁜 예시에서 잡은 규칙: {sorted(caught, key=lambda r: int(r[1:]))}")
        if missed:
            ok = False
            print(f"[selftest][FAIL] 놓친 규칙: {sorted(missed, key=lambda r: int(r[1:]))}", file=sys.stderr)

        good = tmp / "gui/help/content/good.md"
        bad.unlink()
        good.write_text(SELFTEST_GOOD, encoding="utf-8")
        _, wc, viols, _ = lint_file(good, catalog_names, forbidden_syns)
        if viols or wc[0] != wc[1]:
            ok = False
            print("[selftest][FAIL] 좋은 예시를 위반으로 판정했어요:", file=sys.stderr)
            for v in viols:
                print(f"  - [{v['rule']}] {v['message']} -> {v['sentence']}", file=sys.stderr)
        else:
            print("[selftest] 좋은 예시: 위반 0건")
    set_root(Path(__file__).resolve().parent.parent)
    print("[selftest][PASS] 검사기 자체 점검 통과" if ok else "[selftest][FAIL] 검사기를 고쳐야 해요")
    return 0 if ok else 1


def main():
    global MAX_IMG_KB, MAX_TOTAL_MB
    parser = argparse.ArgumentParser(description="ASD-STE100 Issue 9 한국어 도움말 린터 (v2)")
    parser.add_argument("--check-images", action="store_true", help="gui/help/img/*.webp 크기 및 링크 무결성 동시 검사")
    parser.add_argument("--selftest", action="store_true", help="검사기가 알려진 위반을 잡는지 자체 점검만 실행")
    parser.add_argument("--root", type=Path, help="저장소 루트 경로 (기본: 이 파일의 상위 폴더)")
    parser.add_argument("--json", type=Path, help="결과를 JSON 파일로도 저장")
    parser.add_argument("--max-img-kb", type=int, default=MAX_IMG_KB, help=f"이미지 1장 최대 KB (기본 {MAX_IMG_KB})")
    parser.add_argument("--max-total-mb", type=int, default=MAX_TOTAL_MB, help=f"이미지 전체 최대 MB (기본 {MAX_TOTAL_MB})")
    args = parser.parse_args()

    if args.selftest:
        sys.exit(run_selftest())
    if args.root:
        set_root(args.root.resolve())
    MAX_IMG_KB = args.max_img_kb
    MAX_TOTAL_MB = args.max_total_mb

    catalog_names = load_catalog_button_names()
    forbidden_syns = load_glossary_forbidden()
    md_files = sorted(CONTENT_DIR.glob("*.md"))
    if not md_files:
        print("[ERROR] gui/help/content/*.md 파일이 없습니다.", file=sys.stderr)
        sys.exit(1)

    total_stats: dict[str, list[int]] = {}
    total_warn = [0, 0]
    all_violations = []
    all_exceptions = []

    for md in md_files:
        rs, wc, viols, excs = lint_file(md, catalog_names, forbidden_syns)
        for k, (ok_c, tot_c) in rs.items():
            cur = total_stats.setdefault(k, [0, 0])
            cur[0] += ok_c
            cur[1] += tot_c
        total_warn[0] += wc[0]
        total_warn[1] += wc[1]
        all_violations.extend(viols)
        all_exceptions.extend(excs)

    sum_ok = sum(v[0] for v in total_stats.values())
    sum_tot = sum(v[1] for v in total_stats.values())
    overall_pct = (sum_ok / sum_tot * 100.0) if sum_tot else 100.0
    warn_pct = (total_warn[0] / total_warn[1] * 100.0) if total_warn[1] else 100.0

    print("=== ASD-STE100 Issue 9 한국어 도움말 준수율 보고서 ===")
    print(f"대상 파일: {len(md_files)}개 | 전체 판정: {sum_ok}/{sum_tot} ({overall_pct:.2f}%)")
    print(f"경고·주의 문장 준수율: {total_warn[0]}/{total_warn[1]} ({warn_pct:.2f}%)\n")
    print("| 규칙 | 통과 | 전체 | 준수율 |")
    print("|---|---|---|---|")
    for r in sorted(total_stats.keys(), key=lambda x: int(x[1:])):
        ok_c, tot_c = total_stats[r]
        pct = (ok_c / tot_c * 100.0) if tot_c else 100.0
        print(f"| {r} | {ok_c} | {tot_c} | {pct:.2f}% |")

    if all_violations:
        print(f"\n--- 위반 문장 목록 ({len(all_violations)}건) ---")
        for v in all_violations:
            exc_tag = f" [예외: {v['exception']}]" if v["exception"] else ""
            print(f"- {v['file']}:{v['line']} [{v['rule']}] {v['message']} -> \"{v['sentence']}\"{exc_tag}")

    if all_exceptions:
        print(f"\n--- 예외로 남긴 문장 목록 ({len(all_exceptions)}건) ---")
        for e in all_exceptions:
            print(f"- {e['file']}:{e['line']} [{e['rule']}] 이유: {e['reason']} -> \"{e['sentence']}\"")
    else:
        print("\n--- 예외로 남긴 문장 목록 (0건) ---")

    img_errs = check_images() if args.check_images else []
    if args.check_images:
        print(f"\n--- 이미지 무결성 검사 (--check-images) ---")
        if img_errs:
            for ie in img_errs:
                print(f"[ERR] {ie}")
        else:
            webp_cnt = len(list(IMG_DIR.glob("*.webp")))
            total_kb = sum(p.stat().st_size for p in IMG_DIR.glob("*.webp")) / 1024.0
            print(f"[OK] {webp_cnt}개 WebP 정상, 합계 {total_kb:.1f}KB (<= {MAX_TOTAL_MB * 1024}KB), 깨진 링크 0개")

    # 통과 기준 검사
    failed_reasons = []
    if overall_pct < 80.0:
        failed_reasons.append(f"전체 준수율 {overall_pct:.2f}% < 80%")
    for crit in ["R1", "R3", "R11"]:
        ok_c, tot_c = total_stats.get(crit, [0, 0])
        pct = (ok_c / tot_c * 100.0) if tot_c else 100.0
        if pct < 95.0:
            failed_reasons.append(f"안전 규칙 {crit} 준수율 {pct:.2f}% < 95%")
    if warn_pct < 100.0:
        failed_reasons.append(f"경고문 준수율 {warn_pct:.2f}% < 100%")
    if img_errs:
        failed_reasons.append(f"이미지 오류 {len(img_errs)}건")

    if args.json:
        args.json.write_text(
            json.dumps(
                {
                    "overallPct": round(overall_pct, 2),
                    "warnPct": round(warn_pct, 2),
                    "rules": {k: {"passed": v[0], "total": v[1]} for k, v in total_stats.items()},
                    "violations": all_violations,
                    "exceptions": all_exceptions,
                    "imageErrors": img_errs,
                    "passed": not failed_reasons,
                    "failedReasons": failed_reasons,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    if failed_reasons:
        print("\n[FAIL] 기준 미달:", ", ".join(failed_reasons), file=sys.stderr)
        sys.exit(1)
    print("\n[PASS] STE100 기준 통과 (전체 >= 80%, R1/R3/R11 >= 95%, 경고문 == 100%)")


if __name__ == "__main__":
    main()
