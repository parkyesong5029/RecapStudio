use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

use anyhow::{bail, Context, Result};

use crate::validate::run_validate;
use crate::RenderMode;

fn configure_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

fn resolve_timeline_dims(raw_val: &serde_json::Value) -> (u32, u32) {
    let aspect = raw_val
        .get("aspectRatio")
        .and_then(|v| v.as_str())
        .unwrap_or("16:9");
    let (_, fb_w, fb_h) = crate::templates::aspect_dimensions(aspect);
    let w = raw_val
        .get("width")
        .and_then(|v| v.as_u64())
        .filter(|&v| v >= 320)
        .unwrap_or(fb_w as u64) as u32;
    let h = raw_val
        .get("height")
        .and_then(|v| v.as_u64())
        .filter(|&v| v >= 320)
        .unwrap_or(fb_h as u64) as u32;
    (w, h)
}

fn resolve_node_exe() -> Option<String> {
    let exe_name = if cfg!(windows) { "node.exe" } else { "node" };
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let cand = dir.join(exe_name);
            if cand.is_file() {
                return Some(cand.to_string_lossy().to_string());
            }
        }
    }
    if cfg!(windows) {
        for key in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Ok(base) = std::env::var(key) {
                let p1 = PathBuf::from(&base).join("nodejs/node.exe");
                if p1.is_file() {
                    return Some(p1.to_string_lossy().to_string());
                }
                let p2 = PathBuf::from(&base).join("Programs/nodejs/node.exe");
                if p2.is_file() {
                    return Some(p2.to_string_lossy().to_string());
                }
            }
        }
    }
    None
}

fn resolve_remotion_cmd(engine_dir: &Path) -> Result<(String, Vec<String>)> {
    if !engine_dir.join("node_modules").is_dir() {
        bail!(
            "Remotion 패키지(video-engine/node_modules)가 설치되지 않았습니다. 설치 폴더에서 .\\scripts\\setup_windows.ps1 을 먼저 실행해주세요."
        );
    }
    let cli_js = engine_dir.join("node_modules/@remotion/cli/remotion-cli.js");
    if cli_js.is_file() {
        let node = resolve_node_exe().context(
            "Node.js(node.exe) 를 찾을 수 없습니다. https://nodejs.org 에서 Node.js 20 이상을 설치해주세요.",
        )?;
        return Ok((node, vec![cli_js.to_string_lossy().to_string()]));
    }
    let npx = if cfg!(windows) { "npx.cmd" } else { "npx" };
    Ok((npx.to_string(), vec!["remotion".to_string()]))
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
    let mut cmd = Command::new(exe);
    configure_no_window(&mut cmd);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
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
        cores.clamp(2, 6)
    } else {
        cores.clamp(1, 3)
    }
}

fn run_step(bin: &str, prefix: &[String], args: &[String], cwd: &Path) -> Result<()> {
    let mut all_args = Vec::with_capacity(prefix.len() + args.len());
    all_args.extend_from_slice(prefix);
    all_args.extend_from_slice(args);
    println!(
        "[RUN] ({}) {} {}",
        cwd.file_name().unwrap_or_default().to_string_lossy(),
        bin,
        all_args.join(" ")
    );
    let mut cmd = Command::new(bin);
    cmd.args(&all_args).current_dir(cwd);
    configure_no_window(&mut cmd);
    let st = cmd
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
    let timeline_path = timeline_arg.unwrap_or_else(|| engine_dir.join("src/data/timeline.json"));
    let timeline_abs = fs::canonicalize(&timeline_path).unwrap_or(timeline_path);
    let (remotion_bin, remotion_prefix) = resolve_remotion_cmd(&engine_dir)?;

    if matches!(mode, RenderMode::Studio) {
        run_step(
            &remotion_bin,
            &remotion_prefix,
            &["studio".into(), "src/index.ts".into()],
            &engine_dir,
        )?;
        return Ok(());
    }

    // Instant <2ms native Rust validation
    let summary = run_validate(root, &timeline_abs)?;
    if typecheck {
        let npx = if cfg!(windows) { "npx.cmd" } else { "npx" };
        run_step(npx, &[], &["tsc".into(), "--noEmit".into()], &engine_dir)?;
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
            "still".into(),
            "src/index.ts".into(),
            "RecapVideo".into(),
            out_abs.to_string_lossy().to_string(),
            "--frame".into(),
            frame.to_string(),
            "--props".into(),
            timeline_abs.to_string_lossy().to_string(),
        ];
        if let Some(b) = browser {
            args.push("--browser-executable".into());
            args.push(b);
        }
        run_step(&remotion_bin, &remotion_prefix, &args, &engine_dir)?;
        println!(
            "[OK] Rendered still in {:.2}s -> {}",
            t0.elapsed().as_secs_f64(),
            out_abs.display()
        );
        return Ok(());
    }

    let work_dir = root.join("work");
    fs::create_dir_all(&work_dir)?;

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

        let mut raw_val: serde_json::Value = serde_json::from_str(&fs::read_to_string(&timeline_abs)?)?;
        let (tl_w, tl_h) = resolve_timeline_dims(&raw_val);
        let draft_w = ((tl_w as f64) * 2.0 / 3.0).round() as u32;
        let draft_h = ((tl_h as f64) * 2.0 / 3.0).round() as u32;
        if let Some(obj) = raw_val.as_object_mut() {
            obj.insert("fps".into(), serde_json::json!(30));
            obj.insert("width".into(), serde_json::json!(tl_w));
            obj.insert("height".into(), serde_json::json!(tl_h));
        }
        let tmp_props = work_dir.join(format!(".draft_props_{}.json", std::process::id()));
        fs::write(&tmp_props, serde_json::to_string(&raw_val)?)?;

        let base_args = {
            let mut a = vec![
                "render".into(),
                "src/index.ts".into(),
                "RecapVideo".into(),
                out_abs.to_string_lossy().to_string(),
                "--props".into(),
                tmp_props.to_string_lossy().to_string(),
                "--scale".into(),
                "0.6666666666666666".into(),
                "--crf".into(),
                "25".into(),
                "--x264-preset".into(),
                "ultrafast".into(),
                "--jpeg-quality".into(),
                "80".into(),
                "--concurrency".into(),
                conc.to_string(),
            ];
            if let Some(ref b) = browser {
                a.push("--browser-executable".into());
                a.push(b.clone());
            }
            a
        };

        let res = if cfg!(windows) && has_nvidia_gpu() {
            let mut gpu_args = base_args.clone();
            gpu_args.push("--gl".into());
            gpu_args.push("angle".into());
            gpu_args.push("--hardware-acceleration".into());
            gpu_args.push("if-possible".into());
            match run_step(&remotion_bin, &remotion_prefix, &gpu_args, &engine_dir) {
                Ok(()) => Ok(()),
                Err(e) => {
                    println!("[WARN] GPU(ANGLE) 드래프트 렌더 오류 ({}) — 표준 CPU/기본 모드로 자동 재시도합니다...", e);
                    run_step(&remotion_bin, &remotion_prefix, &base_args, &engine_dir)
                }
            }
        } else {
            run_step(&remotion_bin, &remotion_prefix, &base_args, &engine_dir)
        };

        let _ = fs::remove_file(&tmp_props);
        res?;
        println!(
            "[OK] Rendered optimized {}x{} draft in {:.2}s (concurrency={}) -> {}",
            draft_w,
            draft_h,
            t0.elapsed().as_secs_f64(),
            conc,
            out_abs.display()
        );
        return Ok(());
    }

    // Final mode: full resolution @ 60fps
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
    let (final_w, final_h) = resolve_timeline_dims(&raw_val);
    if let Some(obj) = raw_val.as_object_mut() {
        obj.insert("fps".into(), serde_json::json!(60));
        obj.insert("width".into(), serde_json::json!(final_w));
        obj.insert("height".into(), serde_json::json!(final_h));
    }
    let tmp_props = work_dir.join(format!(".final_props_{}.json", std::process::id()));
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

    let base_args = {
        let mut a = vec![
            "render".into(),
            "src/index.ts".into(),
            "RecapVideo".into(),
            render_target.to_string_lossy().to_string(),
            "--props".into(),
            tmp_props.to_string_lossy().to_string(),
            "--crf".into(),
            "17".into(),
            "--jpeg-quality".into(),
            "95".into(),
            "--concurrency".into(),
            conc.to_string(),
        ];
        if let Some(ref b) = browser {
            a.push("--browser-executable".into());
            a.push(b.clone());
        }
        a
    };

    let res = if cfg!(windows) && has_nvidia_gpu() {
        let mut gpu_args = base_args.clone();
        gpu_args.push("--gl".into());
        gpu_args.push("angle".into());
        gpu_args.push("--hardware-acceleration".into());
        gpu_args.push("if-possible".into());
        match run_step(&remotion_bin, &remotion_prefix, &gpu_args, &engine_dir) {
            Ok(()) => Ok(()),
            Err(e) => {
                println!("[WARN] GPU(ANGLE) 렌더 오류 ({}) — 기본 모드로 자동 재시도합니다...", e);
                run_step(&remotion_bin, &remotion_prefix, &base_args, &engine_dir)
            }
        }
    } else {
        run_step(&remotion_bin, &remotion_prefix, &base_args, &engine_dir)
    };
    let _ = fs::remove_file(&tmp_props);
    res?;

    if use_nvenc && render_target != out_abs {
        println!("[INFO] Running RTX 3060 NVENC high-quality hardware encode...");
        let mut ff = Command::new("ffmpeg");
        ff.args(["-y", "-i"])
            .arg(&render_target)
            .args([
                "-c:v", "h264_nvenc", "-preset", "p6", "-cq", "18", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "256k",
            ])
            .arg(&out_abs);
        configure_no_window(&mut ff);
        let st = ff.status();
        if matches!(st, Ok(s) if s.success()) {
            let _ = fs::remove_file(&render_target);
        } else {
            println!("[WARN] NVENC pass failed; keeping standard H.264 output.");
            fs::rename(&render_target, &out_abs)?;
        }
    }

    println!(
        "[OK] Rendered {}x{}@60fps final in {:.2}s (concurrency={}) -> {}",
        final_w,
        final_h,
        t0.elapsed().as_secs_f64(),
        conc,
        out_abs.display()
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::resolve_timeline_dims;

    #[test]
    fn test_resolve_timeline_dims_explicit_and_fallback() {
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({"width": 1920, "height": 1080, "aspectRatio": "16:9"})),
            (1920, 1080)
        );
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({"width": 1080, "height": 1920, "aspectRatio": "9:16"})),
            (1080, 1920)
        );
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({"width": 1080, "height": 1350, "aspectRatio": "4:5"})),
            (1080, 1350)
        );
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({"width": 1080, "height": 1080, "aspectRatio": "1:1"})),
            (1080, 1080)
        );
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({"aspectRatio": "9:16"})),
            (1080, 1920)
        );
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({"aspectRatio": "4:5"})),
            (1080, 1350)
        );
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({"aspectRatio": "1:1"})),
            (1080, 1080)
        );
        assert_eq!(
            resolve_timeline_dims(&serde_json::json!({})),
            (1920, 1080)
        );
    }
}
