#!/usr/bin/env python3
"""
gui/help/catalog.json 을 기반으로 13-buttons.md 를 자동 생성하고,
gui/help/content/*.md 전체를 오프라인 HTML 조각 묶음(gui/help/compiled.json)으로 컴파일합니다.
외부 라이브러리나 네트워크 연결 없이 Python 표준 라이브러리만 사용합니다.
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HELP_DIR = ROOT / "gui/help"
CONTENT_DIR = HELP_DIR / "content"
CATALOG_PATH = HELP_DIR / "catalog.json"
COMPILED_PATH = HELP_DIR / "compiled.json"


def slugify_heading(title_text: str, custom_anchor: str | None) -> str:
    if custom_anchor:
        return custom_anchor
    s = re.sub(r"[^a-zA-Z0-9가-힣_-]+", "-", title_text.strip().lower()).strip("-")
    return s or "section"


def inline_md_to_html(text: str) -> str:
    # <!-- ste-exception: ... --> 주석 제거
    text = re.sub(r"<!--\s*ste-exception:.*?-->", "", text).strip()
    out_parts: list[str] = []
    # 인라인 코드, 이미지, 링크, 볼드 순서로 안전 치환
    token_re = re.compile(
        r"(`[^`]+`)"
        r"|(!\[[^\]]*\]\([^)]+\))"
        r"|(\[[^\]]+\]\([^)]+\))"
        r"|(\*\*\[[^\]]+\]\*\*)"
        r"|(\*\*[^*]+\*\*)"
    )
    pos = 0
    for m in token_re.finditer(text):
        if m.start() > pos:
            out_parts.append(html.escape(text[pos:m.start()]))
        tok = m.group(0)
        if tok.startswith("`") and tok.endswith("`"):
            out_parts.append(f"<code>{html.escape(tok[1:-1])}</code>")
        elif tok.startswith("!["):
            im = re.match(r"!\[([^\]]*)\]\(([^)]+)\)", tok)
            if im:
                alt = html.escape(im.group(1))
                src = im.group(2).strip()
                if src.startswith("../img/"):
                    src = "/help/img/" + src[len("../img/"):]
                elif src.startswith("img/"):
                    src = "/help/img/" + src[len("img/"):]
                out_parts.append(
                    f'<figure class="help-figure"><img src="{html.escape(src)}" alt="{alt}" loading="lazy" />'
                    + (f"<figcaption>{alt}</figcaption>" if alt else "")
                    + "</figure>"
                )
        elif tok.startswith("["):
            lm = re.match(r"\[([^\]]+)\]\(([^)]+)\)", tok)
            if lm:
                label = html.escape(lm.group(1))
                href = lm.group(2).strip()
                if href.startswith(("http://", "https://")):
                    out_parts.append(
                        f'<a href="{html.escape(href)}" target="_blank" rel="noopener noreferrer" class="help-ext-link">{label}</a>'
                    )
                else:
                    out_parts.append(f'<a href="#{html.escape(href)}" data-help-link="{html.escape(href)}">{label}</a>')
        elif tok.startswith("**[") and tok.endswith("]**"):
            inner = tok[3:-3]
            out_parts.append(f'<span class="help-ui-btn">[{html.escape(inner)}]</span>')
        elif tok.startswith("**") and tok.endswith("**"):
            inner = tok[2:-2]
            out_parts.append(f"<strong>{html.escape(inner)}</strong>")
        pos = m.end()
    if pos < len(text):
        out_parts.append(html.escape(text[pos:]))
    return "".join(out_parts)


def md_to_html(md_text: str) -> tuple[str, list[dict], str]:
    lines = md_text.splitlines()
    title = ""
    headings: list[dict] = []
    out: list[str] = []
    i = 0
    in_code = False
    code_lines: list[str] = []
    code_lang = ""

    while i < len(lines):
        raw_line = lines[i]
        stripped = raw_line.strip()

        # 펜스 코드 블록
        if stripped.startswith("```"):
            if not in_code:
                in_code = True
                code_lang = stripped[3:].strip()
                code_lines = []
            else:
                in_code = False
                cls = f' class="lang-{html.escape(code_lang)}"' if code_lang else ""
                code_txt = html.escape("\n".join(code_lines))
                out.append(
                    f'<pre class="help-code"{cls}><code>{code_txt}</code>'
                    f'<button type="button" class="help-copy-btn" title="명령 복사" aria-label="명령 복사">복사</button></pre>'
                )
            i += 1
            continue
        if in_code:
            code_lines.append(raw_line)
            i += 1
            continue

        if not stripped or stripped.startswith("<!--"):
            i += 1
            continue

        # 수평선
        if stripped in ("---", "***"):
            out.append("<hr />")
            i += 1
            continue

        # 제목 (# / ## / ###) 및 명시적 {#anchor} 지원
        hm = re.match(r"^(#{1,3})\s+(.+?)(?:\s*\{#([a-zA-Z0-9_-]+)\})?\s*$", stripped)
        if hm:
            level = len(hm.group(1))
            h_text = hm.group(2).strip()
            anchor = slugify_heading(h_text, hm.group(3))
            if level == 1 and not title:
                title = h_text
            else:
                headings.append({"id": anchor, "level": level, "text": h_text})
            out.append(f'<h{level} id="{html.escape(anchor)}">{inline_md_to_html(h_text)}</h{level}>')
            i += 1
            continue

        # 경고/주의/참고 블록 (> **경고:** ...)
        if stripped.startswith(">"):
            q_lines = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                q_lines.append(re.sub(r"^>\s?", "", lines[i].strip()))
                i += 1
            joined = " ".join(q_lines)
            cls = "help-callout-warn" if "경고:" in joined else "help-callout-caution" if "주의:" in joined else "help-callout-note"
            out.append(f'<div class="help-callout {cls}">{inline_md_to_html(joined)}</div>')
            continue

        # 마크다운 표
        if stripped.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:|-]+\|?$", lines[i + 1].strip()):
            hdr_cells = [c.strip() for c in stripped.strip("|").split("|")]
            i += 2
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                rows.append(cells)
                i += 1
            th_html = "".join(f"<th>{inline_md_to_html(c)}</th>" for c in hdr_cells)
            body_html = "".join(
                "<tr>" + "".join(f"<td>{inline_md_to_html(c)}</td>" for c in r) + "</tr>"
                for r in rows
            )
            out.append(f'<div class="help-table-wrap"><table class="help-table"><thead><tr>{th_html}</tr></thead><tbody>{body_html}</tbody></table></div>')
            continue

        # 번호 목록 (결과: 줄 포함)
        if re.match(r"^\d+\.\s+", stripped):
            items_html = []
            while i < len(lines):
                cur = lines[i].strip()
                om = re.match(r"^\d+\.\s+(.+)$", cur)
                if om:
                    item_parts = [inline_md_to_html(om.group(1))]
                    i += 1
                    while i < len(lines) and (lines[i].startswith("   ") or lines[i].startswith("\t")):
                        sub = lines[i].strip()
                        if sub:
                            if sub.startswith("결과:"):
                                item_parts.append(f'<div class="help-step-result">{inline_md_to_html(sub)}</div>')
                            else:
                                item_parts.append(f'<div>{inline_md_to_html(sub)}</div>')
                        i += 1
                    items_html.append(f"<li>{''.join(item_parts)}</li>")
                elif not cur:
                    # 빈 줄 다음이 또 번호 목록이면 이어짐
                    if i + 1 < len(lines) and re.match(r"^\d+\.\s+", lines[i + 1].strip()):
                        i += 1
                        continue
                    break
                else:
                    break
            out.append(f'<ol class="help-steps">{"".join(items_html)}</ol>')
            continue

        # 불릿 목록
        if stripped.startswith("- "):
            items_html = []
            while i < len(lines) and lines[i].strip().startswith("- "):
                items_html.append(f"<li>{inline_md_to_html(lines[i].strip()[2:])}</li>")
                i += 1
            out.append(f'<ul class="help-bullets">{"".join(items_html)}</ul>')
            continue

        # 이미지 단독 줄
        if stripped.startswith("![") and stripped.endswith(")"):
            out.append(inline_md_to_html(stripped))
            i += 1
            continue

        # 일반 문단
        p_lines = []
        while i < len(lines):
            s = lines[i].strip()
            if not s or s.startswith(("#", ">", "|", "- ", "```")) or re.match(r"^\d+\.\s+", s):
                break
            p_lines.append(s)
            i += 1
        if p_lines:
            out.append(f"<p>{inline_md_to_html(' '.join(p_lines))}</p>")

    return title, headings, "\n".join(out)


def generate_buttons_md(catalog: dict) -> str:
    areas: dict[str, list[tuple[str, dict]]] = {}
    for help_id, entry in catalog.items():
        area = entry.get("area", "기타")
        areas.setdefault(area, []).append((help_id, entry))

    lines = [
        "# 버튼 사전 {#buttons}",
        "",
        "이 문서는 화면의 모든 버튼, 탭, 입력칸의 기능을 영역별로 정리해요.",
        "",
    ]
    for area, items in areas.items():
        area_slug = re.sub(r"[^a-zA-Z0-9가-힣_-]+", "-", area).strip("-") or "area"
        lines.append(f"## {area} {{#{area_slug}}}")
        lines.append("")
        lines.append("| 이름 | 기능 | 단축키 |")
        lines.append("|---|---|---|")
        for _hid, item in items:
            name = item["name"].replace("|", "/")
            what = item["what"].replace("|", "/")
            sc = item.get("shortcut") or "-"
            lines.append(f"| **{name}** | {what} | {sc} |")
        lines.append("")
    return "\n".join(lines)


def main():
    CONTENT_DIR.mkdir(parents=True, exist_ok=True)
    if CATALOG_PATH.is_file():
        catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        buttons_md = generate_buttons_md(catalog)
        (CONTENT_DIR / "13-buttons.md").write_text(buttons_md, encoding="utf-8")
        print(f"[OK] Generated gui/help/content/13-buttons.md ({len(catalog)} entries)")

    docs = []
    for md_path in sorted(CONTENT_DIR.glob("*.md")):
        slug = md_path.stem
        raw = md_path.read_text(encoding="utf-8")
        title, headings, body_html = md_to_html(raw)
        docs.append({
            "id": slug,
            "title": title or slug,
            "headings": headings,
            "html": body_html,
        })

    COMPILED_PATH.write_text(
        json.dumps({"docs": docs}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"[OK] Compiled {len(docs)} offline help documents -> gui/help/compiled.json")


if __name__ == "__main__":
    main()
