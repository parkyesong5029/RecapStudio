use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;

use anyhow::{bail, Context, Result};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::audio::AudioMap;
use crate::server::{list_dir_files, load_settings, parse_brief};
use crate::validate::validate_report;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestItemInput {
    #[serde(default)]
    public_src: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    original_file: String,
    #[serde(default)]
    is_portrait: bool,
    #[serde(default = "default_half")]
    focus_x: f64,
    #[serde(default = "default_half")]
    focus_y: f64,
    #[serde(default)]
    duration_sec: Option<f64>,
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
    let data_bytes = (total_samples * 2) as u32; // 16-bit mono
    let mut bw = BufWriter::new(File::create(path)?);
    bw.write_all(b"RIFF")?;
    bw.write_all(&(36 + data_bytes).to_le_bytes())?;
    bw.write_all(b"WAVE")?;
    bw.write_all(b"fmt ")?;
    bw.write_all(&16u32.to_le_bytes())?;
    bw.write_all(&1u16.to_le_bytes())?; // PCM
    bw.write_all(&1u16.to_le_bytes())?; // mono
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

fn make_media_item(item: &ManifestItemInput, audio_mode: &str, idx: usize) -> Value {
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
    if item.is_portrait {
        map.insert("portraitMode".into(), json!("blur-fill"));
    }
    if kind == "video" {
        map.insert("startFromSec".into(), json!(0));
        let (vol, duck) = match audio_mode {
            "mute" => (0.0, false),
            "keep" => (0.85, false),
            _ => (0.75, true),
        };
        map.insert("volume".into(), json!(vol));
        map.insert("duckBgm".into(), json!(duck));
    }
    Value::Object(map)
}

fn non_empty_or(raw: &str, fallback: &str) -> String {
    let t = raw.trim();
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
    let pub_bgm_dir = pub_dir.join("bgm");
    fs::create_dir_all(&pub_bgm_dir)?;

    let mut tracks_json: Vec<Value> = Vec::new();
    let mut beats_sec: Vec<f64> = Vec::new();
    let mut primary_src: Option<String> = None;

    if let Some(am) = audio_map {
        beats_sec = am.beats_sec.clone();
        if !am.public_src.trim().is_empty() && pub_dir.join(&am.public_src).is_file() {
            primary_src = Some(am.public_src.clone());
        }
        if am.tracks.len() > 1 {
            for tr in &am.tracks {
                if !tr.public_src.trim().is_empty()
                    && pub_dir.join(&tr.public_src).is_file()
                    && tr.duration_sec > 0.05
                {
                    tracks_json.push(json!({
                        "src": tr.public_src,
                        "title": tr.file_name,
                        "startFromSec": 0,
                        "durationSec": (tr.duration_sec * 100.0).round() / 100.0,
                        "volume": 0.85
                    }));
                }
            }
        }
    }

    if primary_src.is_none() {
        let synced = list_dir_files(&pub_bgm_dir);
        let picked = synced
            .iter()
            .find(|(n, _, _)| n.starts_with("bgm.") || n.starts_with("track_01."))
            .or_else(|| synced.iter().find(|(n, _, _)| n != "silent_bgm.wav"))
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

pub fn run_auto_timeline(
    root: &Path,
    force: bool,
    target_sec_override: Option<f64>,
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

    let valid_themes = ["blue-letter", "warm-retreat", "sunny-travel", "autumn-memory"];
    let theme = if valid_themes.contains(&brief.theme.as_str()) {
        brief.theme.as_str()
    } else {
        "warm-retreat"
    };

    let (bgm_src, bgm_tracks, beats_raw) = resolve_bgm_source(root, audio_map.as_ref())?;

    let audio_dur = audio_map
        .as_ref()
        .map(|a| a.duration_sec)
        .filter(|d| *d >= 6.0 && *d <= 180.0);

    let target_total_sec = target_sec_override
        .filter(|v| *v >= 5.0)
        .or(brief.target_duration_sec.filter(|v| *v >= 5.0))
        .or(settings.target_duration_sec.filter(|v| *v >= 5.0))
        .or(audio_dur)
        .unwrap_or_else(|| (items.len() as f64 * 2.8).clamp(12.0, 60.0));

    let title = non_empty_or(&brief.title, "우리의 기록");
    let main_title = non_empty_or(&brief.main_title, &title);
    let sub_title = non_empty_or(&brief.sub_title, &brief.date_location);
    let date_loc = non_empty_or(&brief.date_location, "RECAP");
    let opening_caption = non_empty_or(&brief.opening_text, "기억나? 우리가 함께 웃던 그 순간");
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

    // Scene 1: Opening single scene with title overlay & paper airplane
    scenes.push(json!({
        "id": "scene_01_opening",
        "durationSec": 3.4,
        "type": "single",
        "transitionIn": "fade",
        "transitionDurationSec": 0.7,
        "outerFrame": "cream",
        "media": make_media_item(&items[0], audio_mode, 0),
        "titleOverlay": {
            "title": main_title,
            "subtitle": if sub_title.is_empty() { date_loc.clone() } else { sub_title.clone() },
            "style": "italic-serif",
            "position": "center"
        },
        "caption": {
            "text": opening_caption,
            "position": "bottom-center",
            "style": "handwritten"
        },
        "overlays": [
            { "type": "paper-airplane", "preset": "arc-up" }
        ]
    }));

    // Middle scenes: cycle through non-overlapping layouts using remaining items
    let mid_captions = [
        "함께 걸었던 걸음 하나하나",
        "웃음소리가 가득했던 오후",
        "햇살보다 따뜻했던 우리의 순간",
        "오래도록 간직하고 싶은 장면",
        "같은 마음으로 바라본 풍경",
    ];
    let mut cursor = if total_items > 1 { 1 } else { 0 };
    let mut scene_num = 2usize;
    let mut used_cutout = false;
    let end_limit = if total_items >= 4 {
        total_items.saturating_sub(2)
    } else {
        total_items
    };

    while cursor < end_limit && scenes.len() < 10 {
        let cap_text = mid_captions[(scene_num - 2) % mid_captions.len()];
        let remaining = end_limit - cursor;

        if !used_cutout && !cutouts.is_empty() && remaining >= 1 {
            used_cutout = true;
            let bg = &items[cursor % total_items];
            scenes.push(json!({
                "id": format!("scene_{:02}_cutout", scene_num),
                "durationSec": 2.8,
                "type": "cutout-hero",
                "transitionIn": "wave",
                "transitionDurationSec": 0.6,
                "outerFrame": "navy",
                "cutoutSrc": format!("cutouts/{}", cutouts[0]),
                "bgMedia": make_media_item(bg, audio_mode, cursor),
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

        let pattern = (scene_num - 2) % 4;
        match pattern {
            0 if remaining >= 2 => {
                let left = make_media_item(&items[cursor], audio_mode, cursor);
                let right = make_media_item(&items[cursor + 1], audio_mode, cursor + 1);
                scenes.push(json!({
                    "id": format!("scene_{:02}_split", scene_num),
                    "durationSec": 2.6,
                    "type": "split",
                    "transitionIn": "diagonal",
                    "transitionDurationSec": 0.6,
                    "outerFrame": "none",
                    "splitDirection": "diagonal",
                    "leftMedia": left,
                    "rightMedia": right,
                    "caption": {
                        "text": cap_text,
                        "position": "lower-third",
                        "style": "handwritten"
                    }
                }));
                cursor += 2;
            }
            1 if remaining >= 2 => {
                let take_n = remaining.min(2);
                let photos: Vec<Value> = (0..take_n)
                    .map(|k| make_media_item(&items[cursor + k], audio_mode, cursor + k))
                    .collect();
                scenes.push(json!({
                    "id": format!("scene_{:02}_postcard", scene_num),
                    "durationSec": 3.2,
                    "type": "postcard",
                    "transitionIn": "wave",
                    "transitionDurationSec": 0.7,
                    "outerFrame": "none",
                    "photoLayout": "spread",
                    "locationTitle": date_loc,
                    "locationSubtitle": sub_title,
                    "photos": photos,
                    "overlays": [
                        { "type": "floating-particles", "variant": "bokeh", "count": 10 }
                    ]
                }));
                cursor += take_n;
            }
            2 if remaining >= 2 => {
                let take_n = remaining.min(3);
                let photos: Vec<Value> = (0..take_n)
                    .map(|k| make_media_item(&items[cursor + k], audio_mode, cursor + k))
                    .collect();
                scenes.push(json!({
                    "id": format!("scene_{:02}_polaroid", scene_num),
                    "durationSec": 3.0,
                    "type": "polaroid-stack",
                    "transitionIn": "color-bars",
                    "transitionDurationSec": 0.6,
                    "outerFrame": "none",
                    "photoLayout": "spread",
                    "photos": photos,
                    "overlays": [
                        { "type": "sparkles", "count": 10 }
                    ],
                    "caption": {
                        "text": cap_text,
                        "position": "bottom-center",
                        "style": "handwritten"
                    }
                }));
                cursor += take_n;
            }
            _ => {
                let mut m = make_media_item(&items[cursor], audio_mode, cursor);
                if let Some(vid_dur) = items[cursor].duration_sec {
                    if items[cursor].kind == "video" && items[cursor].has_audio.unwrap_or(true) {
                        let _ = vid_dur;
                        if let Some(obj) = m.as_object_mut() {
                            obj.insert("volume".into(), json!(if audio_mode == "mute" { 0.0 } else { 0.75 }));
                        }
                    }
                }
                scenes.push(json!({
                    "id": format!("scene_{:02}_single", scene_num),
                    "durationSec": 2.6,
                    "type": "single",
                    "transitionIn": "light-leak",
                    "transitionDurationSec": 0.6,
                    "outerFrame": "tilted-cream",
                    "media": m,
                    "caption": {
                        "text": cap_text,
                        "position": "bottom-center",
                        "style": "clean"
                    }
                }));
                cursor += 1;
            }
        }
        scene_num += 1;
    }

    // Closing notebook-outro scene (using tail items)
    let outro_start = total_items.saturating_sub(3);
    let outro_photos: Vec<Value> = (outro_start..total_items)
        .map(|i| make_media_item(&items[i], audio_mode, i))
        .collect();
    scenes.push(json!({
        "id": format!("scene_{:02}_outro", scene_num),
        "durationSec": 3.6,
        "type": "notebook-outro",
        "transitionIn": "fade",
        "transitionDurationSec": 0.8,
        "outerFrame": "none",
        "photoLayout": "spread",
        "outroPhotos": outro_photos,
        "closingLines": ending_lines,
        "signature": date_loc,
        "overlays": [
            { "type": "paper-airplane", "preset": "outro-loop" }
        ]
    }));

    // Scale scene durations proportionally so total matches target_total_sec
    let raw_sum: f64 = scenes
        .iter()
        .filter_map(|s| s.get("durationSec").and_then(|v| v.as_f64()))
        .sum();
    if raw_sum > 0.0 {
        let ratio = target_total_sec / raw_sum;
        let last_idx = scenes.len().saturating_sub(1);
        let mut acc = 0.0f64;
        for (i, s) in scenes.iter_mut().enumerate() {
            let base = s.get("durationSec").and_then(|v| v.as_f64()).unwrap_or(2.8);
            let dur = if i < last_idx {
                let d = ((base * ratio) * 10.0).round() / 10.0;
                let clamped = d.max(1.2);
                acc += clamped;
                clamped
            } else {
                let rem = ((target_total_sec - acc) * 10.0).round() / 10.0;
                rem.max(1.5)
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
    root_obj.insert("theme".into(), json!(theme));
    root_obj.insert("fps".into(), json!(30));
    root_obj.insert("width".into(), json!(1920));
    root_obj.insert("height".into(), json!(1080));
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
    use std::path::PathBuf;

    #[test]
    fn test_auto_timeline_respects_target_duration_and_validates() {
        let tmp = std::env::temp_dir().join(format!("recap_auto_tl_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("work")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();

        for i in 1..=5 {
            fs::write(
                tmp.join(format!("video-engine/public/media/P{:02}.jpg", i)),
                b"dummyjpg",
            )
            .unwrap();
        }
        let manifest = json!({
            "items": (1..=5).map(|i| json!({
                "id": format!("P{:02}", i),
                "kind": "image",
                "publicSrc": format!("media/P{:02}.jpg", i),
                "isPortrait": i == 4,
                "focusX": 0.5,
                "focusY": 0.4
            })).collect::<Vec<_>>()
        });
        fs::write(
            tmp.join("work/media_manifest.json"),
            serde_json::to_string_pretty(&manifest).unwrap(),
        )
        .unwrap();

        let msg = run_auto_timeline(&tmp, true, Some(12.0)).unwrap();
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
        assert!((total - 12.0).abs() <= 1.0, "total was {}", total);
        assert!(PathBuf::from(tmp.join("video-engine/public/bgm/silent_bgm.wav")).is_file());

        let _ = fs::remove_dir_all(&tmp);
    }
}
