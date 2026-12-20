use crate::audio::AudioMap;
use crate::server::parse_brief;
use serde_json::{json, Value};
use std::{fs, path::Path};

// 구간별 평균 에너지를 실제 겹치는 시간으로 가중한다.
// 구간 경계 또는 그보다 60초 앞에서만 적분 기울기가 달라진다.
pub fn highlight(map: &AudioMap) -> Option<f64> {
    let limit = map.duration_sec - 60.0;
    if limit < 0.0 || map.sections.is_empty() {
        return None;
    }
    let energy = |t: f64| {
        map.sections
            .iter()
            .map(|s| (s.end_sec.min(t + 60.0) - s.start_sec.max(t)).max(0.0) * s.avg_energy)
            .sum::<f64>()
    };
    let mut best = 0.0;
    let mut score = energy(best);
    for section in &map.sections {
        for edge in [section.start_sec, section.end_sec] {
            for t in [edge, edge - 60.0] {
                let t = t.clamp(0.0, limit);
                let e = energy(t);
                if e > score + 1e-8 || ((e - score).abs() < 1e-8 && t < best) {
                    best = t;
                    score = e;
                }
            }
        }
    }
    map.downbeats_sec
        .iter()
        .chain(&map.beats_sec)
        .copied()
        .filter(|t| (0.0..=limit).contains(t))
        .min_by(|a, b| (a - best).abs().total_cmp(&(b - best).abs()))
        .or(Some(best))
}

pub fn load_map(root: &Path) -> Option<AudioMap> {
    serde_json::from_slice(&fs::read(root.join("work/audio_map.json")).ok()?).ok()
}

// 경계의 누적 반올림으로 장면이 많아져도 한 프레임씩 오차가 쌓이지 않게 한다.
fn fit_scenes(tl: &mut Value, duration: f64, beats: &[f64], offset: f64) {
    let fps = tl["fps"].as_f64().unwrap_or(30.0);
    let Some(scenes) = tl["scenes"].as_array_mut() else {
        return;
    };
    let total: f64 = scenes
        .iter()
        .filter_map(|s| s["durationSec"].as_f64())
        .sum();
    if total <= 0.0 || ((total - duration).abs() < 0.5 / fps && beats.is_empty()) {
        return;
    }
    let frames = (duration * fps).round() as usize;
    if frames < scenes.len() {
        return;
    }
    let n = scenes.len();
    let mut start = 0;
    let mut pos = 0.0;
    for (i, scene) in scenes.iter_mut().enumerate() {
        pos += scene["durationSec"].as_f64().unwrap_or(0.0);
        let mut desired = pos / total * duration;
        // 기존 타임라인을 하이라이트로 줄일 때에도 새 구간의 가장 가까운 박자에 맞춘다.
        if i + 1 < n {
            if let Some(beat) = beats
                .iter()
                .map(|b| b - offset)
                .filter(|&b| b > 0.0 && b < duration && (b - desired).abs() <= 0.35)
                .min_by(|a, b| (a - desired).abs().total_cmp(&(b - desired).abs()))
            {
                if beat * fps > start as f64 + 1.0 {
                    desired = beat;
                }
            }
        }
        let end = ((desired * fps).round() as usize).clamp(start + 1, frames - (n - i - 1));
        scene["durationSec"] = json!((end - start) as f64 / fps);
        start = end;
    }
}

pub fn apply(tl: &mut Value, map: Option<&AudioMap>, target: Option<f64>, start: f64) {
    let Some(duration) = target
        .or_else(|| map.map(|m| m.duration_sec))
        .filter(|t| *t > 0.0)
    else {
        return;
    };
    let shift = (tl["musicOffsetSec"].as_f64().unwrap_or(0.0) - start).abs() > 0.0001;
    let beats = map
        .filter(|_| shift)
        .map(|m| m.beats_sec.as_slice())
        .unwrap_or(&[]);
    fit_scenes(tl, duration, beats, start);
    let Some(map) = map else { return };
    tl["musicOffsetSec"] = json!(start);
    let end = start + duration;
    let mut tracks = vec![];
    for tr in &map.tracks {
        let left = start.max(tr.offset_sec);
        let right = end.min(tr.offset_sec + tr.duration_sec);
        if right <= left {
            continue;
        }
        let volume = tl["bgmTracks"]
            .as_array()
            .and_then(|a| a.iter().find(|v| v["src"] == tr.public_src))
            .and_then(|v| v["volume"].as_f64())
            .or_else(|| tl["bgm"]["volume"].as_f64())
            .unwrap_or(0.85);
        tracks.push(
            json!({"src":tr.public_src,"title":tr.file_name,"volume":volume,
            "startFromSec":left-tr.offset_sec,"durationSec":right-left}),
        );
    }
    if let Some(tr) = tracks.first() {
        tl["bgm"]["src"] = tr["src"].clone();
        tl["bgm"]["startFromSec"] = tr["startFromSec"].clone();
        tl["bgmTracks"] = json!(tracks);
        tl["alignBgmTracks"] = json!(true);
    } else {
        tl["bgm"]["startFromSec"] = json!(start);
    }
    tl["beatTimesSec"] = json!(map
        .beats_sec
        .iter()
        .filter(|&&b| b >= start && b <= end)
        .map(|b| b - start)
        .collect::<Vec<_>>());
    tl["audioSections"] =
        json!(map.sections.iter().filter(|s|s.start_sec<end && s.end_sec>start)
        .map(|s|json!({"startSec":s.start_sec.max(start)-start,"endSec":s.end_sec.min(end)-start,
            "avgEnergy":s.avg_energy,"label":s.label})).collect::<Vec<_>>());
}

pub fn apply_brief(root: &Path, tl: &mut Value) {
    // Editorial timings and the saved mix are already resolved against the selected source trims.
    if tl.pointer("/editorial/version").is_some() { return; }
    let brief = parse_brief(root);
    let map = load_map(root);
    apply(
        tl,
        map.as_ref(),
        brief.target_duration_sec,
        brief.bgm_start_sec.unwrap_or(0.0),
    );
}

pub fn sync_saved(root: &Path) {
    let file = root.join("video-engine/src/data/timeline.json");
    let Ok(raw) = fs::read_to_string(&file) else {
        return;
    };
    let Ok(mut tl) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) else {
        return;
    };
    if tl.pointer("/editorial/version").is_some() || !tl["scenes"].is_array() || !tl["bgm"].is_object() {
        return;
    }
    apply_brief(root, &mut tl);
    if let Ok(bytes) = serde_json::to_vec_pretty(&tl) {
        if let Err(err) = crate::safe::atomic(&file, bytes) {
            eprintln!("영상 길이 동기화 오류: {err}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weighted_highlight_and_track_offsets() {
        let m:AudioMap=serde_json::from_value(json!({"durationSec":204,"sourceFile":"","fileName":"",
            "engine":"","elapsedMs":0,"publicSrc":"","bpm":120,"lyrics":[],"beatsSec":[0,99.9,115,129,165],
            "downbeatsSec":[0,98],"energyCurve":[],"sections":[
            {"startSec":0,"endSec":2,"avgEnergy":1,"label":"intro"},
            {"startSec":2,"endSec":100,"avgEnergy":0.1,"label":"verse"},
            {"startSec":100,"endSec":160,"avgEnergy":0.9,"label":"chorus"}],
            "tracks":[{"fileName":"a","publicSrc":"a","offsetSec":0,"durationSec":80,"bpm":120},
            {"fileName":"b","publicSrc":"b","offsetSec":80,"durationSec":40,"bpm":120},
            {"fileName":"c","publicSrc":"c","offsetSec":120,"durationSec":84,"bpm":120}]})).unwrap();
        assert_eq!(highlight(&m), Some(99.9));
        let mut tl = json!({"bgm":{},"scenes":[{"durationSec":60}]});
        apply(&mut tl, Some(&m), None, 0.0);
        assert_eq!(tl["scenes"][0]["durationSec"], 204.0);
        apply(&mut tl, Some(&m), Some(60.0), 100.0);
        assert_eq!(tl["bgmTracks"][0]["startFromSec"], 20.0);
        assert_eq!(tl["bgmTracks"][1]["durationSec"], 40.0);
        assert_eq!(tl["beatTimesSec"], json!([15.0, 29.0]));
        assert_eq!(tl["audioSections"][0]["startSec"], 0.0);
        let mut edited = json!({"bgm":{},"scenes":[{"durationSec":15.2},{"durationSec":44.8}]});
        apply(&mut edited, Some(&m), Some(60.0), 100.0);
        assert_eq!(edited["scenes"][0]["durationSec"], 15.0);
        assert_eq!(edited["scenes"][1]["durationSec"], 45.0);
    }
}
