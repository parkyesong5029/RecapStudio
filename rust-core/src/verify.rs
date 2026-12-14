use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

use anyhow::{bail, Context, Result};
use image::GenericImageView;
use rayon::prelude::*;
use serde::Serialize;

use crate::custom_templates::{
    quarantine_broken_components, sync_custom_registry, LintIssue,
};
use crate::render::{
    configure_no_window, detect_browser, ensure_remotion_bundle, invalidate_remotion_bundle,
    resolve_remotion_cmd, run_fast_typecheck,
};
use crate::validate::{validate_detailed, RepetitionReport, ValidationIssue};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StillQualityReport {
    pub path: String,
    pub file_name: String,
    pub url: String,
    pub sec: f64,
    pub frame: u64,
    pub width: u32,
    pub height: u32,
    pub expected_width: u32,
    pub expected_height: u32,
    pub mean_luma: f64,
    pub std_luma: f64,
    pub dark_ratio: f64,
    pub bright_ratio: f64,
    pub ok: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyReport {
    pub ok: bool,
    pub lint_ms: u64,
    pub validate_ms: u64,
    pub tsc_ms: Option<u64>,
    pub bundle_ms: u64,
    pub bundle_cache_hit: bool,
    pub stills_ms: u64,
    pub inspect_ms: u64,
    pub total_ms: u64,
    pub timeline_width: u32,
    pub timeline_height: u32,
    pub total_frames: u64,
    pub duration_sec: f64,
    pub summary_text: String,
    pub quarantined: Vec<String>,
    pub lint_issues: Vec<LintIssue>,
    pub validation_errors: Vec<ValidationIssue>,
    pub validation_warnings: Vec<ValidationIssue>,
    pub repetition: RepetitionReport,
    pub stills: Vec<StillQualityReport>,
}

pub fn pick_verify_timestamps(total_sec: f64, num_stills: usize) -> Vec<f64> {
    let n = num_stills.clamp(1, 6);
    if n == 1 {
        return vec![(total_sec * 0.5).clamp(0.4, (total_sec - 0.2).max(0.4))];
    }
    let start = (total_sec * 0.08).clamp(0.4, 1.2).min((total_sec * 0.4).max(0.2));
    let end = (total_sec - 0.9).max(start + 0.5).min((total_sec - 0.1).max(start));
    if (end - start).abs() < 0.2 {
        return vec![(total_sec * 0.5).max(0.1)];
    }
    (0..n)
        .map(|i| {
            let t = start + (end - start) * (i as f64 / (n - 1) as f64);
            (t * 100.0).round() / 100.0
        })
        .collect()
}

pub fn pick_verify_timestamps_with_transitions(
    summary: &crate::validate::TimelineSummary,
    total_sec: f64,
    num_stills: usize,
) -> Vec<f64> {
    let mut ts = pick_verify_timestamps(total_sec, num_stills);
    let mut acc = 0.0f64;
    let mut added = 0usize;
    for (idx, s) in summary.scenes.iter().enumerate() {
        let tr = s.transition_in.as_deref().unwrap_or("none");
        if idx > 0 && tr != "none" && tr != "fade" && added < 2 {
            // 전환 커튼이 걸리는 장면 경계 중앙 프레임 추가 샘플링
            let mid = (acc + 0.01).clamp(0.1, (total_sec - 0.1).max(0.1));
            if ts.iter().all(|&existing| (existing - mid).abs() > 0.25) {
                ts.push((mid * 100.0).round() / 100.0);
                added += 1;
            }
        }
        acc += s.duration_sec;
    }
    ts
}

pub fn inspect_still_image(
    png_path: &Path,
    expected_w: u32,
    expected_h: u32,
    sec: f64,
    frame: u64,
) -> Result<StillQualityReport> {
    let img = image::open(png_path)
        .with_context(|| format!("Failed opening still image {}", png_path.display()))?;
    let (w, h) = img.dimensions();
    let rgb = img.to_rgb8();

    let step_x = (w / 120).max(1);
    let step_y = (h / 120).max(1);
    let mut sum = 0.0f64;
    let mut sum_sq = 0.0f64;
    let mut dark_cnt = 0u64;
    let mut bright_cnt = 0u64;
    let mut count = 0u64;

    let mut y = 0;
    while y < h {
        let mut x = 0;
        while x < w {
            let p = rgb.get_pixel(x, y).0;
            let luma = 0.299 * (p[0] as f64) + 0.587 * (p[1] as f64) + 0.114 * (p[2] as f64);
            sum += luma;
            sum_sq += luma * luma;
            if luma < 10.0 {
                dark_cnt += 1;
            }
            // 밝기 0.95 이상 (242.25 / 255) 픽셀 비율 측정
            if luma >= 242.25 {
                bright_cnt += 1;
            }
            count += 1;
            x += step_x;
        }
        y += step_y;
    }

    let n = count.max(1) as f64;
    let mean_luma = (sum / n * 100.0).round() / 100.0;
    let var = (sum_sq / n - mean_luma * mean_luma).max(0.0);
    let std_luma = (var.sqrt() * 100.0).round() / 100.0;
    let dark_ratio = ((dark_cnt as f64 / n) * 1000.0).round() / 1000.0;
    let bright_ratio = ((bright_cnt as f64 / n) * 1000.0).round() / 1000.0;

    let mut warnings = Vec::new();
    if w != expected_w || h != expected_h {
        warnings.push(format!(
            "Resolution mismatch: got {}x{}, expected {}x{}",
            w, h, expected_w, expected_h
        ));
    }
    if mean_luma < 4.5 && std_luma < 3.5 {
        warnings.push("Frame appears nearly pitch-black (possible blank/broken scene)".into());
    } else if mean_luma > 251.0 && std_luma < 3.5 {
        warnings.push("Frame appears nearly solid white (possible unstyled overlay)".into());
    } else if std_luma < 2.2 {
        warnings.push("Very low contrast / uniform frame detected".into());
    }
    if bright_ratio > 0.6 {
        warnings.push(format!(
            "전환·오버레이 프레임이 지나치게 밝아요 (화이트 아웃 의심: brightRatio={:.1}%)",
            bright_ratio * 100.0
        ));
    }

    let ok = warnings.is_empty();
    let file_name = png_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("still.png")
        .to_string();

    Ok(StillQualityReport {
        path: png_path.to_string_lossy().to_string(),
        file_name: file_name.clone(),
        url: format!("/api/verify/stills/{}", urlencoding::encode(&file_name)),
        sec,
        frame,
        width: w,
        height: h,
        expected_width: expected_w,
        expected_height: expected_h,
        mean_luma,
        std_luma,
        dark_ratio,
        bright_ratio,
        ok,
        warnings,
    })
}

fn extract_broken_custom_slugs(err_text: &str) -> Vec<String> {
    let mut slugs = Vec::new();
    for line in err_text.lines() {
        let norm = line.replace('\\', "/");
        if let Some(pos) = norm.find("components/custom/") {
            let rest = &norm[pos + "components/custom/".len()..];
            if let Some(end) = rest.find(".tsx") {
                let slug = rest[..end].trim().to_string();
                if !slug.is_empty() && slug != "CustomSceneHost" && !slugs.contains(&slug) {
                    slugs.push(slug);
                }
            }
        }
    }
    slugs
}

fn write_verify_reports(root: &Path, report: &VerifyReport) {
    let dir = root.join("work/verify");
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    if let Ok(json_txt) = serde_json::to_string_pretty(report) {
        let _ = fs::write(dir.join("report.json"), json_txt);
    }

    let mut md = String::new();
    md.push_str("# Recap Studio 검증 보고서\n\n");
    md.push_str(&format!("- 판정: {}\n", if report.ok { "통과" } else { "실패" }));
    md.push_str(&format!("- 요약: {}\n", report.summary_text));
    md.push_str(&format!(
        "- 해상도/길이: {}x{} · {:.2}초 ({} 프레임)\n\n",
        report.timeline_width, report.timeline_height, report.duration_sec, report.total_frames
    ));

    md.push_str("## 반복\n\n");
    md.push_str(&format!(
        "- 전체 슬롯 수: {} / 보유 소재 수: {} / 최다 반복 횟수: {}\n",
        report.repetition.total_media_slots,
        report.repetition.media_pool_count,
        report.repetition.max_asset_uses
    ));
    md.push_str(&format!(
        "- 연속 같은 유형 경고: {}건 / 연속 카드형 경고: {}건\n",
        report.repetition.consecutive_type_warnings,
        report.repetition.consecutive_card_warnings
    ));
    if report.repetition.repeated_assets.is_empty() {
        md.push_str("- 2회 이상 쓰인 소재: 없음\n");
    } else {
        md.push_str("\n| 소재 파일 | 종류 | 사용 횟수 | 등장 장면 |\n|---|---|---|---|\n");
        for a in &report.repetition.repeated_assets {
            let scenes = a
                .scene_indices
                .iter()
                .map(|n| format!("장면 {}", n))
                .collect::<Vec<_>>()
                .join(", ");
            md.push_str(&format!("| `{}` | {} | {}회 | {} |\n", a.src, a.kind, a.count, scenes));
        }
    }
    if !report.repetition.duplicate_captions.is_empty() {
        md.push_str("\n- 중복된 카드·자막 문구:\n");
        for c in &report.repetition.duplicate_captions {
            md.push_str(&format!("  - \"{}\"\n", c));
        }
    }

    if !report.validation_errors.is_empty() {
        md.push_str("\n## 검증 오류\n\n");
        for e in &report.validation_errors {
            md.push_str(&format!("- [{}] {}\n", e.code, e.message));
        }
    }
    if !report.validation_warnings.is_empty() {
        md.push_str("\n## 검증 경고\n\n");
        for w in &report.validation_warnings {
            md.push_str(&format!("- [{}] {}\n", w.code, w.message));
        }
    }
    if !report.stills.is_empty() {
        md.push_str("\n## 스틸 품질\n\n");
        for s in &report.stills {
            md.push_str(&format!(
                "- `{}` ({:.2}s): meanLuma={:.1}, brightRatio={:.2}%, ok={}\n",
                s.file_name,
                s.sec,
                s.mean_luma,
                s.bright_ratio * 100.0,
                s.ok
            ));
        }
    }

    let _ = fs::write(dir.join("report.md"), md);
}

pub fn run_verify(
    root: &Path,
    timeline_opt: Option<&Path>,
    num_stills: usize,
    run_typecheck: bool,
    auto_quarantine: bool,
) -> Result<VerifyReport> {
    let total_t0 = Instant::now();
    let engine_dir = root.join("video-engine");
    let tl_path = timeline_opt
        .map(PathBuf::from)
        .unwrap_or_else(|| engine_dir.join("src/data/timeline.json"));
    let timeline_abs = fs::canonicalize(&tl_path).unwrap_or(tl_path);

    // 1. Static Rust TSX Linter & Registry Sync (<2ms)
    let lint_t0 = Instant::now();
    let sync_rep = sync_custom_registry(root)?;
    let mut quarantined = Vec::new();
    if auto_quarantine && !sync_rep.rejected.is_empty() {
        quarantined.extend(quarantine_broken_components(root, &sync_rep.rejected)?);
    }
    let lint_ms = lint_t0.elapsed().as_millis() as u64;

    // 2. Native <2ms Schema & Asset Validation (반복·placeholder·계절 포함)
    let val_t0 = Instant::now();
    let val_rep = validate_detailed(root, &timeline_abs)?;
    let validate_ms = val_t0.elapsed().as_millis() as u64;
    let summary = val_rep.summary.clone();
    let val_msg = val_rep.formatted.clone();

    let fps = summary.fps.unwrap_or(30) as f64;
    let total_sec: f64 = summary.scenes.iter().map(|s| s.duration_sec).sum();
    let total_frames = (total_sec * fps).round().max(1.0) as u64;
    let exp_w = summary.width.unwrap_or(1920);
    let exp_h = summary.height.unwrap_or(1080);

    if !val_rep.errors.is_empty() {
        let joined = val_rep
            .errors
            .iter()
            .map(|e| e.message.as_str())
            .collect::<Vec<_>>()
            .join(" | ");
        let err_report = VerifyReport {
            ok: false,
            lint_ms,
            validate_ms,
            tsc_ms: None,
            bundle_ms: 0,
            bundle_cache_hit: false,
            stills_ms: 0,
            inspect_ms: 0,
            total_ms: total_t0.elapsed().as_millis() as u64,
            timeline_width: exp_w,
            timeline_height: exp_h,
            total_frames,
            duration_sec: total_sec,
            summary_text: format!("[FAIL] {}", joined),
            quarantined,
            lint_issues: sync_rep.lint.issues,
            validation_errors: val_rep.errors,
            validation_warnings: val_rep.warnings,
            repetition: val_rep.repetition,
            stills: Vec::new(),
        };
        write_verify_reports(root, &err_report);
        bail!("{}", joined);
    }

    // 3. Optional incremental direct TypeScript compiler check (with auto-quarantine retry)
    let tsc_ms = if run_typecheck {
        match run_fast_typecheck(root) {
            Ok(ms) => Some(ms),
            Err(e) if auto_quarantine => {
                let err_s = e.to_string();
                let broken = extract_broken_custom_slugs(&err_s);
                if broken.is_empty() {
                    return Err(e);
                }
                quarantined.extend(quarantine_broken_components(root, &broken)?);
                Some(run_fast_typecheck(root)?)
            }
            Err(e) => return Err(e),
        }
    } else {
        None
    };

    // 4. Cached / Pre-warmed Remotion Bundle (<5ms on cache hit)
    let (bundle_dir, bundle_cache_hit, bundle_ms) = ensure_remotion_bundle(root, None)?;

    // 5. Parallel multi-still rendering against pre-bundled serve-url
    let stills_dir = root.join("work/verify_stills");
    fs::create_dir_all(&stills_dir)?;
    if let Ok(entries) = fs::read_dir(&stills_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file() {
                let _ = fs::remove_file(p);
            }
        }
    }

    let timestamps = pick_verify_timestamps_with_transitions(&summary, total_sec, num_stills);
    let (remotion_bin, remotion_prefix) = resolve_remotion_cmd(&engine_dir)?;
    let browser = detect_browser(None);

    let render_targets: Vec<(usize, f64, u64, PathBuf)> = timestamps
        .iter()
        .enumerate()
        .map(|(idx, &sec)| {
            let frame = (sec * fps)
                .round()
                .clamp(0.0, (total_frames.saturating_sub(1)) as f64) as u64;
            let out_png = stills_dir.join(format!("still_{:02}.png", idx + 1));
            (idx, sec, frame, out_png)
        })
        .collect();

    let stills_t0 = Instant::now();
    if num_stills > 0 {
        let render_all = |entry: &str| -> Result<()> {
            let results: Vec<Result<()>> = std::thread::scope(|scope| {
                let mut handles = Vec::new();
                for (_idx, _sec, frame, out_png) in &render_targets {
                    let bin = remotion_bin.clone();
                    let pref = remotion_prefix.clone();
                    let tl_s = timeline_abs.to_string_lossy().to_string();
                    let out_s = out_png.to_string_lossy().to_string();
                    let b_exec = browser.clone();
                    let eng = engine_dir.clone();
                    let ent = entry.to_string();
                    let f_str = frame.to_string();
                    handles.push(scope.spawn(move || -> Result<()> {
                        let mut cmd = Command::new(&bin);
                        for p in &pref {
                            cmd.arg(p);
                        }
                        cmd.args([
                            "still",
                            &ent,
                            "RecapVideo",
                            &out_s,
                            "--frame",
                            &f_str,
                            "--props",
                            &tl_s,
                        ]);
                        if let Some(ref b) = b_exec {
                            cmd.args(["--browser-executable", b]);
                        }
                        cmd.current_dir(&eng);
                        configure_no_window(&mut cmd);
                        let out = cmd.output().with_context(|| format!("Failed spawning {}", bin))?;
                        if !out.status.success() {
                            bail!(
                                "remotion still failed (frame {}): {} {}",
                                f_str,
                                String::from_utf8_lossy(&out.stdout).trim(),
                                String::from_utf8_lossy(&out.stderr).trim()
                            );
                        }
                        Ok(())
                    }));
                }
                handles
                    .into_iter()
                    .map(|h| h.join().unwrap_or_else(|_| Err(anyhow::anyhow!("still render thread panicked"))))
                    .collect()
            });
            for r in results {
                r?;
            }
            Ok(())
        };

        let bundle_s = bundle_dir.to_string_lossy().to_string();
        if let Err(err) = render_all(&bundle_s) {
            if bundle_cache_hit {
                invalidate_remotion_bundle(root);
                render_all("src/index.ts")?;
                let _ = err;
            } else {
                return Err(err);
            }
        }
    }
    let stills_ms = stills_t0.elapsed().as_millis() as u64;

    // 6. Parallel native Rust pixel quality inspection
    let inspect_t0 = Instant::now();
    let stills: Vec<StillQualityReport> = render_targets
        .par_iter()
        .map(|(_idx, sec, frame, out_png)| {
            inspect_still_image(out_png, exp_w, exp_h, *sec, *frame)
        })
        .collect::<Result<Vec<_>>>()?;
    let inspect_ms = inspect_t0.elapsed().as_millis() as u64;

    let all_stills_ok = stills.iter().all(|s| s.ok);
    let no_lint_errors = sync_rep
        .lint
        .issues
        .iter()
        .all(|i| i.severity != "error")
        || !quarantined.is_empty();
    let ok = all_stills_ok && no_lint_errors;
    let total_ms = total_t0.elapsed().as_millis() as u64;

    let summary_text = format!(
        "{} | Lint {}ms · Validate {}ms · {} · Bundle {} ({}ms) · Stills {}x {}ms · Inspect {}ms (총 {}ms)",
        val_msg,
        lint_ms,
        validate_ms,
        tsc_ms
            .map(|m| format!("TSC {}ms", m))
            .unwrap_or_else(|| "TSC skipped".into()),
        if bundle_cache_hit { "HIT" } else { "BUILD" },
        bundle_ms,
        stills.len(),
        stills_ms,
        inspect_ms,
        total_ms
    );

    let report = VerifyReport {
        ok,
        lint_ms,
        validate_ms,
        tsc_ms,
        bundle_ms,
        bundle_cache_hit,
        stills_ms,
        inspect_ms,
        total_ms,
        timeline_width: exp_w,
        timeline_height: exp_h,
        total_frames,
        duration_sec: total_sec,
        summary_text,
        quarantined,
        lint_issues: sync_rep.lint.issues,
        validation_errors: val_rep.errors,
        validation_warnings: val_rep.warnings,
        repetition: val_rep.repetition,
        stills,
    };
    write_verify_reports(root, &report);
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::{inspect_still_image, pick_verify_timestamps};
    use image::{Rgb, RgbImage};
    use std::fs;

    #[test]
    fn test_pick_verify_timestamps_bounds() {
        let ts = pick_verify_timestamps(18.0, 3);
        assert_eq!(ts.len(), 3);
        assert!(ts[0] < ts[1] && ts[1] < ts[2]);
        assert!(ts[2] < 18.0);
    }

    #[test]
    fn test_inspect_still_image_flags_black_and_passes_gradient() {
        let tmp = std::env::temp_dir().join(format!("recap_inspect_{}", std::process::id()));
        fs::create_dir_all(&tmp).unwrap();

        let black_path = tmp.join("black.png");
        let black = RgbImage::from_pixel(320, 180, Rgb([0, 0, 0]));
        black.save(&black_path).unwrap();
        let rep_b = inspect_still_image(&black_path, 320, 180, 1.0, 30).unwrap();
        assert!(!rep_b.ok);
        assert!(rep_b.warnings.iter().any(|w| w.contains("pitch-black")));

        let grad_path = tmp.join("grad.png");
        let mut grad = RgbImage::new(320, 180);
        for y in 0..180 {
            for x in 0..320 {
                grad.put_pixel(
                    x,
                    y,
                    Rgb([((x * 255) / 320) as u8, ((y * 255) / 180) as u8, 120]),
                );
            }
        }
        grad.save(&grad_path).unwrap();
        let rep_g = inspect_still_image(&grad_path, 320, 180, 1.0, 30).unwrap();
        assert!(rep_g.ok, "expected gradient pass, got {:?}", rep_g.warnings);

        let rep_dim = inspect_still_image(&grad_path, 640, 360, 1.0, 30).unwrap();
        assert!(!rep_dim.ok);
        assert!(rep_dim.warnings.iter().any(|w| w.contains("Resolution mismatch")));

        // 밝기 0.95 이상 픽셀 비율 > 0.6 경고 테스트 (상단 70% 밝은 흰색 + 하단 30% 어두움 → 대비는 있으나 brightRatio>0.6 경고)
        let bright_path = tmp.join("bright70.png");
        let mut bright_img = RgbImage::new(320, 180);
        for y in 0..180 {
            let px = if y < 126 { Rgb([246, 246, 246]) } else { Rgb([20, 30, 40]) };
            for x in 0..320 {
                bright_img.put_pixel(x, y, px);
            }
        }
        bright_img.save(&bright_path).unwrap();
        let rep_br = inspect_still_image(&bright_path, 320, 180, 1.0, 30).unwrap();
        assert!(rep_br.bright_ratio > 0.6, "bright_ratio={}", rep_br.bright_ratio);
        assert!(!rep_br.ok);
        assert!(rep_br.warnings.iter().any(|w| w.contains("brightRatio")));

        let _ = fs::remove_dir_all(&tmp);
    }
}
