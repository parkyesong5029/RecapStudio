use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::time::Instant;

use anyhow::{bail, Context, Result};
use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaRef {
    pub src: String,
    pub kind: String,
    pub volume: Option<f64>,
    pub bgm_duck_level: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageOverlayRef {
    pub id: String,
    pub src: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontTagRef {
    pub font_family: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneValidation {
    pub id: String,
    pub duration_sec: f64,
    #[serde(rename = "type")]
    pub scene_type: String,
    pub transition_in: Option<String>,
    pub outer_frame: Option<String>,
    pub font_family: Option<String>,
    pub caption_font_family: Option<String>,
    pub caption: Option<FontTagRef>,
    pub title_overlay: Option<FontTagRef>,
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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BgmValidation {
    pub src: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineSummary {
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

pub fn validate_report(root: &Path, timeline_path: &Path) -> Result<(TimelineSummary, String)> {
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

    let total_frames = (total_sec * fps as f64).round().max(1.0) as u64;
    let ms = t0.elapsed().as_secs_f64() * 1000.0;
    let msg = format!(
        "[OK] timeline.json valid in {:.2}ms | theme={}, scenes={}, duration={:.2}s ({} frames @ {}fps)",
        ms,
        theme,
        tl.scenes.len(),
        total_sec,
        total_frames,
        fps
    );
    Ok((tl, msg))
}

pub fn run_validate(root: &Path, timeline_path: &Path) -> Result<TimelineSummary> {
    let (tl, msg) = validate_report(root, timeline_path)?;
    println!("{}", msg);
    Ok(tl)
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
}

