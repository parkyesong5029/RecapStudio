use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::time::Instant;

use anyhow::{bail, Context, Result};
use fast_image_resize as fr;
use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, GenericImageView};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::auto_timeline::run_auto_timeline;
use crate::server::{
    load_settings, normalize_aspect_choice, now_ms, parse_brief, save_settings, serialize_brief,
};
use crate::templates::aspect_dimensions;
use crate::validate::validate_report;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LintIssue {
    pub file: String,
    pub slug: String,
    pub rule: String,
    pub severity: String, // "error" | "warn"
    pub line: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LintReport {
    pub checked_files: usize,
    pub valid_components: Vec<String>,
    pub issues: Vec<LintIssue>,
    pub elapsed_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistrySyncReport {
    pub registered: Vec<String>,
    pub rejected: Vec<String>,
    pub lint: LintReport,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomTemplateMeta {
    pub id: String,
    pub slug: String,
    pub name_ko: String,
    pub name_en: String,
    pub description_ko: String,
    pub style_prompt: String,
    pub theme: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_palette: Option<Value>,
    pub look_preset: String,
    pub outer_frame: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font_family: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub caption_font_family: Option<String>,
    pub recommended_aspect: String,
    #[serde(default)]
    pub custom_components: Vec<String>,
    #[serde(default)]
    pub custom_assets: Vec<String>,
    pub preview_image: String,
    pub created_at_ms: u64,
}

pub fn sanitize_slug(raw: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in raw.trim().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if (ch == '_' || ch == '-' || ch == ' ') && !out.is_empty() && !prev_dash {
            out.push(if ch == '_' { '_' } else { '-' });
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches(|c| c == '-' || c == '_').to_string();
    if trimmed.is_empty() {
        format!("custom-{}", now_ms() % 1_000_000)
    } else {
        trimmed
    }
}

fn is_valid_safe_slug(slug: &str) -> bool {
    let s = slug.trim();
    !s.is_empty()
        && !s.contains("..")
        && s.chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-')
}

fn has_css_property_token(line_lower: &str, prop: &str) -> bool {
    let pat_colon = format!("{}:", prop);
    if line_lower.contains(&pat_colon) {
        if prop == "transition"
            && (line_lower.contains("transitionin") || line_lower.contains("transitionduration"))
        {
            return false;
        }
        return true;
    }
    false
}

pub fn lint_custom_tsx(filename: &str, src: &str) -> Vec<LintIssue> {
    let slug = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename)
        .to_string();
    let mut issues = Vec::new();
    let mut has_export = false;

    for (idx, line) in src.lines().enumerate() {
        let ln = idx + 1;
        let trimmed = line.trim();
        if trimmed.starts_with("//") || trimmed.starts_with('*') || trimmed.starts_with("/*") {
            continue;
        }
        let lower = line.to_ascii_lowercase();

        if trimmed.contains("export ") {
            has_export = true;
        }

        if line.contains("Math.random(") {
            issues.push(LintIssue {
                file: filename.to_string(),
                slug: slug.clone(),
                rule: "remotion/no-math-random".into(),
                severity: "error".into(),
                line: ln,
                message: "Math.random() is forbidden in Remotion; use random(seed) instead.".into(),
            });
        }
        if lower.contains("@keyframes")
            || lower.contains("animate-")
            || lower.contains("@import")
            || lower.contains("<style")
            || has_css_property_token(&lower, "animation")
            || lower.contains("animationname:")
            || has_css_property_token(&lower, "transition")
        {
            issues.push(LintIssue {
                file: filename.to_string(),
                slug: slug.clone(),
                rule: "remotion/no-css-animations".into(),
                severity: "error".into(),
                line: ln,
                message: "CSS animations/transitions/@keyframes/@import/<style> cause flicker or non-determinism in Remotion.".into(),
            });
        }
        if lower.contains("<video>") || lower.contains("<video ") {
            issues.push(LintIssue {
                file: filename.to_string(),
                slug: slug.clone(),
                rule: "remotion/use-offthread-video".into(),
                severity: "error".into(),
                line: ln,
                message: "Raw HTML <video> breaks frame determinism; use Remotion <OffthreadVideo>.".into(),
            });
        }
        if line.contains("setTimeout(")
            || line.contains("setInterval(")
            || line.contains("requestAnimationFrame(")
        {
            issues.push(LintIssue {
                file: filename.to_string(),
                slug: slug.clone(),
                rule: "remotion/no-timers".into(),
                severity: "error".into(),
                line: ln,
                message: "setTimeout/setInterval/requestAnimationFrame are forbidden in Remotion frames.".into(),
            });
        }
        if line.contains("window.")
            || line.contains("document.")
            || line.contains("fetch(")
            || line.contains("XMLHttpRequest")
            || line.contains("Date.now(")
        {
            issues.push(LintIssue {
                file: filename.to_string(),
                slug: slug.clone(),
                rule: "remotion/no-dom-or-network-globals".into(),
                severity: "error".into(),
                line: ln,
                message: "Browser DOM/network/clock globals (window/document/fetch/Date.now) break deterministic rendering.".into(),
            });
        }
        if line.contains("file://") || line.contains("C:\\") || line.contains("c:\\") {
            issues.push(LintIssue {
                file: filename.to_string(),
                slug: slug.clone(),
                rule: "remotion/no-local-paths".into(),
                severity: "error".into(),
                line: ln,
                message: "Hardcoded local paths are forbidden; use staticFile('...').".into(),
            });
        }
        for forbidden_mod in [
            "from 'fs'",
            "from \"fs\"",
            "from 'path'",
            "from \"path\"",
            "from 'child_process'",
            "from \"child_process\"",
            "from 'node:",
            "from \"node:",
            "require('fs')",
            "require(\"fs\")",
            "require('child_process')",
        ] {
            if line.contains(forbidden_mod) {
                issues.push(LintIssue {
                    file: filename.to_string(),
                    slug: slug.clone(),
                    rule: "remotion/no-node-builtins".into(),
                    severity: "error".into(),
                    line: ln,
                    message: "Node built-in modules cannot execute in Remotion browser bundle.".into(),
                });
                break;
            }
        }
    }

    if !has_export {
        issues.push(LintIssue {
            file: filename.to_string(),
            slug,
            rule: "remotion/missing-export".into(),
            severity: "error".into(),
            line: 1,
            message: "Custom TSX scene must export at least one React component (`export const` or `export default`).".into(),
        });
    }

    issues
}

pub fn custom_components_dir(root: &Path) -> PathBuf {
    root.join("video-engine/src/components/custom")
}

pub fn custom_templates_dir(root: &Path) -> PathBuf {
    root.join("custom_templates")
}

pub fn sync_custom_registry(root: &Path) -> Result<RegistrySyncReport> {
    let t0 = Instant::now();
    let custom_dir = custom_components_dir(root);
    fs::create_dir_all(&custom_dir)?;

    let mut tsx_files: Vec<(String, String, PathBuf)> = Vec::new();
    for entry in fs::read_dir(&custom_dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.ends_with(".tsx") || name == "CustomSceneHost.tsx" {
            continue;
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        if !is_valid_safe_slug(&stem) {
            continue;
        }
        tsx_files.push((name.to_string(), stem, path));
    }
    tsx_files.sort_by(|a, b| a.1.cmp(&b.1));

    let lint_results: Vec<(String, String, Vec<LintIssue>)> = tsx_files
        .par_iter()
        .map(|(fname, stem, path)| {
            let content = fs::read_to_string(path).unwrap_or_default();
            let issues = lint_custom_tsx(fname, &content);
            (fname.clone(), stem.clone(), issues)
        })
        .collect();

    let mut all_issues = Vec::new();
    let mut registered = Vec::new();
    let mut rejected = Vec::new();

    for (_fname, stem, issues) in lint_results {
        let has_err = issues.iter().any(|i| i.severity == "error");
        if has_err {
            rejected.push(stem);
        } else {
            registered.push(stem);
        }
        all_issues.extend(issues);
    }

    let mut ts = String::new();
    ts.push_str("// AUTO-GENERATED by `recap-core` (Rust). Do not hand-edit; synced from custom/*.tsx.\n");
    ts.push_str("import type React from 'react';\n");
    ts.push_str("import type { CustomSceneProps } from './types';\n");
    for (idx, slug) in registered.iter().enumerate() {
        ts.push_str(&format!("import * as Mod{} from './{}';\n", idx, slug));
    }
    ts.push('\n');

    if !registered.is_empty() {
        ts.push_str(
            "function pickCustomExport(mod: Record<string, unknown>): React.FC<CustomSceneProps> | undefined {\n  if (typeof mod.default === 'function') {\n    return mod.default as React.FC<CustomSceneProps>;\n  }\n  for (const val of Object.values(mod)) {\n    if (typeof val === 'function') {\n      return val as React.FC<CustomSceneProps>;\n    }\n  }\n  return undefined;\n}\n\n",
        );
    }

    ts.push_str("const _registry: Record<string, React.FC<CustomSceneProps>> = {};\n");
    for (idx, slug) in registered.iter().enumerate() {
        ts.push_str(&format!(
            "const _comp{idx} = pickCustomExport(Mod{idx} as Record<string, unknown>);\nif (_comp{idx}) {{ _registry['{slug}'] = _comp{idx}; }}\n",
            idx = idx,
            slug = slug
        ));
    }
    ts.push_str("\nexport const CUSTOM_SCENE_REGISTRY: Record<string, React.FC<CustomSceneProps>> = _registry;\n");

    let reg_path = custom_dir.join("registry.generated.ts");
    let unchanged = fs::read_to_string(&reg_path).map(|old| old == ts).unwrap_or(false);
    if !unchanged {
        fs::write(&reg_path, ts)?;
    }

    let lint = LintReport {
        checked_files: tsx_files.len(),
        valid_components: registered.clone(),
        issues: all_issues,
        elapsed_ms: t0.elapsed().as_secs_f64() * 1000.0,
    };

    Ok(RegistrySyncReport {
        registered,
        rejected,
        lint,
    })
}

pub fn quarantine_broken_components(root: &Path, slugs: &[String]) -> Result<Vec<String>> {
    let custom_dir = custom_components_dir(root);
    let q_dir = root.join("work/quarantined_custom");
    fs::create_dir_all(&q_dir)?;
    let mut quarantined = Vec::new();
    for slug in slugs {
        if !is_valid_safe_slug(slug) {
            continue;
        }
        let src = custom_dir.join(format!("{}.tsx", slug));
        if src.is_file() {
            let dst = q_dir.join(format!("{}_{}.tsx", slug, now_ms()));
            fs::rename(&src, &dst)?;
            quarantined.push(slug.clone());
        }
    }
    sync_custom_registry(root)?;
    Ok(quarantined)
}

fn write_preview_jpg_from_image_or_palette(
    preview_src_opt: Option<&Path>,
    out_jpg: &Path,
    palette_primary: &str,
    palette_navy: &str,
    palette_accent: &str,
) -> Result<()> {
    const TW: u32 = 560;
    const TH: u32 = 315;
    if let Some(parent) = out_jpg.parent() {
        fs::create_dir_all(parent)?;
    }

    if let Some(src_path) = preview_src_opt.filter(|p| p.is_file()) {
        if let Ok(img) = image::open(src_path) {
            let rgb = img.to_rgb8();
            let (sw, sh) = img.dimensions();
            let src_img =
                fr::images::Image::from_vec_u8(sw.max(1), sh.max(1), rgb.into_raw(), fr::PixelType::U8x3)?;
            let mut dst_img = fr::images::Image::new(TW, TH, fr::PixelType::U8x3);
            let mut resizer = fr::Resizer::new();
            let opts = fr::ResizeOptions::new()
                .resize_alg(fr::ResizeAlg::Convolution(fr::FilterType::Lanczos3));
            resizer.resize(&src_img, &mut dst_img, &opts)?;
            let f = File::create(out_jpg)?;
            let mut bw = BufWriter::new(f);
            let mut enc = JpegEncoder::new_with_quality(&mut bw, 90);
            enc.encode(&dst_img.into_vec(), TW, TH, ColorType::Rgb8.into())?;
            return Ok(());
        }
    }

    let parse_hex = |hex: &str, fb: (u8, u8, u8)| -> (u8, u8, u8) {
        let h = hex.trim().trim_start_matches('#');
        if h.len() >= 6 {
            let r = u8::from_str_radix(&h[0..2], 16).unwrap_or(fb.0);
            let g = u8::from_str_radix(&h[2..4], 16).unwrap_or(fb.1);
            let b = u8::from_str_radix(&h[4..6], 16).unwrap_or(fb.2);
            (r, g, b)
        } else {
            fb
        }
    };

    let c0 = parse_hex(palette_navy, (18, 28, 52));
    let c1 = parse_hex(palette_primary, (42, 92, 198));
    let c2 = parse_hex(palette_accent, (229, 154, 60));

    let mut raw = vec![0u8; (TW * TH * 3) as usize];
    for y in 0..TH {
        let ty = y as f32 / (TH - 1) as f32;
        for x in 0..TW {
            let tx = x as f32 / (TW - 1) as f32;
            let mix1 = (tx * 0.65 + ty * 0.35).clamp(0.0, 1.0);
            let r = (c0.0 as f32 * (1.0 - mix1) + c1.0 as f32 * mix1) as u8;
            let g = (c0.1 as f32 * (1.0 - mix1) + c1.1 as f32 * mix1) as u8;
            let b = (c0.2 as f32 * (1.0 - mix1) + c1.2 as f32 * mix1) as u8;
            let idx = ((y * TW + x) * 3) as usize;
            // Subtle accent frame border
            let is_frame = x >= 22 && x < TW - 22 && y >= 22 && y < TH - 22
                && (x < 25 || x >= TW - 25 || y < 25 || y >= TH - 25);
            if is_frame {
                raw[idx] = c2.0;
                raw[idx + 1] = c2.1;
                raw[idx + 2] = c2.2;
            } else {
                raw[idx] = r;
                raw[idx + 1] = g;
                raw[idx + 2] = b;
            }
        }
    }
    let f = File::create(out_jpg)?;
    let mut bw = BufWriter::new(f);
    let mut enc = JpegEncoder::new_with_quality(&mut bw, 90);
    enc.encode(&raw, TW, TH, ColorType::Rgb8.into())?;
    Ok(())
}

pub fn list_custom_templates(root: &Path) -> Vec<CustomTemplateMeta> {
    let dir = custom_templates_dir(root);
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_dir() {
            continue;
        }
        let meta_path = p.join("template.json");
        if let Ok(raw) = fs::read_to_string(&meta_path) {
            if let Ok(mut meta) = serde_json::from_str::<CustomTemplateMeta>(&raw) {
                meta.preview_image = format!("/api/custom-templates/{}/preview.jpg", meta.slug);
                out.push(meta);
            }
        }
    }
    out.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms));
    out
}

pub fn save_current_as_custom_template(
    root: &Path,
    name_ko_opt: Option<&str>,
    style_prompt_opt: Option<&str>,
    preview_still_opt: Option<&Path>,
) -> Result<CustomTemplateMeta> {
    let tl_path = root.join("video-engine/src/data/timeline.json");
    if !tl_path.is_file() {
        bail!("먼저 timeline.json 을 생성한 뒤 커스텀 템플릿으로 저장하세요.");
    }
    let tl_raw = fs::read_to_string(&tl_path)?;
    let tl_val: Value = serde_json::from_str(&tl_raw).context("timeline.json 파싱 실패")?;

    let brief = parse_brief(root);
    let name_ko = name_ko_opt
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(String::from)
        .or_else(|| {
            tl_val
                .get("title")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_else(|| {
            if !brief.title.trim().is_empty() {
                format!("AI 창작 · {}", brief.title.trim())
            } else {
                format!("AI 창작 템플릿 {}", now_ms() % 10_000)
            }
        });

    let mut base_slug = sanitize_slug(
        tl_val
            .get("customTemplateId")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&name_ko),
    );
    if base_slug.starts_with("custom-") && base_slug.len() <= 14 {
        base_slug = format!("tpl-{}", now_ms() % 1_000_000);
    }

    let tpl_dir = custom_templates_dir(root).join(&base_slug);
    fs::create_dir_all(tpl_dir.join("components"))?;

    let style_prompt = style_prompt_opt
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            tl_val
                .get("customStylePrompt")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        })
        .unwrap_or_else(|| brief.tone.clone());

    let theme = tl_val
        .get("theme")
        .and_then(|v| v.as_str())
        .unwrap_or("blue-letter")
        .to_string();
    let look_preset = tl_val
        .get("lookPreset")
        .and_then(|v| v.as_str())
        .unwrap_or("clean")
        .to_string();
    let font_family = tl_val
        .get("fontFamily")
        .and_then(|v| v.as_str())
        .map(String::from);
    let caption_font_family = tl_val
        .get("captionFontFamily")
        .and_then(|v| v.as_str())
        .map(String::from);
    let aspect = normalize_aspect_choice(
        tl_val
            .get("aspectRatio")
            .and_then(|v| v.as_str())
            .unwrap_or(&brief.aspect_ratio),
    );

    let mut outer_frame = "none".to_string();
    let mut comp_slugs = Vec::new();
    let mut asset_paths = Vec::new();

    if let Some(scenes) = tl_val.get("scenes").and_then(|v| v.as_array()) {
        if let Some(first_frame) = scenes
            .first()
            .and_then(|s| s.get("outerFrame"))
            .and_then(|v| v.as_str())
        {
            outer_frame = first_frame.to_string();
        }
        for s in scenes {
            if let Some(comp) = s.get("customComponent").and_then(|v| v.as_str()) {
                if is_valid_safe_slug(comp) && !comp_slugs.contains(&comp.to_string()) {
                    comp_slugs.push(comp.to_string());
                    let src_tsx = custom_components_dir(root).join(format!("{}.tsx", comp));
                    if src_tsx.is_file() {
                        fs::copy(&src_tsx, tpl_dir.join("components").join(format!("{}.tsx", comp)))?;
                    }
                }
            }
            if let Some(assets) = s.get("customAssets").and_then(|v| v.as_array()) {
                for a in assets {
                    if let Some(rel) = a.as_str() {
                        let s_rel = rel.to_string();
                        if !asset_paths.contains(&s_rel) {
                            asset_paths.push(s_rel);
                        }
                    }
                }
            }
        }
    }

    // Determine preview frame candidate (explicit -> latest verify still -> white/color palette)
    let fallback_still = root.join("work/verify_stills/still_01.png");
    let preview_src = preview_still_opt
        .map(|p| p.to_path_buf())
        .filter(|p| p.is_file())
        .or_else(|| if fallback_still.is_file() { Some(fallback_still) } else { None });

    let custom_palette = tl_val.get("customPalette").cloned();
    let p_prim = custom_palette
        .as_ref()
        .and_then(|p| p.get("primary"))
        .and_then(|v| v.as_str())
        .unwrap_or("#2563EB");
    let p_navy = custom_palette
        .as_ref()
        .and_then(|p| p.get("navy"))
        .and_then(|v| v.as_str())
        .unwrap_or("#0F172A");
    let p_acc = custom_palette
        .as_ref()
        .and_then(|p| p.get("accent"))
        .and_then(|v| v.as_str())
        .unwrap_or("#E59A3C");

    write_preview_jpg_from_image_or_palette(
        preview_src.as_deref(),
        &tpl_dir.join("preview.jpg"),
        p_prim,
        p_navy,
        p_acc,
    )?;

    fs::write(tpl_dir.join("timeline.snapshot.json"), serde_json::to_string_pretty(&tl_val)?)?;

    let meta = CustomTemplateMeta {
        id: format!("custom:{}", base_slug),
        slug: base_slug.clone(),
        name_ko: name_ko.clone(),
        name_en: format!("AI Custom · {}", base_slug),
        description_ko: if style_prompt.is_empty() {
            "AI 에이전트가 레벨 3 모드로 창작한 맞춤형 템플릿입니다.".to_string()
        } else {
            style_prompt.chars().take(120).collect()
        },
        style_prompt,
        theme,
        custom_palette,
        look_preset,
        outer_frame,
        font_family,
        caption_font_family,
        recommended_aspect: aspect,
        custom_components: comp_slugs,
        custom_assets: asset_paths,
        preview_image: format!("/api/custom-templates/{}/preview.jpg", base_slug),
        created_at_ms: now_ms(),
    };

    fs::write(tpl_dir.join("template.json"), serde_json::to_string_pretty(&meta)?)?;
    Ok(meta)
}

pub fn apply_custom_template(
    root: &Path,
    slug: &str,
    aspect_opt: Option<&str>,
    regenerate: bool,
) -> Result<(CustomTemplateMeta, Value)> {
    if !is_valid_safe_slug(slug) {
        bail!("올바르지 않은 커스텀 템플릿 이름입니다.");
    }
    let tpl_dir = custom_templates_dir(root).join(slug);
    let meta_path = tpl_dir.join("template.json");
    if !meta_path.is_file() {
        bail!("커스텀 템플릿 '{}' 을 찾을 수 없습니다.", slug);
    }
    let meta: CustomTemplateMeta = serde_json::from_str(&fs::read_to_string(&meta_path)?)?;

    // Restore any saved TSX components into video-engine/src/components/custom/
    let comp_src_dir = tpl_dir.join("components");
    if comp_src_dir.is_dir() {
        let comp_dst_dir = custom_components_dir(root);
        fs::create_dir_all(&comp_dst_dir)?;
        for entry in fs::read_dir(&comp_src_dir)?.flatten() {
            let p = entry.path();
            if p.is_file() && p.extension().and_then(|e| e.to_str()) == Some("tsx") {
                if let Some(fname) = p.file_name() {
                    fs::copy(&p, comp_dst_dir.join(fname))?;
                }
            }
        }
        sync_custom_registry(root)?;
    }

    let aspect = normalize_aspect_choice(aspect_opt.unwrap_or(&meta.recommended_aspect));
    let (_, w, h) = aspect_dimensions(&aspect);

    let mut settings = load_settings(root);
    settings.template_id = format!("custom:{}", meta.slug);
    settings.aspect_ratio = aspect.clone();
    save_settings(root, &settings)?;

    let mut brief = parse_brief(root);
    brief.template_id = format!("custom:{}", meta.slug);
    brief.theme = meta.theme.clone();
    brief.aspect_ratio = aspect.clone();
    fs::create_dir_all(root.join("input"))?;
    fs::write(root.join("input/brief.md"), serialize_brief(&brief))?;

    let tl_path = root.join("video-engine/src/data/timeline.json");
    if regenerate {
        let _ = run_auto_timeline(root, true, None, Some("auto"), Some(&aspect))?;
        let mut val: Value = serde_json::from_str(&fs::read_to_string(&tl_path)?)?;
        if let Some(obj) = val.as_object_mut() {
            obj.insert("templateId".into(), json!(format!("custom:{}", meta.slug)));
            obj.insert("customTemplateId".into(), json!(meta.slug));
            obj.insert("customStylePrompt".into(), json!(meta.style_prompt));
            obj.insert("theme".into(), json!(meta.theme));
            obj.insert("lookPreset".into(), json!(meta.look_preset));
            if let Some(cp) = &meta.custom_palette {
                obj.insert("customPalette".into(), cp.clone());
            }
            if let Some(ff) = &meta.font_family {
                obj.insert("fontFamily".into(), json!(ff));
            }
            if let Some(cf) = &meta.caption_font_family {
                obj.insert("captionFontFamily".into(), json!(cf));
            }
            if let Some(first_comp) = meta.custom_components.first() {
                if let Some(scenes) = obj.get_mut("scenes").and_then(|v| v.as_array_mut()) {
                    if let Some(s0) = scenes.first_mut().and_then(|v| v.as_object_mut()) {
                        s0.insert("type".into(), json!("custom"));
                        s0.insert("customComponent".into(), json!(first_comp));
                        if !meta.custom_assets.is_empty() {
                            s0.insert("customAssets".into(), json!(meta.custom_assets));
                        }
                    }
                }
            }
        }
        fs::write(&tl_path, serde_json::to_string_pretty(&val)?)?;
        let _ = validate_report(root, &tl_path)?;
    } else if tl_path.is_file() {
        let mut val: Value = serde_json::from_str(&fs::read_to_string(&tl_path)?)?;
        if let Some(obj) = val.as_object_mut() {
            obj.insert("templateId".into(), json!(format!("custom:{}", meta.slug)));
            obj.insert("customTemplateId".into(), json!(meta.slug));
            obj.insert("customStylePrompt".into(), json!(meta.style_prompt));
            obj.insert("theme".into(), json!(meta.theme));
            obj.insert("lookPreset".into(), json!(meta.look_preset));
            obj.insert("aspectRatio".into(), json!(aspect));
            obj.insert("width".into(), json!(w));
            obj.insert("height".into(), json!(h));
            if let Some(cp) = &meta.custom_palette {
                obj.insert("customPalette".into(), cp.clone());
            } else {
                obj.remove("customPalette");
            }
        }
        fs::write(&tl_path, serde_json::to_string_pretty(&val)?)?;
    }

    Ok((
        meta,
        json!({
            "ok": true,
            "templateId": format!("custom:{}", slug),
            "aspectRatio": aspect,
            "width": w,
            "height": h
        }),
    ))
}

pub fn delete_custom_template(root: &Path, slug: &str) -> Result<()> {
    if !is_valid_safe_slug(slug) {
        bail!("잘못된 템플릿 ID 입니다.");
    }
    let tpl_dir = custom_templates_dir(root).join(slug);
    if tpl_dir.is_dir() {
        fs::remove_dir_all(&tpl_dir)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn lint_catches_forbidden_remotion_constructs() {
        let bad = r#"
import fs from 'fs';
import React from 'react';
export const BadScene = () => {
  const r = Math.random();
  return <div style={{ animation: 'spin 1s infinite' }}><video src="file:///tmp/a.mp4" /></div>;
};
"#;
        let issues = lint_custom_tsx("bad_scene.tsx", bad);
        assert!(issues.iter().any(|i| i.rule == "remotion/no-node-builtins"));
        assert!(issues.iter().any(|i| i.rule == "remotion/no-math-random"));
        assert!(issues.iter().any(|i| i.rule == "remotion/no-css-animations"));
        assert!(issues.iter().any(|i| i.rule == "remotion/use-offthread-video"));
        assert!(issues.iter().any(|i| i.rule == "remotion/no-local-paths"));
    }

    #[test]
    fn lint_allows_clean_remotion_component_with_transition_in_prop() {
        let good = r#"
import React from 'react';
import { AbsoluteFill, interpolate, random, useCurrentFrame } from 'remotion';
import type { CustomSceneProps } from './types';

export const CleanVhsScene: React.FC<CustomSceneProps> = ({ scene, sceneDurationFrames, palette }) => {
  const frame = useCurrentFrame();
  const jitter = (random(`vhs-${frame}`) - 0.5) * 2;
  const opacity = interpolate(frame, [0, Math.min(15, sceneDurationFrames)], [0, 1], { extrapolateRight: 'clamp' });
  const transMode = scene.transitionIn;
  return <AbsoluteFill style={{ backgroundColor: palette.navy, opacity }}>{transMode}{jitter}</AbsoluteFill>;
};
"#;
        let issues = lint_custom_tsx("clean_vhs.tsx", good);
        assert!(issues.is_empty(), "expected 0 issues, got: {:?}", issues);
    }

    #[test]
    fn sync_registry_registers_clean_and_skips_broken() {
        let tmp = env::temp_dir().join(format!("recap_custom_reg_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let cdir = custom_components_dir(&tmp);
        fs::create_dir_all(&cdir).unwrap();
        fs::write(cdir.join("CustomSceneHost.tsx"), "// host").unwrap();
        fs::write(
            cdir.join("good_card.tsx"),
            "export const GoodCard = () => null;\n",
        )
        .unwrap();
        fs::write(
            cdir.join("bad_rand.tsx"),
            "export const BadRand = () => Math.random();\n",
        )
        .unwrap();

        let report = sync_custom_registry(&tmp).unwrap();
        assert_eq!(report.registered, vec!["good_card".to_string()]);
        assert_eq!(report.rejected, vec!["bad_rand".to_string()]);
        let gen = fs::read_to_string(cdir.join("registry.generated.ts")).unwrap();
        assert!(gen.contains("'good_card'"));
        assert!(!gen.contains("bad_rand"));

        let _ = fs::remove_dir_all(&tmp);
    }
}
