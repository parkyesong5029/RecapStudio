use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::time::Instant;

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};

const GUI_INDEX_HTML: &str = include_str!("../../gui/index.html");

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationIssue {
    pub code: String,
    pub severity: String, // "error" | "warn"
    pub message: String,
    pub scene_id: Option<String>,
    pub asset: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaRef {
    pub src: String,
    pub kind: String,
    #[serde(default)]
    pub start_from_sec: Option<f64>,
    pub volume: Option<f64>,
    pub bgm_duck_level: Option<f64>,
    #[serde(default)]
    pub duck_bgm: Option<bool>,
    #[serde(default)]
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageOverlayRef {
    pub id: String,
    pub src: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptionRef {
    #[serde(default)]
    pub text: Option<String>,
    pub font_family: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TitleOverlayRef {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    pub font_family: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneValidation {
    pub id: String,
    pub duration_sec: f64,
    #[serde(rename = "type")]
    pub scene_type: String,
    pub transition_in: Option<String>,
    pub transition_duration_sec: Option<f64>,
    pub outer_frame: Option<String>,
    pub font_family: Option<String>,
    pub caption_font_family: Option<String>,
    pub caption: Option<CaptionRef>,
    pub title_overlay: Option<TitleOverlayRef>,
    pub left_label: Option<String>,
    pub right_label: Option<String>,
    pub location_title: Option<String>,
    pub location_subtitle: Option<String>,
    pub date_stamp: Option<String>,
    pub issue_label: Option<String>,
    pub kicker_text: Option<String>,
    pub big_headline: Option<String>,
    pub sub_headline: Option<String>,
    pub stack_caption: Option<String>,
    pub hero_word: Option<String>,
    pub closing_lines: Option<Vec<String>>,
    pub signature: Option<String>,
    pub media: Option<MediaRef>,
    pub left_media: Option<MediaRef>,
    pub right_media: Option<MediaRef>,
    pub photos: Option<Vec<MediaRef>>,
    pub outro_photos: Option<Vec<MediaRef>>,
    pub cutout_src: Option<String>,
    pub bg_media: Option<MediaRef>,
    pub custom_component: Option<String>,
    pub custom_assets: Option<Vec<String>>,
    pub image_overlays: Option<Vec<ImageOverlayRef>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BgmValidation {
    pub src: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineSummary {
    #[serde(default)]
    pub demo_only: Option<bool>,
    #[serde(default)]
    pub title: Option<String>,
    pub theme: Option<String>,
    pub font_family: Option<String>,
    pub caption_font_family: Option<String>,
    pub fps: Option<u32>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub bgm: BgmValidation,
    pub bgm_tracks: Option<Vec<BgmValidation>>,
    pub scenes: Vec<SceneValidation>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationReport {
    pub summary: TimelineSummary,
    pub errors: Vec<ValidationIssue>,
    pub warnings: Vec<ValidationIssue>,
    pub formatted: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestSeasonItem {
    #[serde(default)]
    capture_time: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestSeasonDoc {
    #[serde(default)]
    items: Vec<ManifestSeasonItem>,
}

// GUI index.html에서 모든 placeholder 문자열 추출
pub(crate) fn extract_gui_placeholders() -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut push_unique = |s: String| {
        let t = s.trim().to_string();
        if t.chars().count() < 5 {
            return;
        }
        if t.contains("AIza")
            || t.contains("sk-")
            || t.contains("my-agent")
            || t.contains("youtu.be")
            || t == "보조 문구 / 서명"
            || t.contains("Ctrl+Enter")
            || t.contains("유튜브 링크")
            || t.contains("원하는 구성")
            || t.contains("노래 제목")
        {
            return;
        }
        if !out.contains(&t) {
            out.push(t);
        }
    };

    let bytes = GUI_INDEX_HTML;
    let mut rest = bytes;
    while let Some(pos) = rest.find("placeholder=") {
        rest = &rest[pos + "placeholder=".len()..];
        let quote = match rest.chars().next() {
            Some('"') => '"',
            Some('\'') => '\'',
            _ => continue,
        };
        rest = &rest[1..];
        if let Some(end) = rest.find(quote) {
            let raw_val = &rest[..end];
            rest = &rest[end + 1..];
            let decoded = raw_val
                .replace("&#10;", "\n")
                .replace("&#13;", "")
                .replace("&amp;", "&")
                .replace("&quot;", "\"");
            for line in decoded.lines() {
                let t = line.trim();
                if t.is_empty() {
                    continue;
                }
                push_unique(t.to_string());
                if let Some(stripped) = t.strip_prefix("예: ") {
                    let s2 = stripped.trim().trim_end_matches("...");
                    push_unique(s2.to_string());
                }
                if let Some(stripped) = t.strip_prefix("- ") {
                    push_unique(stripped.trim().to_string());
                }
                if let Some(p_idx) = t.find("(예: ") {
                    let after = &t[p_idx + "(예: ".len()..];
                    if let Some(close) = after.find(')') {
                        push_unique(after[..close].trim().to_string());
                    }
                }
            }
        } else {
            break;
        }
    }

    // 구버전 기본 샘플 문구도 함께 차단
    for legacy in [
        "2026 여름 제주 수련회 & 여행 회고",
        "blue / summer memories",
        "2026.07.15 - 07.18 · 제주도",
        "우리가 함께 걸었던 여름의 기록",
        "기억나? 우리가 함께 웃던 그 여름.",
        "내년에도, 같은 마음으로 함께 걷자.",
    ] {
        push_unique(legacy.to_string());
    }

    out
}

fn collect_timeline_texts(tl: &TimelineSummary) -> Vec<(String, Option<String>, String)> {
    let mut texts: Vec<(String, Option<String>, String)> = Vec::new();
    let mut add = |ctx: String, sid: Option<String>, opt: Option<&str>| {
        if let Some(s) = opt {
            let t = s.trim();
            if !t.is_empty() {
                texts.push((ctx, sid, t.to_string()));
            }
        }
    };

    add("timeline.title".into(), None, tl.title.as_deref());
    for (idx, s) in tl.scenes.iter().enumerate() {
        let label = format!("장면 {} ({})", idx + 1, s.id);
        let sid = Some(s.id.clone());
        if let Some(c) = &s.caption {
            add(format!("{} 자막", label), sid.clone(), c.text.as_deref());
        }
        if let Some(to) = &s.title_overlay {
            add(format!("{} 제목", label), sid.clone(), to.title.as_deref());
            add(format!("{} 부제", label), sid.clone(), to.subtitle.as_deref());
        }
        add(format!("{} 좌측 라벨", label), sid.clone(), s.left_label.as_deref());
        add(format!("{} 우측 라벨", label), sid.clone(), s.right_label.as_deref());
        add(format!("{} 위치 제목", label), sid.clone(), s.location_title.as_deref());
        add(format!("{} 위치 부제", label), sid.clone(), s.location_subtitle.as_deref());
        add(format!("{} 날짜 표기", label), sid.clone(), s.date_stamp.as_deref());
        add(format!("{} 이슈 라벨", label), sid.clone(), s.issue_label.as_deref());
        add(format!("{} 키커 문구", label), sid.clone(), s.kicker_text.as_deref());
        add(format!("{} 큰 제목", label), sid.clone(), s.big_headline.as_deref());
        add(format!("{} 보조 제목", label), sid.clone(), s.sub_headline.as_deref());
        add(format!("{} 폴라로이드 문구", label), sid.clone(), s.stack_caption.as_deref());
        add(format!("{} 대표 단어", label), sid.clone(), s.hero_word.as_deref());
        add(format!("{} 서명", label), sid.clone(), s.signature.as_deref());
        if let Some(lines) = &s.closing_lines {
            for l in lines {
                add(format!("{} 엔딩 문구", label), sid.clone(), Some(l.as_str()));
            }
        }
        for m in [
            s.media.as_ref(),
            s.left_media.as_ref(),
            s.right_media.as_ref(),
            s.bg_media.as_ref(),
        ]
        .into_iter()
        .flatten()
        {
            add(format!("{} 라벨", label), sid.clone(), m.label.as_deref());
        }
        for list in [&s.photos, &s.outro_photos].into_iter().flatten() {
            for m in list {
                add(format!("{} 사진 라벨", label), sid.clone(), m.label.as_deref());
            }
        }
    }
    texts
}

#[derive(Copy, Clone, PartialEq, Eq)]
enum Season {
    Winter,
    Spring,
    Summer,
    Autumn,
}

impl Season {
    fn label_ko(self) -> &'static str {
        match self {
            Season::Winter => "겨울(12~2월)",
            Season::Spring => "봄(3~5월)",
            Season::Summer => "여름(6~8월)",
            Season::Autumn => "가을(9~11월)",
        }
    }

    fn detect_from_month(m: u32) -> Option<Self> {
        match m {
            12 | 1 | 2 => Some(Season::Winter),
            3..=5 => Some(Season::Spring),
            6..=8 => Some(Season::Summer),
            9..=11 => Some(Season::Autumn),
            _ => None,
        }
    }
}

fn contains_ascii_word(hay_lower: &str, word: &str) -> bool {
    let mut start = 0usize;
    while let Some(pos) = hay_lower[start..].find(word) {
        let abs = start + pos;
        let before_ok = abs == 0
            || !hay_lower[..abs]
                .chars()
                .next_back()
                .is_some_and(|c| c.is_ascii_alphanumeric());
        let after_pos = abs + word.len();
        let after_ok = after_pos >= hay_lower.len()
            || !hay_lower[after_pos..]
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_alphanumeric());
        if before_ok && after_ok {
            return true;
        }
        start = abs + word.len();
    }
    false
}

fn contains_korean_spring(text: &str) -> bool {
    if text.contains("봄날") || text.contains("벚꽃") || text.contains("봄바람") || text.contains("봄꽃") || text.contains("봄여행") {
        return true;
    }
    // 단독 "봄"은 앞이 공백/문장부호/문두이고 뒤가 공백/조사일 때만 매칭 (바라봄 등 동사 명사형 오탐 방지)
    let mut start = 0usize;
    while let Some(pos) = text[start..].find('봄') {
        let abs = start + pos;
        let prev_char = text[..abs].chars().next_back();
        let next_char = text[abs + '봄'.len_utf8()..].chars().next();
        let prev_ok = prev_char.is_none() || prev_char.is_some_and(|c| c.is_whitespace() || matches!(c, '"' | '\'' | '(' | '·' | ','));
        let next_ok = next_char.is_none()
            || next_char.is_some_and(|c| c.is_whitespace() || matches!(c, '에' | '의' | '이' | '은' | '과' | '날' | '.' | ',' | '!' | '?'));
        if prev_ok && next_ok {
            return true;
        }
        start = abs + '봄'.len_utf8();
    }
    false
}

fn find_conflicting_season_word(text: &str, dominant: Season) -> Option<&'static str> {
    let lower = text.to_ascii_lowercase();
    if dominant != Season::Spring {
        if contains_korean_spring(text) {
            return Some("봄");
        }
        if contains_ascii_word(&lower, "spring") {
            return Some("spring");
        }
    }
    if dominant != Season::Summer {
        for kw in ["여름", "바캉스", "피서"] {
            if text.contains(kw) {
                return Some(kw);
            }
        }
        if contains_ascii_word(&lower, "summer") {
            return Some("summer");
        }
    }
    if dominant != Season::Autumn {
        for kw in ["가을", "단풍"] {
            if text.contains(kw) {
                return Some(kw);
            }
        }
        for kw in ["autumn", "fall"] {
            if contains_ascii_word(&lower, kw) {
                return Some(kw);
            }
        }
    }
    if dominant != Season::Winter {
        for kw in ["겨울", "한겨울", "눈꽃", "눈밭", "크리스마스"] {
            if text.contains(kw) {
                return Some(kw);
            }
        }
        if contains_ascii_word(&lower, "winter") {
            return Some("winter");
        }
    }
    None
}

fn detect_dominant_media_season(root: &Path) -> Option<Season> {
    let manifest_path = root.join("work/media_manifest.json");
    let raw = fs::read_to_string(&manifest_path).ok()?;
    let doc: ManifestSeasonDoc = serde_json::from_str(&raw).ok()?;
    let mut counts = [0usize; 4]; // [Winter, Spring, Summer, Autumn]
    let mut total = 0usize;
    for item in &doc.items {
        let ct = item.capture_time.trim();
        if ct.len() >= 7 {
            if let Ok(month) = ct[5..7].parse::<u32>() {
                if let Some(s) = Season::detect_from_month(month) {
                    let idx = match s {
                        Season::Winter => 0,
                        Season::Spring => 1,
                        Season::Summer => 2,
                        Season::Autumn => 3,
                    };
                    counts[idx] += 1;
                    total += 1;
                }
            }
        }
    }
    if total == 0 {
        return None;
    }
    let seasons = [Season::Winter, Season::Spring, Season::Summer, Season::Autumn];
    for (idx, &cnt) in counts.iter().enumerate() {
        if cnt * 100 >= total * 70 {
            return Some(seasons[idx]);
        }
    }
    None
}

pub fn validate_detailed(root: &Path, timeline_path: &Path) -> Result<ValidationReport> {
    let t0 = Instant::now();
    if !timeline_path.exists() {
        bail!("Timeline file not found: {}", timeline_path.display());
    }
    let raw = fs::read_to_string(timeline_path)
        .with_context(|| format!("Failed to read {}", timeline_path.display()))?;
    let clean_raw = raw.trim_start_matches('\u{feff}');
    let tl: TimelineSummary = serde_json::from_str(clean_raw)
        .with_context(|| format!("Invalid JSON schema in {}", timeline_path.display()))?;

    let valid_themes = [
        "blue-letter",
        "warm-retreat",
        "sunny-travel",
        "autumn-memory",
        "cinema-teal",
        "film-kodak",
        "neon-pulse",
        "editorial-mono",
        "city-night",
        "minimal-sand",
        "pastel-wes",
        "vivid-adventure",
    ];
    let theme = tl.theme.as_deref().unwrap_or("blue-letter");
    if !valid_themes.contains(&theme) {
        bail!("Unknown theme '{}'. Expected one of {:?}", theme, valid_themes);
    }

    let valid_fonts = [
        "default",
        "gowun-batang",
        "gowun-dodum",
        "nanum-pen",
        "gaegu",
        "noto-sans",
        "black-han",
        "jua",
        "song-myung",
    ];
    let fonts_dir = root.join("video-engine/public/fonts");
    let check_font = |opt: Option<&str>, ctx: &str| -> Result<()> {
        if let Some(f) = opt {
            if let Some(file_name) = f.strip_prefix("custom-font:") {
                let lower = file_name.to_ascii_lowercase();
                let valid_ext = lower.ends_with(".ttf")
                    || lower.ends_with(".otf")
                    || lower.ends_with(".woff2")
                    || lower.ends_with(".woff");
                let safe_chars = !file_name.is_empty()
                    && !file_name.contains("..")
                    && file_name
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
                if !valid_ext || !safe_chars {
                    bail!(
                        "Invalid custom font '{}' in {}. Expected custom-font:<ascii_name>.(ttf|otf|woff2|woff)",
                        f,
                        ctx
                    );
                }
                let font_path = fonts_dir.join(file_name);
                if !font_path.is_file() {
                    bail!(
                        "Missing custom font file referenced in {}: {} (checked {})",
                        ctx,
                        file_name,
                        font_path.display()
                    );
                }
            } else if !valid_fonts.contains(&f) {
                bail!("Invalid font '{}' in {}. Expected one of {:?}", f, ctx, valid_fonts);
            }
        }
        Ok(())
    };
    check_font(tl.font_family.as_deref(), "timeline.fontFamily")?;
    check_font(tl.caption_font_family.as_deref(), "timeline.captionFontFamily")?;

    let fps = tl.fps.unwrap_or(30);
    if !(15..=120).contains(&fps) {
        bail!("fps {} out of range [15, 120]", fps);
    }
    let width = tl.width.unwrap_or(1920);
    let height = tl.height.unwrap_or(1080);
    if !(640..=3840).contains(&width) || !(360..=2160).contains(&height) {
        bail!("Invalid dimensions {}x{}", width, height);
    }
    if tl.scenes.is_empty() {
        bail!("Timeline must contain at least 1 scene");
    }

    let public_dir = root.join("video-engine/public");
    let check_asset = |rel: &str, ctx: &str| -> Result<()> {
        let p = public_dir.join(rel);
        if !p.exists() {
            bail!("Missing asset referenced in {}: {} (checked {})", ctx, rel, p.display());
        }
        Ok(())
    };

    check_asset(&tl.bgm.src, "bgm.src")?;
    if let Some(tracks) = &tl.bgm_tracks {
        for (i, tr) in tracks.iter().enumerate() {
            check_asset(&tr.src, &format!("bgmTracks[{}].src", i))?;
        }
    }

    let valid_types = [
        "single",
        "split",
        "postcard",
        "polaroid-stack",
        "cutout-hero",
        "notebook-outro",
        "film-strip",
        "magazine-grid",
        "kinetic-title",
        "collage-grid",
        "custom",
    ];
    let valid_transitions = ["none", "fade", "wave", "diagonal", "color-bars", "light-leak"];
    let valid_frames = [
        "none",
        "cream",
        "navy",
        "tilted-cream",
        "cinema",
        "filmstrip",
        "minimal-white",
    ];

    let mut seen_ids = HashSet::new();
    let mut total_sec = 0.0f64;

    for (idx, s) in tl.scenes.iter().enumerate() {
        if !seen_ids.insert(s.id.clone()) {
            bail!("Duplicate scene id '{}' at index {}", s.id, idx);
        }
        if s.duration_sec <= 0.0 {
            bail!("Scene '{}' must have positive durationSec", s.id);
        }
        total_sec += s.duration_sec;

        if !valid_types.contains(&s.scene_type.as_str()) {
            bail!("Scene '{}' has invalid type '{}'", s.id, s.scene_type);
        }
        if let Some(tr) = s.transition_in.as_deref() {
            if !valid_transitions.contains(&tr) {
                bail!("Scene '{}' has invalid transitionIn '{}'", s.id, tr);
            }
        }
        if let Some(fr) = s.outer_frame.as_deref() {
            if !valid_frames.contains(&fr) {
                bail!("Scene '{}' has invalid outerFrame '{}'", s.id, fr);
            }
        }
        check_font(s.font_family.as_deref(), &format!("{}.fontFamily", s.id))?;
        check_font(s.caption_font_family.as_deref(), &format!("{}.captionFontFamily", s.id))?;
        if let Some(c) = &s.caption {
            check_font(c.font_family.as_deref(), &format!("{}.caption.fontFamily", s.id))?;
        }
        if let Some(t) = &s.title_overlay {
            check_font(t.font_family.as_deref(), &format!("{}.titleOverlay.fontFamily", s.id))?;
        }
        if let Some(comp) = s.custom_component.as_deref() {
            let trimmed = comp.trim();
            if trimmed.is_empty()
                || !trimmed
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-')
            {
                bail!(
                    "Scene '{}' has invalid customComponent '{}' (allowed: [a-zA-Z0-9_-]+)",
                    s.id,
                    comp
                );
            }
        }

        let check_media = |m: &MediaRef, field: &str| -> Result<()> {
            if m.kind != "image" && m.kind != "video" {
                bail!("Scene '{}' {}.kind must be 'image' or 'video'", s.id, field);
            }
            if let Some(v) = m.volume {
                if !v.is_finite() || !(0.0..=4.0).contains(&v) {
                    bail!("Scene '{}' {}.volume ({}) must be within [0, 4]", s.id, field, v);
                }
            }
            if let Some(dl) = m.bgm_duck_level {
                if !dl.is_finite() || !(0.0..=1.0).contains(&dl) {
                    bail!("Scene '{}' {}.bgmDuckLevel ({}) must be within [0, 1]", s.id, field, dl);
                }
            }
            check_asset(&m.src, &format!("{}.{}", s.id, field))
        };

        if let Some(m) = &s.media {
            check_media(m, "media")?;
        }
        if let Some(m) = &s.left_media {
            check_media(m, "leftMedia")?;
        }
        if let Some(m) = &s.right_media {
            check_media(m, "rightMedia")?;
        }
        if let Some(m) = &s.bg_media {
            check_media(m, "bgMedia")?;
        }
        if let Some(list) = &s.photos {
            for (i, m) in list.iter().enumerate() {
                check_media(m, &format!("photos[{}]", i))?;
            }
        }
        if let Some(list) = &s.outro_photos {
            for (i, m) in list.iter().enumerate() {
                check_media(m, &format!("outroPhotos[{}]", i))?;
            }
        }
        if let Some(cs) = &s.cutout_src {
            check_asset(cs, &format!("{}.cutoutSrc", s.id))?;
        }
        if let Some(assets) = &s.custom_assets {
            for (i, a) in assets.iter().enumerate() {
                check_asset(a, &format!("{}.customAssets[{}]", s.id, i))?;
            }
        }
        if let Some(ov_list) = &s.image_overlays {
            for (i, ov) in ov_list.iter().enumerate() {
                if ov.id.trim().is_empty() {
                    bail!("Scene '{}' imageOverlays[{}] id must not be empty", s.id, i);
                }
                check_asset(&ov.src, &format!("{}.imageOverlays[{}].src", s.id, i))?;
            }
        }
    }

    let mut errors: Vec<ValidationIssue> = Vec::new();
    let mut warnings: Vec<ValidationIssue> = Vec::new();

    // 1. GUI placeholder / 구 기본 예시 문구 혼입 검사 (ERROR)
    let placeholders = extract_gui_placeholders();
    let texts = collect_timeline_texts(&tl);
    let mut flagged_phrases: HashSet<String> = HashSet::new();
    for (ctx, sid, txt) in &texts {
        let low = txt.to_ascii_lowercase();
        for ph in &placeholders {
            let ph_low = ph.to_ascii_lowercase();
            let matched = if ph.chars().count() >= 7 {
                txt == ph || low.contains(&ph_low)
            } else {
                txt == ph
            };
            if matched && flagged_phrases.insert(format!("{}:{}", sid.as_deref().unwrap_or(""), ph)) {
                errors.push(ValidationIssue {
                    code: "placeholder_leak".into(),
                    severity: "error".into(),
                    message: format!("예시 문구가 영상에 남아 있어요 ({}): \"{}\"", ctx, ph),
                    scene_id: sid.clone(),
                    asset: None,
                });
            }
        }
    }

    // 2. EXIF 촬영 월 기반 계절 불일치 점검 (WARN)
    if let Some(dominant) = detect_dominant_media_season(root) {
        let mut seen_season_warn = HashSet::new();
        for (ctx, sid, txt) in &texts {
            if let Some(word) = find_conflicting_season_word(txt, dominant) {
                let key = format!("{}:{}", sid.as_deref().unwrap_or(""), word);
                if seen_season_warn.insert(key) {
                    warnings.push(ValidationIssue {
                        code: "season_mismatch".into(),
                        severity: "warn".into(),
                        message: format!(
                            "사진 대부분이 {} 촬영인데 {}에 '{}' 표현이 있어요",
                            dominant.label_ko(),
                            ctx,
                            word
                        ),
                        scene_id: sid.clone(),
                        asset: None,
                    });
                }
            }
        }
    }

    let total_frames = (total_sec * fps as f64).round().max(1.0) as u64;
    let ms = t0.elapsed().as_secs_f64() * 1000.0;
    let mut formatted = format!(
        "[OK] timeline.json valid in {:.2}ms | theme={}, scenes={}, duration={:.2}s ({} frames @ {}fps)",
        ms,
        theme,
        tl.scenes.len(),
        total_sec,
        total_frames,
        fps
    );
    for w in &warnings {
        formatted.push_str(&format!("\n[WARN] {}", w.message));
    }

    Ok(ValidationReport {
        summary: tl,
        errors,
        warnings,
        formatted,
    })
}

pub fn validate_report(root: &Path, timeline_path: &Path) -> Result<(TimelineSummary, String)> {
    let rep = validate_detailed(root, timeline_path)?;
    if !rep.errors.is_empty() {
        let joined = rep
            .errors
            .iter()
            .map(|e| e.message.as_str())
            .collect::<Vec<_>>()
            .join(" | ");
        bail!("{}", joined);
    }
    Ok((rep.summary, rep.formatted))
}

pub fn run_validate(root: &Path, timeline_path: &Path) -> Result<TimelineSummary> {
    let rep = validate_detailed(root, timeline_path)?;
    for w in &rep.warnings {
        println!("[WARN] {}", w.message);
    }
    if !rep.errors.is_empty() {
        for e in &rep.errors {
            eprintln!("[ERROR] {}", e.message);
        }
        bail!("{}", rep.errors[0].message);
    }
    println!("{}", rep.formatted);
    Ok(rep.summary)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_strips_utf8_bom_and_checks_custom_fonts() {
        let tmp = std::env::temp_dir().join(format!("recap_val_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/bgm")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/fonts")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();

        fs::write(tmp.join("video-engine/public/media/P01.jpg"), b"img").unwrap();
        fs::write(tmp.join("video-engine/public/bgm/bgm.wav"), b"wav").unwrap();
        fs::write(tmp.join("video-engine/public/fonts/MyFont.ttf"), b"ttf").unwrap();

        let tl_json = format!(
            "\u{feff}{}",
            r#"{
              "theme": "blue-letter",
              "fontFamily": "custom-font:MyFont.ttf",
              "fps": 30,
              "width": 1920,
              "height": 1080,
              "bgm": { "src": "bgm/bgm.wav" },
              "scenes": [
                {
                  "id": "s1",
                  "durationSec": 3.0,
                  "type": "single",
                  "media": { "src": "media/P01.jpg", "kind": "image" },
                  "caption": { "text": "안녕", "fontFamily": "custom-font:MyFont.ttf" }
                }
              ]
            }"#
        );
        let tl_path = tmp.join("video-engine/src/data/timeline.json");
        fs::write(&tl_path, tl_json).unwrap();
        assert!(validate_report(&tmp, &tl_path).is_ok());

        let bad_tl = r#"{
          "theme": "blue-letter",
          "fontFamily": "custom-font:Missing.ttf",
          "bgm": { "src": "bgm/bgm.wav" },
          "scenes": [
            { "id": "s1", "durationSec": 3.0, "type": "single", "media": { "src": "media/P01.jpg", "kind": "image" } }
          ]
        }"#;
        fs::write(&tl_path, bad_tl).unwrap();
        assert!(validate_report(&tmp, &tl_path).is_err());

        let traversal_tl = r#"{
          "theme": "blue-letter",
          "fontFamily": "custom-font:../evil.ttf",
          "bgm": { "src": "bgm/bgm.wav" },
          "scenes": [
            { "id": "s1", "durationSec": 3.0, "type": "single", "media": { "src": "media/P01.jpg", "kind": "image" } }
          ]
        }"#;
        fs::write(&tl_path, traversal_tl).unwrap();
        assert!(validate_report(&tmp, &tl_path).is_err());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_validate_audio_boost_and_image_overlays() {
        let tmp = std::env::temp_dir().join(format!("recap_val_v26_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/bgm")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/custom_assets")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();

        fs::write(tmp.join("video-engine/public/media/clip.mp4"), b"mp4").unwrap();
        fs::write(tmp.join("video-engine/public/bgm/bgm.wav"), b"wav").unwrap();
        fs::write(tmp.join("video-engine/public/custom_assets/sticker.png"), b"png").unwrap();

        let tl_ok = r#"{
          "theme": "warm-retreat",
          "fps": 30,
          "width": 1080,
          "height": 1920,
          "bgm": { "src": "bgm/bgm.wav" },
          "scenes": [
            {
              "id": "s1",
              "durationSec": 4.0,
              "type": "single",
              "media": { "src": "media/clip.mp4", "kind": "video", "volume": 2.5, "bgmDuckLevel": 0.1, "duckBgm": true },
              "imageOverlays": [
                { "id": "ov1", "src": "custom_assets/sticker.png", "x": 100, "y": 200, "width": 320, "height": 320 }
              ]
            }
          ]
        }"#;
        let tl_path = tmp.join("video-engine/src/data/timeline.json");
        fs::write(&tl_path, tl_ok).unwrap();
        assert!(validate_report(&tmp, &tl_path).is_ok());

        let tl_bad_vol = r#"{
          "theme": "warm-retreat",
          "bgm": { "src": "bgm/bgm.wav" },
          "scenes": [
            {
              "id": "s1",
              "durationSec": 4.0,
              "type": "single",
              "media": { "src": "media/clip.mp4", "kind": "video", "volume": 5.5 }
            }
          ]
        }"#;
        fs::write(&tl_path, tl_bad_vol).unwrap();
        assert!(validate_report(&tmp, &tl_path).is_err());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_validate_catches_placeholder_and_winter_summer_mismatch() {
        let tmp = std::env::temp_dir().join(format!("recap_val_v28_p3_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("work")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/bgm")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();

        fs::write(tmp.join("video-engine/public/media/P01.jpg"), b"img").unwrap();
        fs::write(tmp.join("video-engine/public/bgm/bgm.wav"), b"wav").unwrap();

        // 겨울(1월·12월) 촬영 80% + 봄 20% 매니페스트
        fs::write(
            tmp.join("work/media_manifest.json"),
            r#"{
              "items": [
                {"captureTime": "2026-01-10T10:00:00"},
                {"captureTime": "2026-01-11T12:00:00"},
                {"captureTime": "2026-12-24T14:00:00"},
                {"captureTime": "2026-02-02T16:00:00"},
                {"captureTime": "2026-04-05T16:00:00"}
              ]
            }"#,
        )
        .unwrap();

        let tl_path = tmp.join("video-engine/src/data/timeline.json");
        // 1) placeholder 포함 시 오류
        fs::write(
            &tl_path,
            r#"{
              "theme": "blue-letter",
              "bgm": { "src": "bgm/bgm.wav" },
              "scenes": [
                {
                  "id": "s1",
                  "durationSec": 3.0,
                  "type": "single",
                  "media": { "src": "media/P01.jpg", "kind": "image" },
                  "titleOverlay": { "title": "blue / summer memories" }
                }
              ]
            }"#,
        )
        .unwrap();
        let rep1 = validate_detailed(&tmp, &tl_path).unwrap();
        assert!(!rep1.errors.is_empty(), "placeholder 오류가 검출되어야 함");
        assert!(validate_report(&tmp, &tl_path).is_err());

        // 2) 겨울 사진에 "summer" 포함 시 계절 경고
        fs::write(
            &tl_path,
            r#"{
              "theme": "warm-retreat",
              "bgm": { "src": "bgm/bgm.wav" },
              "scenes": [
                {
                  "id": "s1",
                  "durationSec": 3.0,
                  "type": "single",
                  "media": { "src": "media/P01.jpg", "kind": "image" },
                  "caption": { "text": "Warm summer vibes with friends" }
                }
              ]
            }"#,
        )
        .unwrap();
        let rep2 = validate_detailed(&tmp, &tl_path).unwrap();
        assert!(rep2.errors.is_empty(), "errors: {:?}", rep2.errors);
        assert!(
            rep2.warnings.iter().any(|w| w.code == "season_mismatch"),
            "warnings: {:?}",
            rep2.warnings
        );

        let _ = fs::remove_dir_all(&tmp);
    }
}
