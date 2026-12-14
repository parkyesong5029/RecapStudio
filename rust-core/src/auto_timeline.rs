use std::collections::{HashMap, HashSet};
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
    duration_sec: Option<f64>,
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

// 소재 사용 횟수(최대 2회) 및 최소 4장면 재등장 간격 추적기
struct MediaAllocator<'a> {
    items: &'a [ManifestItemInput],
    use_counts: Vec<usize>,
    last_scene: Vec<Option<usize>>,
    reserved_last: Option<usize>,
}

impl<'a> MediaAllocator<'a> {
    fn new(items: &'a [ManifestItemInput]) -> Self {
        let reserved_last = if items.len() >= 4 {
            Some(items.len() - 1)
        } else {
            None
        };
        Self {
            items,
            use_counts: vec![0; items.len()],
            last_scene: vec![None; items.len()],
            reserved_last,
        }
    }

    fn video_offset_for(&self, idx: usize) -> f64 {
        if self.items[idx].kind == "video" {
            (self.use_counts[idx] as f64) * 5.0
        } else {
            0.0
        }
    }

    fn mark(&mut self, idx: usize, scene_idx: usize) {
        if idx < self.use_counts.len() {
            self.use_counts[idx] += 1;
            self.last_scene[idx] = Some(scene_idx);
        }
    }

    fn count_unused_body(&self) -> usize {
        self.items
            .iter()
            .enumerate()
            .filter(|(i, _)| Some(*i) != self.reserved_last && self.use_counts[*i] == 0)
            .count()
    }

    // 본문 씬에서 규칙을 어기지 않고 추가할 수 있는 안전한 슬롯 존재 여부
    fn has_safe_slot(&self, scene_idx: usize, include_reserved: bool) -> bool {
        self.items.iter().enumerate().any(|(i, it)| {
            if !include_reserved && Some(i) == self.reserved_last {
                return false;
            }
            let max_use = if it.kind == "video" { 3 } else { 2 };
            let gap_ok = self.last_scene[i]
                .map(|p| scene_idx.saturating_sub(p) >= 4)
                .unwrap_or(true);
            self.use_counts[i] < max_use && gap_ok
        })
    }

    // 규칙 우선(미사용 → 간격>=4 & <2회 → 불가피시 완화)으로 인덱스 선택
    fn pick(&mut self, want: usize, min_need: usize, scene_idx: usize, include_reserved: bool) -> Vec<(usize, f64)> {
        let mut chosen: Vec<(usize, f64)> = Vec::new();
        let mut used_here: HashSet<usize> = HashSet::new();

        // 1순위: 아예 미사용 소재 (아웃트로 예약본 제외 우선, include_reserved면 예약본 우선)
        if include_reserved {
            if let Some(ri) = self.reserved_last {
                if self.use_counts[ri] == 0 && chosen.len() < want {
                    let off = self.video_offset_for(ri);
                    chosen.push((ri, off));
                    used_here.insert(ri);
                    self.mark(ri, scene_idx);
                }
            }
        }
        for i in 0..self.items.len() {
            if chosen.len() >= want {
                break;
            }
            if (!include_reserved && Some(i) == self.reserved_last) || used_here.contains(&i) {
                continue;
            }
            if self.use_counts[i] == 0 {
                let off = self.video_offset_for(i);
                chosen.push((i, off));
                used_here.insert(i);
                self.mark(i, scene_idx);
            }
        }

        // 2순위: 재사용 가능 소재 (이미지 최대 2회, 동영상 최대 3회, 최소 4장면 간격 엄수)
        while chosen.len() < want {
            let mut best: Option<(usize, usize)> = None;
            for i in 0..self.items.len() {
                if (!include_reserved && Some(i) == self.reserved_last) || used_here.contains(&i) {
                    continue;
                }
                let max_use = if self.items[i].kind == "video" { 3 } else { 2 };
                if self.use_counts[i] >= max_use {
                    continue;
                }
                let gap = self.last_scene[i]
                    .map(|p| scene_idx.saturating_sub(p))
                    .unwrap_or(999);
                if gap < 4 {
                    continue;
                }
                let score = (10usize.saturating_sub(self.use_counts[i])) * 1000 + gap;
                if best.map(|(_, bs)| score > bs).unwrap_or(true) {
                    best = Some((i, score));
                }
            }
            if let Some((bi, _)) = best {
                let off = self.video_offset_for(bi);
                chosen.push((bi, off));
                used_here.insert(bi);
                self.mark(bi, scene_idx);
            } else {
                break;
            }
        }

        // 3순위: 최소 필요 개수(보통 1)가 아직 안 찼을 때(극소 풀 1~3장) 간격 최대 후보 보충
        while chosen.len() < min_need && !self.items.is_empty() {
            let mut best: Option<(usize, usize)> = None;
            for i in 0..self.items.len() {
                if used_here.contains(&i) {
                    continue;
                }
                let gap = self.last_scene[i]
                    .map(|p| scene_idx.saturating_sub(p))
                    .unwrap_or(999);
                let score = gap * 100 + 50usize.saturating_sub(self.use_counts[i]);
                if best.map(|(_, bs)| score > bs).unwrap_or(true) {
                    best = Some((i, score));
                }
            }
            if let Some((bi, _)) = best {
                let off = self.video_offset_for(bi);
                chosen.push((bi, off));
                used_here.insert(bi);
                self.mark(bi, scene_idx);
            } else {
                let off = self.video_offset_for(0);
                chosen.push((0, off));
                self.mark(0, scene_idx);
            }
        }

        chosen
    }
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

fn make_media_item_with_offset(
    item: &ManifestItemInput,
    audio_mode: &str,
    idx: usize,
    portrait_canvas: bool,
    start_from_sec: f64,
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
        map.insert("startFromSec".into(), json!((start_from_sec * 10.0).round() / 10.0));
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

// 길이 스케일링 이후 확정된 durationSec 기준으로 동영상 startFromSec를 비중복(0.5s 여유 포함) 재할당하고,
// 영상 길이가 모자라면 남은 재생 구간에 맞게 길이를 조절하거나 이미지로 대체한다.
fn reconcile_video_segments(
    scenes: &mut [Value],
    items: &[ManifestItemInput],
    audio_mode: &str,
    portrait_canvas: bool,
) {
    let mut video_dur_by_src: HashMap<String, f64> = HashMap::new();
    let mut img_indices: Vec<usize> = Vec::new();
    for (idx, it) in items.iter().enumerate() {
        if it.kind == "video" {
            video_dur_by_src.insert(it.public_src.clone(), it.duration_sec.unwrap_or(15.0));
        } else {
            img_indices.push(idx);
        }
    }

    let mut img_uses: HashMap<String, usize> = HashMap::new();
    let mut img_last_scene: HashMap<String, usize> = HashMap::new();
    for (s_idx, sc) in scenes.iter().enumerate() {
        let first_p = sc
            .get("photos")
            .or_else(|| sc.get("outroPhotos"))
            .and_then(|v| v.as_array())
            .and_then(|a| a.first())
            .and_then(|x| x.get("src"))
            .and_then(|s| s.as_str())
            .map(|s| s.to_string());
        for k in ["media", "leftMedia", "rightMedia", "bgMedia"] {
            if let Some(m) = sc.get(k) {
                let src = m.get("src").and_then(|v| v.as_str()).unwrap_or("");
                if k == "media" && first_p.as_deref() == Some(src) {
                    continue;
                }
                if m.get("kind").and_then(|v| v.as_str()) != Some("video") && !src.is_empty() {
                    *img_uses.entry(src.to_string()).or_default() += 1;
                    img_last_scene.insert(src.to_string(), s_idx);
                }
            }
        }
        for k in ["photos", "outroPhotos"] {
            if let Some(arr) = sc.get(k).and_then(|v| v.as_array()) {
                for m in arr {
                    if m.get("kind").and_then(|v| v.as_str()) != Some("video") {
                        if let Some(src) = m.get("src").and_then(|v| v.as_str()) {
                            *img_uses.entry(src.to_string()).or_default() += 1;
                            img_last_scene.insert(src.to_string(), s_idx);
                        }
                    }
                }
            }
        }
    }

    // 비트 스냅 시 씬 길이가 최대 +0.35s 늘어날 수 있으므로 0.5s 간격 여유 확보
    const BEAT_PAD: f64 = 0.5;
    let mut next_start_by_src: HashMap<String, f64> = HashMap::new();
    let mut extra_to_distribute: Vec<(usize, f64)> = Vec::new();
    let total_scenes = scenes.len();

    for (s_idx, sc) in scenes.iter_mut().enumerate() {
        let mut dur = sc
            .get("durationSec")
            .and_then(|v| v.as_f64())
            .unwrap_or(2.6)
            .max(0.5);

        let mut already_in_scene: HashSet<String> = HashSet::new();
        for k in ["media", "leftMedia", "rightMedia", "bgMedia"] {
            if let Some(src) = sc
                .get(k)
                .and_then(|m| m.get("src"))
                .and_then(|v| v.as_str())
            {
                already_in_scene.insert(src.to_string());
            }
        }
        for k in ["photos", "outroPhotos"] {
            if let Some(arr) = sc.get(k).and_then(|v| v.as_array()) {
                for m in arr {
                    if let Some(src) = m.get("src").and_then(|v| v.as_str()) {
                        already_in_scene.insert(src.to_string());
                    }
                }
            }
        }

        let mirrors_first = {
            let m_src = sc
                .get("media")
                .and_then(|m| m.get("src"))
                .and_then(|v| v.as_str());
            let p_src = sc
                .get("photos")
                .or_else(|| sc.get("outroPhotos"))
                .and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|m| m.get("src"))
                .and_then(|v| v.as_str());
            m_src.is_some() && m_src == p_src
        };

        let mut pending_trim: Option<f64> = None;

        {
            let mut reconcile_slot = |slot: &mut Value| {
                if slot.get("kind").and_then(|v| v.as_str()) != Some("video") {
                    return;
                }
                let src = slot
                    .get("src")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let cursor = *next_start_by_src.get(&src).unwrap_or(&0.0);
                let vid_dur = video_dur_by_src.get(&src).copied().unwrap_or(15.0);

                if cursor == 0.0 || cursor + dur <= vid_dur - 0.1 {
                    let start_clean = (cursor * 10.0).round() / 10.0;
                    if let Some(obj) = slot.as_object_mut() {
                        obj.insert("startFromSec".into(), json!(start_clean));
                    }
                    let next_cur = ((start_clean + dur + BEAT_PAD) * 10.0).ceil() / 10.0;
                    next_start_by_src.insert(src, next_cur);
                    return;
                }

                let pick_img = |require_under2: bool, require_gap: bool, avoid_dup: bool| -> Option<usize> {
                    let mut best: Option<(usize, usize)> = None;
                    for &cand_idx in &img_indices {
                        let cand_src = &items[cand_idx].public_src;
                        if avoid_dup && already_in_scene.contains(cand_src) {
                            continue;
                        }
                        let uses = *img_uses.get(cand_src).unwrap_or(&0);
                        if require_under2 && uses >= 2 {
                            continue;
                        }
                        let gap = img_last_scene
                            .get(cand_src)
                            .map(|p| s_idx.abs_diff(*p))
                            .unwrap_or(999);
                        if require_gap && gap < 4 {
                            continue;
                        }
                        let score = (20usize.saturating_sub(uses)) * 1000 + gap.min(999);
                        if best.map(|(_, bs)| score > bs).unwrap_or(true) {
                            best = Some((cand_idx, score));
                        }
                    }
                    best.map(|(i, _)| i)
                };

                // 1순위: 2회 미만 & 4장면 간격 이미지로 교체
                if let Some(chosen) = pick_img(true, true, true) {
                    let new_src = items[chosen].public_src.clone();
                    *slot = make_media_item_with_offset(
                        &items[chosen],
                        audio_mode,
                        chosen,
                        portrait_canvas,
                        0.0,
                    );
                    *img_uses.entry(new_src.clone()).or_default() += 1;
                    img_last_scene.insert(new_src.clone(), s_idx);
                    already_in_scene.insert(new_src);
                    return;
                }

                // 2순위: 동영상 남은 길이 안에서 씬 길이를 2.0초 이상으로 맞추고 차액은 인접 사진 씬으로 이관
                let avail = ((vid_dur - cursor - 0.4) * 10.0).floor() / 10.0;
                if avail >= 2.0 && avail < dur && s_idx > 0 && s_idx + 1 < total_scenes {
                    let start_clean = (cursor * 10.0).round() / 10.0;
                    if let Some(obj) = slot.as_object_mut() {
                        obj.insert("startFromSec".into(), json!(start_clean));
                    }
                    let diff = ((dur - avail) * 10.0).round() / 10.0;
                    dur = avail;
                    pending_trim = Some(avail);
                    if diff > 0.05 {
                        extra_to_distribute.push((s_idx, diff));
                    }
                    let next_cur = ((start_clean + avail + BEAT_PAD) * 10.0).ceil() / 10.0;
                    next_start_by_src.insert(src, next_cur);
                    return;
                }

                // 3순위: 이미지 풀 3회 보충(gap>=4) 또는 순차 오프셋 유지
                if let Some(chosen) = pick_img(true, false, true)
                    .or_else(|| pick_img(false, true, true))
                {
                    let new_src = items[chosen].public_src.clone();
                    *slot = make_media_item_with_offset(
                        &items[chosen],
                        audio_mode,
                        chosen,
                        portrait_canvas,
                        0.0,
                    );
                    *img_uses.entry(new_src.clone()).or_default() += 1;
                    img_last_scene.insert(new_src.clone(), s_idx);
                    already_in_scene.insert(new_src);
                    return;
                }

                let start_clean = (cursor * 10.0).round() / 10.0;
                if let Some(obj) = slot.as_object_mut() {
                    obj.insert("startFromSec".into(), json!(start_clean));
                }
                let next_cur = ((start_clean + dur + BEAT_PAD) * 10.0).ceil() / 10.0;
                next_start_by_src.insert(src, next_cur);
            };

            for k in ["media", "leftMedia", "rightMedia", "bgMedia"] {
                if k == "media" && mirrors_first {
                    continue;
                }
                if let Some(slot) = sc.get_mut(k) {
                    reconcile_slot(slot);
                }
            }
            for k in ["photos", "outroPhotos"] {
                if let Some(arr) = sc.get_mut(k).and_then(|v| v.as_array_mut()) {
                    for slot in arr.iter_mut() {
                        reconcile_slot(slot);
                    }
                }
            }
        }

        if let Some(new_dur) = pending_trim {
            if let Some(obj) = sc.as_object_mut() {
                obj.insert("durationSec".into(), json!(new_dur));
            }
        }
        if mirrors_first {
            let cloned_first = sc
                .get("photos")
                .or_else(|| sc.get("outroPhotos"))
                .and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .cloned();
            if let Some(first_val) = cloned_first {
                if let Some(obj) = sc.as_object_mut() {
                    obj.insert("media".into(), first_val);
                }
            }
        }
    }

    // 축소한 동영상 씬 길이만큼 비디오가 없는 인접 사진 씬 길이를 늘려 목표 총 길이 유지
    for (trimmed_idx, diff) in extra_to_distribute {
        let mut target_idx: Option<usize> = None;
        for dist in 1..scenes.len() {
            for cand in [trimmed_idx.checked_sub(dist), Some(trimmed_idx + dist)]
                .into_iter()
                .flatten()
            {
                if cand >= scenes.len() {
                    continue;
                }
                let has_vid = ["media", "leftMedia", "rightMedia", "bgMedia"]
                    .iter()
                    .any(|k| {
                        scenes[cand]
                            .get(k)
                            .and_then(|m| m.get("kind"))
                            .and_then(|v| v.as_str())
                            == Some("video")
                    })
                    || ["photos", "outroPhotos"].iter().any(|k| {
                        scenes[cand]
                            .get(k)
                            .and_then(|v| v.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .any(|m| m.get("kind").and_then(|v| v.as_str()) == Some("video"))
                            })
                            .unwrap_or(false)
                    });
                if !has_vid {
                    target_idx = Some(cand);
                    break;
                }
            }
            if target_idx.is_some() {
                break;
            }
        }
        let dst = target_idx.unwrap_or(trimmed_idx);
        let cur = scenes[dst]
            .get("durationSec")
            .and_then(|v| v.as_f64())
            .unwrap_or(2.6);
        let updated = ((cur + diff) * 10.0).round() / 10.0;
        if let Some(obj) = scenes[dst].as_object_mut() {
            obj.insert("durationSec".into(), json!(updated));
        }
    }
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

    let raw_audio_dur = audio_map.as_ref().map(|a| a.duration_sec).unwrap_or(0.0);
    let audio_dur = audio_map
        .as_ref()
        .map(|a| a.duration_sec)
        .filter(|d| *d >= 6.0 && (portrait_canvas && *d <= 60.0 || !portrait_canvas && *d <= 180.0));

    let base_dur_per_item = ((spec.min_sec + spec.max_sec) * 0.5).clamp(2.0, 3.5);
    let target_total_sec = target_sec_override
        .filter(|v| *v >= 5.0)
        .or(brief.target_duration_sec.filter(|v| *v >= 5.0))
        .or(settings.target_duration_sec.filter(|v| *v >= 5.0))
        .or(audio_dur)
        .unwrap_or_else(|| {
            if portrait_canvas {
                if raw_audio_dur >= 6.0 && raw_audio_dur < 60.0 {
                    raw_audio_dur
                } else {
                    60.0
                }
            } else {
                (items.len() as f64 * base_dur_per_item).clamp(12.0, 60.0)
            }
        });

    // 음악 길이가 목표 길이보다 10초 이상 길면 에너지가 가장 높은 섹션을 하이라이트 시작점으로 선택
    let bgm_start_sec = if let Some(ref am) = audio_map {
        if am.duration_sec > target_total_sec + 10.0 {
            let max_start = (am.duration_sec - target_total_sec).max(0.0);
            am.sections
                .iter()
                .filter(|s| s.start_sec >= 0.0 && s.start_sec <= max_start)
                .max_by(|a, b| a.avg_energy.partial_cmp(&b.avg_energy).unwrap_or(std::cmp::Ordering::Equal))
                .map(|s| (s.start_sec * 10.0).round() / 10.0)
                .unwrap_or(0.0)
        } else {
            0.0
        }
    } else {
        0.0
    };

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
    let avg_dur = (((spec.min_sec + spec.max_sec) * 0.5).clamp(2.0, 3.5) * 10.0).round() / 10.0;
    let fast_cut = spec.max_sec <= 2.9;
    let cap_style = if fast_cut || spec.id == "editorial-magazine" || spec.id == "minimal-lookbook" {
        "clean"
    } else {
        "handwritten"
    };

    // Scene 1: Template Hero Opening (장면 0)
    let mut alloc = MediaAllocator::new(&items);
    let opt_sub = if sub_title.is_empty() && !date_loc.is_empty() {
        Some(date_loc.clone())
    } else if !sub_title.is_empty() {
        Some(sub_title.clone())
    } else {
        None
    };
    let mut used_texts: HashSet<String> = HashSet::new();
    for t in [Some(main_title.as_str()), opt_sub.as_deref(), Some(opening_caption.as_str())].into_iter().flatten() {
        let norm = t.split_whitespace().collect::<Vec<_>>().join(" ").to_ascii_lowercase();
        if norm.chars().count() >= 4 {
            used_texts.insert(norm);
        }
    }

    let make_from_picks = |picks: &[(usize, f64)]| -> Vec<Value> {
        picks
            .iter()
            .map(|&(idx, off)| make_media_item_with_offset(&items[idx], audio_mode, idx, portrait_canvas, off))
            .collect()
    };

    match spec.hero_scene_type {
        "kinetic-title" => {
            let picks = alloc.pick(1, 1, 0, false);
            let m = make_from_picks(&picks).into_iter().next().unwrap();
            let mut sc = json!({
                "id": "scene_01_opening",
                "durationSec": (avg_dur + 0.4).min(4.0),
                "type": "kinetic-title",
                "transitionIn": "fade",
                "transitionDurationSec": 0.5,
                "outerFrame": spec.outer_frame,
                "media": m,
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
        }
        "film-strip" => {
            let picks = alloc.pick(total_items.min(2), 1, 0, false);
            let photos = make_from_picks(&picks);
            let stamp = build_day_stamp(&items[picks[0].0], &date_loc);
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
        }
        "magazine-grid" => {
            let picks = alloc.pick(total_items.min(2), 1, 0, false);
            let photos = make_from_picks(&picks);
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
        }
        "postcard" => {
            let picks = alloc.pick(total_items.min(2), 1, 0, false);
            let photos = make_from_picks(&picks);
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
        }
        "polaroid-stack" => {
            let picks = alloc.pick(total_items.min(2), 1, 0, false);
            let photos = make_from_picks(&picks);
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
        }
        "split" if total_items >= 2 => {
            let picks = alloc.pick(2, 2, 0, false);
            let mut media_vals = make_from_picks(&picks);
            let right = media_vals.pop().unwrap();
            let left = media_vals.pop().unwrap();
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
                "leftMedia": left,
                "rightMedia": right,
                "leftLabel": main_title,
                "rightLabel": if date_loc.is_empty() { "DAY 01".to_string() } else { date_loc.clone() },
                "titleOverlay": to,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": cap_style }
            }));
        }
        _ => {
            let picks = alloc.pick(1, 1, 0, false);
            let m = make_from_picks(&picks).into_iter().next().unwrap();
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
                "media": m,
                "titleOverlay": to,
                "caption": { "text": opening_caption, "position": "bottom-center", "style": cap_style },
                "overlays": [{ "type": "paper-airplane", "preset": "arc-up" }]
            }));
        }
    }

    let mid_captions = [
        "함께 걸었던 걸음 하나하나",
        "웃음소리가 가득했던 오후",
        "햇살보다 따뜻했던 우리의 순간",
        "오래도록 간직하고 싶은 장면",
        "같은 마음으로 바라본 풍경",
        "잠시 멈춰 담아둔 계절의 빛",
        "발걸음마다 쌓이던 반가운 대화",
        "서로의 온기가 전해지던 시간",
        "눈부셨던 그날의 공기 그대로",
        "마음속에 천천히 새겨진 하루",
        "나란히 서서 웃던 따뜻한 기억",
        "다시 꺼내 봐도 설레는 한 컷",
        "골목 끝에서 마주친 작은 설렘",
        "함께여서 가벼웠던 긴 여정",
        "잊고 싶지 않은 반짝이던 순간들",
        "조용한 쉼표가 되어준 풍경",
    ];
    let mut cap_cursor = 0usize;
    let mut take_unique_text = |preferred: Option<&str>| -> Option<String> {
        if let Some(cand) = preferred {
            let norm = cand.split_whitespace().collect::<Vec<_>>().join(" ").to_ascii_lowercase();
            if norm.chars().count() < 4 || used_texts.insert(norm) {
                return Some(cand.to_string());
            }
        }
        while cap_cursor < mid_captions.len() {
            let cand = mid_captions[cap_cursor];
            cap_cursor += 1;
            let norm = cand.split_whitespace().collect::<Vec<_>>().join(" ").to_ascii_lowercase();
            if used_texts.insert(norm) {
                return Some(cand.to_string());
            }
        }
        None
    };

    let is_card_type = |t: &str| {
        matches!(
            t,
            "postcard" | "notebook-outro" | "kinetic-title" | "magazine-grid"
        )
    };
    let mut recent_types: Vec<String> = vec![spec.hero_scene_type.to_string()];
    let mut scene_num = 2usize;
    let mut used_cutout = false;
    let max_body_scenes = if target_total_sec >= 25.0 {
        ((target_total_sec / avg_dur.clamp(2.0, 3.2)).round() as usize).clamp(6, 36)
    } else {
        10usize
    };
    // 부드러운 전환은 섹션 경계(오프닝→본문, 중간 경계, 엔딩 진입)에만 제한(전체 30% 이하)
    let estimated_total_scenes = (max_body_scenes + 1).max(6);
    let max_soft_total = ((estimated_total_scenes as f64) * 0.30).floor().max(2.0) as usize;
    let mut soft_used = 1usize; // 엔딩 전환 포함 예산 (오프닝은 transitionIn 있으나 첫 씬)
    let mut prev_day_idx: Option<usize> = items.first().and_then(|it| it.day_index);

    while scenes.len() < max_body_scenes && alloc.has_safe_slot(scenes.len(), false) {
        let cur_idx = scenes.len();
        let remaining_unused = alloc.count_unused_body();
        if cur_idx >= 5 && remaining_unused == 0 && !alloc.has_safe_slot(cur_idx, false) {
            break;
        }

        // 섹션 경계(오프닝 직후 1회 또는 day_index 전환 지점)에서만 부드러운 전환 허용
        let next_day_hint = items
            .iter()
            .enumerate()
            .find(|(i, _)| alloc.use_counts[*i] == 0)
            .and_then(|(_, it)| it.day_index);
        let day_changed = next_day_hint.is_some() && next_day_hint != prev_day_idx;
        if day_changed {
            prev_day_idx = next_day_hint;
        }
        let is_section_boundary = cur_idx == 1 || day_changed;
        let (trans, trans_dur): (&str, f64) = if is_section_boundary && soft_used < max_soft_total {
            soft_used += 1;
            let tr = if spec.default_transition == "none" {
                "fade"
            } else {
                spec.default_transition
            };
            (tr, if tr == "light-leak" { 0.45 } else { 0.5 })
        } else {
            ("none", 0.3)
        };

        if !used_cutout && !cutouts.is_empty() && alloc.has_safe_slot(cur_idx, false) {
            used_cutout = true;
            let picks = alloc.pick(1, 1, cur_idx, false);
            if !picks.is_empty() {
                let bg = make_from_picks(&picks).into_iter().next().unwrap();
                let mut sc = json!({
                    "id": format!("scene_{:02}_cutout", scene_num),
                    "durationSec": avg_dur,
                    "type": "cutout-hero",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": spec.outer_frame,
                    "cutoutSrc": format!("cutouts/{}", cutouts[0]),
                    "bgMedia": bg,
                    "heroWord": format!("S{:02}", scene_num),
                    "accentShape": "circle",
                });
                if let Some(cap) = take_unique_text(None) {
                    sc.as_object_mut().unwrap().insert(
                        "caption".into(),
                        json!({
                            "text": cap,
                            "position": "bottom-center",
                            "style": "note-tag"
                        }),
                    );
                }
                scenes.push(sc);
                recent_types.push("cutout-hero".to_string());
                scene_num += 1;
                continue;
            }
        }

        let mut pattern = spec.body_sequence[(scene_num - 2) % spec.body_sequence.len()];
        // 3연속 같은 유형 및 카드형 2연속 회피
        let last_t = recent_types.last().map(|s| s.as_str());
        let prev_t = recent_types.iter().rev().nth(1).map(|s| s.as_str());
        if last_t == Some(pattern) && prev_t == Some(pattern) {
            pattern = if pattern == "single" { "split" } else { "single" };
        }
        if last_t.is_some_and(&is_card_type) && is_card_type(pattern) {
            pattern = "single";
        }
        if cur_idx + 1 >= max_body_scenes && is_card_type(pattern) {
            pattern = "single";
        }

        let avail_unused = alloc.count_unused_body();
        match pattern {
            "split" if avail_unused >= 2 || (avail_unused == 0 && alloc.has_safe_slot(cur_idx, false)) => {
                let picks = alloc.pick(2, 2, cur_idx, false);
                if picks.len() >= 2 && picks[0].0 != picks[1].0 {
                    let mut mvals = make_from_picks(&picks);
                    let right = mvals.pop().unwrap();
                    let left = mvals.pop().unwrap();
                    let mut sc = json!({
                        "id": format!("scene_{:02}_split", scene_num),
                        "durationSec": avg_dur,
                        "type": "split",
                        "transitionIn": trans,
                        "transitionDurationSec": trans_dur,
                        "outerFrame": spec.outer_frame,
                        "splitDirection": "diagonal",
                        "leftMedia": left,
                        "rightMedia": right
                    });
                    if let Some(cap) = take_unique_text(None) {
                        sc.as_object_mut().unwrap().insert(
                            "caption".into(),
                            json!({ "text": cap, "position": "lower-third", "style": cap_style }),
                        );
                    }
                    scenes.push(sc);
                    recent_types.push("split".to_string());
                } else {
                    let p1 = picks.into_iter().take(1).collect::<Vec<_>>();
                    let m = make_from_picks(&p1).into_iter().next().unwrap();
                    let mut sc = json!({
                        "id": format!("scene_{:02}_single", scene_num),
                        "durationSec": avg_dur,
                        "type": "single",
                        "transitionIn": trans,
                        "transitionDurationSec": trans_dur,
                        "outerFrame": spec.outer_frame,
                        "media": m
                    });
                    if let Some(cap) = take_unique_text(None) {
                        sc.as_object_mut().unwrap().insert(
                            "caption".into(),
                            json!({ "text": cap, "position": "bottom-center", "style": cap_style }),
                        );
                    }
                    scenes.push(sc);
                    recent_types.push("single".to_string());
                }
            }
            "postcard" => {
                let want = if avail_unused >= 3 { 3 } else { avail_unused.max(1).min(2) };
                let picks = alloc.pick(want, 1, cur_idx, false);
                let photos = make_from_picks(&picks);
                let cap_opt = take_unique_text(None);
                let loc_title = cap_opt.unwrap_or_else(|| format!("PART {:02}", scene_num));
                scenes.push(json!({
                    "id": format!("scene_{:02}_postcard", scene_num),
                    "durationSec": (avg_dur + 0.2).min(3.5),
                    "type": "postcard",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": "none",
                    "photoLayout": "spread",
                    "locationTitle": loc_title,
                    "locationSubtitle": format!("SCENE {:02}", scene_num),
                    "photos": photos,
                    "overlays": [{ "type": "floating-particles", "variant": "bokeh", "count": 8 }]
                }));
                recent_types.push("postcard".to_string());
            }
            "polaroid-stack" => {
                let want = if avail_unused >= 3 { 3 } else { avail_unused.max(1).min(2) };
                let picks = alloc.pick(want, 1, cur_idx, false);
                let photos = make_from_picks(&picks);
                let mut sc = json!({
                    "id": format!("scene_{:02}_polaroid", scene_num),
                    "durationSec": (avg_dur + 0.1).min(3.5),
                    "type": "polaroid-stack",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": "none",
                    "photoLayout": "spread",
                    "photos": photos,
                    "overlays": [{ "type": "sparkles", "count": 8 }]
                });
                if let Some(cap) = take_unique_text(None) {
                    sc.as_object_mut().unwrap().insert(
                        "caption".into(),
                        json!({ "text": cap, "position": "bottom-center", "style": cap_style }),
                    );
                }
                scenes.push(sc);
                recent_types.push("polaroid-stack".to_string());
            }
            "film-strip" => {
                let want = if avail_unused >= 2 { 2 } else { 1 };
                let picks = alloc.pick(want, 1, cur_idx, false);
                let photos = make_from_picks(&picks);
                let mut sc = json!({
                    "id": format!("scene_{:02}_film", scene_num),
                    "durationSec": avg_dur,
                    "type": "film-strip",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": spec.outer_frame,
                    "media": photos[0],
                    "photos": photos,
                    "dateStamp": build_day_stamp(&items[picks[0].0], &date_loc),
                    "locationTitle": format!("CUT {:02}", scene_num),
                });
                if let Some(cap) = take_unique_text(None) {
                    sc.as_object_mut().unwrap().insert("locationSubtitle".into(), json!(cap));
                }
                scenes.push(sc);
                recent_types.push("film-strip".to_string());
            }
            "magazine-grid" => {
                let want = if avail_unused >= 3 { 3 } else { avail_unused.max(1).min(2) };
                let picks = alloc.pick(want, 1, cur_idx, false);
                let photos = make_from_picks(&picks);
                let headline = take_unique_text(None).unwrap_or_else(|| format!("VOL {:02}", scene_num));
                scenes.push(json!({
                    "id": format!("scene_{:02}_mag", scene_num),
                    "durationSec": (avg_dur + 0.1).min(3.5),
                    "type": "magazine-grid",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": spec.outer_frame,
                    "issueLabel": build_day_stamp(&items[picks[0].0], &date_loc),
                    "kickerText": format!("SCENE {:02}", scene_num),
                    "bigHeadline": headline,
                    "photos": photos
                }));
                recent_types.push("magazine-grid".to_string());
            }
            "collage-grid" => {
                let want = if avail_unused >= 4 { 4 } else { avail_unused.max(1).min(2) };
                let picks = alloc.pick(want, 1, cur_idx, false);
                let photos = make_from_picks(&picks);
                let loc = take_unique_text(None).unwrap_or_else(|| format!("REC {:02}", scene_num));
                scenes.push(json!({
                    "id": format!("scene_{:02}_collage", scene_num),
                    "durationSec": (avg_dur + 0.1).min(3.5),
                    "type": "collage-grid",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": spec.outer_frame,
                    "locationTitle": loc,
                    "dateStamp": build_day_stamp(&items[picks[0].0], &date_loc),
                    "photos": photos
                }));
                recent_types.push("collage-grid".to_string());
            }
            "kinetic-title" => {
                let picks = alloc.pick(1, 1, cur_idx, false);
                let m = make_from_picks(&picks).into_iter().next().unwrap();
                let hl = take_unique_text(None).unwrap_or_else(|| format!("PART {:02}", scene_num));
                scenes.push(json!({
                    "id": format!("scene_{:02}_kinetic", scene_num),
                    "durationSec": spec.min_sec.max(2.0).min(3.5),
                    "type": "kinetic-title",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": spec.outer_frame,
                    "media": m,
                    "kickerText": build_day_stamp(&items[picks[0].0], &date_loc),
                    "bigHeadline": hl
                }));
                recent_types.push("kinetic-title".to_string());
            }
            _ => {
                let picks = alloc.pick(1, 1, cur_idx, false);
                let m = make_from_picks(&picks).into_iter().next().unwrap();
                let mut sc = json!({
                    "id": format!("scene_{:02}_single", scene_num),
                    "durationSec": avg_dur,
                    "type": "single",
                    "transitionIn": trans,
                    "transitionDurationSec": trans_dur,
                    "outerFrame": spec.outer_frame,
                    "media": m
                });
                if let Some(cap) = take_unique_text(None) {
                    sc.as_object_mut().unwrap().insert(
                        "caption".into(),
                        json!({ "text": cap, "position": "bottom-center", "style": cap_style }),
                    );
                }
                scenes.push(sc);
                recent_types.push("single".to_string());
            }
        }
        scene_num += 1;
        if alloc.count_unused_body() == 0 && !alloc.has_safe_slot(scenes.len(), false) {
            break;
        }
    }

    // 마지막 씬이 카드형이면 아웃트로(카드형) 직전 완충 씬 삽입 가능 시 삽입
    let outro_idx = scenes.len();
    if spec.outro_scene_type == "kinetic-title" {
        let picks = alloc.pick(1, 1, outro_idx, true);
        let m = make_from_picks(&picks).into_iter().next().unwrap();
        let h1 = take_unique_text(Some(ending_lines[0].as_str())).unwrap_or_else(|| "FIN".into());
        let mut sc = json!({
            "id": format!("scene_{:02}_outro", scene_num),
            "durationSec": 2.4,
            "type": "kinetic-title",
            "transitionIn": "fade",
            "transitionDurationSec": 0.55,
            "outerFrame": spec.outer_frame,
            "media": m,
            "bigHeadline": h1,
            "subHeadline": take_unique_text(ending_lines.get(1).map(|s| s.as_str())).unwrap_or_default()
        });
        if !date_loc.is_empty() {
            sc.as_object_mut().unwrap().insert("kickerText".into(), json!("FIN."));
        }
        scenes.push(sc);
    } else {
        // 최소 1장, 안전 후보 있으면 최대 3장 (4장면 간격 + 최대 2회 준수)
        let picks = alloc.pick(3, 1, outro_idx, true);
        let outro_photos = make_from_picks(&picks);
        let closing_joined = ending_lines.join(" ");
        let final_lines = if used_texts.insert(closing_joined.to_ascii_lowercase()) {
            ending_lines.clone()
        } else {
            vec!["끝.".into()]
        };
        let mut sc = json!({
            "id": format!("scene_{:02}_outro", scene_num),
            "durationSec": 3.4,
            "type": "notebook-outro",
            "transitionIn": "fade",
            "transitionDurationSec": 0.75,
            "outerFrame": "none",
            "photoLayout": "spread",
            "outroPhotos": outro_photos,
            "closingLines": final_lines,
            "overlays": [{ "type": "paper-airplane", "preset": "outro-loop" }]
        });
        if !date_loc.is_empty() {
            sc.as_object_mut().unwrap().insert("signature".into(), json!("FIN."));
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
                let clamped = d.max(if fast_cut { 1.2 } else { 1.5 });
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

    reconcile_video_segments(&mut scenes, &items, audio_mode, portrait_canvas);

    // 비트 정렬: 시작 offset 기준 비트 시각(beats_raw - bgm_start_sec)에 ±1 프레임(30fps 기준) 안으로 스냅
    let fps_f = 30.0f64;
    let rel_beats: Vec<f64> = beats_raw
        .iter()
        .map(|b| b - bgm_start_sec)
        .filter(|b| *b > 0.5 && *b <= target_total_sec - 0.8)
        .collect();
    if !rel_beats.is_empty() && scenes.len() >= 3 {
        let last_idx = scenes.len() - 1;
        let mut cursor_t = 0.0f64;
        for i in 0..last_idx {
            let cur_dur = scenes[i]
                .get("durationSec")
                .and_then(|v| v.as_f64())
                .unwrap_or(2.5);
            let target_end = cursor_t + cur_dur;
            if let Some(&nearest_beat) = rel_beats.iter().min_by(|&&a, &&b| {
                (a - target_end)
                    .abs()
                    .partial_cmp(&(b - target_end).abs())
                    .unwrap_or(std::cmp::Ordering::Equal)
            }) {
                if (nearest_beat - target_end).abs() <= 0.35 && (nearest_beat - cursor_t) >= 1.5 {
                    let snapped_frames = ((nearest_beat - cursor_t) * fps_f).round().max(45.0);
                    let snapped_dur = (snapped_frames / fps_f * 1000.0).round() / 1000.0;
                    if let Some(obj) = scenes[i].as_object_mut() {
                        obj.insert("durationSec".into(), json!(snapped_dur));
                    }
                    cursor_t += snapped_dur;
                    continue;
                }
            }
            cursor_t += cur_dur;
        }
        // 마지막 씬 길이를 target_total_sec에 맞춤
        let tail_dur = ((target_total_sec - cursor_t) * fps_f).round().max(45.0) / fps_f;
        let tail_clean = (tail_dur * 1000.0).round() / 1000.0;
        if let Some(obj) = scenes[last_idx].as_object_mut() {
            obj.insert("durationSec".into(), json!(tail_clean));
        }
    }

    let effective_total: f64 = scenes
        .iter()
        .filter_map(|s| s.get("durationSec").and_then(|v| v.as_f64()))
        .sum();
    let beat_times: Vec<f64> = beats_raw
        .into_iter()
        .map(|b| (b - bgm_start_sec * 1.0).max(-1.0))
        .filter(|b| *b >= 0.0 && *b <= effective_total)
        .map(|b| (b * 1000.0).round() / 1000.0)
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
            "startFromSec": bgm_start_sec,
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

    #[test]
    fn test_auto_timeline_portrait_60s_hard_cuts_and_beat_snap() {
        let tmp = std::env::temp_dir().join(format!("recap_portrait_60s_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("work")).unwrap();
        fs::create_dir_all(tmp.join("input")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/bgm")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();

        for i in 1..=20 {
            fs::write(tmp.join(format!("video-engine/public/media/P{:02}.jpg", i)), b"img").unwrap();
        }
        let manifest = json!({
            "items": (1..=20).map(|i| json!({
                "id": format!("P{:02}", i),
                "kind": "image",
                "publicSrc": format!("media/P{:02}.jpg", i),
                "isPortrait": true,
                "dayIndex": if i > 10 { 2 } else { 1 },
                "focusX": 0.5,
                "focusY": 0.5
            })).collect::<Vec<_>>()
        });
        fs::write(tmp.join("work/media_manifest.json"), serde_json::to_string_pretty(&manifest).unwrap()).unwrap();
        fs::write(tmp.join("video-engine/public/bgm/long.wav"), b"wav").unwrap();

        let beats: Vec<f64> = (1..=400).map(|k| (k as f64) * 0.5).collect();
        let audio_map = json!({
            "sourceFile": "input/bgm/long.wav",
            "fileName": "long.wav",
            "publicSrc": "bgm/long.wav",
            "engine": "test",
            "elapsedMs": 10.0,
            "durationSec": 210.0,
            "bpm": 120.0,
            "beatsSec": beats,
            "downbeatsSec": [0.5, 60.5],
            "energyCurve": [],
            "sections": [
                { "startSec": 0.0, "endSec": 60.0, "avgEnergy": 0.3, "label": "intro" },
                { "startSec": 60.0, "endSec": 140.0, "avgEnergy": 0.92, "label": "chorus" },
                { "startSec": 140.0, "endSec": 210.0, "avgEnergy": 0.4, "label": "outro" }
            ],
            "lyrics": [],
            "tracks": []
        });
        fs::write(tmp.join("work/audio_map.json"), serde_json::to_string_pretty(&audio_map).unwrap()).unwrap();

        // target_sec_override = None 일 때 세로(9:16)는 기본 60초 + 하이라이트 60.0초 시작
        let msg = run_auto_timeline(&tmp, true, None, Some("reels-beat-drop"), Some("9:16")).unwrap();
        assert!(msg.contains("valid"), "msg={}", msg);
        let raw: Value = serde_json::from_str(
            &fs::read_to_string(tmp.join("video-engine/src/data/timeline.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(raw["bgm"]["startFromSec"].as_f64(), Some(60.0));
        let scenes = raw["scenes"].as_array().unwrap();
        let total: f64 = scenes.iter().map(|s| s["durationSec"].as_f64().unwrap()).sum();
        assert!((total - 60.0).abs() <= 2.0, "total={}", total);
        let hard_cuts = scenes
            .iter()
            .filter(|s| s["transitionIn"].as_str() == Some("none"))
            .count();
        assert!(hard_cuts * 10 >= scenes.len() * 6, "hard_cuts={} total={}", hard_cuts, scenes.len());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_auto_timeline_195s_video_segments_do_not_overlap() {
        let tmp = std::env::temp_dir().join(format!("recap_195s_vid_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("work")).unwrap();
        fs::create_dir_all(tmp.join("input")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/bgm")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();

        let mut manifest_items = Vec::new();
        for i in 1..=15 {
            fs::write(tmp.join(format!("video-engine/public/media/P{:02}.jpg", i)), b"img").unwrap();
            manifest_items.push(json!({
                "id": format!("P{:02}", i),
                "kind": "image",
                "publicSrc": format!("media/P{:02}.jpg", i),
                "isPortrait": true,
                "dayIndex": if i > 8 { 2 } else { 1 },
                "focusX": 0.5,
                "focusY": 0.5
            }));
        }
        for v in 1..=2 {
            fs::write(tmp.join(format!("video-engine/public/media/V{:02}.mp4", v)), b"mp4").unwrap();
            manifest_items.push(json!({
                "id": format!("V{:02}", v),
                "kind": "video",
                "publicSrc": format!("media/V{:02}.mp4", v),
                "isPortrait": true,
                "hasAudio": true,
                "durationSec": 16.0,
                "dayIndex": 2,
                "focusX": 0.5,
                "focusY": 0.5
            }));
        }
        fs::write(
            tmp.join("work/media_manifest.json"),
            serde_json::to_string_pretty(&json!({ "items": manifest_items })).unwrap(),
        )
        .unwrap();
        fs::write(tmp.join("video-engine/public/bgm/long.wav"), b"wav").unwrap();
        let beats: Vec<f64> = (1..=390).map(|k| (k as f64) * 0.5).collect();
        fs::write(
            tmp.join("work/audio_map.json"),
            serde_json::to_string_pretty(&json!({
                "sourceFile": "input/bgm/long.wav",
                "fileName": "long.wav",
                "publicSrc": "bgm/long.wav",
                "engine": "test",
                "elapsedMs": 10.0,
                "durationSec": 195.0,
                "bpm": 120.0,
                "beatsSec": beats,
                "downbeatsSec": [0.5],
                "energyCurve": [],
                "sections": [
                    { "startSec": 0.0, "endSec": 195.0, "avgEnergy": 0.8, "label": "full" }
                ],
                "lyrics": [],
                "tracks": []
            }))
            .unwrap(),
        )
        .unwrap();

        let msg = run_auto_timeline(
            &tmp,
            true,
            Some(195.0),
            Some("reels-beat-drop"),
            Some("9:16"),
        )
        .unwrap();
        assert!(msg.contains("valid"), "msg={}", msg);

        let _ = fs::remove_dir_all(&tmp);
    }
}
