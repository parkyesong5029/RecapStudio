use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Instant, SystemTime};

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Local, NaiveDate, NaiveDateTime};
use fast_image_resize as fr;
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::{ColorType, DynamicImage, GenericImageView, ImageEncoder};
use rayon::prelude::*;
use serde::Serialize;
use walkdir::WalkDir;

use crate::contact_sheet::{build_contact_sheets, SheetTile};

const IMAGE_EXTS: &[&str] = &["jpg", "jpeg", "png", "webp", "bmp", "tiff", "heic", "heif"];
const VIDEO_EXTS: &[&str] = &["mp4", "mov", "mkv", "webm", "m4v", "avi"];

#[derive(Debug, Clone)]
struct ScannedAsset {
    kind: &'static str, // "image" | "video"
    src_path: PathBuf,
    capture_dt: NaiveDateTime,
    capture_verified: bool,
    width: u32,
    height: u32,
    duration_sec: Option<f64>,
    fps: Option<f64>,
    has_audio: Option<bool>,
    orientation: u32,
    needs_heic_convert: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DaySummary {
    day_index: usize,
    date: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ManifestItem {
    id: String,
    kind: String,
    original_file: String,
    public_src: String,
    capture_time: String,
    capture_verified: bool,
    date: String,
    day_index: usize,
    width: u32,
    height: u32,
    aspect_ratio: f64,
    is_portrait: bool,
    focus_x: f64,
    focus_y: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    brightness: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    saturation: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    warmth: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    duration_sec: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    fps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    has_audio: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    keyframes_sec: Option<Vec<f64>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MediaManifest {
    engine: String,
    elapsed_ms: f64,
    total_items: usize,
    photo_count: usize,
    video_count: usize,
    days: Vec<DaySummary>,
    contact_sheets: Vec<String>,
    items: Vec<ManifestItem>,
}

fn round3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

fn configure_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

fn find_ffmpeg_tool(name: &str, root: &Path) -> Option<(String, Vec<String>)> {
    let exe_name = if cfg!(windows) {
        format!("{}.exe", name)
    } else {
        name.to_string()
    };
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let cand = dir.join(&exe_name);
            if cand.is_file() {
                return Some((cand.to_string_lossy().to_string(), Vec::new()));
            }
        }
    }
    let cli_js = root.join("video-engine/node_modules/@remotion/cli/remotion-cli.js");
    if cli_js.is_file() {
        let node_name = if cfg!(windows) { "node.exe" } else { "node" };
        if let Ok(path_var) = std::env::var("PATH") {
            for dir in std::env::split_paths(&path_var) {
                let cand = dir.join(node_name);
                if cand.is_file() {
                    return Some((
                        cand.to_string_lossy().to_string(),
                        vec![cli_js.to_string_lossy().to_string(), name.to_string()],
                    ));
                }
            }
        }
    }
    None
}

fn system_time_to_naive(st: SystemTime) -> NaiveDateTime {
    let dt: DateTime<Local> = st.into();
    dt.naive_local()
}

fn read_exif_meta(path: &Path) -> (Option<NaiveDateTime>, u32) {
    let Ok(file) = File::open(path) else {
        return (None, 1);
    };
    let mut reader = std::io::BufReader::new(&file);
    let Ok(exif_data) = exif::Reader::new().read_from_container(&mut reader) else {
        return (None, 1);
    };

    let mut dt = None;
    for tag in [
        exif::Tag::DateTimeOriginal,
        exif::Tag::DateTimeDigitized,
        exif::Tag::DateTime,
    ] {
        if let Some(field) = exif_data.get_field(tag, exif::In::PRIMARY) {
            if let exif::Value::Ascii(ref vec) = field.value {
                if let Some(first) = vec.first() {
                    let s = String::from_utf8_lossy(first)
                        .trim()
                        .replace('-', ":")
                        .split('+')
                        .next()
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    if let Ok(parsed) = NaiveDateTime::parse_from_str(&s, "%Y:%m:%d %H:%M:%S") {
                        dt = Some(parsed);
                        break;
                    }
                }
            }
        }
    }

    let orientation = exif_data
        .get_field(exif::Tag::Orientation, exif::In::PRIMARY)
        .and_then(|f| f.value.get_uint(0))
        .unwrap_or(1);

    (dt, orientation)
}

fn apply_orientation(img: DynamicImage, orientation: u32) -> DynamicImage {
    match orientation {
        2 => img.fliph(),
        3 => img.rotate180(),
        4 => img.flipv(),
        5 => img.rotate90().fliph(),
        6 => img.rotate90(),
        7 => img.rotate270().fliph(),
        8 => img.rotate270(),
        _ => img,
    }
}

fn compute_saliency_focus(img: &DynamicImage) -> (f64, f64) {
    let (w, h) = img.dimensions();
    if w < 16 || h < 16 {
        return (0.5, 0.42);
    }
    let rgb = img.to_rgb8();
    let step_x = (w / 48).max(1);
    let step_y = (h / 48).max(1);

    let mut sum_w = 0.0f64;
    let mut sum_x = 0.0f64;
    let mut sum_y = 0.0f64;

    let mut y = step_y;
    while y < h - step_y {
        let mut x = step_x;
        while x < w - step_x {
            let p = rgb.get_pixel(x, y).0;
            let pr = rgb.get_pixel(x + step_x, y).0;
            let pd = rgb.get_pixel(x, y + step_y).0;

            let edge = ((p[0] as i32 - pr[0] as i32).abs()
                + (p[1] as i32 - pr[1] as i32).abs()
                + (p[2] as i32 - pr[2] as i32).abs()
                + (p[0] as i32 - pd[0] as i32).abs()
                + (p[1] as i32 - pd[1] as i32).abs()
                + (p[2] as i32 - pd[2] as i32).abs()) as f64
                / 6.0;

            // Gentle skin-tone YCbCr heuristic boost (for portrait framing)
            let r = p[0] as f64;
            let g = p[1] as f64;
            let b = p[2] as f64;
            let cb = 128.0 - 0.168736 * r - 0.331264 * g + 0.5 * b;
            let cr = 128.0 + 0.5 * r - 0.418688 * g - 0.081312 * b;
            let is_skin = (77.0..=127.0).contains(&cb) && (133.0..=175.0).contains(&cr);

            let nx = x as f64 / w as f64;
            let ny = y as f64 / h as f64;
            let center_bias = 1.0 - 0.35 * ((nx - 0.5).powi(2) + (ny - 0.45).powi(2)).sqrt();
            let wt = (edge * 0.6 + if is_skin { 38.0 } else { 0.0 }) * center_bias.max(0.2);

            if wt > 4.0 {
                sum_w += wt;
                sum_x += nx * wt;
                sum_y += ny * wt;
            }
            x += step_x;
        }
        y += step_y;
    }

    if sum_w <= 1.0 {
        return (0.5, 0.42);
    }
    let fx = round3((sum_x / sum_w).clamp(0.2, 0.8));
    let fy = round3((sum_y / sum_w).clamp(0.18, 0.8));
    (fx, fy)
}

fn compute_visual_mood(img: &DynamicImage) -> (f64, f64, f64) {
    let (w, h) = img.dimensions();
    if w < 8 || h < 8 {
        return (0.55, 0.35, 0.04);
    }
    let rgb = img.to_rgb8();
    let step_x = (w / 32).max(1);
    let step_y = (h / 32).max(1);
    let mut sum_bright = 0.0f64;
    let mut sum_sat = 0.0f64;
    let mut sum_warm = 0.0f64;
    let mut count = 0u64;

    let mut y = 0;
    while y < h {
        let mut x = 0;
        while x < w {
            let p = rgb.get_pixel(x, y).0;
            let r = p[0] as f64 / 255.0;
            let g = p[1] as f64 / 255.0;
            let b = p[2] as f64 / 255.0;
            let max_c = r.max(g).max(b);
            let min_c = r.min(g).min(b);
            let lum = 0.299 * r + 0.587 * g + 0.114 * b;
            let sat = if max_c > 0.001 {
                (max_c - min_c) / max_c
            } else {
                0.0
            };
            sum_bright += lum;
            sum_sat += sat;
            sum_warm += r - b;
            count += 1;
            x += step_x;
        }
        y += step_y;
    }

    if count == 0 {
        return (0.55, 0.35, 0.04);
    }
    let n = count as f64;
    (
        round3(sum_bright / n),
        round3(sum_sat / n),
        round3(sum_warm / n),
    )
}

fn probe_video_meta(video_path: &Path, root: &Path) -> (u32, u32, f64, f64, bool, Option<NaiveDateTime>) {
    let Some((cmd_bin, prefix)) = find_ffmpeg_tool("ffprobe", root) else {
        return (1920, 1080, 5.0, 30.0, true, None);
    };
    let mut cmd = Command::new(&cmd_bin);
    for a in &prefix {
        cmd.arg(a);
    }
    cmd.args([
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
    ])
    .arg(video_path);
    if !prefix.is_empty() {
        cmd.current_dir(root.join("video-engine"));
    }
    configure_no_window(&mut cmd);

    let Ok(out) = cmd.output() else {
        return (1920, 1080, 5.0, 30.0, true, None);
    };
    if !out.status.success() {
        return (1920, 1080, 5.0, 30.0, true, None);
    }

    let Ok(v) = serde_json::from_slice::<serde_json::Value>(&out.stdout) else {
        return (1920, 1080, 5.0, 30.0, true, None);
    };
    let streams = v.get("streams").and_then(|s| s.as_array());
    let v_stream = streams.and_then(|arr| {
        arr.iter()
            .find(|s| s.get("codec_type").and_then(|c| c.as_str()) == Some("video"))
    });
    let has_audio = streams
        .map(|arr| {
            arr.iter()
                .any(|s| s.get("codec_type").and_then(|c| c.as_str()) == Some("audio"))
        })
        .unwrap_or(true);

    let mut w = v_stream
        .and_then(|s| s.get("width").and_then(|x| x.as_u64()))
        .unwrap_or(1920) as u32;
    let mut h = v_stream
        .and_then(|s| s.get("height").and_then(|x| x.as_u64()))
        .unwrap_or(1080) as u32;

    let rot = v_stream
        .and_then(|s| s.get("tags").and_then(|t| t.get("rotate")).and_then(|r| r.as_str()))
        .and_then(|r| r.parse::<i32>().ok())
        .map(|r| r.abs())
        .unwrap_or(0);
    if rot == 90 || rot == 270 {
        std::mem::swap(&mut w, &mut h);
    }

    let dur = v
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .or_else(|| {
            v_stream
                .and_then(|s| s.get("duration"))
                .and_then(|d| d.as_str())
                .and_then(|s| s.parse::<f64>().ok())
        })
        .unwrap_or(5.0);

    let fps_str = v_stream
        .and_then(|s| s.get("r_frame_rate"))
        .and_then(|r| r.as_str())
        .unwrap_or("30/1");
    let fps = if let Some((n, d)) = fps_str.split_once('/') {
        let nf = n.parse::<f64>().unwrap_or(30.0);
        let df = d.parse::<f64>().unwrap_or(1.0).max(1.0);
        (nf / df * 100.0).round() / 100.0
    } else {
        30.0
    };

    let cdt = v
        .get("format")
        .and_then(|f| f.get("tags"))
        .and_then(|t| t.get("creation_time"))
        .and_then(|c| c.as_str())
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.naive_local());

    (w, h, (dur * 100.0).round() / 100.0, fps, has_audio, cdt)
}

fn simd_resize_if_needed(img: DynamicImage, max_px: u32) -> Result<DynamicImage> {
    let (w, h) = img.dimensions();
    if w.max(h) <= max_px {
        return Ok(img);
    }
    let scale = max_px as f64 / w.max(h) as f64;
    let nw = ((w as f64 * scale).round() as u32).max(1);
    let nh = ((h as f64 * scale).round() as u32).max(1);

    let has_alpha = matches!(
        img.color(),
        ColorType::Rgba8 | ColorType::La8 | ColorType::Rgba16 | ColorType::La16
    );
    let mut resizer = fr::Resizer::new();
    let opts = fr::ResizeOptions::new()
        .resize_alg(fr::ResizeAlg::Convolution(fr::FilterType::Lanczos3));

    if has_alpha {
        let rgba = img.to_rgba8();
        let src = fr::images::Image::from_vec_u8(w, h, rgba.into_raw(), fr::PixelType::U8x4)?;
        let mut dst = fr::images::Image::new(nw, nh, fr::PixelType::U8x4);
        resizer.resize(&src, &mut dst, &opts)?;
        let out = image::RgbaImage::from_raw(nw, nh, dst.into_vec())
            .context("Failed building resized RGBA image")?;
        Ok(DynamicImage::ImageRgba8(out))
    } else {
        let rgb = img.to_rgb8();
        let src = fr::images::Image::from_vec_u8(w, h, rgb.into_raw(), fr::PixelType::U8x3)?;
        let mut dst = fr::images::Image::new(nw, nh, fr::PixelType::U8x3);
        resizer.resize(&src, &mut dst, &opts)?;
        let out = image::RgbImage::from_raw(nw, nh, dst.into_vec())
            .context("Failed building resized RGB image")?;
        Ok(DynamicImage::ImageRgb8(out))
    }
}

fn convert_heic_to_temp_jpg(src: &Path, dest: &Path, root: &Path) -> Result<()> {
    if let Some((bin, prefix)) = find_ffmpeg_tool("ffmpeg", root) {
        let mut cmd = Command::new(&bin);
        for a in &prefix {
            cmd.arg(a);
        }
        cmd.args(["-y", "-i"]).arg(src).args(["-q:v", "2"]).arg(dest);
        if !prefix.is_empty() {
            cmd.current_dir(root.join("video-engine"));
        }
        cmd.stdout(Stdio::null()).stderr(Stdio::null());
        configure_no_window(&mut cmd);
        if let Ok(st) = cmd.status() {
            if st.success() && dest.is_file() {
                return Ok(());
            }
        }
    }
    // Python pillow-heif fallback
    let py = if cfg!(windows) { "python" } else { "python3" };
    let code = "import sys; from PIL import Image, ImageOps; from pillow_heif import register_heif_opener; register_heif_opener(); im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB'); im.save(sys.argv[2], quality=92)";
    let mut py_cmd = Command::new(py);
    py_cmd
        .args(["-c", code])
        .arg(src)
        .arg(dest)
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    configure_no_window(&mut py_cmd);
    let st = py_cmd.status();
    if let Ok(s) = st {
        if s.success() && dest.is_file() {
            return Ok(());
        }
    }
    bail!(
        "Cannot decode HEIC file {}. Install ffmpeg or pillow-heif.",
        src.display()
    );
}

pub fn run_index_media(
    root: &Path,
    input_arg: Option<PathBuf>,
    out_arg: Option<PathBuf>,
    sheets_arg: Option<PathBuf>,
    public_arg: Option<PathBuf>,
    keyframes_arg: Option<PathBuf>,
    max_image_px: u32,
) -> Result<()> {
    let t0 = Instant::now();
    let input_dir = input_arg.unwrap_or_else(|| root.join("input/media"));
    let out_path = out_arg.unwrap_or_else(|| root.join("work/media_manifest.json"));
    let sheets_dir = sheets_arg.unwrap_or_else(|| root.join("work/sheets"));
    let public_dir = public_arg.unwrap_or_else(|| root.join("video-engine/public/media"));

    if !input_dir.is_dir() {
        bail!("Media directory does not exist: {}", input_dir.display());
    }

    let isolated = keyframes_arg.is_some();
    let mut raw_files: Vec<PathBuf> = WalkDir::new(&input_dir)
        .max_depth(if isolated { 1 } else { usize::MAX })
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| !isolated || (e.file_type().is_file() && !e.file_name().to_string_lossy().starts_with('.')))
        .map(|e| e.into_path())
        .filter(|p| {
            p.is_file()
                && p.extension()
                    .and_then(|e| e.to_str())
                    .map(|e| {
                        let lo = e.to_ascii_lowercase();
                        IMAGE_EXTS.contains(&lo.as_str()) || VIDEO_EXTS.contains(&lo.as_str())
                    })
                    .unwrap_or(false)
        })
        .collect();
    raw_files.sort();
    if raw_files.is_empty() {
        bail!("No photos or videos found in {}", input_dir.display());
    }

    fs::create_dir_all(&public_dir)?;
    for entry in fs::read_dir(&public_dir)? {
        let p = entry?.path();
        if p.is_file() && p.file_name().and_then(|n| n.to_str()) != Some(".gitkeep") {
            let _ = fs::remove_file(&p);
        }
    }

    let kf_dir = keyframes_arg.unwrap_or_else(|| root.join("work/keyframes"));
    if !isolated && kf_dir.exists() {
        let _ = fs::remove_dir_all(&kf_dir);
    }
    if isolated { fs::create_dir(&kf_dir)?; } else { fs::create_dir_all(&kf_dir)?; }

    // Pass 1: Parallel scan of capture timestamps & dimensions
    let mut scanned: Vec<ScannedAsset> = raw_files
        .par_iter()
        .map(|src| -> Result<ScannedAsset> {
            let ext = src
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            let mtime = fs::metadata(src)?.modified().unwrap_or_else(|_| SystemTime::now());
            let fallback_dt = system_time_to_naive(mtime);

            if IMAGE_EXTS.contains(&ext.as_str()) {
                let (exif_dt, orient) = read_exif_meta(src);
                let is_heic = ext == "heic" || ext == "heif";
                let (mut w, mut h) = if !is_heic {
                    image::image_dimensions(src).unwrap_or((1600, 900))
                } else {
                    (1600, 900)
                };
                if matches!(orient, 5..=8) {
                    std::mem::swap(&mut w, &mut h);
                }
                Ok(ScannedAsset {
                    kind: "image",
                    src_path: src.clone(),
                    capture_dt: exif_dt.unwrap_or(fallback_dt),
                    capture_verified: exif_dt.is_some(),
                    width: w,
                    height: h,
                    duration_sec: None,
                    fps: None,
                    has_audio: None,
                    orientation: orient,
                    needs_heic_convert: is_heic,
                })
            } else {
                let (w, h, dur, fps, has_audio, cdt) = probe_video_meta(src, root);
                Ok(ScannedAsset {
                    kind: "video",
                    src_path: src.clone(),
                    capture_dt: cdt.unwrap_or(fallback_dt),
                    capture_verified: cdt.is_some(),
                    width: w,
                    height: h,
                    duration_sec: Some(dur),
                    fps: Some(fps),
                    has_audio: Some(has_audio),
                    orientation: 1,
                    needs_heic_convert: false,
                })
            }
        })
        .collect::<Result<Vec<_>>>()?;

    scanned.sort_by(|a, b| {
        a.capture_dt
            .cmp(&b.capture_dt)
            .then_with(|| a.src_path.file_name().cmp(&b.src_path.file_name()))
    });

    // Build Day 1, Day 2... mapping and pre-assign IDs
    let mut unique_dates: Vec<NaiveDate> = Vec::new();
    for item in &scanned {
        let d = item.capture_dt.date();
        if !unique_dates.contains(&d) {
            unique_dates.push(d);
        }
    }

    let mut p_idx = 0usize;
    let mut v_idx = 0usize;
    let mut jobs: Vec<(usize, String, usize, &ScannedAsset)> = Vec::with_capacity(scanned.len());
    for (order_idx, item) in scanned.iter().enumerate() {
        let d_idx = unique_dates
            .iter()
            .position(|&d| d == item.capture_dt.date())
            .unwrap_or(0)
            + 1;
        let id = if item.kind == "image" {
            p_idx += 1;
            format!("P{:02}", p_idx)
        } else {
            v_idx += 1;
            format!("V{:02}", v_idx)
        };
        jobs.push((order_idx, id, d_idx, item));
    }

    // Pass 2: Parallel SIMD image normalization / video keyframe extraction
    let processed: Vec<(usize, ManifestItem, Vec<SheetTile>)> = jobs
        .par_iter()
        .map(|(order_idx, id, day_index, item)| -> Result<(usize, ManifestItem, Vec<SheetTile>)> {
            let time_str = item.capture_dt.format("%H:%M").to_string();
            let date_str = item.capture_dt.format("%Y-%m-%d").to_string();
            let orig_rel = item
                .src_path
                .strip_prefix(root)
                .unwrap_or(&item.src_path)
                .to_string_lossy()
                .replace('\\', "/");

            if item.kind == "image" {
                let mut img = if item.needs_heic_convert {
                    let tmp_jpg = kf_dir.join(format!("{}_heic_tmp.jpg", id));
                    convert_heic_to_temp_jpg(&item.src_path, &tmp_jpg, root)?;
                    let loaded = image::open(&tmp_jpg)?;
                    let _ = fs::remove_file(&tmp_jpg);
                    loaded
                } else {
                    image::open(&item.src_path)
                        .with_context(|| format!("Failed opening {}", item.src_path.display()))?
                };

                img = apply_orientation(img, item.orientation);
                img = simd_resize_if_needed(img, max_image_px)?;
                let (w, h) = img.dimensions();
                let (fx, fy) = compute_saliency_focus(&img);
                let (m_bright, m_sat, m_warm) = compute_visual_mood(&img);

                let ext_in = item
                    .src_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                let keep_png = ext_in == "png"
                    && matches!(
                        img.color(),
                        ColorType::Rgba8 | ColorType::La8 | ColorType::Rgba16 | ColorType::La16
                    );

                let out_name = if keep_png {
                    format!("{}.png", id)
                } else {
                    format!("{}.jpg", id)
                };
                let out_file = public_dir.join(&out_name);
                let file = File::create(&out_file)?;
                let mut bw = BufWriter::new(file);

                if keep_png {
                    let rgba = img.to_rgba8();
                    let enc = PngEncoder::new(&mut bw);
                    enc.write_image(rgba.as_raw(), w, h, ColorType::Rgba8.into())?;
                } else {
                    let rgb = img.to_rgb8();
                    let mut enc = JpegEncoder::new_with_quality(&mut bw, 92);
                    enc.encode(rgb.as_raw(), w, h, ColorType::Rgb8.into())?;
                }

                let aspect = round3(w as f64 / h.max(1) as f64);
                let is_portrait = h > w;
                let orient_tag = if is_portrait {
                    "9:16"
                } else if (aspect - 1.0).abs() < 0.08 {
                    "1:1"
                } else {
                    "16:9"
                };

                let entry = ManifestItem {
                    id: id.clone(),
                    kind: "image".to_string(),
                    original_file: orig_rel,
                    public_src: format!("media/{}", out_name),
                    capture_verified: item.capture_verified,
                    capture_time: item.capture_dt.format("%Y-%m-%dT%H:%M:%S").to_string(),
                    date: date_str,
                    day_index: *day_index,
                    width: w,
                    height: h,
                    aspect_ratio: aspect,
                    is_portrait,
                    focus_x: fx,
                    focus_y: fy,
                    brightness: Some(m_bright),
                    saturation: Some(m_sat),
                    warmth: Some(m_warm),
                    duration_sec: None,
                    fps: None,
                    has_audio: None,
                    keyframes_sec: None,
                };
                let tile = SheetTile {
                    label: format!("{} | Day{} {} | {}", id, day_index, time_str, orient_tag),
                    thumb_path: Some(out_file),
                };
                Ok((*order_idx, entry, vec![tile]))
            } else {
                let ext = item
                    .src_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("mp4")
                    .to_ascii_lowercase();
                let out_name = format!("{}.{}", id, ext);
                let out_file = public_dir.join(&out_name);
                fs::copy(&item.src_path, &out_file)?;

                let w = item.width;
                let h = item.height;
                let dur = item.duration_sec.unwrap_or(5.0);
                let aspect = round3(w as f64 / h.max(1) as f64);
                let is_portrait = h > w;
                let orient_tag = if is_portrait { "9:16" } else { "16:9" };

                let mut kfs: Vec<(f64, PathBuf)> = Vec::new();
                if let Some((bin, prefix)) = find_ffmpeg_tool("ffmpeg", root) {
                    for (k_i, pct) in [0.15f64, 0.40, 0.65, 0.85].iter().enumerate() {
                        let ts = ((dur * pct).clamp(0.05, (dur - 0.1).max(0.1)) * 100.0).round() / 100.0;
                        let kf_path = kf_dir.join(format!("{}_kf{}.jpg", id, k_i + 1));
                        let mut cmd = Command::new(&bin);
                        for a in &prefix {
                            cmd.arg(a);
                        }
                        cmd.args(["-y", "-ss", &format!("{:.2}", ts), "-i"])
                            .arg(&out_file)
                            .args(["-frames:v", "1", "-q:v", "3"])
                            .arg(&kf_path)
                            .stdout(Stdio::null())
                            .stderr(Stdio::null());
                        if !prefix.is_empty() {
                            cmd.current_dir(root.join("video-engine"));
                        }
                        configure_no_window(&mut cmd);
                        if let Ok(st) = cmd.status() {
                            if st.success() && kf_path.is_file() {
                                kfs.push((ts, kf_path));
                            }
                        }
                    }
                }

                let (fx, fy, v_bright, v_sat, v_warm) = kfs
                    .first()
                    .and_then(|(_, p)| image::open(p).ok())
                    .map(|im| {
                        let (sx, sy) = compute_saliency_focus(&im);
                        let (b, s, wm) = compute_visual_mood(&im);
                        (sx, sy, b, s, wm)
                    })
                    .unwrap_or((0.5, 0.42, 0.52, 0.36, 0.03));

                let mut tiles = Vec::new();
                if kfs.is_empty() {
                    tiles.push(SheetTile {
                        label: format!("{} | Day{} {} | {} ({:.0}s)", id, day_index, time_str, orient_tag, dur),
                        thumb_path: None,
                    });
                } else {
                    for (ts, kf_path) in &kfs {
                        tiles.push(SheetTile {
                            label: format!("{}@{:.1}s | Day{} {} | {}", id, ts, day_index, time_str, orient_tag),
                            thumb_path: Some(kf_path.clone()),
                        });
                    }
                }

                let entry = ManifestItem {
                    id: id.clone(),
                    kind: "video".to_string(),
                    original_file: orig_rel,
                    public_src: format!("media/{}", out_name),
                    capture_verified: item.capture_verified,
                    capture_time: item.capture_dt.format("%Y-%m-%dT%H:%M:%S").to_string(),
                    date: date_str,
                    day_index: *day_index,
                    width: w,
                    height: h,
                    aspect_ratio: aspect,
                    is_portrait,
                    focus_x: fx,
                    focus_y: fy,
                    brightness: Some(v_bright),
                    saturation: Some(v_sat),
                    warmth: Some(v_warm),
                    duration_sec: Some(dur),
                    fps: item.fps,
                    has_audio: item.has_audio,
                    keyframes_sec: Some(kfs.iter().map(|k| k.0).collect()),
                };
                Ok((*order_idx, entry, tiles))
            }
        })
        .collect::<Result<Vec<_>>>()?;

    let mut ordered = processed;
    ordered.sort_by_key(|x| x.0);

    let mut items = Vec::with_capacity(ordered.len());
    let mut all_tiles = Vec::new();
    for (_, item, mut tiles) in ordered {
        items.push(item);
        all_tiles.append(&mut tiles);
    }

    let contact_sheets = build_contact_sheets(&all_tiles, &sheets_dir, root)?;
    let days: Vec<DaySummary> = unique_dates
        .iter()
        .enumerate()
        .map(|(i, d)| DaySummary {
            day_index: i + 1,
            date: d.format("%Y-%m-%d").to_string(),
        })
        .collect();

    let elapsed_ms = (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;
    let manifest = MediaManifest {
        engine: "rust-rayon-simd".to_string(),
        elapsed_ms,
        total_items: items.len(),
        photo_count: p_idx,
        video_count: v_idx,
        days,
        contact_sheets: contact_sheets.clone(),
        items,
    };

    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&out_path, serde_json::to_string_pretty(&manifest)?)?;
    println!(
        "[OK] Indexed {} photos, {} videos across {} day(s) in {:.1}ms (sheets: {:?})",
        p_idx,
        v_idx,
        unique_dates.len(),
        elapsed_ms,
        contact_sheets
    );
    Ok(())
}
