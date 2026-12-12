use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

use anyhow::{bail, Context, Result};

use crate::validate::run_validate;
use crate::RenderMode;

fn npx_exe() -> &'static str {
    if cfg!(windows) {
        "npx.cmd"
    } else {
        "npx"
    }
}

fn detect_browser(explicit: Option<String>) -> Option<String> {
    if let Some(b) = explicit {
        return Some(b);
    }
    if !cfg!(windows) {
        for cand in [
            "/usr/bin/google-chrome",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
        ] {
            if Path::new(cand).is_file() {
                return Some(cand.to_string());
            }
        }
    }
    None
}

fn has_nvidia_gpu() -> bool {
    let exe = if cfg!(windows) { "nvidia-smi.exe" } else { "nvidia-smi" };
    Command::new(exe)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn has_ffmpeg() -> bool {
    let exe = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            if dir.join(exe).is_file() {
                return true;
            }
        }
    }
    false
}

fn optimal_concurrency(override_val: Option<usize>) -> usize {
    if let Some(c) = override_val {
        return c.max(1);
    }
    let cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(2);
    if cfg!(windows) {
        cores.clamp(2, 8)
    } else {
        // Safe cap on Linux VMs to avoid Chromium OOM while beating 1x
        cores.clamp(1, 3)
    }
}

fn run_step(bin: &str, args: &[String], cwd: &Path) -> Result<()> {
    println!("[RUN] ({}) {} {}", cwd.file_name().unwrap_or_default().to_string_lossy(), bin, args.join(" "));
    let st = Command::new(bin)
        .args(args)
        .current_dir(cwd)
        .status()
        .with_context(|| format!("Failed spawning {}", bin))?;
    if !st.success() {
        bail!("Command failed with exit code {:?}", st.code());
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn run_render(
    root: &Path,
    mode: RenderMode,
    out_arg: Option<PathBuf>,
    frame_arg: Option<u64>,
    sec_arg: Option<f64>,
    timeline_arg: Option<PathBuf>,
    nvenc: bool,
    concurrency_arg: Option<usize>,
    browser_arg: Option<String>,
    typecheck: bool,
) -> Result<()> {
    let engine_dir = root.join("video-engine");
    let timeline_path = timeline_arg
        .unwrap_or_else(|| engine_dir.join("src/data/timeline.json"));
    let timeline_abs = fs::canonicalize(&timeline_path).unwrap_or(timeline_path);
    let npx = npx_exe();

    if matches!(mode, RenderMode::Studio) {
        run_step(
            npx,
            &["remotion".into(), "studio".into(), "src/index.ts".into()],
            &engine_dir,
        )?;
        return Ok(());
    }

    // Instant <2ms native Rust validation (skip slow tsc unless --typecheck is passed)
    let summary = run_validate(root, &timeline_abs)?;
    if typecheck {
        run_step(npx, &["tsc".into(), "--noEmit".into()], &engine_dir)?;
    }

    let browser = detect_browser(browser_arg);
    let conc = optimal_concurrency(concurrency_arg);
    let t0 = Instant::now();

    if matches!(mode, RenderMode::Still) {
        let fps = summary.fps.unwrap_or(30) as f64;
        let frame = frame_arg.unwrap_or_else(|| (sec_arg.unwrap_or(0.0) * fps).round() as u64);
        let out_path = out_arg.unwrap_or_else(|| root.join(format!("work/still_f{}.png", frame)));
        let out_abs = if out_path.is_absolute() {
            out_path
        } else {
            root.join(out_path)
        };
        if let Some(p) = out_abs.parent() {
            fs::create_dir_all(p)?;
        }

        let mut args = vec![
            "remotion".into(),
            "still".into(),
            "src/index.ts".into(),
            "RecapVideo".into(),
            out_abs.to_string_lossy().to_string(),
            format!("--frame={}", frame),
            format!("--props={}", timeline_abs.to_string_lossy()),
        ];
        if let Some(b) = browser {
            args.push("--browser-executable".into());
            args.push(b);
        }
        run_step(npx, &args, &engine_dir)?;
        println!("[OK] Rendered still in {:.2}s -> {}", t0.elapsed().as_secs_f64(), out_abs.display());
        return Ok(());
    }

    if matches!(mode, RenderMode::Draft) {
        let out_path = out_arg.unwrap_or_else(|| root.join("out/draft_recap.mp4"));
        let out_abs = if out_path.is_absolute() {
            out_path
        } else {
            root.join(out_path)
        };
        if let Some(p) = out_abs.parent() {
            fs::create_dir_all(p)?;
        }

        // Keep 1920x1080 virtual coordinate layout and scale cleanly to 1280x720 via --scale!
        let mut raw_val: serde_json::Value = serde_json::from_str(&fs::read_to_string(&timeline_abs)?)?;
        if let Some(obj) = raw_val.as_object_mut() {
            obj.insert("fps".into(), serde_json::json!(30));
            obj.insert("width".into(), serde_json::json!(1920));
            obj.insert("height".into(), serde_json::json!(1080));
        }
        let tmp_props = std::env::temp_dir().join(format!("recap_draft_{}.json", std::process::id()));
        fs::write(&tmp_props, serde_json::to_string(&raw_val)?)?;

        let mut args = vec![
            "remotion".into(),
            "render".into(),
            "src/index.ts".into(),
            "RecapVideo".into(),
            out_abs.to_string_lossy().to_string(),
            format!("--props={}", tmp_props.to_string_lossy()),
            "--scale=0.6666666666666666".into(),
            "--crf=25".into(),
            "--x264-preset=ultrafast".into(),
            "--jpeg-quality=80".into(),
            format!("--concurrency={}", conc),
        ];
        if cfg!(windows) && has_nvidia_gpu() {
            args.push("--gl=angle".into());
            args.push("--hardware-acceleration=if-possible".into());
        }
        if let Some(b) = browser {
            args.push("--browser-executable".into());
            args.push(b);
        }

        let res = run_step(npx, &args, &engine_dir);
        let _ = fs::remove_file(&tmp_props);
        res?;
        println!(
            "[OK] Rendered optimized 720p draft in {:.2}s (concurrency={}) -> {}",
            t0.elapsed().as_secs_f64(),
            conc,
            out_abs.display()
        );
        return Ok(());
    }

    // Final mode: 1080p 60fps
    let out_path = out_arg.unwrap_or_else(|| root.join("out/final_recap.mp4"));
    let out_abs = if out_path.is_absolute() {
        out_path
    } else {
        root.join(out_path)
    };
    if let Some(p) = out_abs.parent() {
        fs::create_dir_all(p)?;
    }

    let mut raw_val: serde_json::Value = serde_json::from_str(&fs::read_to_string(&timeline_abs)?)?;
    if let Some(obj) = raw_val.as_object_mut() {
        obj.insert("fps".into(), serde_json::json!(60));
        obj.insert("width".into(), serde_json::json!(1920));
        obj.insert("height".into(), serde_json::json!(1080));
    }
    let tmp_props = std::env::temp_dir().join(format!("recap_final_{}.json", std::process::id()));
    fs::write(&tmp_props, serde_json::to_string(&raw_val)?)?;

    let use_nvenc = nvenc && has_ffmpeg() && has_nvidia_gpu();
    let render_target = if use_nvenc {
        out_abs.with_file_name(format!(
            "{}_raw_tmp.mp4",
            out_abs.file_stem().unwrap_or_default().to_string_lossy()
        ))
    } else {
        out_abs.clone()
    };

    let mut args = vec![
        "remotion".into(),
        "render".into(),
        "src/index.ts".into(),
        "RecapVideo".into(),
        render_target.to_string_lossy().to_string(),
        format!("--props={}", tmp_props.to_string_lossy()),
        "--crf=17".into(),
        "--jpeg-quality=95".into(),
        format!("--concurrency={}", conc),
    ];
    if cfg!(windows) && has_nvidia_gpu() {
        args.push("--gl=angle".into());
        args.push("--hardware-acceleration=if-possible".into());
    }
    if let Some(b) = browser {
        args.push("--browser-executable".into());
        args.push(b);
    }

    let res = run_step(npx, &args, &engine_dir);
    let _ = fs::remove_file(&tmp_props);
    res?;

    if use_nvenc && render_target != out_abs {
        println!("[INFO] Running RTX 3060 NVENC high-quality hardware encode...");
        let st = Command::new("ffmpeg")
            .args(["-y", "-i"])
            .arg(&render_target)
            .args([
                "-c:v", "h264_nvenc", "-preset", "p6", "-cq", "18", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "256k",
            ])
            .arg(&out_abs)
            .status();
        if matches!(st, Ok(s) if s.success()) {
            let _ = fs::remove_file(&render_target);
        } else {
            println!("[WARN] NVENC pass failed; keeping standard H.264 output.");
            fs::rename(&render_target, &out_abs)?;
        }
    }

    println!(
        "[OK] Rendered 1080p60 final in {:.2}s (concurrency={}) -> {}",
        t0.elapsed().as_secs_f64(),
        conc,
        out_abs.display()
    );
    Ok(())
}
