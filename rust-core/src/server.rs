use std::collections::VecDeque;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, BufWriter, Cursor, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result};
use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

use crate::validate::validate_report;

// Embedded Studio GUI assets (compiled directly into binary)
const INDEX_HTML: &str = include_str!("../../gui/index.html");
const STYLES_CSS: &str = include_str!("../../gui/styles.css");
const APP_JS: &str = include_str!("../../gui/app.js");
const LOGO_PNG: &[u8] = include_bytes!("../../gui/assets/logo.png");
const STUDIO_HERO_JPG: &[u8] = include_bytes!("../../gui/assets/studio_hero.jpg");
const THEME_BLUE_LETTER_JPG: &[u8] = include_bytes!("../../gui/assets/theme_blue_letter.jpg");
const THEME_WARM_RETREAT_JPG: &[u8] = include_bytes!("../../gui/assets/theme_warm_retreat.jpg");
const THEME_SUNNY_TRAVEL_JPG: &[u8] = include_bytes!("../../gui/assets/theme_sunny_travel.jpg");
const THEME_AUTUMN_MEMORY_JPG: &[u8] = include_bytes!("../../gui/assets/theme_autumn_memory.jpg");

#[derive(Clone, Serialize)]
struct LogLine {
    seq: u64,
    level: String,
    text: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JobSnapshot {
    id: u64,
    label: String,
    status: String,
    elapsed_ms: u64,
    exit_code: Option<i32>,
}

struct JobState {
    next_job_id: u64,
    next_seq: u64,
    logs: VecDeque<LogLine>,
    current_job: Option<JobRecord>,
    active_pid: Option<u32>,
    stop_requested: bool,
}

struct JobRecord {
    id: u64,
    label: String,
    status: String,
    started_at: Instant,
    finished_elapsed_ms: Option<u64>,
    exit_code: Option<i32>,
}

impl JobState {
    fn new() -> Self {
        Self {
            next_job_id: 1,
            next_seq: 1,
            logs: VecDeque::with_capacity(2000),
            current_job: None,
            active_pid: None,
            stop_requested: false,
        }
    }

    fn push_log(&mut self, level: &str, raw_text: &str) {
        let cleaned = strip_ansi(raw_text);
        if cleaned.is_empty() {
            return;
        }
        let seq = self.next_seq;
        self.next_seq += 1;
        if self.logs.len() >= 2000 {
            self.logs.pop_front();
        }
        self.logs.push_back(LogLine {
            seq,
            level: level.to_string(),
            text: cleaned,
        });
    }

    fn snapshot(&self) -> Option<JobSnapshot> {
        self.current_job.as_ref().map(|j| JobSnapshot {
            id: j.id,
            label: j.label.clone(),
            status: j.status.clone(),
            elapsed_ms: j
                .finished_elapsed_ms
                .unwrap_or_else(|| j.started_at.elapsed().as_millis() as u64),
            exit_code: j.exit_code,
        })
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StudioSettings {
    #[serde(default)]
    gemini_api_key: String,
    #[serde(default = "default_nb_model")]
    default_model: String,
    #[serde(default)]
    custom_agent_template: String,
    #[serde(default = "default_preferred_agent")]
    preferred_agent: String,
}

fn default_nb_model() -> String {
    "gemini-2.5-flash-image".to_string()
}

fn default_preferred_agent() -> String {
    "claude".to_string()
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BriefData {
    title: String,
    main_title: String,
    sub_title: String,
    date_location: String,
    theme: String,
    tone: String,
    opening_text: String,
    ending_text: String,
    key_scenes: String,
    audio_note: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BriefPatch {
    title: Option<String>,
    main_title: Option<String>,
    sub_title: Option<String>,
    date_location: Option<String>,
    theme: Option<String>,
    tone: Option<String>,
    opening_text: Option<String>,
    ending_text: Option<String>,
    key_scenes: Option<String>,
    audio_note: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsPatch {
    gemini_api_key: Option<String>,
    clear_api_key: Option<bool>,
    default_model: Option<String>,
    custom_agent_template: Option<String>,
    preferred_agent: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunJobRequest {
    action: String,
    agent_id: Option<String>,
    prompt: Option<String>,
    custom_template: Option<String>,
    auto_approve: Option<bool>,
    file: Option<String>,
    sec: Option<f64>,
    nvenc: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NanoBananaRequest {
    prompt: String,
    model: Option<String>,
    aspect_ratio: Option<String>,
    target: Option<String>,
    api_key: Option<String>,
}

#[derive(Clone)]
struct CliLocation {
    path: String,
    is_cmd_script: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AgentInfo {
    id: String,
    name: String,
    command: String,
    installed: bool,
    resolved_path: String,
}

struct SharedCtx {
    root: PathBuf,
    exe_path: PathBuf,
    jobs: Arc<Mutex<JobState>>,
    shutdown: Arc<AtomicBool>,
}

fn strip_ansi(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\x1b' {
            if matches!(chars.peek(), Some('[')) {
                chars.next();
                for ch in chars.by_ref() {
                    if ch.is_ascii_alphabetic() || ch == 'm' {
                        break;
                    }
                }
            }
            continue;
        }
        if c != '\r' {
            out.push(c);
        }
    }
    out.trim_end().to_string()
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

fn kill_pid(pid: u32) {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/F", "/T", "/PID", &pid.to_string()]);
        configure_no_window(&mut cmd);
        let _ = cmd.output();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .output();
    }
}

fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name.as_bytes(), value.as_bytes())
        .unwrap_or_else(|_| Header::from_bytes(&b"X-Header"[..], &b"invalid"[..]).unwrap())
}

fn json_resp(status: u16, value: Value) -> Response<Cursor<Vec<u8>>> {
    let body = serde_json::to_vec(&value).unwrap_or_else(|_| b"{}".to_vec());
    Response::from_data(body)
        .with_status_code(StatusCode(status))
        .with_header(header("Content-Type", "application/json; charset=utf-8"))
        .with_header(header("Cache-Control", "no-store"))
}

fn err_resp(status: u16, msg: &str) -> Response<Cursor<Vec<u8>>> {
    json_resp(status, json!({ "ok": false, "error": msg }))
}

fn bytes_resp(status: u16, content_type: &str, data: &[u8]) -> Response<Cursor<Vec<u8>>> {
    Response::from_data(data.to_vec())
        .with_status_code(StatusCode(status))
        .with_header(header("Content-Type", content_type))
}

fn sanitize_filename(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return None;
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains("..") {
        return None;
    }
    let name = Path::new(trimmed).file_name()?.to_str()?.trim().to_string();
    if name.is_empty() || name == "." || name == ".." {
        return None;
    }
    Some(name)
}

fn guess_mime(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "avi" => "video/x-msvideo",
        "mkv" => "video/x-matroska",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "flac" => "audio/flac",
        "ogg" => "audio/ogg",
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "json" => "application/json; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn is_image_ext(ext: &str) -> bool {
    matches!(ext, "jpg" | "jpeg" | "png" | "webp" | "bmp" | "heic" | "heif" | "gif")
}

fn is_video_ext(ext: &str) -> bool {
    matches!(ext, "mp4" | "mov" | "m4v" | "webm" | "mkv" | "avi")
}

fn is_audio_ext(ext: &str) -> bool {
    matches!(ext, "mp3" | "wav" | "m4a" | "flac" | "ogg" | "aac")
}

fn resolve_cli(name: &str) -> Option<CliLocation> {
    let mut search_dirs: Vec<PathBuf> = Vec::new();
    if let Ok(path_var) = std::env::var("PATH") {
        search_dirs.extend(std::env::split_paths(&path_var));
    }

    if cfg!(windows) {
        if let Ok(appdata) = std::env::var("APPDATA") {
            search_dirs.push(PathBuf::from(&appdata).join("npm"));
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let lb = PathBuf::from(&local);
            search_dirs.push(lb.join("Programs/Antigravity/bin"));
            search_dirs.push(lb.join("Programs/claude"));
            search_dirs.push(lb.join("Microsoft/WinGet/Links"));
        }
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let pb = PathBuf::from(&profile);
            search_dirs.push(pb.join(".local/bin"));
            search_dirs.push(pb.join(".claude/local"));
            search_dirs.push(pb.join(".antigravity/bin"));
        }
    } else if let Ok(home) = std::env::var("HOME") {
        let hb = PathBuf::from(&home);
        search_dirs.push(hb.join(".local/bin"));
        search_dirs.push(hb.join(".npm-global/bin"));
    }

    let exts: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd", ".bat", ""]
    } else {
        &[""]
    };

    for dir in search_dirs {
        for ext in exts {
            let cand = dir.join(format!("{}{}", name, ext));
            if cand.is_file() {
                let lower = cand.to_string_lossy().to_ascii_lowercase();
                return Some(CliLocation {
                    path: cand.to_string_lossy().to_string(),
                    is_cmd_script: lower.ends_with(".cmd") || lower.ends_with(".bat"),
                });
            }
        }
    }
    None
}

fn build_cli_command(loc: &CliLocation, args: &[String], cwd: &Path) -> Command {
    let mut cmd = if cfg!(windows) && loc.is_cmd_script {
        let mut c = Command::new("cmd.exe");
        c.arg("/C").arg(&loc.path).args(args);
        c
    } else {
        let mut c = Command::new(&loc.path);
        c.args(args);
        c
    };
    cmd.current_dir(cwd);
    configure_no_window(&mut cmd);
    cmd
}

fn list_agents() -> Vec<AgentInfo> {
    let specs = [
        ("claude", "Claude Code", "claude"),
        ("agy", "Antigravity", "agy"),
        ("codex", "Codex CLI", "codex"),
        ("gemini", "Gemini CLI", "gemini"),
    ];
    let mut out = Vec::new();
    for (id, label, cmd_name) in specs {
        let mut loc = resolve_cli(cmd_name);
        if loc.is_none() && id == "agy" {
            loc = resolve_cli("antigravity");
        }
        out.push(AgentInfo {
            id: id.to_string(),
            name: label.to_string(),
            command: cmd_name.to_string(),
            installed: loc.is_some(),
            resolved_path: loc.map(|l| l.path).unwrap_or_default(),
        });
    }
    out.push(AgentInfo {
        id: "custom".to_string(),
        name: "Custom CLI".to_string(),
        command: "custom".to_string(),
        installed: true,
        resolved_path: String::new(),
    });
    out
}

fn detect_gpu_name() -> Option<String> {
    let exe = if cfg!(windows) {
        "nvidia-smi.exe"
    } else {
        "nvidia-smi"
    };
    let mut cmd = Command::new(exe);
    cmd.args(["--query-gpu=name", "--format=csv,noheader"]);
    configure_no_window(&mut cmd);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let name = String::from_utf8_lossy(&out.stdout)
        .lines()
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

fn load_settings(root: &Path) -> StudioSettings {
    let path = root.join("work/.studio_settings.json");
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(s) = serde_json::from_str::<StudioSettings>(&raw) {
            return s;
        }
    }
    StudioSettings::default()
}

fn save_settings(root: &Path, settings: &StudioSettings) -> Result<()> {
    let path = root.join("work/.studio_settings.json");
    if let Some(p) = path.parent() {
        fs::create_dir_all(p)?;
    }
    fs::write(&path, serde_json::to_string_pretty(settings)?)?;
    Ok(())
}

fn mask_key(k: &str) -> String {
    let trimmed = k.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return "*".repeat(chars.len());
    }
    let head: String = chars.iter().take(4).collect();
    let tail: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{}••••{}", head, tail)
}

fn strip_wrapping_quotes(s: &str) -> String {
    let t = s.trim();
    if (t.starts_with('"') && t.ends_with('"') && t.len() >= 2)
        || (t.starts_with('\'') && t.ends_with('\'') && t.len() >= 2)
    {
        return t[1..t.len() - 1].to_string();
    }
    t.to_string()
}

fn extract_md_field(line: &str, marker: &str) -> Option<String> {
    if !line.contains(marker) {
        return None;
    }
    let idx = line.find(':')?;
    Some(line[idx + 1..].trim().to_string())
}

fn parse_brief(root: &Path) -> BriefData {
    let path = root.join("input/brief.md");
    let raw = fs::read_to_string(&path).unwrap_or_default();
    let mut b = BriefData {
        theme: "warm-retreat".to_string(),
        ..Default::default()
    };
    let mut in_key_scenes = false;
    let mut key_lines: Vec<String> = Vec::new();

    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some(v) = extract_md_field(trimmed, "**주제") {
            in_key_scenes = false;
            b.title = v;
        } else if let Some(v) = extract_md_field(trimmed, "**메인 타이틀") {
            in_key_scenes = false;
            b.main_title = v;
        } else if let Some(v) = extract_md_field(trimmed, "**서브 타이틀") {
            in_key_scenes = false;
            b.sub_title = v;
        } else if let Some(v) = extract_md_field(trimmed, "**날짜") {
            in_key_scenes = false;
            b.date_location = v;
        } else if let Some(v) = extract_md_field(trimmed, "**원하는 분위기") {
            in_key_scenes = false;
            let chosen = v.split('(').next().unwrap_or(&v);
            for preset in ["blue-letter", "warm-retreat", "sunny-travel", "autumn-memory"] {
                if chosen.contains(preset) {
                    b.theme = preset.to_string();
                    break;
                }
            }
        } else if let Some(v) = extract_md_field(trimmed, "**대상 / 톤앤매너") {
            in_key_scenes = false;
            b.tone = v;
        } else if trimmed.starts_with("- 오프닝:") || trimmed.starts_with("오프닝:") {
            in_key_scenes = false;
            if let Some(idx) = trimmed.find(':') {
                b.opening_text = strip_wrapping_quotes(&trimmed[idx + 1..]);
            }
        } else if trimmed.starts_with("- 엔딩:") || trimmed.starts_with("엔딩:") {
            in_key_scenes = false;
            if let Some(idx) = trimmed.find(':') {
                b.ending_text = strip_wrapping_quotes(&trimmed[idx + 1..]);
            }
        } else if trimmed.contains("**꼭 들어가야 할 핵심 장면") {
            in_key_scenes = true;
        } else if let Some(v) = extract_md_field(trimmed, "**원본 영상 사운드") {
            in_key_scenes = false;
            b.audio_note = v;
        } else if in_key_scenes {
            if trimmed.starts_with("- **") {
                in_key_scenes = false;
            } else if !trimmed.is_empty() {
                key_lines.push(trimmed.to_string());
            }
        }
    }

    b.key_scenes = key_lines.join("\n");
    b
}

fn serialize_brief(b: &BriefData) -> String {
    let key_scenes_formatted = if b.key_scenes.trim().is_empty() {
        "  - (핵심 장면 메모를 입력하세요)".to_string()
    } else {
        b.key_scenes
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .map(|l| {
                if l.starts_with('-') {
                    format!("  {}", l)
                } else {
                    format!("  - {}", l)
                }
            })
            .collect::<Vec<_>>()
            .join("\n")
    };

    let theme = if ["blue-letter", "warm-retreat", "sunny-travel", "autumn-memory"]
        .contains(&b.theme.as_str())
    {
        b.theme.as_str()
    } else {
        "warm-retreat"
    };

    format!(
        "# 회고 영상 브리프 (Brief)\n\n\
         > 아래 항목을 채운 뒤, Recap Studio GUI 또는 에이전트에서 `/recap-maker` 를 실행하세요.\n\n\
         - **주제 / 이벤트명**: {}\n\
         - **메인 타이틀 (영문 또는 짧은 문구)**: {}\n\
         - **서브 타이틀 (한글)**: {}\n\
         - **날짜 & 장소**: {}\n\
         - **원하는 분위기 / 테마 프리셋**: `{}` (선택: `blue-letter` | `warm-retreat` | `sunny-travel` | `autumn-memory`)\n\
         - **대상 / 톤앤매너**: {}\n\
         - **특별히 넣고 싶은 문구 / 성경 말씀 / 편지**:\n\
           - 오프닝: \"{}\"\n\
           - 엔딩: \"{}\"\n\
         - **꼭 들어가야 할 핵심 장면 / 사진**:\n\
         {}\n\
         - **원본 영상 사운드 유지 여부**: {}\n",
        b.title.trim(),
        b.main_title.trim(),
        b.sub_title.trim(),
        b.date_location.trim(),
        theme,
        b.tone.trim(),
        b.opening_text.trim().replace('"', "'"),
        b.ending_text.trim().replace('"', "'"),
        key_scenes_formatted,
        b.audio_note.trim()
    )
}

fn list_dir_files(dir: &Path) -> Vec<(String, u64, u64)> {
    let mut rows = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return rows;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == ".gitkeep" {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        rows.push((name, meta.len(), mtime));
    }
    rows.sort_by(|a, b| a.0.cmp(&b.0));
    rows
}

fn err_boxed(status: u16, msg: &str) -> Response<Box<dyn Read + Send>> {
    let body = serde_json::to_vec(&json!({ "ok": false, "error": msg })).unwrap_or_default();
    let len = body.len();
    Response::new(
        StatusCode(status),
        vec![header("Content-Type", "application/json; charset=utf-8")],
        Box::new(Cursor::new(body)),
        Some(len),
        None,
    )
}

fn serve_file_with_range(
    req: &Request,
    file_path: &Path,
    is_head: bool,
) -> Response<Box<dyn Read + Send>> {
    let Ok(meta) = fs::metadata(file_path) else {
        return err_boxed(404, "File not found");
    };
    if !meta.is_file() {
        return err_boxed(404, "Not a file");
    }

    let total = meta.len();
    let mime = guess_mime(file_path);

    let range_hdr = req
        .headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case("range"))
        .map(|h| h.value.as_str().to_string());

    let Ok(mut file) = File::open(file_path) else {
        return err_boxed(500, "Failed opening file");
    };

    if let Some(raw_range) = range_hdr {
        if let Some(spec) = raw_range.trim().strip_prefix("bytes=") {
            let parts: Vec<&str> = spec.split(',').next().unwrap_or("").split('-').collect();
            if parts.len() == 2 && total > 0 {
                let (start, end) = if parts[0].is_empty() {
                    let suffix = parts[1].trim().parse::<u64>().unwrap_or(0).min(total);
                    (total.saturating_sub(suffix), total - 1)
                } else {
                    let s = parts[0].trim().parse::<u64>().unwrap_or(0).min(total - 1);
                    let e = if parts[1].trim().is_empty() {
                        total - 1
                    } else {
                        parts[1].trim().parse::<u64>().unwrap_or(total - 1).min(total - 1)
                    };
                    (s, e.max(s))
                };

                let len = end - start + 1;
                if is_head {
                    return Response::new(
                        StatusCode(206),
                        vec![
                            header("Content-Type", mime),
                            header("Accept-Ranges", "bytes"),
                            header("Content-Range", &format!("bytes {}-{}/{}", start, end, total)),
                        ],
                        Box::new(Cursor::new(Vec::new())),
                        Some(len as usize),
                        None,
                    );
                }
                if file.seek(SeekFrom::Start(start)).is_ok() {
                    let limited: Box<dyn Read + Send> = Box::new(file.take(len));
                    return Response::new(
                        StatusCode(206),
                        vec![
                            header("Content-Type", mime),
                            header("Accept-Ranges", "bytes"),
                            header("Content-Range", &format!("bytes {}-{}/{}", start, end, total)),
                        ],
                        limited,
                        Some(len as usize),
                        None,
                    );
                }
            }
        }
    }

    let body: Box<dyn Read + Send> = if is_head {
        Box::new(Cursor::new(Vec::new()))
    } else {
        Box::new(file)
    };
    Response::new(
        StatusCode(200),
        vec![header("Content-Type", mime), header("Accept-Ranges", "bytes")],
        body,
        Some(total as usize),
        None,
    )
}

fn spawn_and_stream_command(
    mut cmd: Command,
    ctx: &Arc<SharedCtx>,
) -> Result<i32> {
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child: Child = cmd.spawn().context("Failed spawning child process")?;
    let pid = child.id();

    {
        let mut st = ctx.jobs.lock().unwrap();
        st.active_pid = Some(pid);
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let jobs_out = Arc::clone(&ctx.jobs);
    let h_out = std::thread::spawn(move || {
        if let Some(out) = stdout {
            let reader = BufReader::new(out);
            for line in reader.lines().map_while(Result::ok) {
                let level = if line.starts_with("[OK]") {
                    "ok"
                } else if line.starts_with("[WARN]") {
                    "info"
                } else {
                    "stdout"
                };
                jobs_out.lock().unwrap().push_log(level, &line);
            }
        }
    });

    let jobs_err = Arc::clone(&ctx.jobs);
    let h_err = std::thread::spawn(move || {
        if let Some(err) = stderr {
            let reader = BufReader::new(err);
            for line in reader.lines().map_while(Result::ok) {
                jobs_err.lock().unwrap().push_log("err", &line);
            }
        }
    });

    let status = child.wait()?;
    let _ = h_out.join();
    let _ = h_err.join();

    {
        let mut st = ctx.jobs.lock().unwrap();
        st.active_pid = None;
    }

    Ok(status.code().unwrap_or(-1))
}

fn make_agent_command(
    root: &Path,
    agent_id: &str,
    prompt: &str,
    custom_template: &str,
    auto_approve: bool,
) -> Result<Command> {
    match agent_id {
        "claude" => {
            let loc = resolve_cli("claude")
                .context("Claude Code CLI ('claude') 를 PATH에서 찾을 수 없습니다. 설치 후 다시 시도하거나 상단에서 다른 에이전트를 선택하세요.")?;
            let mut args = vec!["-p".to_string(), prompt.to_string()];
            if auto_approve {
                args.push("--dangerously-skip-permissions".to_string());
            }
            Ok(build_cli_command(&loc, &args, root))
        }
        "agy" => {
            let loc = resolve_cli("agy")
                .or_else(|| resolve_cli("antigravity"))
                .context("Antigravity CLI ('agy') 를 PATH에서 찾을 수 없습니다. 외부 터미널이나 다른 에이전트를 사용하세요.")?;
            let args = vec!["-p".to_string(), prompt.to_string()];
            Ok(build_cli_command(&loc, &args, root))
        }
        "codex" => {
            let loc = resolve_cli("codex")
                .context("Codex CLI ('codex') 를 PATH에서 찾을 수 없습니다.")?;
            let mut args = vec!["exec".to_string()];
            if auto_approve {
                args.push("--full-auto".to_string());
            }
            args.push(prompt.to_string());
            Ok(build_cli_command(&loc, &args, root))
        }
        "gemini" => {
            let loc = resolve_cli("gemini")
                .context("Gemini CLI ('gemini') 를 PATH에서 찾을 수 없습니다.")?;
            let mut args = vec!["-p".to_string(), prompt.to_string()];
            if auto_approve {
                args.push("--yolo".to_string());
            }
            Ok(build_cli_command(&loc, &args, root))
        }
        "custom" => {
            let tpl = custom_template.trim();
            if tpl.is_empty() {
                anyhow::bail!("커스텀 에이전트 CLI 템플릿이 비어 있습니다. 예: my-agent -p \"{{prompt}}\"");
            }
            let escaped = prompt.replace('"', "\\\"");
            let full_cmd = if tpl.contains("{prompt}") {
                tpl.replace("{prompt}", &escaped)
            } else {
                format!("{} \"{}\"", tpl, escaped)
            };
            let mut cmd = if cfg!(windows) {
                let mut c = Command::new("cmd.exe");
                c.args(["/C", &full_cmd]);
                c
            } else {
                let mut c = Command::new("sh");
                c.args(["-c", &full_cmd]);
                c
            };
            cmd.current_dir(root);
            configure_no_window(&mut cmd);
            Ok(cmd)
        }
        other => anyhow::bail!("알 수 없는 에이전트 ID: {}", other),
    }
}

fn find_python_bin(root: &Path) -> String {
    let venv_cand = if cfg!(windows) {
        root.join(".venv/Scripts/python.exe")
    } else {
        root.join(".venv/bin/python3")
    };
    if venv_cand.is_file() {
        return venv_cand.to_string_lossy().to_string();
    }
    if cfg!(windows) {
        if resolve_cli("python").is_some() {
            return "python".to_string();
        }
    }
    "python3".to_string()
}

fn run_job_thread(ctx: Arc<SharedCtx>, req: RunJobRequest, label: String, job_id: u64) {
    let self_step = |args: &[&str]| -> Command {
        let mut c = Command::new(&ctx.exe_path);
        c.args(args).current_dir(&ctx.root);
        configure_no_window(&mut c);
        c
    };

    let mut steps: Vec<(&str, Command)> = Vec::new();
    let settings = load_settings(&ctx.root);
    let agent_id = req
        .agent_id
        .clone()
        .unwrap_or_else(|| settings.preferred_agent.clone());
    let custom_tpl = req
        .custom_template
        .clone()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| settings.custom_agent_template.clone());
    let auto_approve = req.auto_approve.unwrap_or(true);

    let build_result: Result<()> = (|| {
        match req.action.as_str() {
            "demo" => {
                steps.push(("샘플 사진 & BGM 생성", self_step(&["demo-assets"])));
                steps.push(("오디오 비트 분석", self_step(&["analyze-audio", "--sync-public"])));
                steps.push(("미디어 SIMD 인덱싱", self_step(&["index-media"])));
                steps.push(("타임라인 검증", self_step(&["validate"])));
                steps.push(("720p 데모 영상 렌더링", self_step(&["render", "--mode", "draft"])));
            }
            "analyze" => {
                steps.push(("미디어 SIMD 인덱싱", self_step(&["index-media"])));
                steps.push(("오디오 비트 분석", self_step(&["analyze-audio", "--sync-public"])));
            }
            "index" => {
                steps.push(("미디어 SIMD 인덱싱", self_step(&["index-media"])));
            }
            "audio" => {
                steps.push(("오디오 비트 분석", self_step(&["analyze-audio", "--sync-public"])));
            }
            "validate" => {
                steps.push(("타임라인 검증", self_step(&["validate"])));
            }
            "render-draft" => {
                steps.push(("720p 드래프트 렌더링", self_step(&["render", "--mode", "draft"])));
            }
            "render-final" => {
                if req.nvenc.unwrap_or(true) {
                    steps.push((
                        "1080p60 최종 렌더링 (NVENC)",
                        self_step(&["render", "--mode", "final", "--nvenc"]),
                    ));
                } else {
                    steps.push(("1080p60 최종 렌더링", self_step(&["render", "--mode", "final"])));
                }
            }
            "render-still" => {
                let sec_str = format!("{:.2}", req.sec.unwrap_or(2.5));
                let mut c = Command::new(&ctx.exe_path);
                c.args(["render", "--mode", "still", "--sec", &sec_str, "--out", "out/still_preview.png"])
                    .current_dir(&ctx.root);
                configure_no_window(&mut c);
                steps.push(("스틸 프레임 캡처", c));
            }
            "studio" => {
                steps.push(("Remotion Studio 실행", self_step(&["render", "--mode", "studio"])));
            }
            "cutout" => {
                let file = req
                    .file
                    .as_deref()
                    .and_then(sanitize_filename)
                    .context("누끼를 추출할 파일명이 유효하지 않습니다.")?;
                let in_path = ctx.root.join("input/media").join(&file);
                if !in_path.is_file() {
                    anyhow::bail!("미디어 파일을 찾을 수 없습니다: {}", in_path.display());
                }
                let py = find_python_bin(&ctx.root);
                let mut c = Command::new(py);
                c.args([
                    "scripts/cutout.py",
                    "--input",
                    &in_path.to_string_lossy(),
                    "--outline-px",
                    "0",
                ])
                .current_dir(&ctx.root);
                configure_no_window(&mut c);
                steps.push(("RTX GPU 배경 제거 누끼", c));
            }
            "agent" => {
                let prompt = req.prompt.as_deref().unwrap_or("").trim();
                if prompt.is_empty() {
                    anyhow::bail!("에이전트 프롬프트가 비어 있습니다.");
                }
                let c = make_agent_command(&ctx.root, &agent_id, prompt, &custom_tpl, auto_approve)?;
                steps.push(("에이전트 작업", c));
            }
            "full-pipeline" => {
                let prompt = req.prompt.as_deref().unwrap_or(
                    "input/brief.md, work/media_manifest.json, work/audio_map.json 및 work/sheets/ 를 확인해서 감성 회고영상 video-engine/src/data/timeline.json 을 완성해줘.",
                );
                steps.push(("1/5 미디어 인덱싱", self_step(&["index-media"])));
                if !list_dir_files(&ctx.root.join("input/bgm")).is_empty() {
                    steps.push(("2/5 BGM 비트 분석", self_step(&["analyze-audio", "--sync-public"])));
                }
                let c = make_agent_command(&ctx.root, &agent_id, prompt, &custom_tpl, auto_approve)?;
                steps.push(("3/5 AI 에이전트 연출", c));
                steps.push(("4/5 타임라인 검증", self_step(&["validate"])));
                steps.push(("5/5 720p 드래프트 렌더링", self_step(&["render", "--mode", "draft"])));
            }
            other => anyhow::bail!("지원하지 않는 작업 타입: {}", other),
        }
        Ok(())
    })();

    let mut final_code: Option<i32> = None;
    let mut final_status = "succeeded".to_string();

    if let Err(e) = build_result {
        let mut st = ctx.jobs.lock().unwrap();
        st.push_log("err", &format!("[ERROR] {}", e));
        final_status = "failed".to_string();
        final_code = Some(-1);
    } else {
        for (step_name, cmd) in steps {
            if ctx.jobs.lock().unwrap().stop_requested {
                final_status = "stopped".to_string();
                break;
            }
            {
                ctx.jobs
                    .lock()
                    .unwrap()
                    .push_log("info", &format!("--- [단계 시작] {} ---", step_name));
            }
            match spawn_and_stream_command(cmd, &ctx) {
                Ok(0) => {
                    final_code = Some(0);
                }
                Ok(code) => {
                    let stopped = ctx.jobs.lock().unwrap().stop_requested;
                    final_code = Some(code);
                    if stopped {
                        final_status = "stopped".to_string();
                    } else {
                        final_status = "failed".to_string();
                        ctx.jobs.lock().unwrap().push_log(
                            "err",
                            &format!("[ERROR] '{}' 단계가 종료 코드 {} 로 실패했습니다.", step_name, code),
                        );
                    }
                    break;
                }
                Err(e) => {
                    final_status = "failed".to_string();
                    final_code = Some(-1);
                    ctx.jobs
                        .lock()
                        .unwrap()
                        .push_log("err", &format!("[ERROR] '{}' 실행 실패: {}", step_name, e));
                    break;
                }
            }
        }
    }

    let mut st = ctx.jobs.lock().unwrap();
    if final_status == "succeeded" {
        st.push_log("ok", &format!("[OK] 작업 완료: {}", label));
    }
    if let Some(rec) = &mut st.current_job {
        if rec.id == job_id {
            rec.status = final_status;
            rec.exit_code = final_code;
            rec.finished_elapsed_ms = Some(rec.started_at.elapsed().as_millis() as u64);
        }
    }
    st.active_pid = None;
    st.stop_requested = false;
}

fn handle_upload(req: &mut Request, target_dir: &Path) -> Response<Cursor<Vec<u8>>> {
    let raw_hdr = req
        .headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case("x-filename"))
        .map(|h| h.value.as_str().to_string())
        .unwrap_or_default();

    let decoded = urlencoding::decode(&raw_hdr)
        .map(|s| s.into_owned())
        .unwrap_or(raw_hdr);
    let Some(filename) = sanitize_filename(&decoded) else {
        return err_resp(400, "Invalid X-Filename header");
    };

    if let Err(e) = fs::create_dir_all(target_dir) {
        return err_resp(500, &format!("Failed creating directory: {}", e));
    }

    let dest = target_dir.join(&filename);
    let Ok(file) = File::create(&dest) else {
        return err_resp(500, "Failed creating output file");
    };
    let mut writer = BufWriter::new(file);
    let Ok(bytes) = std::io::copy(req.as_reader(), &mut writer) else {
        let _ = fs::remove_file(&dest);
        return err_resp(500, "Failed streaming upload body");
    };

    json_resp(
        200,
        json!({
            "ok": true,
            "name": filename,
            "sizeBytes": bytes
        }),
    )
}

fn read_json_body<T: for<'de> Deserialize<'de>>(req: &mut Request) -> Result<T> {
    let mut buf = Vec::new();
    req.as_reader()
        .take(10 * 1024 * 1024)
        .read_to_end(&mut buf)?;
    let parsed = serde_json::from_slice::<T>(&buf)?;
    Ok(parsed)
}

fn handle_nanobanana_generate(root: &Path, req: NanoBananaRequest) -> Result<Value> {
    let settings = load_settings(root);
    let api_key = req
        .api_key
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(String::from)
        .or_else(|| {
            let k = settings.gemini_api_key.trim();
            if k.is_empty() { None } else { Some(k.to_string()) }
        })
        .or_else(|| std::env::var("GEMINI_API_KEY").ok())
        .or_else(|| std::env::var("GOOGLE_API_KEY").ok())
        .context("Gemini API 키가 설정되지 않았습니다. 'API 키 설정'을 눌러 입력하거나 환경변수 GEMINI_API_KEY를 지정하세요.")?;

    let model = req
        .model
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(if settings.default_model.is_empty() {
            "gemini-2.5-flash-image"
        } else {
            &settings.default_model
        })
        .to_string();

    let aspect_ratio = req
        .aspect_ratio
        .as_deref()
        .unwrap_or("16:9")
        .trim()
        .to_string();

    let mut gen_cfg = json!({
        "responseModalities": ["TEXT", "IMAGE"]
    });
    if !aspect_ratio.is_empty() {
        gen_cfg["imageConfig"] = json!({ "aspectRatio": aspect_ratio });
    }

    let payload = json!({
        "contents": [{ "parts": [{ "text": req.prompt.trim() }] }],
        "generationConfig": gen_cfg
    });

    let work_dir = root.join("work");
    fs::create_dir_all(&work_dir)?;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let req_tmp = work_dir.join(format!(".nb_req_{}.json", ts));
    fs::write(&req_tmp, serde_json::to_vec(&payload)?)?;

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model, api_key
    );

    let curl_exe = if cfg!(windows) { "curl.exe" } else { "curl" };
    let mut cmd = Command::new(curl_exe);
    cmd.args([
        "-sS",
        "--max-time",
        "90",
        "-X",
        "POST",
        "-H",
        "Content-Type: application/json",
        "--data-binary",
        &format!("@{}", req_tmp.to_string_lossy()),
        &url,
    ]);
    configure_no_window(&mut cmd);
    let output = cmd.output();
    let _ = fs::remove_file(&req_tmp);

    let out = output.context("Gemini API 호출(curl)에 실패했습니다.")?;
    if !out.status.success() {
        anyhow::bail!(
            "curl 실행 실패: {}",
            String::from_utf8_lossy(&out.stderr)
        );
    }

    let resp_json: Value = serde_json::from_slice(&out.stdout)
        .context("Gemini API 응답을 JSON으로 파싱하지 못했습니다.")?;

    if let Some(err) = resp_json.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown Gemini API error");
        anyhow::bail!("Gemini API 오류: {}", msg);
    }

    let parts = resp_json
        .pointer("/candidates/0/content/parts")
        .and_then(|v| v.as_array())
        .context("Gemini 응답에 생성된 이미지 파트가 없습니다.")?;

    let mut found_data: Option<(String, String)> = None;
    for part in parts {
        let inline = part.get("inlineData").or_else(|| part.get("inline_data"));
        if let Some(obj) = inline {
            if let Some(b64) = obj.get("data").and_then(|v| v.as_str()) {
                let mime = obj
                    .get("mimeType")
                    .or_else(|| obj.get("mime_type"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("image/png")
                    .to_string();
                found_data = Some((mime, b64.to_string()));
                break;
            }
        }
    }

    let (mime, b64) = found_data.context("응답에서 이미지 데이터를 찾지 못했습니다.")?;
    let bytes = BASE64_STD.decode(b64.as_bytes()).context("Base64 디코딩 실패")?;
    let ext = if mime.contains("jpeg") || mime.contains("jpg") {
        "jpg"
    } else if mime.contains("webp") {
        "webp"
    } else {
        "png"
    };

    let is_cutout = req.target.as_deref() == Some("cutouts");
    let (dest_dir, scope) = if is_cutout {
        (root.join("video-engine/public/cutouts"), "cutouts")
    } else {
        (root.join("input/media"), "media")
    };
    fs::create_dir_all(&dest_dir)?;

    let filename = format!("nb_{}.{}", ts, ext);
    fs::write(dest_dir.join(&filename), &bytes)?;

    Ok(json!({
        "ok": true,
        "filename": filename,
        "target": scope,
        "model": model,
        "url": format!("/api/file/{}/{}", scope, urlencoding::encode(&filename))
    }))
}

fn dispatch(mut req: Request, ctx: &Arc<SharedCtx>) {
    let raw_url = req.url().to_string();
    let (path, query) = raw_url
        .split_once('?')
        .map(|(p, q)| (p.to_string(), q.to_string()))
        .unwrap_or((raw_url, String::new()));

    // Static GUI assets
    if req.method() == &Method::Get {
        match path.as_str() {
            "/" | "/index.html" => {
                let _ = req.respond(bytes_resp(200, "text/html; charset=utf-8", INDEX_HTML.as_bytes()));
                return;
            }
            "/styles.css" => {
                let _ = req.respond(bytes_resp(200, "text/css; charset=utf-8", STYLES_CSS.as_bytes()));
                return;
            }
            "/app.js" => {
                let _ = req.respond(bytes_resp(200, "application/javascript; charset=utf-8", APP_JS.as_bytes()));
                return;
            }
            "/assets/logo.png" => {
                let _ = req.respond(bytes_resp(200, "image/png", LOGO_PNG));
                return;
            }
            "/assets/studio_hero.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", STUDIO_HERO_JPG));
                return;
            }
            "/assets/theme_blue_letter.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", THEME_BLUE_LETTER_JPG));
                return;
            }
            "/assets/theme_warm_retreat.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", THEME_WARM_RETREAT_JPG));
                return;
            }
            "/assets/theme_sunny_travel.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", THEME_SUNNY_TRAVEL_JPG));
                return;
            }
            "/assets/theme_autumn_memory.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", THEME_AUTUMN_MEMORY_JPG));
                return;
            }
            _ => {}
        }
    }

    // File byte-range streaming endpoint: /api/file/<scope>/<name>
    if (req.method() == &Method::Get || req.method() == &Method::Head)
        && path.starts_with("/api/file/")
    {
        let is_head = req.method() == &Method::Head;
        let rest = &path["/api/file/".len()..];
        if let Some((scope, enc_name)) = rest.split_once('/') {
            let decoded = urlencoding::decode(enc_name)
                .map(|s| s.into_owned())
                .unwrap_or_else(|_| enc_name.to_string());
            if let Some(filename) = sanitize_filename(&decoded) {
                let base = match scope {
                    "media" => Some(ctx.root.join("input/media")),
                    "bgm" => Some(ctx.root.join("input/bgm")),
                    "outputs" => Some(ctx.root.join("out")),
                    "sheets" => Some(ctx.root.join("work/sheets")),
                    "cutouts" => Some(ctx.root.join("video-engine/public/cutouts")),
                    "public-media" => Some(ctx.root.join("video-engine/public/media")),
                    "work" => Some(ctx.root.join("work")),
                    _ => None,
                };
                if let Some(dir) = base {
                    let resp = serve_file_with_range(&req, &dir.join(filename), is_head);
                    let _ = req.respond(resp);
                    return;
                }
            }
        }
        let _ = req.respond(err_resp(404, "Invalid file scope or filename"));
        return;
    }

    // REST API Routes
    let resp = match (req.method().clone(), path.as_str()) {
        (Method::Get, "/api/health") => {
            json_resp(200, json!({ "ok": true, "app": "recap-studio", "version": "2.0.0" }))
        }
        (Method::Get, "/api/status") => {
            let media_count = list_dir_files(&ctx.root.join("input/media")).len();
            let bgm_count = list_dir_files(&ctx.root.join("input/bgm")).len();
            let out_count = list_dir_files(&ctx.root.join("out")).len();
            let sheet_count = list_dir_files(&ctx.root.join("work/sheets")).len();
            let cutout_count = list_dir_files(&ctx.root.join("video-engine/public/cutouts")).len();
            let active_job = ctx.jobs.lock().unwrap().snapshot();
            json_resp(
                200,
                json!({
                    "ok": true,
                    "version": "2.0.0",
                    "workspaceRoot": ctx.root.to_string_lossy(),
                    "hasBrief": ctx.root.join("input/brief.md").is_file(),
                    "mediaCount": media_count,
                    "bgmCount": bgm_count,
                    "hasAudioMap": ctx.root.join("work/audio_map.json").is_file(),
                    "hasTimeline": ctx.root.join("video-engine/src/data/timeline.json").is_file(),
                    "outputCount": out_count,
                    "sheetCount": sheet_count,
                    "cutoutCount": cutout_count,
                    "gpuName": detect_gpu_name(),
                    "hasFfmpeg": resolve_cli("ffmpeg").is_some(),
                    "hasNode": resolve_cli("node").is_some() && ctx.root.join("video-engine/node_modules").is_dir(),
                    "activeJob": active_job
                }),
            )
        }
        (Method::Get, "/api/agents") => json_resp(200, json!({ "agents": list_agents() })),
        (Method::Get, "/api/brief") => {
            let b = parse_brief(&ctx.root);
            json_resp(200, serde_json::to_value(b).unwrap_or_default())
        }
        (Method::Post, "/api/brief") => match read_json_body::<BriefPatch>(&mut req) {
            Ok(patch) => {
                let mut cur = parse_brief(&ctx.root);
                if let Some(v) = patch.title { cur.title = v; }
                if let Some(v) = patch.main_title { cur.main_title = v; }
                if let Some(v) = patch.sub_title { cur.sub_title = v; }
                if let Some(v) = patch.date_location { cur.date_location = v; }
                if let Some(v) = patch.theme { cur.theme = v; }
                if let Some(v) = patch.tone { cur.tone = v; }
                if let Some(v) = patch.opening_text { cur.opening_text = v; }
                if let Some(v) = patch.ending_text { cur.ending_text = v; }
                if let Some(v) = patch.key_scenes { cur.key_scenes = v; }
                if let Some(v) = patch.audio_note { cur.audio_note = v; }
                let md = serialize_brief(&cur);
                let _ = fs::create_dir_all(ctx.root.join("input"));
                match fs::write(ctx.root.join("input/brief.md"), md) {
                    Ok(_) => json_resp(200, json!({ "ok": true })),
                    Err(e) => err_resp(500, &format!("Failed writing brief.md: {}", e)),
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Get, "/api/media") => {
            let files: Vec<Value> = list_dir_files(&ctx.root.join("input/media"))
                .into_iter()
                .filter_map(|(name, size, _)| {
                    let ext = Path::new(&name)
                        .extension()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    let kind = if is_video_ext(&ext) {
                        "video"
                    } else if is_image_ext(&ext) {
                        "image"
                    } else {
                        return None;
                    };
                    Some(json!({
                        "name": name,
                        "sizeBytes": size,
                        "kind": kind,
                        "url": format!("/api/file/media/{}", urlencoding::encode(&name))
                    }))
                })
                .collect();
            json_resp(200, json!({ "files": files }))
        }
        (Method::Post, "/api/upload/media") => handle_upload(&mut req, &ctx.root.join("input/media")),
        (Method::Delete, p) if p.starts_with("/api/media/") => {
            let raw_name = &p["/api/media/".len()..];
            let dec = urlencoding::decode(raw_name).map(|s| s.into_owned()).unwrap_or_default();
            if let Some(name) = sanitize_filename(&dec) {
                let target = ctx.root.join("input/media").join(&name);
                match fs::remove_file(&target) {
                    Ok(_) => json_resp(200, json!({ "ok": true })),
                    Err(e) => err_resp(404, &format!("Delete failed: {}", e)),
                }
            } else {
                err_resp(400, "Invalid filename")
            }
        }
        (Method::Get, "/api/bgm") => {
            let files: Vec<Value> = list_dir_files(&ctx.root.join("input/bgm"))
                .into_iter()
                .filter_map(|(name, size, _)| {
                    let ext = Path::new(&name)
                        .extension()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    if !is_audio_ext(&ext) {
                        return None;
                    }
                    Some(json!({
                        "name": name,
                        "sizeBytes": size,
                        "url": format!("/api/file/bgm/{}", urlencoding::encode(&name))
                    }))
                })
                .collect();
            json_resp(200, json!({ "files": files }))
        }
        (Method::Post, "/api/upload/bgm") => handle_upload(&mut req, &ctx.root.join("input/bgm")),
        (Method::Delete, p) if p.starts_with("/api/bgm/") => {
            let raw_name = &p["/api/bgm/".len()..];
            let dec = urlencoding::decode(raw_name).map(|s| s.into_owned()).unwrap_or_default();
            if let Some(name) = sanitize_filename(&dec) {
                let target = ctx.root.join("input/bgm").join(&name);
                match fs::remove_file(&target) {
                    Ok(_) => json_resp(200, json!({ "ok": true })),
                    Err(e) => err_resp(404, &format!("Delete failed: {}", e)),
                }
            } else {
                err_resp(400, "Invalid filename")
            }
        }
        (Method::Get, "/api/audio-map") => {
            let p = ctx.root.join("work/audio_map.json");
            if let Ok(raw) = fs::read_to_string(&p) {
                if let Ok(data) = serde_json::from_str::<Value>(&raw) {
                    let _ = req.respond(json_resp(200, json!({ "exists": true, "data": data })));
                    return;
                }
            }
            json_resp(200, json!({ "exists": false, "data": Value::Null }))
        }
        (Method::Get, "/api/sheets") => {
            let sheets: Vec<Value> = list_dir_files(&ctx.root.join("work/sheets"))
                .into_iter()
                .filter(|(n, _, _)| {
                    let l = n.to_ascii_lowercase();
                    l.ends_with(".jpg") || l.ends_with(".jpeg") || l.ends_with(".png")
                })
                .map(|(name, _, _)| {
                    json!({
                        "name": name,
                        "url": format!("/api/file/sheets/{}", urlencoding::encode(&name))
                    })
                })
                .collect();
            json_resp(200, json!({ "sheets": sheets }))
        }
        (Method::Get, "/api/outputs") => {
            let mut rows = list_dir_files(&ctx.root.join("out"));
            rows.sort_by(|a, b| b.2.cmp(&a.2));
            let files: Vec<Value> = rows
                .into_iter()
                .filter_map(|(name, size, mtime)| {
                    let ext = Path::new(&name)
                        .extension()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    let kind = if is_video_ext(&ext) {
                        "video"
                    } else if is_image_ext(&ext) {
                        "image"
                    } else {
                        return None;
                    };
                    Some(json!({
                        "name": name,
                        "sizeBytes": size,
                        "modifiedMs": mtime,
                        "kind": kind,
                        "url": format!("/api/file/outputs/{}", urlencoding::encode(&name))
                    }))
                })
                .collect();
            json_resp(200, json!({ "files": files }))
        }
        (Method::Get, "/api/cutouts") => {
            let files: Vec<Value> = list_dir_files(&ctx.root.join("video-engine/public/cutouts"))
                .into_iter()
                .filter(|(n, _, _)| {
                    let l = n.to_ascii_lowercase();
                    l.ends_with(".png") || l.ends_with(".jpg") || l.ends_with(".webp")
                })
                .map(|(name, size, _)| {
                    json!({
                        "name": name,
                        "sizeBytes": size,
                        "url": format!("/api/file/cutouts/{}", urlencoding::encode(&name))
                    })
                })
                .collect();
            json_resp(200, json!({ "files": files }))
        }
        (Method::Get, "/api/timeline") => {
            let tl_path = ctx.root.join("video-engine/src/data/timeline.json");
            if let Ok(raw) = fs::read_to_string(&tl_path) {
                if let Ok(tl) = serde_json::from_str::<Value>(&raw) {
                    let (valid, msg) = match validate_report(&ctx.root, &tl_path) {
                        Ok((_, m)) => (true, m),
                        Err(e) => (false, format!("[WARN] {}", e)),
                    };
                    let _ = req.respond(json_resp(
                        200,
                        json!({
                            "exists": true,
                            "timeline": tl,
                            "valid": valid,
                            "validationOutput": msg
                        }),
                    ));
                    return;
                }
            }
            json_resp(200, json!({ "exists": false, "timeline": Value::Null, "valid": false, "validationOutput": "" }))
        }
        (Method::Post, "/api/timeline") => match read_json_body::<Value>(&mut req) {
            Ok(tl_val) => {
                let tl_path = ctx.root.join("video-engine/src/data/timeline.json");
                if let Some(p) = tl_path.parent() {
                    let _ = fs::create_dir_all(p);
                }
                match serde_json::to_string_pretty(&tl_val) {
                    Ok(pretty) => {
                        if let Err(e) = fs::write(&tl_path, pretty) {
                            err_resp(500, &format!("Write failed: {}", e))
                        } else {
                            let (valid, msg) = match validate_report(&ctx.root, &tl_path) {
                                Ok((_, m)) => (true, m),
                                Err(e) => (false, format!("[ERROR] {}", e)),
                            };
                            json_resp(
                                200,
                                json!({
                                    "ok": valid,
                                    "valid": valid,
                                    "validationOutput": msg
                                }),
                            )
                        }
                    }
                    Err(e) => err_resp(400, &format!("Serialize error: {}", e)),
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/jobs/run") => match read_json_body::<RunJobRequest>(&mut req) {
            Ok(job_req) => {
                let mut st = ctx.jobs.lock().unwrap();
                let is_running = st
                    .current_job
                    .as_ref()
                    .map(|j| j.status == "running")
                    .unwrap_or(false);
                if is_running {
                    err_resp(409, "이미 실행 중인 작업이 있습니다. 중지 후 다시 시도하세요.")
                } else {
                    let job_id = st.next_job_id;
                    st.next_job_id += 1;
                    st.stop_requested = false;
                    let label = match job_req.action.as_str() {
                        "demo" => "데모 생성 & 720p 렌더".to_string(),
                        "analyze" => "Rust 미디어 + BGM 전체 분석".to_string(),
                        "index" => "Rust SIMD 미디어 인덱싱".to_string(),
                        "audio" => "Rust BGM 비트 분석".to_string(),
                        "validate" => "타임라인 검증".to_string(),
                        "render-draft" => "720p 드래프트 렌더링".to_string(),
                        "render-final" => "1080p60 최종 렌더링".to_string(),
                        "render-still" => "현재 프레임 스틸 캡처".to_string(),
                        "studio" => "Remotion Studio 실행".to_string(),
                        "cutout" => format!("RTX 누끼 ({})", job_req.file.as_deref().unwrap_or("")),
                        "agent" => format!(
                            "에이전트 실행 ({})",
                            job_req.agent_id.as_deref().unwrap_or("agent")
                        ),
                        "full-pipeline" => "원클릭 전체 자동 제작".to_string(),
                        other => other.to_string(),
                    };
                    st.current_job = Some(JobRecord {
                        id: job_id,
                        label: label.clone(),
                        status: "running".to_string(),
                        started_at: Instant::now(),
                        finished_elapsed_ms: None,
                        exit_code: None,
                    });
                    st.push_log("info", &format!("=== 작업 시작: {} ===", label));
                    drop(st);

                    let ctx_bg = Arc::clone(ctx);
                    let label_bg = label.clone();
                    std::thread::spawn(move || {
                        run_job_thread(ctx_bg, job_req, label_bg, job_id);
                    });

                    json_resp(200, json!({ "ok": true, "jobId": job_id, "label": label }))
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/jobs/stop") => {
            let pid_opt = {
                let mut st = ctx.jobs.lock().unwrap();
                st.stop_requested = true;
                st.push_log("err", "[WARN] 사용자가 작업 중지를 요청했습니다.");
                st.active_pid
            };
            if let Some(pid) = pid_opt {
                kill_pid(pid);
            }
            json_resp(200, json!({ "ok": true }))
        }
        (Method::Get, "/api/logs") => {
            let since = query
                .split('&')
                .find_map(|kv| kv.strip_prefix("since="))
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(0);
            let st = ctx.jobs.lock().unwrap();
            let lines: Vec<&LogLine> = st.logs.iter().filter(|l| l.seq >= since).collect();
            let next_seq = st.next_seq;
            let job = st.snapshot();
            json_resp(
                200,
                json!({
                    "nextSeq": next_seq,
                    "job": job,
                    "lines": lines
                }),
            )
        }
        (Method::Post, "/api/open-folder") => match read_json_body::<Value>(&mut req) {
            Ok(val) => {
                let target = val.get("target").and_then(|v| v.as_str()).unwrap_or("root");
                if target == "terminal" {
                    let res = if cfg!(windows) {
                        Command::new("cmd.exe")
                            .args([
                                "/C",
                                "start",
                                "powershell.exe",
                                "-NoExit",
                                "-Command",
                                &format!("Set-Location '{}'", ctx.root.display()),
                            ])
                            .spawn()
                    } else {
                        Command::new("x-terminal-emulator")
                            .current_dir(&ctx.root)
                            .spawn()
                    };
                    match res {
                        Ok(_) => json_resp(200, json!({ "ok": true })),
                        Err(e) => err_resp(500, &format!("터미널을 열지 못했습니다: {}", e)),
                    }
                } else {
                    let dir = match target {
                        "input" => ctx.root.join("input"),
                        "media" => ctx.root.join("input/media"),
                        "bgm" => ctx.root.join("input/bgm"),
                        "out" => ctx.root.join("out"),
                        _ => ctx.root.clone(),
                    };
                    let _ = fs::create_dir_all(&dir);
                    let res = if cfg!(windows) {
                        Command::new("explorer.exe").arg(&dir).spawn()
                    } else {
                        Command::new("xdg-open").arg(&dir).spawn()
                    };
                    match res {
                        Ok(_) => json_resp(200, json!({ "ok": true })),
                        Err(e) => err_resp(500, &format!("폴더 열기 실패: {}", e)),
                    }
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Get, "/api/settings") => {
            let s = load_settings(&ctx.root);
            json_resp(
                200,
                json!({
                    "hasApiKey": !s.gemini_api_key.trim().is_empty(),
                    "apiKeyMasked": mask_key(&s.gemini_api_key),
                    "defaultModel": s.default_model,
                    "customAgentTemplate": s.custom_agent_template,
                    "preferredAgent": s.preferred_agent
                }),
            )
        }
        (Method::Post, "/api/settings") => match read_json_body::<SettingsPatch>(&mut req) {
            Ok(patch) => {
                let mut s = load_settings(&ctx.root);
                if patch.clear_api_key.unwrap_or(false) {
                    s.gemini_api_key.clear();
                } else if let Some(k) = patch.gemini_api_key {
                    let t = k.trim();
                    if !t.is_empty() {
                        s.gemini_api_key = t.to_string();
                    }
                }
                if let Some(m) = patch.default_model {
                    if !m.trim().is_empty() {
                        s.default_model = m.trim().to_string();
                    }
                }
                if let Some(t) = patch.custom_agent_template {
                    s.custom_agent_template = t;
                }
                if let Some(a) = patch.preferred_agent {
                    s.preferred_agent = a;
                }
                match save_settings(&ctx.root, &s) {
                    Ok(_) => json_resp(200, json!({ "ok": true })),
                    Err(e) => err_resp(500, &format!("설정 저장 실패: {}", e)),
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/nanobanana/generate") => {
            match read_json_body::<NanoBananaRequest>(&mut req) {
                Ok(nb_req) => match handle_nanobanana_generate(&ctx.root, nb_req) {
                    Ok(v) => json_resp(200, v),
                    Err(e) => err_resp(400, &e.to_string()),
                },
                Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
            }
        }
        (Method::Post, "/api/shutdown") => {
            ctx.shutdown.store(true, Ordering::Relaxed);
            json_resp(200, json!({ "ok": true }))
        }
        _ => err_resp(404, "Endpoint not found"),
    };

    let _ = req.respond(resp);
}

fn open_browser_url(url: &str) {
    if cfg!(windows) {
        let mut c = Command::new("cmd.exe");
        c.args(["/C", "start", "", url]);
        configure_no_window(&mut c);
        let _ = c.spawn();
    } else {
        let _ = Command::new("xdg-open").arg(url).spawn();
    }
}

pub fn run_gui_server(root: &Path, port: u16, no_open: bool) -> Result<()> {
    let bind_addr = format!("127.0.0.1:{}", port);
    let server = Arc::new(
        Server::http(&bind_addr)
            .map_err(|e| anyhow::anyhow!("Failed binding {}: {}", bind_addr, e))?,
    );
    let url = format!("http://127.0.0.1:{}", port);
    println!("[OK] Recap Studio v2.0 GUI server running at {}", url);
    println!("     Workspace: {}", root.display());

    if !no_open {
        let url_open = url.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(250));
            open_browser_url(&url_open);
        });
    }

    let exe_path = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("recap-core"));
    let ctx = Arc::new(SharedCtx {
        root: root.to_path_buf(),
        exe_path,
        jobs: Arc::new(Mutex::new(JobState::new())),
        shutdown: Arc::new(AtomicBool::new(false)),
    });

    let mut handles = Vec::new();
    for _ in 0..6 {
        let srv = Arc::clone(&server);
        let ctx_w = Arc::clone(&ctx);
        handles.push(std::thread::spawn(move || loop {
            if ctx_w.shutdown.load(Ordering::Relaxed) {
                break;
            }
            match srv.recv_timeout(Duration::from_millis(200)) {
                Ok(Some(req)) => dispatch(req, &ctx_w),
                Ok(None) => {}
                Err(_) => break,
            }
        }));
    }

    for h in handles {
        let _ = h.join();
    }
    println!("[INFO] Recap Studio GUI server stopped.");
    Ok(())
}
