use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

use anyhow::{bail, Context, Result};
use rustfft::{num_complex::Complex, FftPlanner};
use serde::{Deserialize, Serialize};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

const AUDIO_EXTS: &[&str] = &["mp3", "wav", "m4a", "flac", "ogg", "aac"];

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnergyPoint {
    pub time_sec: f64,
    pub energy: f64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SongSection {
    pub start_sec: f64,
    pub end_sec: f64,
    pub avg_energy: f64,
    pub label: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub start_sec: f64,
    pub end_sec: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BgmTrackSummary {
    pub file_name: String,
    pub public_src: String,
    pub duration_sec: f64,
    pub offset_sec: f64,
    pub bpm: f64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioMap {
    pub source_file: String,
    pub file_name: String,
    pub public_src: String,
    pub engine: String,
    pub elapsed_ms: f64,
    pub duration_sec: f64,
    pub bpm: f64,
    pub beats_sec: Vec<f64>,
    pub downbeats_sec: Vec<f64>,
    pub energy_curve: Vec<EnergyPoint>,
    pub sections: Vec<SongSection>,
    pub lyrics: Vec<LyricLine>,
    #[serde(default)]
    pub tracks: Vec<BgmTrackSummary>,
}

fn round_to(val: f64, decimals: i32) -> f64 {
    let f = 10f64.powi(decimals);
    (val * f).round() / f
}

fn find_bgm(bgm_dir: &Path) -> Result<PathBuf> {
    if !bgm_dir.is_dir() {
        bail!("BGM directory does not exist: {}", bgm_dir.display());
    }
    let mut candidates: Vec<PathBuf> = fs::read_dir(bgm_dir)?
        .filter_map(|e| e.ok().map(|v| v.path()))
        .filter(|p| {
            p.is_file()
                && p.extension()
                    .and_then(|e| e.to_str())
                    .map(|e| AUDIO_EXTS.contains(&e.to_ascii_lowercase().as_str()))
                    .unwrap_or(false)
        })
        .collect();
    candidates.sort();
    candidates
        .into_iter()
        .next()
        .with_context(|| format!("No audio files found in {}", bgm_dir.display()))
}

fn decode_audio_mono(path: &Path) -> Result<(Vec<f32>, u32)> {
    let file = File::open(path).with_context(|| format!("Failed to open {}", path.display()))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(&ext.to_ascii_lowercase());
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .with_context(|| format!("Unsupported or corrupt audio container: {}", path.display()))?;

    let mut format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != symphonia::core::codecs::CODEC_TYPE_NULL)
        .context("No decodable audio track found")?;
    let track_id = track.id;
    let sample_rate = track.codec_params.sample_rate.unwrap_or(44100);

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .context("Unsupported audio codec")?;

    let mut mono = Vec::<f32>::new();
    let mut sample_buf: Option<SampleBuffer<f32>> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(ref e))
                if e.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        match decoder.decode(&packet) {
            Ok(decoded) => {
                let spec = *decoded.spec();
                let ch = spec.channels.count().max(1);
                let frames = decoded.frames();
                let buf = sample_buf.get_or_insert_with(|| {
                    SampleBuffer::<f32>::new(decoded.capacity() as u64, spec)
                });
                if buf.capacity() < frames * ch {
                    *buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
                }
                buf.copy_interleaved_ref(decoded);
                let raw = buf.samples();
                for chunk in raw.chunks_exact(ch) {
                    let sum: f32 = chunk.iter().copied().sum();
                    mono.push(sum / ch as f32);
                }
            }
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        }
    }

    if mono.is_empty() {
        bail!("Decoded 0 audio samples from {}", path.display());
    }
    Ok((mono, sample_rate))
}

fn parse_lrc(lrc_path: &Path) -> Vec<LyricLine> {
    let Ok(content) = fs::read_to_string(lrc_path) else {
        return Vec::new();
    };
    let mut entries: Vec<(f64, String)> = Vec::new();
    for line in content.lines() {
        let mut rest = line.trim();
        let mut stamps = Vec::new();
        while rest.starts_with('[') {
            if let Some(end_idx) = rest.find(']') {
                let tag = &rest[1..end_idx];
                if let Some((mm, ss)) = tag.split_once(':') {
                    if let (Ok(m), Ok(s)) = (mm.trim().parse::<f64>(), ss.trim().parse::<f64>()) {
                        stamps.push(m * 60.0 + s);
                    }
                }
                rest = rest[end_idx + 1..].trim();
            } else {
                break;
            }
        }
        if !rest.is_empty() && !stamps.is_empty() {
            for t in stamps {
                entries.push((t, rest.to_string()));
            }
        }
    }
    entries.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut out = Vec::with_capacity(entries.len());
    for i in 0..entries.len() {
        let end_t = if i + 1 < entries.len() {
            entries[i + 1].0
        } else {
            entries[i].0 + 4.0
        };
        out.push(LyricLine {
            start_sec: round_to(entries[i].0, 2),
            end_sec: round_to(end_t, 2),
            text: entries[i].1.clone(),
        });
    }
    out
}

fn label_sections(
    boundaries: &[f64],
    duration: f64,
    energy_curve: &[EnergyPoint],
) -> Vec<SongSection> {
    let mut clean = vec![0.0f64];
    for &b in boundaries {
        if b > 1.5 && b < duration - 1.5 && (b - *clean.last().unwrap_or(&0.0)) >= 2.0 {
            clean.push(b);
        }
    }
    clean.push(duration);

    let mut raw: Vec<SongSection> = Vec::new();
    for w in clean.windows(2) {
        let s = w[0];
        let e = w[1];
        let vals: Vec<f64> = energy_curve
            .iter()
            .filter(|p| p.time_sec >= s && p.time_sec < e)
            .map(|p| p.energy)
            .collect();
        let avg = if vals.is_empty() {
            0.5
        } else {
            vals.iter().sum::<f64>() / vals.len() as f64
        };
        raw.push(SongSection {
            start_sec: round_to(s, 2),
            end_sec: round_to(e, 2),
            avg_energy: round_to(avg, 3),
            label: String::new(),
        });
    }

    if raw.is_empty() {
        return vec![SongSection {
            start_sec: 0.0,
            end_sec: round_to(duration, 2),
            avg_energy: 0.5,
            label: "main".to_string(),
        }];
    }

    let mut sorted_e: Vec<f64> = raw.iter().map(|s| s.avg_energy).collect();
    sorted_e.sort_by(|a, b| a.total_cmp(b));
    let idx = ((sorted_e.len() as f64 * 0.6) as usize)
        .saturating_sub(1)
        .min(sorted_e.len() - 1);
    let high_thresh = sorted_e[idx];
    let n = raw.len();
    let mut verse_num = 0usize;
    let mut chorus_num = 0usize;

    for (i, sec) in raw.iter_mut().enumerate() {
        if i == 0 && n >= 3 && sec.avg_energy <= high_thresh {
            sec.label = "intro".to_string();
        } else if i == n - 1 && n >= 3 && sec.avg_energy <= high_thresh {
            sec.label = "outro".to_string();
        } else if sec.avg_energy >= high_thresh && sec.avg_energy >= 0.55 {
            chorus_num += 1;
            sec.label = if chorus_num == 1 {
                "chorus".to_string()
            } else {
                format!("chorus_{}", chorus_num)
            };
        } else if i + 2 == n && n >= 5 && chorus_num >= 1 && sec.avg_energy < high_thresh {
            sec.label = "bridge".to_string();
        } else {
            verse_num += 1;
            sec.label = if verse_num == 1 {
                "verse".to_string()
            } else {
                format!("verse_{}", verse_num)
            };
        }
    }
    raw
}

fn analyze_signal(
    mono: &[f32],
    sr: u32,
) -> (f64, f64, Vec<f64>, Vec<f64>, Vec<EnergyPoint>, Vec<SongSection>) {
    let duration = mono.len() as f64 / sr.max(1) as f64;

    // 1. 0.5s RMS energy curve
    let bin_size = ((sr as f64 * 0.5) as usize).max(1);
    let mut rms_vals = Vec::new();
    for chunk in mono.chunks(bin_size) {
        let sum_sq: f64 = chunk.iter().map(|&x| (x as f64) * (x as f64)).sum();
        rms_vals.push((sum_sq / chunk.len().max(1) as f64).sqrt());
    }
    let max_rms = rms_vals
        .iter()
        .copied()
        .fold(0.0f64, f64::max)
        .max(1e-9);
    let energy_curve: Vec<EnergyPoint> = rms_vals
        .iter()
        .enumerate()
        .map(|(i, &v)| EnergyPoint {
            time_sec: round_to(i as f64 * 0.5, 2),
            energy: round_to(v / max_rms, 3),
        })
        .collect();

    // 2. STFT spectral flux via rustfft
    const FFT_SIZE: usize = 2048;
    const HOP: usize = 512;
    let mut planner = FftPlanner::<f32>::new();
    let fft = planner.plan_fft_forward(FFT_SIZE);

    let hann: Vec<f32> = (0..FFT_SIZE)
        .map(|i| {
            0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / (FFT_SIZE - 1) as f32).cos())
        })
        .collect();

    let n_bins = FFT_SIZE / 2 + 1;
    let mut prev_mag = vec![0.0f32; n_bins];
    let mut flux = Vec::new();
    let mut buf = vec![Complex::new(0.0f32, 0.0f32); FFT_SIZE];

    let mut pos = 0usize;
    while pos + FFT_SIZE <= mono.len() {
        for i in 0..FFT_SIZE {
            buf[i] = Complex::new(mono[pos + i] * hann[i], 0.0);
        }
        fft.process(&mut buf);

        let mut frame_flux = 0.0f32;
        for k in 0..n_bins {
            let mag = buf[k].norm().ln_1p();
            let diff = mag - prev_mag[k];
            if diff > 0.0 {
                frame_flux += diff;
            }
            prev_mag[k] = mag;
        }
        flux.push(frame_flux as f64);
        pos += HOP;
    }

    // Normalize flux & subtract local moving mean
    let mut onset_env = vec![0.0f64; flux.len()];
    let win = 8usize;
    for i in 0..flux.len() {
        let s = i.saturating_sub(win);
        let e = (i + win + 1).min(flux.len());
        let mean = flux[s..e].iter().sum::<f64>() / (e - s).max(1) as f64;
        onset_env[i] = (flux[i] - mean).max(0.0);
    }

    let hop_sec = HOP as f64 / sr.max(1) as f64;
    // 3. Autocorrelation BPM estimation over [65, 165] BPM
    let min_lag = ((60.0 / 165.0) / hop_sec).round().max(1.0) as usize;
    let max_lag = ((60.0 / 65.0) / hop_sec).round().max(min_lag as f64 + 1.0) as usize;

    let mut best_lag = ((60.0 / 100.0) / hop_sec).round() as usize;
    let mut best_score = -1.0f64;
    if onset_env.len() > max_lag + 4 {
        for lag in min_lag..=max_lag {
            let mut ac = 0.0f64;
            for i in 0..(onset_env.len() - lag) {
                ac += onset_env[i] * onset_env[i + lag];
            }
            // Mild Gaussian tempo prior centered around 105 BPM
            let cand_bpm = 60.0 / (lag as f64 * hop_sec);
            let prior = (-0.5 * ((cand_bpm - 105.0) / 38.0).powi(2)).exp();
            let score = ac * (0.85 + 0.15 * prior);
            if score > best_score {
                best_score = score;
                best_lag = lag;
            }
        }
    }

    let raw_bpm = 60.0 / (best_lag as f64 * hop_sec);
    let bpm = round_to(raw_bpm.clamp(65.0, 165.0), 1);
    let beat_period = 60.0 / bpm;

    // Find best phase offset in [0, beat_period)
    let phase_steps = 40usize;
    let mut best_phase = 0.0f64;
    let mut best_phase_score = -1.0f64;
    for p in 0..phase_steps {
        let phi = (p as f64 / phase_steps as f64) * beat_period;
        let mut sc = 0.0f64;
        let mut t = phi;
        while t < duration {
            let idx = (t / hop_sec).round() as usize;
            if idx < onset_env.len() {
                let s = idx.saturating_sub(1);
                let e = (idx + 2).min(onset_env.len());
                let peak = onset_env[s..e].iter().copied().fold(0.0f64, f64::max);
                sc += peak;
            }
            t += beat_period;
        }
        if sc > best_phase_score {
            best_phase_score = sc;
            best_phase = phi;
        }
    }

    // Snap first beat cleanly if very close to 0
    if best_phase < 0.04 || (beat_period - best_phase) < 0.04 {
        best_phase = 0.0;
    }

    let mut beats_sec = Vec::new();
    let mut t = best_phase;
    while t < duration - 0.05 {
        beats_sec.push(round_to(t, 3));
        t += beat_period;
    }
    let downbeats_sec: Vec<f64> = beats_sec.iter().step_by(4).copied().collect();

    // 4. Section segmentation via energy delta peaks
    let mut bounds = vec![0.0];
    if duration >= 24.0 && energy_curve.len() >= 12 {
        let k_win = 4usize; // 2s window before/after
        let mut deltas: Vec<(usize, f64)> = Vec::new();
        for i in k_win..(energy_curve.len() - k_win) {
            let before = energy_curve[i - k_win..i]
                .iter()
                .map(|p| p.energy)
                .sum::<f64>()
                / k_win as f64;
            let after = energy_curve[i..i + k_win]
                .iter()
                .map(|p| p.energy)
                .sum::<f64>()
                / k_win as f64;
            deltas.push((i, (after - before).abs()));
        }
        deltas.sort_by(|a, b| b.1.total_cmp(&a.1));
        for (idx, _) in deltas {
            let cand_t = energy_curve[idx].time_sec;
            if cand_t > 4.0
                && cand_t < duration - 4.0
                && bounds.iter().all(|&b| (b - cand_t).abs() >= 10.0)
            {
                bounds.push(cand_t);
                if bounds.len() >= 6 {
                    break;
                }
            }
        }
        bounds.sort_by(|a, b| a.total_cmp(b));
    } else {
        bounds.push(round_to(duration * 0.2, 2));
        bounds.push(round_to(duration * 0.68, 2));
    }
    bounds.push(duration);
    let sections = label_sections(&bounds, duration, &energy_curve);

    (duration, bpm, beats_sec, downbeats_sec, energy_curve, sections)
}

pub fn sync_timeline_bgm(root: &Path, tracks: &[BgmTrackSummary], beat_times: &[f64]) {
    if tracks.is_empty() {
        return;
    }
    let tl_path = root.join("video-engine/src/data/timeline.json");
    let Ok(raw) = fs::read_to_string(&tl_path) else {
        return;
    };
    let Ok(mut val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return;
    };
    let Some(obj) = val.as_object_mut() else {
        return;
    };

    if let Some(bgm_obj) = obj.get_mut("bgm").and_then(|v| v.as_object_mut()) {
        bgm_obj.insert("src".into(), serde_json::json!(tracks[0].public_src));
    } else {
        obj.insert(
            "bgm".into(),
            serde_json::json!({
                "src": tracks[0].public_src,
                "startFromSec": 0,
                "volume": 0.85,
                "fadeInSec": 0.8,
                "fadeOutSec": 1.5
            }),
        );
    }

    if tracks.len() > 1 {
        let track_vals: Vec<serde_json::Value> = tracks
            .iter()
            .map(|t| {
                serde_json::json!({
                    "src": t.public_src,
                    "title": t.file_name,
                    "startFromSec": 0,
                    "durationSec": round_to(t.duration_sec, 2),
                    "volume": 0.85
                })
            })
            .collect();
        obj.insert("bgmTracks".into(), serde_json::Value::Array(track_vals));
    } else {
        obj.remove("bgmTracks");
    }

    if !beat_times.is_empty() {
        obj.insert("beatTimesSec".into(), serde_json::json!(beat_times));
    }

    if let Ok(pretty) = serde_json::to_string_pretty(&val) {
        let _ = fs::write(&tl_path, pretty);
    }
}

fn load_playlist_from_settings(root: &Path) -> Vec<PathBuf> {
    let settings_path = root.join("work/.studio_settings.json");
    let Ok(raw) = fs::read_to_string(&settings_path) else {
        return Vec::new();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return Vec::new();
    };
    let Some(arr) = val.get("bgmPlaylist").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let bgm_dir = root.join("input/bgm");
    arr.iter()
        .filter_map(|v| v.as_str())
        .map(|name| bgm_dir.join(name))
        .filter(|p| p.is_file())
        .collect()
}

pub fn run_analyze_playlist(
    root: &Path,
    ordered_files: &[PathBuf],
    out_arg: Option<PathBuf>,
    sync_public: bool,
    transcribe: bool,
    whisper_model: &str,
) -> Result<AudioMap> {
    if ordered_files.is_empty() {
        bail!("분석할 BGM 오디오 파일이 없습니다.");
    }
    let t0 = Instant::now();
    let public_bgm_dir = root.join("video-engine/public/bgm");
    if sync_public {
        fs::create_dir_all(&public_bgm_dir)?;
        for entry in fs::read_dir(&public_bgm_dir)? {
            let p = entry?.path();
            if p.is_file() && p.file_name().and_then(|n| n.to_str()) != Some(".gitkeep") {
                let _ = fs::remove_file(&p);
            }
        }
    }

    let mut total_duration = 0.0f64;
    let mut all_beats = Vec::new();
    let mut all_downbeats = Vec::new();
    let mut all_energy = Vec::new();
    let mut all_sections = Vec::new();
    let mut all_lyrics = Vec::new();
    let mut track_summaries = Vec::new();

    for (idx, bgm_path) in ordered_files.iter().enumerate() {
        if !bgm_path.is_file() {
            bail!("BGM file not found: {}", bgm_path.display());
        }
        let file_name = bgm_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| format!("track_{:02}.wav", idx + 1));

        println!(
            "[INFO] Analyzing BGM track {}/{} with Rust: {}",
            idx + 1,
            ordered_files.len(),
            file_name
        );
        let (mono, sr) = decode_audio_mono(bgm_path)?;
        let (duration, bpm, beats_sec, downbeats_sec, energy_curve, sections) =
            analyze_signal(&mono, sr);

        let offset = total_duration;
        for b in beats_sec {
            all_beats.push(round_to(offset + b, 3));
        }
        for db in downbeats_sec {
            all_downbeats.push(round_to(offset + db, 3));
        }
        for ep in energy_curve {
            all_energy.push(EnergyPoint {
                time_sec: round_to(offset + ep.time_sec, 2),
                energy: ep.energy,
            });
        }
        for sec in sections {
            all_sections.push(SongSection {
                start_sec: round_to(offset + sec.start_sec, 2),
                end_sec: round_to(offset + sec.end_sec, 2),
                avg_energy: sec.avg_energy,
                label: if ordered_files.len() > 1 {
                    format!("T{} {}", idx + 1, sec.label)
                } else {
                    sec.label
                },
            });
        }

        // LRC or Whisper per track
        let lrc_same = bgm_path.with_extension("lrc");
        let lrc_path = if lrc_same.is_file() {
            Some(lrc_same)
        } else if ordered_files.len() == 1 {
            bgm_path.parent().and_then(|dir| {
                fs::read_dir(dir).ok().and_then(|rd| {
                    rd.filter_map(|e| e.ok().map(|v| v.path()))
                        .find(|p| p.extension().and_then(|x| x.to_str()) == Some("lrc"))
                })
            })
        } else {
            None
        };

        if let Some(lp) = lrc_path {
            println!("[INFO] Parsing LRC lyrics: {}", lp.display());
            for ll in parse_lrc(&lp) {
                all_lyrics.push(LyricLine {
                    start_sec: round_to(offset + ll.start_sec, 2),
                    end_sec: round_to(offset + ll.end_sec, 2),
                    text: ll.text,
                });
            }
        } else if transcribe && idx == 0 {
            println!("[INFO] --transcribe requested; invoking local Python faster-whisper helper...");
            let py_exe = if cfg!(windows) { "python" } else { "python3" };
            let script = root.join("scripts/analyze_audio.py");
            let tmp_out = root.join("work/.whisper_tmp.json");
            let _ = fs::create_dir_all(root.join("work"));
            let status = Command::new(py_exe)
                .arg(&script)
                .arg("--python-fallback")
                .arg("--bgm")
                .arg(bgm_path)
                .arg("--out")
                .arg(&tmp_out)
                .arg("--transcribe")
                .arg("--whisper-model")
                .arg(whisper_model)
                .current_dir(root)
                .status();
            if let Ok(st) = status {
                if st.success() && tmp_out.is_file() {
                    if let Ok(txt) = fs::read_to_string(&tmp_out) {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&txt) {
                            if let Some(arr) = parsed.get("lyrics").and_then(|v| v.as_array()) {
                                for item in arr {
                                    if let Ok(ll) = serde_json::from_value::<LyricLine>(item.clone()) {
                                        all_lyrics.push(ll);
                                    }
                                }
                            }
                        }
                    }
                    let _ = fs::remove_file(&tmp_out);
                }
            }
        }

        let ext = bgm_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("wav")
            .to_ascii_lowercase();
        let mut public_src = format!("bgm/{}", file_name);
        if sync_public {
            let safe_name = if ordered_files.len() == 1 {
                format!("bgm.{}", ext)
            } else {
                format!("track_{:02}.{}", idx + 1, ext)
            };
            let dest = public_bgm_dir.join(&safe_name);
            fs::copy(bgm_path, &dest)?;
            if idx == 0 && ordered_files.len() > 1 {
                // Keep bgm.<ext> alias too so single-track fallbacks always resolve
                let _ = fs::copy(bgm_path, public_bgm_dir.join(format!("bgm.{}", ext)));
            }
            public_src = format!("bgm/{}", safe_name);
            println!("[INFO] Synced BGM -> video-engine/public/{}", public_src);
        }

        track_summaries.push(BgmTrackSummary {
            file_name,
            public_src,
            duration_sec: round_to(duration, 2),
            offset_sec: round_to(offset, 2),
            bpm,
        });
        total_duration += duration;
    }

    if sync_public {
        sync_timeline_bgm(root, &track_summaries, &all_beats);
    }

    let first = &ordered_files[0];
    let first_summary = &track_summaries[0];
    let out_path = out_arg.unwrap_or_else(|| root.join("work/audio_map.json"));
    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent)?;
    }

    let elapsed_ms = round_to(t0.elapsed().as_secs_f64() * 1000.0, 2);
    let payload = AudioMap {
        source_file: first.to_string_lossy().replace('\\', "/"),
        file_name: if track_summaries.len() > 1 {
            format!("{} 외 {}곡", first_summary.file_name, track_summaries.len() - 1)
        } else {
            first_summary.file_name.clone()
        },
        public_src: first_summary.public_src.clone(),
        engine: "rust-symphonia-fft".to_string(),
        elapsed_ms,
        duration_sec: round_to(total_duration, 3),
        bpm: first_summary.bpm,
        beats_sec: all_beats,
        downbeats_sec: all_downbeats,
        energy_curve: all_energy,
        sections: all_sections,
        lyrics: all_lyrics,
        tracks: track_summaries,
    };

    fs::write(&out_path, serde_json::to_string_pretty(&payload)?)?;
    if sync_public { crate::duration::sync_saved(root); }
    println!(
        "[OK] Saved {} in {:.1}ms | tracks={}, duration={:.2}s, bpm={}, beats={}, sections={}",
        out_path.display(),
        elapsed_ms,
        payload.tracks.len(),
        payload.duration_sec,
        payload.bpm,
        payload.beats_sec.len(),
        payload.sections.len()
    );
    Ok(payload)
}

pub fn run_analyze_audio(
    root: &Path,
    bgm_arg: Option<PathBuf>,
    out_arg: Option<PathBuf>,
    sync_public: bool,
    transcribe: bool,
    whisper_model: &str,
) -> Result<()> {
    let files = match bgm_arg {
        Some(p) => vec![fs::canonicalize(&p).unwrap_or(p)],
        None => {
            let playlist = load_playlist_from_settings(root);
            if !playlist.is_empty() {
                playlist
            } else {
                vec![find_bgm(&root.join("input/bgm"))?]
            }
        }
    };
    run_analyze_playlist(root, &files, out_arg, sync_public, transcribe, whisper_model)?;
    Ok(())
}
