use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;

use anyhow::{bail, Context, Result};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::audio::AudioMap;
use crate::server::{list_dir_files, load_settings, parse_brief};
use crate::templates::{aspect_dimensions, find_template, recommend_templates};
use crate::validate::validate_report;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestItemInput {
    #[serde(default)]
    public_src: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    is_portrait: bool,
    #[serde(default = "default_half")]
    focus_x: f64,
    #[serde(default = "default_half")]
    focus_y: f64,
    #[serde(default)]
    has_audio: Option<bool>,
    #[serde(default)]
    day_index: Option<usize>,
}

fn default_half() -> f64 {
    0.5
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestInput {
    #[serde(default)]
    items: Vec<ManifestItemInput>,
}

fn write_silent_wav(path: &Path) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    const SR: u32 = 22050;
    const DURATION_SEC: usize = 2;
    let total_samples = SR as usize * DURATION_SEC;
    let data_bytes = (total_samples * 2) as u32;
    let mut bw = BufWriter::new(File::create(path)?);
    bw.write_all(b"RIFF")?;
    bw.write_all(&(36 + data_bytes).to_le_bytes())?;
    bw.write_all(b"WAVE")?;
    bw.write_all(b"fmt ")?;
    bw.write_all(&16u32.to_le_bytes())?;
    bw.write_all(&1u16.to_le_bytes())?;
    bw.write_all(&1u16.to_le_bytes())?;
    bw.write_all(&SR.to_le_bytes())?;
    bw.write_all(&(SR * 2).to_le_bytes())?;
    bw.write_all(&2u16.to_le_bytes())?;
    bw.write_all(&16u16.to_le_bytes())?;
    bw.write_all(b"data")?;
    bw.write_all(&data_bytes.to_le_bytes())?;
    let zeros = [0u8; 4096];
    let mut rem = data_bytes as usize;
    while rem > 0 {
        let n = rem.min(zeros.len());
        bw.write_all(&zeros[..n])?;
        rem -= n;
    }
    bw.flush()?;
    Ok(())
}

fn make_media_item(
    item: &ManifestItemInput,
    audio_mode: &str,
    idx: usize,
    portrait_canvas: bool,
) -> Value {
    let kb_modes = ["zoom-in", "pan-right", "zoom-out", "pan-left"];
    let kb = kb_modes[idx % kb_modes.len()];
    let kind = if item.kind == "video" { "video" } else { "image" };
    let fx = item.focus_x.clamp(0.0, 1.0);
    let fy = item.focus_y.clamp(0.0, 1.0);

    let mut map = serde_json::Map::new();
    map.insert("src".into(), json!(item.public_src));
    map.insert("kind".into(), json!(kind));
    map.insert("focusX".into(), json!((fx * 1000.0).round() / 1000.0));
    map.insert("focusY".into(), json!((fy * 1000.0).round() / 1000.0));
    map.insert("kenBurns".into(), json!(kb));
    if item.is_portrait && !portrait_canvas {
        map.insert("portraitMode".into(), json!("blur-fill"));
    }
    if kind == "video" {
        map.insert("startFromSec".into(), json!(0));
        let (vol, duck) = match audio_mode {
            "mute" => (0.0, false),
            "keep" => (0.85, false),
            _ => {
                if item.has_audio.unwrap_or(true) {
                    (0.7, true)
                } else {
                    (0.0, false)
                }
            }
        };
        map.insert("volume".into(), json!(vol));
        map.insert("duckBgm".into(), json!(duck));
    }
    Value::Object(map)
}

fn non_empty_or(s: &str, fallback: &str) -> String {
    let t = s.trim();
    if t.is_empty() {
        fallback.to_string()
    } else {
        t.to_string()
    }
}

fn resolve_bgm_source(
    root: &Path,
    audio_map: Option<&AudioMap>,
) -> Result<(String, Vec<Value>, Vec<f64>)> {
    let pub_dir = root.join("video-engine/public");
    let mut primary_src: Option<String> = None;
    let mut tracks_json: Vec<Value> = Vec::new();
    let mut beats_sec: Vec<f64> = Vec::new();

    if let Some(am) = audio_map {
        beats_sec = am.beats_sec.clone();
        if !am.public_src.trim().is_empty() && pub_dir.join(&am.public_src).is_file() {
            primary_src = Some(am.public_src.clone());
        }
        for tr in &am.tracks {
            if !tr.public_src.trim().is_empty() && pub_dir.join(&tr.public_src).is_file() {
                tracks_json.push(json!({
                    "src": tr.public_src,
                    "startFromSec": 0,
                    "durationSec": tr.duration_sec.max(1.0),
                    "volume": 0.85
                }));
            }
        }
    }

    if primary_src.is_none() {
        let synced = list_dir_files(&pub_dir.join("bgm"));
        let picked = synced
            .iter()
            .find(|(n, _, _)| n.starts_with("bgm.") || n.starts_with("track_01."))
            .or_else(|| synced.first());
        if let Some((name, _, _)) = picked {
            primary_src = Some(format!("bgm/{}", name));
        }
    }

    let bgm_src = match primary_src {
        Some(s) => s,
        None => {
            let silent_rel = "bgm/silent_bgm.wav".to_string();
            let silent_path = pub_dir.join(&silent_rel);
            write_silent_wav(&silent_path)?;
            silent_rel
        }
    };

    Ok((bgm_src, tracks_json, beats_sec))
}

fn build_day_stamp(item: &ManifestItemInput, fallback_loc: &str) -> String {
    match (item.day_index, fallback_loc.trim().is_empty()) {
        (Some(d), false) if d >= 1 => format!("DAY {:02} · {}", d, fallback_loc.trim()),
        (Some(d), true) if d >= 1 => format!("DAY {:02}", d),
        (_, false) => fallback_loc.trim().to_string(),
        _ => String::new(),
    }
}

pub fn run_auto_timeline(
    root: &Path,
    force: bool,
    target_sec_override: Option<f64>,
    template_override: Option<&str>,
    aspect_override: Option<&str>,
) -> Result<String> {
    let tl_path = root.join("video-engine/src/data/timeline.json");
    if !force && tl_path.is_file() {
        if let Ok((_, msg)) = validate_report(root, &tl_path) {
            return Ok(msg);
        }
    }

    let manifest_path = root.join("work/media_manifest.json");
    if !manifest_path.is_file() {
        bail!("work/media_manifest.json 을 찾을 수 없습니다. 먼저 '사진·영상 정리(index-media)'를 실행해주세요.");
    }
    let manifest_raw = fs::read_to_string(&manifest_path)
        .with_context(|| format!("Failed reading {}", manifest_path.display()))?;
    let manifest: ManifestInput = serde_json::from_str(&manifest_raw)
        .with_context(|| format!("Invalid JSON in {}", manifest_path.display()))?;

    let pub_dir = root.join("video-engine/public");
    let items: Vec<ManifestItemInput> = manifest
        .items
        .into_iter()
        .filter(|it| !it.public_src.trim().is_empty() && pub_dir.join(&it.public_src).is_file())
        .collect();

    if items.is_empty() {
        bail!("정리된 사진·동영상이 없습니다. 좌측 '사진·영상' 탭에 파일을 올리고 '사진·영상 정리'를 먼저 실행하세요.");
    }

    let audio_map: Option<AudioMap> = root
        .join("work/audio_map.json")
        .is_file()
        .then(|| fs::read_to_string(root.join("work/audio_map.json")).ok())
        .flatten()
        .and_then(|s| serde_json::from_str::<AudioMap>(&s).ok());

    let brief = parse_brief(root);
    let settings = load_settings(root);

    let raw_tpl = template_override
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if !brief.template_id.trim().is_empty() {
                brief.template_id.trim()
            } else {
                settings.template_id.trim()
            }
        });
    let raw_aspect = aspect_override
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if !brief.aspect_ratio.trim().is_empty() {
                brief.aspect_ratio.trim()
            } else {
                settings.aspect_ratio.trim()
            }
        });

    let need_analysis =
        raw_tpl.is_empty() || raw_tpl == "auto" || raw_aspect.is_empty() || raw_aspect == "auto";
    let analysis = if need_analysis {
        Some(recommend_templates(root))
    } else {
        None
    };

    let resolved_tpl_id = if raw_tpl.is_empty() || raw_tpl == "auto" {
        analysis
            .as_ref()
            .map(|a| a.recommended_template_id.as_str())
            .unwrap_or("blue-postcard")
            .to_string()
    } else {
        raw_tpl.to_string()
    };
    let spec = find_template(&resolved_tpl_id);

    let resolved_aspect_raw = if raw_aspect.is_empty() || raw_aspect == "auto" {
        analysis
            .as_ref()
            .map(|a| a.recommended_aspect.as_str())
            .unwrap_or("16:9")
            .to_string()
    } else {
        raw_aspect.to_string()
    };
    let (aspect_str, width, height) = aspect_dimensions(&resolved_aspect_raw);
    let portrait_canvas = height > width;

    let (bgm_src, bgm_tracks, beats_raw) = resolve_bgm_source(root, audio_map.as_ref())?;

    let audio_dur = audio_map
        .as_ref()
        .map(|a| a.duration_sec)
        .filter(|d| *d >= 6.0 && *d <= 180.0);

    let base_dur_per_item = ((spec.min_sec + spec.max_sec) * 0.5).clamp(1.6, 3.8);
    let target_total_sec = target_sec_override
        .filter(|v| *v >= 5.0)
        .or(brief.target_duration_sec.filter(|v| *v >= 5.0))
        .or(settings.target_duration_sec.filter(|v| *v >= 5.0))
        .or(audio_dur)
        .unwrap_or_else(|| (items.len() as f64 * base_dur_per_item).clamp(12.0, 60.0));

    // 영문 제목이 비어 있으면 임의 영문을 만들지 않고 생략
    let title = non_empty_or(&brief.title, "우리의 기록");
    let has_eng_title = !brief.main_title.trim().is_empty();
    let main_title = if has_eng_title {
        brief.main_title.trim().to_string()
    } else {
        title.clone()
    };
    let sub_title = if !brief.sub_title.trim().is_empty() {
        brief.sub_title.trim().to_string()
    } else if has_eng_title {
        brief.date_location.trim().to_string()
    } else {
        String::new()
    };
    let date_loc = brief.date_location.trim().to_string();
    let opening_caption = non_empty_or(&brief.opening_text, "오늘의 기억을 한 장씩 꺼내 봐요");
    let ending_lines: Vec<String> = if brief.ending_text.trim().is_empty() {
        vec!["함께여서 더욱 빛났던 시간".into(), "우리의 다음 이야기도 계속됩니다".into()]
    } else {
        vec![brief.ending_text.trim().to_string(), "우리의 기억은 언제나 진행형".into()]
    };
    let audio_mode = brief.audio_mode.as_str();

    let cutouts: Vec<String> = list_dir_files(&pub_dir.join("cutouts"))
        .into_iter()
        .map(|(n, _, _)| n)
        .filter(|n| n.to_ascii_lowercase().ends_with(".png"))
        .collect();

    let mut scenes: Vec<Value> = Vec::new();
    let total_items = items.len();
    let avg_dur = ((spec.min_sec + spec.max_sec) * 0.5 * 10.0).round() / 10.0;
    let fast_cut = spec.max_sec <= 2.9;
    let cap_style = if fast_cut || spec.id == "editorial-magazine" || spec.id == "minimal-lookbook" {
        "clean"
    } else {
        "handwritten"
    };

    // Scene 1: Template Hero Opening
    let mut cursor: usize;
    let opt_sub = if sub_title.is_empty() && !date_loc.is_empty() {
        Some(date_loc.clone())
    } else if !sub_title.is_empty() {
        Some(sub_title.clone())
    } else {
        None
    };
    match spec.hero_scene_type {
        "kinetic-title" => {
            let mut sc = json!({
                "id": "scene_01_opening",
                "durationSec": (avg_dur + 0.4).min(4.0),
                "type": "kinetic-title",
                "transitionIn": "fade",
                "transitionDurationSec": 0.5,
                "outerFrame": spec.outer_frame,
                "media": make_media_item(&items[0], audio_mode, 0, portrait_canvas),
                "bigHeadline": main_title,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": "clean" }
            });
            if !date_loc.is_empty() {
                sc.as_object_mut().unwrap().insert("kickerText".into(), json!(date_loc));
            }
            if let Some(ref s) = opt_sub {
                sc.as_object_mut().unwrap().insert("subHeadline".into(), json!(s));
            }
            scenes.push(sc);
            cursor = if total_items > 1 { 1 } else { 0 };
        }
        "film-strip" => {
            let take_n = total_items.min(2);
            let photos: Vec<Value> = (0..take_n)
                .map(|i| make_media_item(&items[i], audio_mode, i, portrait_canvas))
                .collect();
            let stamp = build_day_stamp(&items[0], &date_loc);
            let mut sc = json!({
                "id": "scene_01_opening",
                "durationSec": avg_dur + 0.4,
                "type": "film-strip",
                "transitionIn": "fade",
                "transitionDurationSec": 0.6,
                "outerFrame": spec.outer_frame,
                "media": photos[0],
                "photos": photos,
                "dateStamp": if stamp.is_empty() { "35MM".to_string() } else { format!("35MM · {}", stamp) },
                "locationTitle": main_title,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": "clean" }
            });
            if let Some(ref s) = opt_sub {
                sc.as_object_mut().unwrap().insert("locationSubtitle".into(), json!(s));
            }
            scenes.push(sc);
            cursor = if total_items > take_n { take_n } else { 0 };
        }
        "magazine-grid" => {
            let take_n = total_items.min(2);
            let photos: Vec<Value> = (0..take_n)
                .map(|i| make_media_item(&items[i], audio_mode, i, portrait_canvas))
                .collect();
            let mut sc = json!({
                "id": "scene_01_opening",
                "durationSec": avg_dur + 0.5,
                "type": "magazine-grid",
                "transitionIn": "fade",
                "transitionDurationSec": 0.6,
                "outerFrame": spec.outer_frame,
                "bigHeadline": main_title,
                "photos": photos
            });
            if !date_loc.is_empty() {
                sc.as_object_mut().unwrap().insert("issueLabel".into(), json!(date_loc));
            }
            if has_eng_title && title != main_title {
                sc.as_object_mut().unwrap().insert("kickerText".into(), json!(title));
            }
            if let Some(ref s) = opt_sub {
                sc.as_object_mut().unwrap().insert("subHeadline".into(), json!(s));
            }
            scenes.push(sc);
            cursor = if total_items > take_n { take_n } else { 0 };
        }
        "postcard" => {
            let take_n = total_items.min(2);
            let photos: Vec<Value> = (0..take_n)
                .map(|i| make_media_item(&items[i], audio_mode, i, portrait_canvas))
                .collect();
            let mut sc = json!({
                "id": "scene_01_opening",
                "durationSec": avg_dur + 0.5,
                "type": "postcard",
                "transitionIn": "fade",
                "transitionDurationSec": 0.6,
                "outerFrame": "none",
                "photoLayout": "spread",
                "locationTitle": main_title,
                "photos": photos,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": "handwritten" },
                "overlays": [{ "type": "paper-airplane", "preset": "arc-up" }]
            });
            if let Some(ref s) = opt_sub {
                sc.as_object_mut().unwrap().insert("locationSubtitle".into(), json!(s));
            }
            scenes.push(sc);
            cursor = if total_items > take_n { take_n } else { 0 };
        }
        "polaroid-stack" => {
            let take_n = total_items.min(2);
            let photos: Vec<Value> = (0..take_n)
                .map(|i| make_media_item(&items[i], audio_mode, i, portrait_canvas))
                .collect();
            scenes.push(json!({
                "id": "scene_01_opening",
                "durationSec": avg_dur + 0.4,
                "type": "polaroid-stack",
                "transitionIn": "fade",
                "transitionDurationSec": 0.6,
                "outerFrame": "none",
                "photoLayout": "spread",
                "stackCaption": main_title,
                "photos": photos,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": "handwritten" }
            }));
            cursor = if total_items > take_n { take_n } else { 0 };
        }
        "split" if total_items >= 2 => {
            let mut to = json!({
                "title": main_title,
                "style": if has_eng_title { "italic-serif" } else { "clean" },
                "position": "center-top"
            });
            if let Some(ref s) = opt_sub {
                to.as_object_mut().unwrap().insert("subtitle".into(), json!(s));
            }
            scenes.push(json!({
                "id": "scene_01_opening",
                "durationSec": avg_dur + 0.4,
                "type": "split",
                "transitionIn": "fade",
                "transitionDurationSec": 0.6,
                "outerFrame": spec.outer_frame,
                "splitDirection": "diagonal",
                "leftMedia": make_media_item(&items[0], audio_mode, 0, portrait_canvas),
                "rightMedia": make_media_item(&items[1], audio_mode, 1, portrait_canvas),
                "leftLabel": main_title,
                "rightLabel": if date_loc.is_empty() { "DAY 01".to_string() } else { date_loc.clone() },
                "titleOverlay": to,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": cap_style }
            }));
            cursor = if total_items > 2 { 2 } else { 0 };
        }
        _ => {
            let mut to = json!({
                "title": main_title,
                "style": if has_eng_title { "italic-serif" } else { "clean" },
                "position": "center"
            });
            if let Some(ref s) = opt_sub {
                to.as_object_mut().unwrap().insert("subtitle".into(), json!(s));
            }
            scenes.push(json!({
                "id": "scene_01_opening",
                "durationSec": avg_dur + 0.5,
                "type": "single",
                "transitionIn": "fade",
                "transitionDurationSec": 0.6,
                "outerFrame": spec.outer_frame,
                "media": make_media_item(&items[0], audio_mode, 0, portrait_canvas),
                "titleOverlay": to,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": cap_style },
                "overlays": [{ "type": "paper-airplane", "preset": "arc-up" }]
            }));
            cursor = if total_items > 1 { 1 } else { 0 };
        }
    }

    let mid_captions = [
        "함께 걸었던 걸음 하나하나",
        "웃음소리가 가득했던 오후",
        "햇살보다 따뜻했던 우리의 순간",
        "오래도록 간직하고 싶은 장면",
        "같은 마음으로 바라본 풍경",
    ];
    let mut scene_num = 2usize;
    let mut used_cutout = false;
    let end_limit = if total_items >= 4 {
        total_items.saturating_sub(1)
    } else {
        total_items
    };

    while cursor < end_limit && scenes.len() < 11 {
        let cap_text = mid_captions[(scene_num - 2) % mid_captions.len()];
        let remaining = end_limit - cursor;

        if !used_cutout && !cutouts.is_empty() && remaining >= 1 {
            used_cutout = true;
            let bg = &items[cursor % total_items];
            scenes.push(json!({
                "id": format!("scene_{:02}_cutout", scene_num),
                "durationSec": avg_dur,
                "type": "cutout-hero",
                "transitionIn": "wave",
                "transitionDurationSec": 0.6,
                "outerFrame": spec.outer_frame,
                "cutoutSrc": format!("cutouts/{}", cutouts[0]),
                "bgMedia": make_media_item(bg, audio_mode, cursor, portrait_canvas),
                "heroWord": main_title,
                "accentShape": "circle",
                "caption": {
                    "text": cap_text,
                    "position": "bottom-center",
                    "style": "note-tag"
                }
            }));
            cursor += 1;
            scene_num += 1;
            continue;
        }

        let pattern = spec.body_sequence[(scene_num - 2) % spec.body_sequence.len()];
        let trans = if scene_num % 2 == 0 {
            spec.default_transition
        } else {
            "fade"
        };

        match pattern {
            "split" if remaining >= 2 => {
                let left = make_media_item(&items[cursor], audio_mode, cursor, portrait_canvas);
                let right = make_media_item(&items[cursor + 1], audio_mode, cursor + 1, portrait_canvas);
                scenes.push(json!({
                    "id": format!("scene_{:02}_split", scene_num),
                    "durationSec": avg_dur,
                    "type": "split",
                    "transitionIn": trans,
                    "transitionDurationSec": 0.55,
                    "outerFrame": spec.outer_frame,
                    "splitDirection": "diagonal",
                    "leftMedia": left,
                    "rightMedia": right,
                    "caption": { "text": cap_text, "position": "lower-third", "style": cap_style }
                }));
                cursor += 2;
            }
            "postcard" if remaining >= 1 => {
                let take_n = remaining.min(3);
                let photos: Vec<Value> = (0..take_n)
                    .map(|k| make_media_item(&items[cursor + k], audio_mode, cursor + k, portrait_canvas))
                    .collect();
                scenes.push(json!({
                    "id": format!("scene_{:02}_postcard", scene_num),
                    "durationSec": (avg_dur + 0.3).min(4.2),
                    "type": "postcard",
                    "transitionIn": "wave",
                    "transitionDurationSec": 0.65,
                    "outerFrame": "none",
                    "photoLayout": "spread",
                    "locationTitle": date_loc,
                    "locationSubtitle": sub_title,
                    "photos": photos,
                    "overlays": [{ "type": "floating-particles", "variant": "bokeh", "count": 8 }]
                }));
                cursor += take_n;
            }
            "polaroid-stack" if remaining >= 1 => {
                let take_n = remaining.min(3);
                let photos: Vec<Value> = (0..take_n)
                    .map(|k| make_media_item(&items[cursor + k], audio_mode, cursor + k, portrait_canvas))
                    .collect();
                scenes.push(json!({
                    "id": format!("scene_{:02}_polaroid", scene_num),
                    "durationSec": avg_dur + 0.2,
                    "type": "polaroid-stack",
                    "transitionIn": trans,
                    "transitionDurationSec": 0.6,
                    "outerFrame": "none",
                    "photoLayout": "spread",
                    "photos": photos,
                    "overlays": [{ "type": "sparkles", "count": 8 }],
                    "caption": { "text": cap_text, "position": "bottom-center", "style": cap_style }
                }));
                cursor += take_n;
            }
            "film-strip" => {
                let take_n = remaining.min(2);
                let photos: Vec<Value> = (0..take_n)
                    .map(|k| make_media_item(&items[cursor + k], audio_mode, cursor + k, portrait_canvas))
                    .collect();
                scenes.push(json!({
                    "id": format!("scene_{:02}_film", scene_num),
                    "durationSec": avg_dur,
                    "type": "film-strip",
                    "transitionIn": trans,
                    "transitionDurationSec": 0.5,
                    "outerFrame": spec.outer_frame,
                    "media": photos[0],
                    "photos": photos,
                    "dateStamp": build_day_stamp(&items[cursor], &date_loc),
                    "locationTitle": title,
                    "locationSubtitle": cap_text
                }));
                cursor += take_n;
            }
            "magazine-grid" => {
                let take_n = remaining.min(3);
                let photos: Vec<Value> = (0..take_n)
                    .map(|k| make_media_item(&items[cursor + k], audio_mode, cursor + k, portrait_canvas))
                    .collect();
                scenes.push(json!({
                    "id": format!("scene_{:02}_mag", scene_num),
                    "durationSec": avg_dur + 0.2,
                    "type": "magazine-grid",
                    "transitionIn": "fade",
                    "transitionDurationSec": 0.6,
                    "outerFrame": spec.outer_frame,
                    "issueLabel": build_day_stamp(&items[cursor], &date_loc),
                    "kickerText": format!("SCENE {:02}", scene_num),
                    "bigHeadline": main_title,
                    "subHeadline": cap_text,
                    "photos": photos
                }));
                cursor += take_n;
            }
            "collage-grid" => {
                let take_n = remaining.min(4);
                let photos: Vec<Value> = (0..take_n)
                    .map(|k| make_media_item(&items[cursor + k], audio_mode, cursor + k, portrait_canvas))
                    .collect();
                scenes.push(json!({
                    "id": format!("scene_{:02}_collage", scene_num),
                    "durationSec": avg_dur + 0.2,
                    "type": "collage-grid",
                    "transitionIn": trans,
                    "transitionDurationSec": 0.55,
                    "outerFrame": spec.outer_frame,
                    "locationTitle": title,
                    "dateStamp": build_day_stamp(&items[cursor], &date_loc),
                    "photos": photos
                }));
                cursor += take_n;
            }
            "kinetic-title" => {
                let m = make_media_item(&items[cursor], audio_mode, cursor, portrait_canvas);
                let mut sc = json!({
                    "id": format!("scene_{:02}_kinetic", scene_num),
                    "durationSec": spec.min_sec.max(1.5),
                    "type": "kinetic-title",
                    "transitionIn": trans,
                    "transitionDurationSec": 0.45,
                    "outerFrame": spec.outer_frame,
                    "media": m,
                    "kickerText": build_day_stamp(&items[cursor], &date_loc),
                    "bigHeadline": cap_text
                });
                if !sub_title.is_empty() {
                    sc.as_object_mut().unwrap().insert("subHeadline".into(), json!(sub_title));
                }
                scenes.push(sc);
                cursor += 1;
            }
            _ => {
                let m = make_media_item(&items[cursor], audio_mode, cursor, portrait_canvas);
                scenes.push(json!({
                    "id": format!("scene_{:02}_single", scene_num),
                    "durationSec": avg_dur,
                    "type": "single",
                    "transitionIn": trans,
                    "transitionDurationSec": 0.55,
                    "outerFrame": spec.outer_frame,
                    "media": m,
                    "caption": { "text": cap_text, "position": "bottom-center", "style": cap_style }
                }));
                cursor += 1;
            }
        }
        scene_num += 1;
    }

    // Closing Scene matching spec.outro_scene_type
    if spec.outro_scene_type == "kinetic-title" {
        let last_item = &items[total_items - 1];
        let mut sc = json!({
            "id": format!("scene_{:02}_outro", scene_num),
            "durationSec": 2.4,
            "type": "kinetic-title",
            "transitionIn": "fade",
            "transitionDurationSec": 0.55,
            "outerFrame": spec.outer_frame,
            "media": make_media_item(last_item, audio_mode, total_items - 1, portrait_canvas),
            "bigHeadline": ending_lines[0],
            "subHeadline": ending_lines.get(1).cloned().unwrap_or_default()
        });
        if !date_loc.is_empty() {
            sc.as_object_mut().unwrap().insert("kickerText".into(), json!(date_loc));
        }
        scenes.push(sc);
    } else {
        let outro_start = total_items.saturating_sub(3);
        let outro_photos: Vec<Value> = (outro_start..total_items)
            .map(|i| make_media_item(&items[i], audio_mode, i, portrait_canvas))
            .collect();
        let mut sc = json!({
            "id": format!("scene_{:02}_outro", scene_num),
            "durationSec": 3.4,
            "type": "notebook-outro",
            "transitionIn": "fade",
            "transitionDurationSec": 0.75,
            "outerFrame": "none",
            "photoLayout": "spread",
            "outroPhotos": outro_photos,
            "closingLines": ending_lines,
            "overlays": [{ "type": "paper-airplane", "preset": "outro-loop" }]
        });
        if !date_loc.is_empty() {
            sc.as_object_mut().unwrap().insert("signature".into(), json!(date_loc));
        }
        scenes.push(sc);
    }

    // Scale durations proportionally to target_total_sec
    let raw_sum: f64 = scenes
        .iter()
        .filter_map(|s| s.get("durationSec").and_then(|v| v.as_f64()))
        .sum();
    if raw_sum > 0.0 {
        let ratio = target_total_sec / raw_sum;
        let last_idx = scenes.len().saturating_sub(1);
        let mut acc = 0.0f64;
        for (i, s) in scenes.iter_mut().enumerate() {
            let base = s.get("durationSec").and_then(|v| v.as_f64()).unwrap_or(2.6);
            let dur = if i < last_idx {
                let d = ((base * ratio) * 10.0).round() / 10.0;
                let clamped = d.max(if fast_cut { 0.9 } else { 1.2 });
                acc += clamped;
                clamped
            } else {
                let rem = ((target_total_sec - acc) * 10.0).round() / 10.0;
                rem.max(1.3)
            };
            if let Some(obj) = s.as_object_mut() {
                obj.insert("durationSec".into(), json!(dur));
            }
        }
    }

    let effective_total: f64 = scenes
        .iter()
        .filter_map(|s| s.get("durationSec").and_then(|v| v.as_f64()))
        .sum();
    let beat_times: Vec<f64> = beats_raw
        .into_iter()
        .filter(|b| *b >= 0.0 && *b <= effective_total)
        .collect();

    let mut root_obj = serde_json::Map::new();
    root_obj.insert("title".into(), json!(title));
    root_obj.insert("templateId".into(), json!(spec.id));
    root_obj.insert("aspectRatio".into(), json!(aspect_str));
    root_obj.insert("lookPreset".into(), json!(spec.look_preset));
    root_obj.insert("theme".into(), json!(spec.theme));
    root_obj.insert("fps".into(), json!(30));
    root_obj.insert("width".into(), json!(width));
    root_obj.insert("height".into(), json!(height));
    root_obj.insert("showProgressBar".into(), json!(true));
    root_obj.insert(
        "bgm".into(),
        json!({
            "src": bgm_src,
            "startFromSec": 0,
            "volume": 0.85,
            "fadeInSec": 1.0,
            "fadeOutSec": (effective_total * 0.14).clamp(0.8, 2.5)
        }),
    );
    if !bgm_tracks.is_empty() {
        root_obj.insert("bgmTracks".into(), Value::Array(bgm_tracks));
    }
    if !beat_times.is_empty() {
        root_obj.insert("beatTimesSec".into(), json!(beat_times));
    }
    root_obj.insert("scenes".into(), Value::Array(scenes));

    if let Some(parent) = tl_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&tl_path, serde_json::to_string_pretty(&Value::Object(root_obj))?)?;

    let (_, msg) = validate_report(root, &tl_path)?;
    Ok(msg)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::templates::TEMPLATE_CATALOG;
    use std::path::PathBuf;

    fn setup_dummy_workspace(name: &str) -> PathBuf {
        let tmp = std::env::temp_dir().join(format!("{}_{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("work")).unwrap();
        fs::create_dir_all(tmp.join("input")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();

        for i in 1..=8 {
            fs::write(
                tmp.join(format!("video-engine/public/media/P{:02}.jpg", i)),
                b"dummyjpg",
            )
            .unwrap();
        }
        let manifest = json!({
            "items": (1..=8).map(|i| json!({
                "id": format!("P{:02}", i),
                "kind": "image",
                "publicSrc": format!("media/P{:02}.jpg", i),
                "isPortrait": i == 4 || i == 7,
                "dayIndex": if i > 4 { 2 } else { 1 },
                "focusX": 0.5,
                "focusY": 0.4,
                "brightness": 0.54,
                "saturation": 0.40,
                "warmth": 0.04
            })).collect::<Vec<_>>()
        });
        fs::write(
            tmp.join("work/media_manifest.json"),
            serde_json::to_string_pretty(&manifest).unwrap(),
        )
        .unwrap();
        tmp
    }

    #[test]
    fn test_auto_timeline_respects_target_duration_and_validates() {
        let tmp = setup_dummy_workspace("recap_auto_tl_test");

        let msg = run_auto_timeline(&tmp, true, Some(12.0), Some("auto"), Some("16:9")).unwrap();
        assert!(msg.contains("valid"));
        let raw: Value = serde_json::from_str(
            &fs::read_to_string(tmp.join("video-engine/src/data/timeline.json")).unwrap(),
        )
        .unwrap();
        let total: f64 = raw["scenes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["durationSec"].as_f64().unwrap())
            .sum();
        assert!((total - 12.0).abs() <= 1.5, "total was {}", total);
        assert!(tmp.join("video-engine/public/bgm/silent_bgm.wav").is_file());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_all_12_templates_x_4_aspects_validate() {
        let tmp = setup_dummy_workspace("recap_12x4_matrix");
        let aspects = [
            ("16:9", 1920u64, 1080u64),
            ("9:16", 1080u64, 1920u64),
            ("4:5", 1080u64, 1350u64),
            ("1:1", 1080u64, 1080u64),
        ];

        for spec in TEMPLATE_CATALOG {
            for &(aspect, exp_w, exp_h) in &aspects {
                let msg =
                    run_auto_timeline(&tmp, true, Some(14.0), Some(spec.id), Some(aspect)).unwrap();
                assert!(
                    msg.contains("valid"),
                    "template {} aspect {} failed: {}",
                    spec.id,
                    aspect,
                    msg
                );
                let raw: Value = serde_json::from_str(
                    &fs::read_to_string(tmp.join("video-engine/src/data/timeline.json")).unwrap(),
                )
                .unwrap();
                assert_eq!(raw["templateId"].as_str(), Some(spec.id));
                assert_eq!(raw["aspectRatio"].as_str(), Some(aspect));
                assert_eq!(raw["lookPreset"].as_str(), Some(spec.look_preset));
                assert_eq!(raw["theme"].as_str(), Some(spec.theme));
                assert_eq!(raw["width"].as_u64(), Some(exp_w));
                assert_eq!(raw["height"].as_u64(), Some(exp_h));
            }
        }

        let _ = fs::remove_dir_all(&tmp);
    }
}
