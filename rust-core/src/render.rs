use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Instant, UNIX_EPOCH};

use anyhow::{bail, Context, Result};
use walkdir::WalkDir;

use crate::validate::run_validate;
use crate::RenderMode;

pub(crate) fn configure_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

pub(crate) fn resolve_timeline_dims(raw_val: &serde_json::Value) -> (u32, u32) {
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

pub(crate) fn resolve_node_exe() -> Option<String> {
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

pub(crate) fn resolve_remotion_cmd(engine_dir: &Path) -> Result<(String, Vec<String>)> {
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

pub(crate) fn detect_browser(explicit: Option<String>) -> Option<String> {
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

pub(crate) fn has_nvidia_gpu() -> bool {
    let exe = if cfg!(windows) { "nvidia-smi.exe" } else { "nvidia-smi" };
    let mut cmd = Command::new(exe);
    configure_no_window(&mut cmd);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

pub(crate) fn has_ffmpeg() -> bool {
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

pub(crate) fn optimal_concurrency(override_val: Option<usize>) -> usize {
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

fn fnv1a_update(hash: &mut u64, bytes: &[u8]) {
    const FNV_PRIME: u64 = 0x100000001b3;
    for &b in bytes {
        *hash ^= b as u64;
        *hash = hash.wrapping_mul(FNV_PRIME);
    }
}

pub fn compute_engine_source_hash(engine_dir: &Path) -> Result<String> {
    const FNV_OFFSET: u64 = 0xcbf29ce484222325;
    let src_dir = engine_dir.join("src");
    let mut files: Vec<PathBuf> = Vec::new();
    if src_dir.is_dir() {
        for entry in WalkDir::new(&src_dir).into_iter().filter_map(|e| e.ok()) {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            // Changes to timeline.json are passed via --props and must NEVER bust bundle cache
            let rel = p.strip_prefix(engine_dir).unwrap_or(p);
            let rel_s = rel.to_string_lossy().replace('\\', "/");
            if rel_s == "src/data/timeline.json" {
                continue;
            }
            files.push(p.to_path_buf());
        }
    }
    for static_file in ["package.json", "package-lock.json", "tsconfig.json", "remotion.config.ts"] {
        let p = engine_dir.join(static_file);
        if p.is_file() {
            files.push(p);
        }
    }
    files.sort();

    let mut hash = FNV_OFFSET;
    for p in files {
        let rel = p.strip_prefix(engine_dir).unwrap_or(&p);
        let rel_norm = rel.to_string_lossy().replace('\\', "/");
        fnv1a_update(&mut hash, rel_norm.as_bytes());
        fnv1a_update(&mut hash, b"|");
        if let Ok(bytes) = fs::read(&p) {
            fnv1a_update(&mut hash, &(bytes.len() as u64).to_le_bytes());
            fnv1a_update(&mut hash, &bytes);
        }
        fnv1a_update(&mut hash, b"\n");
    }
    Ok(format!("{:016x}", hash))
}

fn file_mtime_nanos(p: &Path) -> u128 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .and_then(|t| t.duration_since(UNIX_EPOCH).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e)))
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

pub fn sync_bundle_public_dir(src_public: &Path, dst_public: &Path) -> Result<(usize, usize)> {
    fs::create_dir_all(dst_public)?;
    let mut expected = std::collections::HashSet::new();
    let mut copied = 0usize;
    let mut removed = 0usize;

    if src_public.is_dir() {
        for entry in WalkDir::new(src_public).into_iter().filter_map(|e| e.ok()) {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let Ok(rel) = p.strip_prefix(src_public) else {
                continue;
            };
            expected.insert(rel.to_path_buf());
            let dst = dst_public.join(rel);
            let mut need_copy = !dst.is_file();
            if !need_copy {
                let s_len = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
                let d_len = fs::metadata(&dst).map(|m| m.len()).unwrap_or(0);
                if s_len != d_len || file_mtime_nanos(p) > file_mtime_nanos(&dst) {
                    need_copy = true;
                }
            }
            if need_copy {
                if let Some(parent) = dst.parent() {
                    fs::create_dir_all(parent)?;
                }
                fs::copy(p, &dst)?;
                copied += 1;
            }
        }
    }

    for entry in WalkDir::new(dst_public).into_iter().filter_map(|e| e.ok()) {
        let p = entry.path();
        if p.is_file() {
            if let Ok(rel) = p.strip_prefix(dst_public) {
                if !expected.contains(rel) {
                    let _ = fs::remove_file(p);
                    removed += 1;
                }
            }
        }
    }

    Ok((copied, removed))
}

pub fn invalidate_remotion_bundle(root: &Path) {
    let hash_file = root.join("work/remotion-bundle/.source_hash");
    let _ = fs::remove_file(hash_file);
}

pub fn ensure_remotion_bundle(root: &Path, browser_arg: Option<String>) -> Result<(PathBuf, bool, u64)> {
    let t0 = Instant::now();
    let engine_dir = root.join("video-engine");
    let (remotion_bin, remotion_prefix) = resolve_remotion_cmd(&engine_dir)?;
    let bundle_dir = root.join("work/remotion-bundle");
    let hash_file = bundle_dir.join(".source_hash");
    let cur_hash = compute_engine_source_hash(&engine_dir)?;

    if bundle_dir.join("index.html").is_file() {
        if let Ok(cached_hash) = fs::read_to_string(&hash_file) {
            if cached_hash.trim() == cur_hash {
                sync_bundle_public_dir(&engine_dir.join("public"), &bundle_dir.join("public"))?;
                let ms = t0.elapsed().as_millis() as u64;
                return Ok((bundle_dir, true, ms));
            }
        }
    }

    let tmp_dir = root.join(format!("work/.bundle_tmp_{}", std::process::id()));
    if tmp_dir.exists() {
        let _ = fs::remove_dir_all(&tmp_dir);
    }
    fs::create_dir_all(root.join("work"))?;

    let mut args = vec![
        "bundle".to_string(),
        "src/index.ts".to_string(),
        "--out-dir".to_string(),
        tmp_dir.to_string_lossy().to_string(),
    ];
    if let Some(b) = detect_browser(browser_arg) {
        args.push("--browser-executable".to_string());
        args.push(b);
    }

    run_step_to_stderr(&remotion_bin, &remotion_prefix, &args, &engine_dir)?;

    if bundle_dir.exists() {
        let _ = fs::remove_dir_all(&bundle_dir);
    }
    fs::rename(&tmp_dir, &bundle_dir).or_else(|_| -> Result<()> {
        fs::create_dir_all(&bundle_dir)?;
        sync_bundle_public_dir(&tmp_dir, &bundle_dir)?;
        let _ = fs::remove_dir_all(&tmp_dir);
        Ok(())
    })?;

    if let Ok(mut f) = File::create(&hash_file) {
        let _ = f.write_all(cur_hash.as_bytes());
    }
    let ms = t0.elapsed().as_millis() as u64;
    Ok((bundle_dir, false, ms))
}

pub fn run_fast_typecheck(root: &Path) -> Result<u64> {
    let t0 = Instant::now();
    let engine_dir = root.join("video-engine");
    fs::create_dir_all(root.join("work"))?;
    let tsc_js = engine_dir.join("node_modules/typescript/bin/tsc");
    let tsbuild = root.join("work/.tsc.tsbuildinfo");

    let mut cmd = if tsc_js.is_file() {
        if let Some(node) = resolve_node_exe() {
            let mut c = Command::new(node);
            c.arg(&tsc_js);
            c
        } else {
            let npx = if cfg!(windows) { "npx.cmd" } else { "npx" };
            Command::new(npx)
        }
    } else {
        let npx = if cfg!(windows) { "npx.cmd" } else { "npx" };
        Command::new(npx)
    };

    if tsc_js.is_file() && resolve_node_exe().is_some() {
        cmd.args([
            "--noEmit",
            "--incremental",
            "--tsBuildInfoFile",
            &tsbuild.to_string_lossy(),
        ]);
    } else {
        cmd.args(["tsc", "--noEmit"]);
    }
    cmd.current_dir(&engine_dir);
    cmd.stdin(Stdio::null());
    configure_no_window(&mut cmd);

    let out = cmd.output().context("Failed spawning TypeScript compiler")?;
    let ms = t0.elapsed().as_millis() as u64;
    if !out.status.success() {
        let msg = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        bail!("TypeScript check failed ({}ms):\n{}", ms, msg.trim());
    }
    Ok(ms)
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

fn run_step_to_stderr(bin: &str, prefix: &[String], args: &[String], cwd: &Path) -> Result<()> {
    let mut all_args = Vec::with_capacity(prefix.len() + args.len());
    all_args.extend_from_slice(prefix);
    all_args.extend_from_slice(args);
    eprintln!(
        "[RUN] ({}) {} {}",
        cwd.file_name().unwrap_or_default().to_string_lossy(),
        bin,
        all_args.join(" ")
    );
    let mut cmd = Command::new(bin);
    cmd.args(&all_args).current_dir(cwd);
    configure_no_window(&mut cmd);
    let out = cmd
        .output()
        .with_context(|| format!("Failed spawning {}", bin))?;
    let stdout_txt = String::from_utf8_lossy(&out.stdout);
    let stderr_txt = String::from_utf8_lossy(&out.stderr);
    if !stdout_txt.trim().is_empty() {
        eprintln!("{}", stdout_txt.trim_end());
    }
    if !stderr_txt.trim().is_empty() {
        eprintln!("{}", stderr_txt.trim_end());
    }
    if !out.status.success() {
        bail!("Command failed with exit code {:?}", out.status.code());
    }
    Ok(())
}

fn run_remotion_with_bundle_fallback(
    root: &Path,
    engine_dir: &Path,
    remotion_bin: &str,
    remotion_prefix: &[String],
    subcmd: &str,
    entry_or_bundle: &str,
    rest_args: &[String],
    used_cache: bool,
) -> Result<()> {
    let mut args = Vec::with_capacity(2 + rest_args.len());
    args.push(subcmd.to_string());
    args.push(entry_or_bundle.to_string());
    args.extend_from_slice(rest_args);

    match run_step(remotion_bin, remotion_prefix, &args, engine_dir) {
        Ok(()) => Ok(()),
        Err(e) if used_cache => {
            println!(
                "[WARN] Cached Remotion bundle failed ({}) — invalidating cache and retrying from src/index.ts...",
                e
            );
            invalidate_remotion_bundle(root);
            let mut fb_args = Vec::with_capacity(2 + rest_args.len());
            fb_args.push(subcmd.to_string());
            fb_args.push("src/index.ts".to_string());
            fb_args.extend_from_slice(rest_args);
            run_step(remotion_bin, remotion_prefix, &fb_args, engine_dir)
        }
        Err(e) => Err(e),
    }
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

    let summary = run_validate(root, &timeline_abs)?;
    if typecheck {
        let ms = run_fast_typecheck(root)?;
        println!("[OK] TypeScript check passed in {}ms", ms);
    }

    let browser = detect_browser(browser_arg.clone());
    let conc = optimal_concurrency(concurrency_arg);
    let t0 = Instant::now();

    let (serve_entry, bundle_hit) = match ensure_remotion_bundle(root, browser_arg) {
        Ok((bdir, hit, ms)) => {
            println!(
                "[OK] Remotion bundle {} in {}ms",
                if hit { "cache HIT" } else { "rebuilt" },
                ms
            );
            (bdir.to_string_lossy().to_string(), true)
        }
        Err(e) => {
            println!("[WARN] Bundle pre-cache skipped ({}); bundling inline.", e);
            ("src/index.ts".to_string(), false)
        }
    };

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
        run_remotion_with_bundle_fallback(
            root,
            &engine_dir,
            &remotion_bin,
            &remotion_prefix,
            "still",
            &serve_entry,
            &args,
            bundle_hit,
        )?;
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
            match run_remotion_with_bundle_fallback(
                root,
                &engine_dir,
                &remotion_bin,
                &remotion_prefix,
                "render",
                &serve_entry,
                &gpu_args,
                bundle_hit,
            ) {
                Ok(()) => Ok(()),
                Err(e) => {
                    println!("[WARN] GPU(ANGLE) 드래프트 렌더 오류 ({}) — 표준 CPU/기본 모드로 자동 재시도합니다...", e);
                    run_remotion_with_bundle_fallback(
                        root,
                        &engine_dir,
                        &remotion_bin,
                        &remotion_prefix,
                        "render",
                        &serve_entry,
                        &base_args,
                        bundle_hit,
                    )
                }
            }
        } else {
            run_remotion_with_bundle_fallback(
                root,
                &engine_dir,
                &remotion_bin,
                &remotion_prefix,
                "render",
                &serve_entry,
                &base_args,
                bundle_hit,
            )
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
        match run_remotion_with_bundle_fallback(
            root,
            &engine_dir,
            &remotion_bin,
            &remotion_prefix,
            "render",
            &serve_entry,
            &gpu_args,
            bundle_hit,
        ) {
            Ok(()) => Ok(()),
            Err(e) => {
                println!("[WARN] GPU(ANGLE) 렌더 오류 ({}) — 기본 모드로 자동 재시도합니다...", e);
                run_remotion_with_bundle_fallback(
                    root,
                    &engine_dir,
                    &remotion_bin,
                    &remotion_prefix,
                    "render",
                    &serve_entry,
                    &base_args,
                    bundle_hit,
                )
            }
        }
    } else {
        run_remotion_with_bundle_fallback(
            root,
            &engine_dir,
            &remotion_bin,
            &remotion_prefix,
            "render",
            &serve_entry,
            &base_args,
            bundle_hit,
        )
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
    use super::{compute_engine_source_hash, resolve_timeline_dims, sync_bundle_public_dir};
    use std::fs;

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

    #[test]
    fn test_engine_source_hash_ignores_timeline_and_syncs_public_incrementally() {
        let tmp = std::env::temp_dir().join(format!("recap_bundle_hash_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let eng = tmp.join("video-engine");
        fs::create_dir_all(eng.join("src/data")).unwrap();
        fs::create_dir_all(eng.join("public/media")).unwrap();
        fs::write(eng.join("src/Root.tsx"), "export const Root = () => null;").unwrap();
        fs::write(eng.join("src/data/timeline.json"), "{\"v\":1}").unwrap();

        let h1 = compute_engine_source_hash(&eng).unwrap();
        // Modifying timeline.json alone must keep the same hash
        fs::write(eng.join("src/data/timeline.json"), "{\"v\":2}").unwrap();
        let h2 = compute_engine_source_hash(&eng).unwrap();
        assert_eq!(h1, h2);

        // Modifying source code must change the hash
        fs::write(eng.join("src/Root.tsx"), "export const Root = () => 1;").unwrap();
        let h3 = compute_engine_source_hash(&eng).unwrap();
        assert_ne!(h1, h3);

        // Public incremental sync copies new and prunes removed
        let dst = tmp.join("bundle/public");
        fs::write(eng.join("public/media/a.jpg"), b"12345").unwrap();
        let (copied, removed) = sync_bundle_public_dir(&eng.join("public"), &dst).unwrap();
        assert_eq!((copied, removed), (1, 0));
        let (copied2, removed2) = sync_bundle_public_dir(&eng.join("public"), &dst).unwrap();
        assert_eq!((copied2, removed2), (0, 0));
        fs::remove_file(eng.join("public/media/a.jpg")).unwrap();
        let (copied3, removed3) = sync_bundle_public_dir(&eng.join("public"), &dst).unwrap();
        assert_eq!((copied3, removed3), (0, 1));

        let _ = fs::remove_dir_all(&tmp);
    }
}
