use std::collections::{BTreeMap, VecDeque};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, BufWriter, Cursor, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{bail, Context, Result};
use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

use crate::audio::run_analyze_playlist;
use crate::auto_timeline::run_auto_timeline;
use crate::custom_templates::{
    apply_custom_template, delete_custom_template, list_custom_templates, sanitize_slug,
    save_current_as_custom_template, sync_custom_registry,
};
use crate::templates::{
    aspect_dimensions, find_template, recommend_templates, TEMPLATE_CATALOG,
};
use crate::validate::validate_detailed;
use crate::win_dialog;

// Embedded Studio GUI assets (compiled directly into binary)
#[path="studio.rs"] mod studio;
const INDEX_HTML: &str = include_str!("../../gui/index.html");
const STYLES_CSS: &str = include_str!("../../gui/styles.css");
const APP_JS: &str = include_str!("../../gui/app.js");
const HELP_CATALOG_JSON: &str = include_str!("../../gui/help/catalog.json");
const HELP_COMPILED_JSON: &str = include_str!("../../gui/help/compiled.json");

fn is_help_capture_mode() -> bool {
    std::env::var("RECAP_HELP_CAPTURE").ok().as_deref() == Some("1")
}
const LOGO_PNG: &[u8] = include_bytes!("../../gui/assets/logo.png");
const STUDIO_HERO_JPG: &[u8] = include_bytes!("../../gui/assets/studio_hero.jpg");
const THEME_BLUE_LETTER_JPG: &[u8] = include_bytes!("../../gui/assets/theme_blue_letter.jpg");
const THEME_WARM_RETREAT_JPG: &[u8] = include_bytes!("../../gui/assets/theme_warm_retreat.jpg");
const THEME_SUNNY_TRAVEL_JPG: &[u8] = include_bytes!("../../gui/assets/theme_sunny_travel.jpg");
const THEME_AUTUMN_MEMORY_JPG: &[u8] = include_bytes!("../../gui/assets/theme_autumn_memory.jpg");
const TPL_BLUE_POSTCARD_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_blue_postcard.jpg");
const TPL_CINEMATIC_LETTERBOX_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_cinematic_letterbox.jpg");
const TPL_SUPER8_FILM_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_super8_film.jpg");
const TPL_REELS_BEAT_DROP_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_reels_beat_drop.jpg");
const TPL_EDITORIAL_MAGAZINE_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_editorial_magazine.jpg");
const TPL_DIARY_SCRAPBOOK_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_diary_scrapbook.jpg");
const TPL_WARM_WORSHIP_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_warm_worship.jpg");
const TPL_SUMMER_COASTAL_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_summer_coastal.jpg");
const TPL_CITY_NIGHT_NEON_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_city_night_neon.jpg");
const TPL_MINIMAL_LOOKBOOK_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_minimal_lookbook.jpg");
const TPL_PASTEL_WES_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_pastel_wes.jpg");
const TPL_DYNAMIC_HIGHLIGHTS_JPG: &[u8] = include_bytes!("../../gui/assets/tpl_dynamic_highlights.jpg");
const PRETENDARD_VARIABLE_WOFF2: &[u8] = include_bytes!("../../gui/assets/fonts/PretendardVariable.woff2");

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
    step_index: u32,
    step_total: u32,
    step_name: String,
    progress_pct: f64,
    eta_sec: Option<u64>,
    sub_detail: String,
    steps_list: Vec<String>,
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
    step_started_at: Instant,
    finished_elapsed_ms: Option<u64>,
    exit_code: Option<i32>,
    step_index: u32,
    step_total: u32,
    step_name: String,
    progress_pct: f64,
    eta_sec: Option<u64>,
    sub_detail: String,
    steps_list: Vec<String>,
}

pub(crate) fn parse_eta_tokens_sec(tail: &str) -> Option<u64> {
    let mut mins: u64 = 0;
    let mut secs: u64 = 0;
    let mut found = false;
    for tok in tail.split_whitespace() {
        let clean = tok.trim_matches(|c: char| !c.is_ascii_alphanumeric());
        if let Some(m) = clean.strip_suffix('m') {
            if let Ok(v) = m.parse::<u64>() {
                mins = v;
                found = true;
            }
        } else if let Some(h) = clean.strip_suffix('h') {
            if let Ok(v) = h.parse::<u64>() {
                mins += v * 60;
                found = true;
            }
        } else if let Some(s) = clean.strip_suffix('s') {
            if let Ok(v) = s.parse::<u64>() {
                secs = v;
                found = true;
            }
        }
    }
    if found { Some(mins * 60 + secs) } else { None }
}

pub(crate) fn parse_progress_from_log_line(line: &str) -> (Option<f64>, Option<u64>, Option<String>) {
    let trimmed = line.trim();
    if let Some(rest) = trimmed.strip_prefix("Bundling ") {
        let pct_str = rest.trim().trim_end_matches('%').trim();
        if let Ok(pct) = pct_str.parse::<f64>() {
            let clamped = pct.clamp(0.0, 100.0);
            return (
                Some(clamped * 0.12),
                None,
                Some(format!("영상 제작 준비 중 ({}%)", clamped.round() as u32)),
            );
        }
    }
    if let Some(pos) = trimmed.find("Rendered ") {
        let after = &trimmed[pos + "Rendered ".len()..];
        let frac_part = after.split(',').next().unwrap_or("").trim();
        if let Some((cur_s, tot_s)) = frac_part.split_once('/') {
            if let (Ok(cur), Ok(tot)) = (cur_s.trim().parse::<u64>(), tot_s.trim().parse::<u64>()) {
                if tot > 0 {
                    let ratio = (cur as f64 / tot as f64).clamp(0.0, 1.0);
                    let pct = 12.0 + ratio * 78.0;
                    let eta = after
                        .split_once("time remaining:")
                        .and_then(|(_, rem)| parse_eta_tokens_sec(rem));
                    return (
                        Some(pct),
                        eta,
                        Some(format!("영상 화면을 그리는 중 ({} / {} 장면 프레임)", cur, tot)),
                    );
                }
            }
        }
    }
    if let Some(pos) = trimmed.find("Encoded ") {
        let after = &trimmed[pos + "Encoded ".len()..];
        let frac_part = after.split_whitespace().next().unwrap_or("").trim();
        if let Some((cur_s, tot_s)) = frac_part.split_once('/') {
            if let (Ok(cur), Ok(tot)) = (cur_s.trim().parse::<u64>(), tot_s.trim().parse::<u64>()) {
                if tot > 0 {
                    let ratio = (cur as f64 / tot as f64).clamp(0.0, 1.0);
                    let pct = 92.0 + ratio * 7.5;
                    let remaining_est = if ratio > 0.05 && ratio < 0.99 { Some(((1.0 - ratio) * 8.0).ceil() as u64) } else { None };
                    return (
                        Some(pct),
                        remaining_est,
                        Some(format!("영상 파일로 마무리 합치는 중 ({}%)", (ratio * 100.0).round() as u32)),
                    );
                }
            }
        }
    }
    if trimmed.contains("index-media") || trimmed.contains("Contact sheet") {
        return (None, None, Some("올린 사진과 동영상 크기·초점을 정리하고 있어요".to_string()));
    }
    if trimmed.contains("analyze-audio") || trimmed.contains("BPM") {
        return (None, None, Some("배경음악의 박자와 분위기를 분석하고 있어요".to_string()));
    }
    if trimmed.contains("timeline.json valid") {
        return (Some(100.0), Some(0), Some("영상 구성 확인이 끝났어요".to_string()));
    }
    if trimmed.contains("[OK] Rendered") {
        return (Some(100.0), Some(0), Some("영상 렌더링을 완료했어요!".to_string()));
    }
    (None, None, None)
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
            text: cleaned.clone(),
        });

        if let Some(job) = &mut self.current_job {
            if job.status == "running" {
                let (sub_pct_opt, eta_opt, detail_opt) = parse_progress_from_log_line(&cleaned);
                if let Some(d) = detail_opt {
                    job.sub_detail = d;
                }
                if let Some(sub_pct) = sub_pct_opt {
                    let tot = job.step_total.max(1) as f64;
                    let idx = job.step_index.saturating_sub(1) as f64;
                    let step_start = (idx / tot) * 100.0;
                    let step_span = 100.0 / tot;
                    let blended = (step_start + step_span * (sub_pct / 100.0)).clamp(0.0, 99.5);
                    if blended > job.progress_pct {
                        job.progress_pct = blended;
                    }
                    if let Some(eta_s) = eta_opt {
                        job.eta_sec = Some(eta_s);
                    } else if sub_pct >= 12.0 && sub_pct < 99.0 {
                        let step_elapsed = job.step_started_at.elapsed().as_secs_f64();
                        if step_elapsed >= 2.5 {
                            let est = ((step_elapsed * (100.0 - sub_pct)) / sub_pct).round().clamp(1.0, 3600.0) as u64;
                            job.eta_sec = Some(est);
                        }
                    }
                } else if let Some(eta_s) = eta_opt {
                    job.eta_sec = Some(eta_s);
                }
            }
        }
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
            step_index: j.step_index,
            step_total: j.step_total,
            step_name: j.step_name.clone(),
            progress_pct: (j.progress_pct * 10.0).round() / 10.0,
            eta_sec: j.eta_sec,
            sub_detail: j.sub_detail.clone(),
            steps_list: j.steps_list.clone(),
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StudioSettings {
    #[serde(default)]
    gemini_api_key: String,
    #[serde(default)]
    openai_api_key: String,
    #[serde(default = "default_openai_image_model")]
    openai_image_model: String,
    #[serde(default = "default_nb_model")]
    default_model: String,
    #[serde(default)]
    custom_agent_template: String,
    #[serde(default = "default_preferred_agent")]
    preferred_agent: String,
    #[serde(default)]
    output_dir: String,
    #[serde(default)]
    output_name: String,
    #[serde(default)]
    bgm_playlist: Vec<String>,
    #[serde(default = "default_nb_auth_mode")]
    nb_auth_mode: String,
    #[serde(default = "default_project_id")]
    pub(crate) active_project_id: String,
    #[serde(default)]
    pub(crate) target_duration_sec: Option<f64>,
    #[serde(default = "default_template_id")]
    pub(crate) template_id: String,
    #[serde(default = "default_aspect_ratio")]
    pub(crate) aspect_ratio: String,
    /// 완성 영상 2패스 음량 자동 보정(-14 LUFS) 사용 여부
    #[serde(default = "default_true")]
    pub(crate) auto_loudnorm: bool,
    /// 첫 실행 도움말 온보딩 카드 닫음 여부
    #[serde(default)]
    pub(crate) help_onboarding_seen: bool,
}

impl Default for StudioSettings {
    fn default() -> Self {
        Self {
            gemini_api_key: String::new(),
            openai_api_key: String::new(),
            openai_image_model: default_openai_image_model(),
            default_model: default_nb_model(),
            custom_agent_template: String::new(),
            preferred_agent: default_preferred_agent(),
            output_dir: String::new(),
            output_name: String::new(),
            bgm_playlist: Vec::new(),
            nb_auth_mode: default_nb_auth_mode(),
            active_project_id: default_project_id(),
            target_duration_sec: None,
            template_id: default_template_id(),
            aspect_ratio: default_aspect_ratio(),
            auto_loudnorm: true,
            help_onboarding_seen: false,
        }
    }
}

fn default_true() -> bool {
    true
}

fn default_nb_model() -> String {
    "gemini-nano-banana-3".to_string()
}

fn default_openai_image_model() -> String {
    "gpt-image-2.5-sunburst".to_string()
}

fn default_preferred_agent() -> String {
    "claude".to_string()
}

fn default_nb_auth_mode() -> String {
    "antigravity".to_string()
}

fn default_project_id() -> String {
    "default".to_string()
}

fn default_template_id() -> String {
    "auto".to_string()
}

fn default_aspect_ratio() -> String {
    "16:9".to_string()
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProjectMeta {
    id: String,
    name: String,
    theme: String,
    #[serde(default = "default_template_id")]
    template_id: String,
    #[serde(default = "default_aspect_ratio")]
    aspect_ratio: String,
    target_duration_sec: Option<f64>,
    bgm_playlist: Vec<String>,
    output_name: String,
    media_count: usize,
    bgm_count: usize,
    has_timeline: bool,
    updated_at_ms: u64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BriefData {
    pub(crate) title: String,
    pub(crate) main_title: String,
    pub(crate) sub_title: String,
    pub(crate) date_location: String,
    pub(crate) theme: String,
    #[serde(default = "default_template_id")]
    pub(crate) template_id: String,
    #[serde(default = "default_aspect_ratio")]
    pub(crate) aspect_ratio: String,
    pub(crate) tone: String,
    pub(crate) opening_text: String,
    pub(crate) ending_text: String,
    pub(crate) key_scenes: String,
    pub(crate) audio_note: String,
    pub(crate) audio_mode: String,
    pub(crate) target_duration_sec: Option<f64>,
    pub(crate) bgm_start_sec: Option<f64>,
    pub(crate) duration_choice_confirmed: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BriefPatch {
    title: Option<String>,
    main_title: Option<String>,
    sub_title: Option<String>,
    date_location: Option<String>,
    theme: Option<String>,
    template_id: Option<String>,
    aspect_ratio: Option<String>,
    tone: Option<String>,
    opening_text: Option<String>,
    ending_text: Option<String>,
    key_scenes: Option<String>,
    audio_note: Option<String>,
    audio_mode: Option<String>,
    #[serde(default, deserialize_with = "present_value")]
    target_duration_sec: Option<Value>,
    #[serde(default, deserialize_with = "present_value")]
    bgm_start_sec: Option<Value>,
    duration_choice_confirmed: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsPatch {
    gemini_api_key: Option<String>,
    clear_api_key: Option<bool>,
    openai_api_key: Option<String>,
    clear_openai_api_key: Option<bool>,
    openai_image_model: Option<String>,
    default_model: Option<String>,
    custom_agent_template: Option<String>,
    preferred_agent: Option<String>,
    output_dir: Option<String>,
    output_name: Option<String>,
    nb_auth_mode: Option<String>,
    target_duration_sec: Option<Value>,
    template_id: Option<String>,
    aspect_ratio: Option<String>,
    auto_loudnorm: Option<bool>,
    help_onboarding_seen: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct AgentPromptOptions {
    audio_mode: Option<String>,
    target_duration_sec: Option<f64>,
    bgm_start_sec: Option<f64>,
    beat_sync: Option<bool>,
    auto_captions: Option<bool>,
    decorations: Option<bool>,
    cutout_highlight: Option<bool>,
    pace: Option<String>,
    template_id: Option<String>,
    aspect_ratio: Option<String>,
    custom_name: Option<String>,
    custom_autonomous: Option<bool>,
    custom_gen_art: Option<bool>,
    custom_auto_save: Option<bool>,
    skip_preview_render: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunJobRequest {
    action: String,
    agent_id: Option<String>,
    prompt: Option<String>,
    custom_template: Option<String>,
    auto_approve: Option<bool>,
    editorial_consent: Option<bool>,
    project_id: Option<String>,
    media_names: Option<Vec<String>>,
    bgm_names: Option<Vec<String>>,
    file: Option<String>,
    sec: Option<f64>,
    nvenc: Option<bool>,
    options: Option<AgentPromptOptions>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NanoBananaRequest {
    prompt: String,
    model: Option<String>,
    aspect_ratio: Option<String>,
    image_size: Option<String>,
    transparent: Option<bool>,
    target: Option<String>,
    auth_mode: Option<String>,
    provider: Option<String>,
    api_key: Option<String>,
    source_image: Option<String>,
    style_preset: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BulkDeleteRequest {
    #[serde(default)]
    names: Vec<String>,
    #[serde(default)]
    delete_all: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlaylistUpdateRequest {
    playlist: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectCreateRequest {
    name: String,
    theme: Option<String>,
    template_id: Option<String>,
    aspect_ratio: Option<String>,
    target_duration_sec: Option<f64>,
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
    version: String,
    auth_status: String,
    status_label: String,
    install_cmd: String,
    guide_anchor: String,
}

struct SharedCtx {
    root: PathBuf,
    exe_path: PathBuf,
    jobs: Arc<Mutex<JobState>>,
    shutdown: Arc<AtomicBool>,
}

pub(crate) fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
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

// Match the launcher's identities without exposing absolute user paths.
fn health_path_id(path: &Path) -> String {
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    crate::safe::revision(path.to_string_lossy().as_bytes())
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

pub(crate) fn sanitize_filename(raw: &str) -> Option<String> {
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

fn sanitize_project_id(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

fn guess_mime(path: &Path) -> &'static str {
    if path.extension().is_some_and(|e|e=="css"){return "text/css";}
    if path.extension().is_some_and(|e|e=="woff2"){return "font/woff2";}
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
        "svg" => "image/svg+xml",
        "gif" => "image/gif",
        "tiff" => "image/tiff",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "json" => "application/json; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn is_image_ext(ext: &str) -> bool {
    // Keep uploads, the consent list and the Rust indexer's IMAGE_EXTS in sync.
    matches!(ext, "jpg" | "jpeg" | "png" | "webp" | "bmp" | "tiff" | "heic" | "heif")
}

fn is_preview_image_ext(ext: &str) -> bool {
    // Existing manual scenes and outputs can still contain browser-playable GIFs.
    ext == "gif" || is_image_ext(ext)
}

fn is_video_ext(ext: &str) -> bool {
    matches!(ext, "mp4" | "mov" | "m4v" | "webm" | "mkv" | "avi")
}

fn is_audio_ext(ext: &str) -> bool {
    matches!(ext, "mp3" | "wav" | "m4a" | "flac" | "ogg" | "aac")
}

fn is_font_ext(ext: &str) -> bool {
    matches!(ext, "ttf" | "otf" | "woff2" | "woff")
}

fn font_format_for_ext(ext: &str) -> &'static str {
    match ext {
        "otf" => "opentype",
        "woff2" => "woff2",
        "woff" => "woff",
        _ => "truetype",
    }
}

fn custom_font_css_family(file_name: &str) -> String {
    let suffix: String = file_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' { c } else { '_' })
        .collect();
    format!("RecapFont_{}", suffix)
}

fn sanitize_font_upload_filename(raw_name: &str) -> Option<(String, String)> {
    let base = sanitize_filename(raw_name)?;
    let p = Path::new(&base);
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    if !is_font_ext(&ext) {
        return None;
    }
    let stem = p
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("custom_font")
        .trim();
    let display_label = if stem.is_empty() {
        base.clone()
    } else {
        stem.to_string()
    };

    let ascii_clean: String = stem
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else if c == ' ' || c == '.' {
                '_'
            } else {
                '\0'
            }
        })
        .filter(|&c| c != '\0')
        .collect();
    let all_ascii = stem
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '.' | '-' | '_'));

    let stored_stem = if all_ascii && !ascii_clean.trim_matches('_').is_empty() {
        ascii_clean.trim_matches('_').to_string()
    } else {
        let mut h: u64 = 0xcbf29ce484222325;
        for b in stem.as_bytes() {
            h ^= *b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
        let prefix: String = ascii_clean
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
            .take(16)
            .collect();
        if prefix.trim_matches('_').is_empty() {
            format!("font_{:08x}", (h & 0xffff_ffff) as u32)
        } else {
            format!("{}_{:08x}", prefix.trim_matches('_'), (h & 0xffff_ffff) as u32)
        }
    };

    Some((format!("{}.{}", stored_stem, ext), display_label))
}

fn load_fonts_meta(fonts_dir: &Path) -> BTreeMap<String, String> {
    let meta_path = fonts_dir.join("fonts_meta.json");
    let Ok(raw) = fs::read_to_string(meta_path) else {
        return BTreeMap::new();
    };
    serde_json::from_str::<BTreeMap<String, String>>(raw.trim_start_matches('\u{feff}'))
        .unwrap_or_default()
}

fn save_fonts_meta(fonts_dir: &Path, map: &BTreeMap<String, String>) -> Result<()> {
    fs::create_dir_all(fonts_dir)?;
    let body = serde_json::to_string_pretty(map)?;
    fs::write(fonts_dir.join("fonts_meta.json"), body)?;
    Ok(())
}

fn font_entry_json(file_name: &str, label: &str, size_bytes: u64) -> Value {
    let ext = Path::new(file_name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("ttf")
        .to_ascii_lowercase();
    json!({
        "id": format!("custom-font:{}", file_name),
        "fileName": file_name,
        "label": label,
        "familyName": custom_font_css_family(file_name),
        "format": font_format_for_ext(&ext),
        "ext": ext,
        "sizeBytes": size_bytes,
        "url": format!("/api/file/fonts/{}", urlencoding::encode(file_name))
    })
}

fn list_custom_fonts(root: &Path) -> Vec<Value> {
    let fonts_dir = root.join("video-engine/public/fonts");
    let meta = load_fonts_meta(&fonts_dir);
    list_dir_files(&fonts_dir)
        .into_iter()
        .filter_map(|(name, size, _)| {
            let ext = Path::new(&name)
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if !is_font_ext(&ext) {
                return None;
            }
            let fallback_stem = Path::new(&name)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&name)
                .to_string();
            let label = meta.get(&name).cloned().unwrap_or(fallback_stem);
            Some(font_entry_json(&name, &label, size))
        })
        .collect()
}

fn dir_has_newer_files(src_dir: &Path, ref_file: &Path) -> bool {
    let Ok(ref_meta) = fs::metadata(ref_file) else {
        return true;
    };
    let ref_mtime = ref_meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    if ref_mtime == 0 {
        return true;
    }
    list_dir_files(src_dir)
        .into_iter()
        .any(|(_, _, mt)| mt > ref_mtime)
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
            search_dirs.push(lb.join("Antigravity"));
            search_dirs.push(lb.join("Antigravity/bin"));
            search_dirs.push(lb.join("agy"));
            search_dirs.push(lb.join("agy/bin"));
            search_dirs.push(lb.join("Programs/Antigravity"));
            search_dirs.push(lb.join("Programs/Antigravity/bin"));
            search_dirs.push(lb.join("Programs/claude"));
            search_dirs.push(lb.join("Microsoft/WinGet/Links"));
            search_dirs.push(lb.join("Programs/nodejs"));
        }
        for key in ["ProgramFiles", "ProgramFiles(x86)"] {
            if let Ok(base) = std::env::var(key) {
                search_dirs.push(PathBuf::from(&base).join("nodejs"));
            }
        }
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let pb = PathBuf::from(&profile);
            search_dirs.push(pb.join(".local/bin"));
            search_dirs.push(pb.join(".claude/bin"));
            search_dirs.push(pb.join(".claude/local"));
            search_dirs.push(pb.join(".antigravity/bin"));
            search_dirs.push(pb.join(".gemini/antigravity/bin"));
            search_dirs.push(pb.join(".gemini/antigravity-cli/bin"));
        }
    } else if let Ok(home) = std::env::var("HOME") {
        let hb = PathBuf::from(&home);
        search_dirs.push(hb.join(".local/bin"));
        search_dirs.push(hb.join(".npm-global/bin"));
        search_dirs.push(hb.join(".antigravity/bin"));
        search_dirs.push(hb.join(".gemini/antigravity/bin"));
        search_dirs.push(hb.join(".gemini/antigravity-cli/bin"));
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

fn resolve_agy_cli() -> Option<CliLocation> {
    resolve_cli("agy")
}

fn resolve_ytdlp(root: &Path) -> Option<CliLocation> {
    let exe_name = if cfg!(windows) {
        "yt-dlp.exe"
    } else {
        "yt-dlp"
    };
    let local_bin = root.join("bin").join(exe_name);
    if local_bin.is_file() {
        return Some(CliLocation {
            path: local_bin.to_string_lossy().to_string(),
            is_cmd_script: false,
        });
    }
    let venv_bin = if cfg!(windows) {
        root.join(".venv/Scripts/yt-dlp.exe")
    } else {
        root.join(".venv/bin/yt-dlp")
    };
    if venv_bin.is_file() {
        return Some(CliLocation {
            path: venv_bin.to_string_lossy().to_string(),
            is_cmd_script: false,
        });
    }
    resolve_cli("yt-dlp")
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

fn build_claude_direct_command(loc: &CliLocation, args: &[String], cwd: &Path) -> (Command, String) {
    if cfg!(windows) && loc.is_cmd_script {
        if let Some(dir) = Path::new(&loc.path).parent() {
            let cli_js = dir.join("node_modules/@anthropic-ai/claude-code/cli.js");
            let local_node = dir.join("node.exe");
            let node_bin = if local_node.is_file() {
                Some(local_node.to_string_lossy().to_string())
            } else {
                resolve_cli("node").map(|n| n.path)
            };
            if cli_js.is_file() {
                if let Some(node_path) = node_bin {
                    let mut c = Command::new(&node_path);
                    c.arg(&cli_js).args(args);
                    c.current_dir(cwd);
                    c.env_remove("CLAUDECODE");
                    configure_no_window(&mut c);
                    let display = format!("{} {} {}", node_path, cli_js.display(), args.join(" "));
                    return (c, display);
                }
            }
        }
    }
    let mut c = build_cli_command(loc, args, cwd);
    c.env_remove("CLAUDECODE");
    let display = format!("{} {}", loc.path, args.join(" "));
    (c, display)
}

static AGENT_STATUS_CACHE: OnceLock<Mutex<Option<(Instant, Vec<AgentInfo>)>>> = OnceLock::new();

fn extract_semver_token(raw: &str) -> String {
    for tok in raw.split(|c: char| c.is_whitespace() || c == ',' || c == '(' || c == ')') {
        let trimmed = tok.trim().trim_start_matches('v').trim_matches('.');
        let parts: Vec<&str> = trimmed.split('.').collect();
        if parts.len() >= 2
            && parts.len() <= 4
            && parts.iter().all(|p| !p.is_empty() && p.chars().all(|ch| ch.is_ascii_digit()))
        {
            return trimmed.to_string();
        }
    }
    String::new()
}

fn detect_cli_version(loc: &CliLocation) -> String {
    let mut cmd = build_cli_command(loc, &["--version".to_string()], Path::new("."));
    cmd.stdin(Stdio::null());
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    let Ok(mut child) = cmd.spawn() else {
        return String::new();
    };
    let deadline = Instant::now() + Duration::from_millis(2500);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return String::new();
                }
                std::thread::sleep(Duration::from_millis(30));
            }
            Err(_) => return String::new(),
        }
    }
    if let Ok(out) = child.wait_with_output() {
        let mut combined = String::from_utf8_lossy(&out.stdout).to_string();
        combined.push(' ');
        combined.push_str(&String::from_utf8_lossy(&out.stderr));
        return extract_semver_token(&combined);
    }
    String::new()
}

fn has_nonempty_file(path: &Path, min_bytes: u64) -> bool {
    path.is_file() && fs::metadata(path).map(|m| m.len() > min_bytes).unwrap_or(false)
}

fn non_empty_env(key: &str) -> bool {
    std::env::var(key)
        .ok()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
}

fn detect_agent_auth(id: &str, root: Option<&Path>) -> (&'static str, &'static str) {
    let homes=find_home_dirs();
    let settings=root.map(load_settings);
    match id{
        "claude"|"codex"=>{
          if let Some(loc)=resolve_cli(id){
            let args=if id=="codex"{vec!["login".into(),"status".into()]}else{vec!["auth".into(),"status".into()]};
            let mut cmd=build_cli_command(&loc,&args,root.unwrap_or(Path::new(".")));
            if let Ok(mut child)=cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn(){
              let start=Instant::now();
              while start.elapsed()<Duration::from_secs(4){
               if let Ok(Some(code))=child.try_wait(){return if code.success(){("ready","연동 확인")}else{("login_needed","로그인 필요")}}
               std::thread::sleep(Duration::from_millis(50));
              }
              let _=child.kill();
            }
          }
          ("unknown","확인 대기")
        }
        "agy"=>("unknown","공식 앱에서 로그인 확인"),
        "gemini" => {
            // 2026-06-18 이후 개인 Google 계정 대신 GEMINI_API_KEY 사용 권장
            let has_key = non_empty_env("GEMINI_API_KEY")
                || settings
                    .as_ref()
                    .map(|s| !s.gemini_api_key.trim().is_empty())
                    .unwrap_or(false);
            let has_oauth = homes
                .iter()
                .any(|h| has_nonempty_file(&h.join(".gemini/oauth_creds.json"), 20));
            if has_key || has_oauth {
                ("ready", "설치됨")
            } else {
                ("api_key_needed", "API 키 필요")
            }
        }
        _ => ("custom", "사용자 지정"),
    }
}

fn demo_mock_agents() -> Vec<AgentInfo> {
    vec![
        AgentInfo {
            id: "claude".into(),
            name: "Claude Code".into(),
            command: "claude".into(),
            installed: true,
            resolved_path: "C:\\Users\\Demo\\.local\\bin\\claude.exe".into(),
            version: "2.1.12".into(),
            auth_status: "ready".into(),
            status_label: "설치됨 · v2.1.12".into(),
            install_cmd: "irm https://claude.ai/install.ps1 | iex".into(),
            guide_anchor: "11-agents#claude".into(),
        },
        AgentInfo {
            id: "agy".into(),
            name: "Antigravity".into(),
            command: "agy".into(),
            installed: true,
            resolved_path: "C:\\Users\\Demo\\AppData\\Local\\agy\\bin\\agy.cmd".into(),
            version: "0.8.4".into(),
            auth_status: "login_needed".into(),
            status_label: "로그인 필요".into(),
            install_cmd: "irm https://antigravity.google/cli/install.ps1 | iex".into(),
            guide_anchor: "11-agents#antigravity".into(),
        },
        AgentInfo {
            id: "codex".into(),
            name: "Codex CLI".into(),
            command: "codex".into(),
            installed: false,
            resolved_path: String::new(),
            version: String::new(),
            auth_status: "not_installed".into(),
            status_label: "설치 안 됨".into(),
            install_cmd: "powershell -ExecutionPolicy ByPass -c \"irm https://chatgpt.com/codex/install.ps1 | iex\"".into(),
            guide_anchor: "11-agents#codex".into(),
        },
        AgentInfo {
            id: "gemini".into(),
            name: "Gemini CLI".into(),
            command: "gemini".into(),
            installed: true,
            resolved_path: "C:\\Users\\Demo\\AppData\\Roaming\\npm\\gemini.cmd".into(),
            version: "0.18.0".into(),
            auth_status: "api_key_needed".into(),
            status_label: "API 키 필요".into(),
            install_cmd: "npm install -g @google/gemini-cli".into(),
            guide_anchor: "11-agents#gemini".into(),
        },
        AgentInfo {
            id: "custom".into(),
            name: "Custom CLI".into(),
            command: "custom".into(),
            installed: true,
            resolved_path: String::new(),
            version: String::new(),
            auth_status: "custom".into(),
            status_label: "사용자 지정".into(),
            install_cmd: String::new(),
            guide_anchor: "11-agents#custom".into(),
        },
    ]
}

fn list_agents(force_refresh: bool, root: Option<&Path>) -> Vec<AgentInfo> {
    if std::env::var("RECAP_MOCK_AGENTS").ok().as_deref() == Some("demo") {
        return demo_mock_agents();
    }

    let cache = AGENT_STATUS_CACHE.get_or_init(|| Mutex::new(None));
    if !force_refresh {
        if let Ok(guard) = cache.lock() {
            if let Some((ts, ref cached)) = *guard {
                if ts.elapsed() < Duration::from_secs(30) {
                    return cached.clone();
                }
            }
        }
    }

    let specs = [
        (
            "claude",
            "Claude Code",
            "claude",
            "irm https://claude.ai/install.ps1 | iex",
            "11-agents#claude",
        ),
        (
            "agy",
            "Antigravity",
            "agy",
            "irm https://antigravity.google/cli/install.ps1 | iex",
            "11-agents#antigravity",
        ),
        (
            "codex",
            "Codex CLI",
            "codex",
            "powershell -ExecutionPolicy ByPass -c \"irm https://chatgpt.com/codex/install.ps1 | iex\"",
            "11-agents#codex",
        ),
        (
            "gemini",
            "Gemini CLI",
            "gemini",
            "npm install -g @google/gemini-cli",
            "11-agents#gemini",
        ),
    ];
    let mut out = Vec::new();
    for (id, label, cmd_name, install_cmd, guide_anchor) in specs {
        let loc = if id == "agy" {
            resolve_agy_cli()
        } else {
            resolve_cli(cmd_name)
        };
        let installed = loc.is_some();
        let resolved_path = loc.as_ref().map(|l| l.path.clone()).unwrap_or_default();
        let version = loc.as_ref().map(detect_cli_version).unwrap_or_default();
        let (auth_status, status_label) = if !installed {
            ("not_installed".to_string(), "설치 안 됨".to_string())
        } else {
            let (st, base_lbl) = detect_agent_auth(id, root);
            let lbl = if st == "ready" && !version.is_empty() {
                format!("설치됨 · v{}", version)
            } else {
                base_lbl.to_string()
            };
            (st.to_string(), lbl)
        };
        out.push(AgentInfo {
            id: id.to_string(),
            name: label.to_string(),
            command: cmd_name.to_string(),
            installed,
            resolved_path,
            version,
            auth_status,
            status_label,
            install_cmd: install_cmd.to_string(),
            guide_anchor: guide_anchor.to_string(),
        });
    }
    out.push(AgentInfo {
        id: "custom".to_string(),
        name: "Custom CLI".to_string(),
        command: "custom".to_string(),
        installed: true,
        resolved_path: String::new(),
        version: String::new(),
        auth_status: "custom".to_string(),
        status_label: "사용자 지정".to_string(),
        install_cmd: String::new(),
        guide_anchor: "11-agents#custom".to_string(),
    });

    if let Ok(mut guard) = cache.lock() {
        *guard = Some((Instant::now(), out.clone()));
    }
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

pub(crate) fn load_settings(root: &Path) -> StudioSettings {
    let path = root.join("work/.studio_settings.json");
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut s) = serde_json::from_str::<StudioSettings>(&raw) {
            if s.default_model.trim().is_empty() {
                s.default_model = default_nb_model();
            }
            if s.nb_auth_mode.trim().is_empty() {
                s.nb_auth_mode = default_nb_auth_mode();
            }
            if s.active_project_id.trim().is_empty() {
                s.active_project_id = default_project_id();
            }
            return s;
        }
    }
    StudioSettings::default()
}

pub(crate) fn save_settings(root: &Path, settings: &StudioSettings) -> Result<()> {
    let path = root.join("work/.studio_settings.json");
    if let Some(p) = path.parent() {
        fs::create_dir_all(p)?;
    }
    crate::safe::atomic(&path, serde_json::to_string_pretty(settings)?)?;
    Ok(())
}

pub(crate) fn is_corrupted_path(s: &str) -> bool {
    s.chars().any(|c| c == '\u{FFFD}' || (c.is_control() && c != '\t'))
}

#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn decode_base64_utf8_path(raw: &[u8]) -> Option<String> {
    let b64_str = std::str::from_utf8(raw).ok()?.trim();
    if b64_str.is_empty() {
        return None;
    }
    let decoded = BASE64_STD.decode(b64_str.as_bytes()).ok()?;
    let path_str = String::from_utf8(decoded).ok()?;
    let cleaned = path_str.trim().trim_start_matches('\u{feff}').to_string();
    if cleaned.is_empty() || is_corrupted_path(&cleaned) {
        None
    } else {
        Some(cleaned)
    }
}

fn resolve_output_dir(root: &Path) -> PathBuf {
    let settings = load_settings(root);
    let trimmed = settings.output_dir.trim();
    if !trimmed.is_empty() && !is_corrupted_path(trimmed) {
        let p = PathBuf::from(trimmed);
        if fs::create_dir_all(&p).is_ok() {
            return p;
        }
    }
    let fallback = root.join("out");
    let _ = fs::create_dir_all(&fallback);
    fallback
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

fn strip_html_comments(s: &str) -> String {
    let mut res = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find("<!--") {
        res.push_str(&rest[..start]);
        if let Some(end) = rest[start + 4..].find("-->") {
            rest = &rest[start + 4 + end + 3..];
        } else {
            rest = "";
            break;
        }
    }
    res.push_str(rest);
    res
}

// 명시한 null(자동 맞춤)과 부분 수정 요청에서 빠진 필드를 구분한다.
fn present_value<'de, D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Option<Value>, D::Error> {
    Value::deserialize(d).map(Some)
}

fn extract_md_field(line: &str, marker: &str) -> Option<String> {
    if !line.contains(marker) {
        return None;
    }
    let idx = line.find(':')?;
    Some(strip_html_comments(&line[idx + 1..]).trim().to_string())
}

// 구버전 설치본의 기본 예시 brief.md와 완전히 일치할 때만 빈 템플릿으로 교체 (사용자 수정본 보존)
pub(crate) fn migrate_legacy_sample_brief(root: &Path) {
    let path = root.join("input/brief.md");
    let Ok(raw) = fs::read_to_string(&path) else {
        return;
    };
    let is_legacy_default = raw.trim_start_matches('\u{feff}').lines()
        .eq(include_str!("../fixtures/legacy-brief.md").lines());
    if is_legacy_default {
        let blank = BriefData {
            theme: "warm-retreat".to_string(),
            template_id: default_template_id(),
            aspect_ratio: default_aspect_ratio(),
            audio_mode: "duck".to_string(),
            ..Default::default()
        };
        let _ = crate::safe::atomic(&path, serialize_brief(&blank));
    }
}

const ALL_THEMES: &[&str] = &[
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

fn normalize_theme_name(v: &str) -> Option<&'static str> {
    let lo = v.trim().trim_matches('`').to_ascii_lowercase();
    ALL_THEMES.iter().copied().find(|t| lo.contains(t))
}

pub(crate) fn normalize_aspect_choice(v: &str) -> String {
    let t = v.split('(').next().unwrap_or(v).trim().trim_matches('`');
    for opt in ["9:16", "4:5", "1:1", "16:9"] {
        if t.contains(opt) {
            return opt.to_string();
        }
    }
    "16:9".to_string()
}

pub(crate) fn parse_brief(root: &Path) -> BriefData {
    let settings = load_settings(root);
    let path = root.join("input/brief.md");
    let raw = fs::read_to_string(&path).unwrap_or_default();
    let mut b = BriefData {
        theme: "warm-retreat".to_string(),
        template_id: if settings.template_id.trim().is_empty() {
            default_template_id()
        } else {
            settings.template_id.clone()
        },
        aspect_ratio: if settings.aspect_ratio.trim().is_empty() {
            default_aspect_ratio()
        } else {
            settings.aspect_ratio.clone()
        },
        audio_mode: "duck".to_string(),
        target_duration_sec: None,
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
            if let Some(t) = normalize_theme_name(chosen) {
                b.theme = t.to_string();
            }
        } else if let Some(v) = extract_md_field(trimmed, "**영상 템플릿") {
            in_key_scenes = false;
            let token = v
                .split('(')
                .next()
                .unwrap_or(&v)
                .trim()
                .trim_matches('`')
                .to_string();
            if !token.is_empty() {
                b.template_id = token;
            }
        } else if let Some(v) = extract_md_field(trimmed, "**화면 비율") {
            in_key_scenes = false;
            let chosen = v.split('(').next().unwrap_or(&v);
            b.aspect_ratio = normalize_aspect_choice(chosen);
        } else if let Some(v) = extract_md_field(trimmed, "**목표 영상 길이") {
            in_key_scenes = false;
            let digits: String = v.chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
            if let Ok(sec) = digits.parse::<f64>() {
                if sec >= 5.0 {
                    b.target_duration_sec = Some(sec);
                }
            } else if v.contains("자동") || v.contains("BGM") {
                b.target_duration_sec = None;
            }
        } else if let Some(v) = extract_md_field(trimmed, "**음악 시작 초") {
            b.bgm_start_sec = v.parse::<f64>().ok().filter(|s| s.is_finite() && *s >= 0.0);
        } else if let Some(v) = extract_md_field(trimmed, "**길이 선택 확인") {
            b.duration_choice_confirmed = (v == "full").then_some(v);
        } else if let Some(v) = extract_md_field(trimmed, "**대상 / 톤앤매너") {
            in_key_scenes = false;
            b.tone = v;
        } else if trimmed.starts_with("- 오프닝:") || trimmed.starts_with("오프닝:") {
            in_key_scenes = false;
            if let Some(idx) = trimmed.find(':') {
                let cleaned = strip_html_comments(&trimmed[idx + 1..]);
                b.opening_text = strip_wrapping_quotes(&cleaned);
            }
        } else if trimmed.starts_with("- 엔딩:") || trimmed.starts_with("엔딩:") {
            in_key_scenes = false;
            if let Some(idx) = trimmed.find(':') {
                let cleaned = strip_html_comments(&trimmed[idx + 1..]);
                b.ending_text = strip_wrapping_quotes(&cleaned);
            }
        } else if trimmed.contains("**꼭 들어가야 할 핵심 장면") {
            in_key_scenes = true;
        } else if let Some(v) = extract_md_field(trimmed, "**원본 영상 사운드") {
            in_key_scenes = false;
            b.audio_note = v.clone();
            if v.contains("끄기") || v.contains("음소거") || v.contains("mute") {
                b.audio_mode = "mute".to_string();
            } else if v.contains("크게") || v.contains("그대로") || v.contains("keep") {
                b.audio_mode = "keep".to_string();
            } else {
                b.audio_mode = "duck".to_string();
            }
        } else if in_key_scenes {
            if trimmed.starts_with("- **") {
                in_key_scenes = false;
            } else {
                let no_cmt = strip_html_comments(trimmed).trim().to_string();
                if !no_cmt.is_empty() && !no_cmt.contains("(핵심 장면 메모를 입력하세요)") {
                    key_lines.push(no_cmt);
                }
            }
        }
    }

    if b.target_duration_sec != Some(60.0) { b.bgm_start_sec = None; }
    b.key_scenes = key_lines.join("\n");
    b
}

pub(crate) fn serialize_brief(b: &BriefData) -> String {
    let key_scenes_formatted = if b.key_scenes.trim().is_empty() {
        "  <!-- 예: 1일차 출발 사진, 저녁 찬양 및 단체 사진 -->".to_string()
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

    let theme = normalize_theme_name(&b.theme).unwrap_or("warm-retreat");
    let tpl_id = if b.template_id.trim().is_empty() {
        "auto"
    } else {
        b.template_id.trim()
    };
    let aspect = normalize_aspect_choice(&b.aspect_ratio);

    let dur_line = match b.target_duration_sec {
        Some(sec) if sec >= 5.0 => format!("{}초 (BGM보다 짧더라도 이 길이에 맞춰 구성)", sec),
        _ => "자동 (배경음악 길이에 맞춤)".to_string(),
    };

    let mut dur_line = dur_line;
    if let Some(start) = b.bgm_start_sec {
        dur_line.push_str(&format!("\n- **음악 시작 초**: {}", start));
    }
    if b.duration_choice_confirmed.as_deref() == Some("full") {
        dur_line.push_str("\n- **길이 선택 확인**: full");
    }
    let audio_line = if !b.audio_note.trim().is_empty() {
        b.audio_note.trim().to_string()
    } else {
        match b.audio_mode.as_str() {
            "mute" => "동영상 원본 소리 끄기 (배경음악만 재생)".to_string(),
            "keep" => "동영상 현장 소리 크게 유지".to_string(),
            _ => "웃음소리나 찬양 현장음이 좋은 클립만 배경음악을 살짝 줄이고 살려주기 (duckBgm: true)".to_string(),
        }
    };

    format!(
        "# 회고 영상 브리프 (Brief)\n\n\
         > 아래 항목을 채운 뒤, Recap Studio GUI 또는 에이전트에서 `/recap-maker` 를 실행하세요.\n\n\
         - **주제 / 이벤트명**: {}\n\
         - **메인 타이틀 (영문 또는 짧은 문구)**: {}\n\
         - **서브 타이틀 (한글)**: {}\n\
         - **날짜 & 장소**: {}\n\
         - **원하는 분위기 / 테마 프리셋**: `{}`\n\
         - **영상 템플릿**: `{}`\n\
         - **화면 비율**: `{}`\n\
         - **목표 영상 길이**: {}\n\
         - **대상 / 톤앤매너**: {}\n\
         - **특별히 넣고 싶은 문구 / 성경 말씀 / 편지**:\n  \
           - 오프닝: \"{}\"\n  \
           - 엔딩: \"{}\"\n\
         - **꼭 들어가야 할 핵심 장면 / 사진**:\n\
         {}\n\
         - **원본 영상 사운드 유지 여부**: {}\n",
        b.title.trim(),
        b.main_title.trim(),
        b.sub_title.trim(),
        b.date_location.trim(),
        theme,
        tpl_id,
        aspect,
        dur_line,
        b.tone.trim(),
        b.opening_text.trim().replace('"', "'"),
        b.ending_text.trim().replace('"', "'"),
        key_scenes_formatted,
        audio_line
    )
}

pub(crate) fn list_dir_files(dir: &Path) -> Vec<(String, u64, u64)> {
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

fn clear_dir_non_hidden(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".gitkeep" || name == ".studio_settings.json" || name == ".webview-profile" {
            continue;
        }
        if p.is_file() {
            let _ = fs::remove_file(&p);
        } else if p.is_dir() {
            let _ = fs::remove_dir_all(&p);
        }
    }
}

fn collect_active_project_meta(root: &Path, id: &str, name_override: Option<String>) -> ProjectMeta {
    let settings = load_settings(root);
    let brief = parse_brief(root);
    let p_dir = root.join("projects").join(id);
    let existing_name = fs::read_to_string(p_dir.join("project.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<ProjectMeta>(&raw).ok())
        .map(|m| m.name)
        .filter(|n| !n.trim().is_empty());

    let name = name_override
        .or(existing_name)
        .unwrap_or_else(|| {
            if brief.title.trim().is_empty() {
                "기본 회고 프로젝트".to_string()
            } else {
                brief.title.trim().to_string()
            }
        });

    ProjectMeta {
        id: id.to_string(),
        name,
        theme: if brief.theme.is_empty() {
            "warm-retreat".to_string()
        } else {
            brief.theme
        },
        template_id: if !brief.template_id.trim().is_empty() {
            brief.template_id
        } else {
            settings.template_id
        },
        aspect_ratio: if !brief.aspect_ratio.trim().is_empty() {
            brief.aspect_ratio
        } else {
            settings.aspect_ratio
        },
        target_duration_sec: brief.target_duration_sec,
        bgm_playlist: settings.bgm_playlist,
        output_name: settings.output_name,
        media_count: list_dir_files(&root.join("input/media")).len(),
        bgm_count: list_dir_files(&root.join("input/bgm")).len(),
        has_timeline: root.join("video-engine/src/data/timeline.json").is_file(),
        updated_at_ms: now_ms(),
    }
}

fn ensure_default_project(root: &Path) -> StudioSettings {
    let settings = load_settings(root);
    let projects_root = root.join("projects");
    let _ = fs::create_dir_all(&projects_root);
    let p_dir = projects_root.join(&settings.active_project_id);
    let _ = fs::create_dir_all(&p_dir);
    let meta_path = p_dir.join("project.json");
    if !meta_path.is_file() {
        let meta = collect_active_project_meta(root, &settings.active_project_id, None);
        if let Ok(txt) = serde_json::to_string_pretty(&meta) {
            let _ = fs::write(&meta_path, txt);
        }
    }
    let _ = save_settings(root, &settings);
    settings
}

fn change_project(root:&Path,id:&str)->Result<ProjectMeta>{
 let current=load_settings(root).active_project_id;
 let p_dir=root.join("projects").join(id);
 if !p_dir.join("project.json").is_file(){bail!("프로젝트가 없습니다");}
 let old_meta=collect_active_project_meta(root,&current,None);
 crate::safe::atomic(&root.join("projects").join(&current).join("project.json"),serde_json::to_vec_pretty(&old_meta)?)?;
    let meta: ProjectMeta = fs::read_to_string(p_dir.join("project.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| collect_active_project_meta(root, id, None));

    let mut settings = load_settings(root);
    settings.active_project_id = id.to_string();
    settings.bgm_playlist = meta.bgm_playlist.clone();
    settings.target_duration_sec = meta.target_duration_sec;
    settings.output_name = meta.output_name.clone();
    if !meta.template_id.trim().is_empty() {
        settings.template_id = meta.template_id.clone();
    }
    if !meta.aspect_ratio.trim().is_empty() {
        settings.aspect_ratio = meta.aspect_ratio.clone();
    }
    crate::safe::switch(root,&current,id,||save_settings(root,&settings))?;
    Ok(meta)
}

fn list_all_projects(root: &Path) -> (String, Vec<ProjectMeta>) {
    let settings = ensure_default_project(root);
    let active_id = settings.active_project_id.clone();
    let projects_root = root.join("projects");
    let mut list = Vec::new();

    if let Ok(entries) = fs::read_dir(&projects_root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_dir() {
                continue;
            }
            let id = entry.file_name().to_string_lossy().to_string();
            if id == active_id {
                list.push(collect_active_project_meta(root, &id, None));
            } else {
                let mut meta: ProjectMeta = fs::read_to_string(p.join("project.json"))
                    .ok()
                    .and_then(|s| serde_json::from_str(&s).ok())
                    .unwrap_or_else(|| ProjectMeta {
                        id: id.clone(),
                        name: id.clone(),
                        theme: "warm-retreat".to_string(),
                        ..Default::default()
                    });
                meta.id = id.clone();
                meta.media_count = list_dir_files(&p.join("media")).len();
                meta.bgm_count = list_dir_files(&p.join("bgm")).len();
                meta.has_timeline = p.join("timeline.json").is_file();
                list.push(meta);
            }
        }
    }

    list.sort_by(|a, b| {
        (b.id == active_id)
            .cmp(&(a.id == active_id))
            .then_with(|| b.updated_at_ms.cmp(&a.updated_at_ms))
    });
    (active_id, list)
}

fn err_boxed(status: u16, msg: &str) -> Response<Box<dyn Read + Send>> {
    let body = serde_json::to_vec(&json!({ "ok": false, "error": msg })).unwrap_or_default();
    let len = body.len();
    Response::new(
        StatusCode(status),
        vec![header("Content-Type", "application/json; charset=utf-8")],
        Box::new(Cursor::new(body)) as Box<dyn Read + Send>,
        Some(len),
        None,
    )
    .with_chunked_threshold(usize::MAX)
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
                        Box::new(Cursor::new(Vec::new())) as Box<dyn Read + Send>,
                        Some(len as usize),
                        None,
                    )
                    .with_chunked_threshold(usize::MAX);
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
                    )
                    .with_chunked_threshold(usize::MAX);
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
    .with_chunked_threshold(usize::MAX)
}

const AGENT_TRIGGER: &str = "Read work/.agent_prompt.md and execute all instructions to write valid JSON directly to video-engine/src/data/timeline.json.";

fn write_agent_prompt_file(root: &Path, filename: &str, content: &str) -> Result<PathBuf> {
    let work_dir = root.join("work");
    fs::create_dir_all(&work_dir)?;
    let path = work_dir.join(filename);
    fs::write(&path, content.as_bytes())?;
    Ok(path)
}

fn spawn_and_stream_command(mut cmd: Command, ctx: &Arc<SharedCtx>) -> Result<i32> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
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
) -> Result<(Command, String)> {
    write_agent_prompt_file(root, ".agent_prompt.md", prompt)?;

    match agent_id {
        "claude" => {
            let loc = resolve_cli("claude")
                .context("Claude Code CLI ('claude') 를 PATH에서 찾을 수 없습니다. 설치 후 다시 시도하거나 상단에서 다른 에이전트를 선택하세요.")?;
            let mut args = vec!["-p".to_string(), AGENT_TRIGGER.to_string()];
            if auto_approve {
                args.push("--dangerously-skip-permissions".to_string());
            } else {
                args.push("--permission-mode".to_string());
                args.push("acceptEdits".to_string());
                args.push("--allowedTools".to_string());
                args.push("Read,Write,Edit,Glob,Grep".to_string());
            }
            Ok(build_claude_direct_command(&loc, &args, root))
        }
        "agy" => {
            let loc = resolve_agy_cli()
                .context("Antigravity CLI ('agy') 를 PATH에서 찾을 수 없습니다. Antigravity 터미널에서 'agy' 설치 또는 다른 에이전트를 선택하세요.")?;
            let mut args = vec!["-p".to_string(), AGENT_TRIGGER.to_string()];
            if auto_approve {
                args.push("--dangerously-skip-permissions".to_string());
            } else {
                args.push("--mode".to_string());
                args.push("accept-edits".to_string());
            }
            let display = format!("{} {}", loc.path, args.join(" "));
            Ok((build_cli_command(&loc, &args, root), display))
        }
        "codex" => {
            let loc = resolve_cli("codex")
                .context("Codex CLI ('codex') 를 PATH에서 찾을 수 없습니다.")?;
            let mut args = vec!["exec".to_string()];
            if auto_approve {
                args.push("--full-auto".to_string());
            } else {
                args.push("--sandbox".to_string());
                args.push("workspace-write".to_string());
            }
            args.push(AGENT_TRIGGER.to_string());
            let display = format!("{} {}", loc.path, args.join(" "));
            Ok((build_cli_command(&loc, &args, root), display))
        }
        "gemini" => {
            let loc = resolve_cli("gemini")
                .context("Gemini CLI ('gemini') 를 PATH에서 찾을 수 없습니다.")?;
            let mut args = vec!["-p".to_string(), AGENT_TRIGGER.to_string()];
            if auto_approve {
                args.push("--yolo".to_string());
            } else {
                args.push("--approval-mode".to_string());
                args.push("auto_edit".to_string());
            }
            let display = format!("{} {}", loc.path, args.join(" "));
            Ok((build_cli_command(&loc, &args, root), display))
        }
        "custom" => {
            let tpl = custom_template.trim();
            if tpl.is_empty() {
                anyhow::bail!("커스텀 에이전트 CLI 템플릿이 비어 있습니다. 예: my-agent -p \"{{prompt}}\"");
            }
            let full_cmd = if tpl.contains("{prompt}") {
                tpl.replace("{prompt}", AGENT_TRIGGER)
            } else {
                format!("{} \"{}\"", tpl, AGENT_TRIGGER)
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
            Ok((cmd, full_cmd))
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
    if cfg!(windows) && resolve_cli("python").is_some() {
        return "python".to_string();
    }
    "python3".to_string()
}

fn compose_agent_prompt(
    root: &Path,
    user_prompt: &str,
    options: Option<&AgentPromptOptions>,
) -> String {
    let settings = load_settings(root);
    let brief = parse_brief(root);
    let target_sec = brief.target_duration_sec;

    let req_tpl = options
        .and_then(|o| o.template_id.as_deref())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if !brief.template_id.trim().is_empty() {
                brief.template_id.trim()
            } else {
                settings.template_id.trim()
            }
        });

    let req_aspect = options
        .and_then(|o| o.aspect_ratio.as_deref())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if !brief.aspect_ratio.trim().is_empty() {
                brief.aspect_ratio.trim()
            } else {
                settings.aspect_ratio.trim()
            }
        });

    let analysis = if req_tpl.is_empty() || req_tpl == "auto" || req_aspect.is_empty() || req_aspect == "auto" {
        Some(recommend_templates(root))
    } else {
        None
    };

    let resolved_tpl_id = if req_tpl.is_empty() || req_tpl == "auto" {
        analysis
            .as_ref()
            .map(|a| a.recommended_template_id.as_str())
            .unwrap_or("blue-postcard")
            .to_string()
    } else {
        req_tpl.to_string()
    };
    let spec = find_template(&resolved_tpl_id);

    let resolved_aspect_raw = if req_aspect.is_empty() || req_aspect == "auto" {
        analysis
            .as_ref()
            .map(|a| a.recommended_aspect.as_str())
            .unwrap_or("16:9")
            .to_string()
    } else {
        req_aspect.to_string()
    };
    let (aspect_str, vid_w, vid_h) = aspect_dimensions(&resolved_aspect_raw);

    let mut rules = vec![
        "필수 동작: 설명문이나 코드 블록을 채팅으로만 답하지 말고, 파일 작성/수정 도구로 반드시 `video-engine/src/data/timeline.json` 파일을 직접 저장하세요. 저장 후 `recap-core validate` 를 통과해야 합니다.".to_string(),
        "참고 자료: `input/brief.md`, `work/media_manifest.json`, `work/audio_map.json`, `work/sheets/` 이미지를 먼저 읽으세요. 모든 `src`는 `work/media_manifest.json`의 `publicSrc`(예: `\"media/P01.jpg\"`)와 `work/audio_map.json`의 `publicSrc`(예: `\"bgm/bgm.wav\"`)만 사용해야 합니다.".to_string(),
        format!(
            "선택된 템플릿 및 화면 비율(필수 적용): `templateId`: \"{}\", `theme`: \"{}\", `lookPreset`: \"{}\", `aspectRatio`: \"{}\", `width`: {}, `height`: {}. 오프닝/본문/엔딩 씬도 선택한 템플릿({}) 분위기와 구성을 중심으로 연출하세요.",
            spec.id, spec.theme, spec.look_preset, aspect_str, vid_w, vid_h, spec.name_ko
        ),
        "다중 사진 씬(`postcard`, `polaroid-stack`, `notebook-outro`)에는 반드시 `\"photoLayout\": \"spread\"` 를 사용하여 사진이 서로 겹치지 않게 배치하세요.".to_string(),
        "제목·문구 규칙: `input/brief.md`의 메인 타이틀(영문)이 비어 있으면 억지 영문 문구(예: `blue / summer memories`)를 만들지 말고 영문 제목 줄을 생략하세요. GUI 예시 placeholder 문구나 사진 EXIF 계절과 어긋나는 계절 단어도 절대 넣지 마세요.".to_string(),
        "반복 제한 규칙(필수): 같은 원본 사진은 전체 최대 2회(가능하면 1회), 재등장 간격 최소 4장면 이상 유지하세요. 동영상은 겹치지 않는 구간에 한해 1회 추가 허용. 같은 제목·자막·카드 문구를 2개 이상 장면에 반복 금지, 같은 scene type 3연속 및 카드형(postcard/notebook-outro/kinetic-title/magazine-grid) 2연속 금지.".to_string(),
        "템포·전환 규칙: 사진 장면은 2.0~3.5초, 동영상 클립은 최대 6초(현장음 강조 `duckBgm: true`만 최대 10초)로 구성하세요. 전환은 하드 컷(`\"transitionIn\": \"none\"`)을 기본으로 비트(`beatsSec`)에 ±1프레임(약 0.03초) 안으로 맞추고, 부드러운 전환(`fade|wave|diagonal|light-leak`)은 섹션 경계(오프닝·장소 변경·엔딩)에만 전체 30% 이하로 쓰세요.".to_string(),
        "허용 스키마 요약 -> `type`: `single|split|postcard|polaroid-stack|cutout-hero|notebook-outro|film-strip|magazine-grid|kinetic-title|collage-grid` (주의: `full-bleed`가 아니라 `single`을 사용!), `transitionIn`: `none|fade|wave|diagonal|color-bars|light-leak`, `outerFrame`: `none|cream|navy|tilted-cream|cinema|filmstrip|minimal-white`, `lookPreset`: `clean|cinema-grade|vintage-35mm|bright-airy|moody-night|pastel-film`, 첫 씬 `titleOverlay`: `{title, subtitle, style: \"italic-serif\", position: \"center\", offsetX?, offsetY?}`, 자막 `caption`: `{text, position, style, offsetX?, offsetY?}`, 마지막 씬 `notebook-outro`: `{outroPhotos, closingLines, signature}` 또는 `kinetic-title`, 루트 `bgm`: `{src, startFromSec, volume, fadeInSec, fadeOutSec}` 및 다중곡 `bgmTracks`.".to_string(),
    ];

    let custom_fonts = list_custom_fonts(root);
    if !custom_fonts.is_empty() {
        let font_ids: Vec<String> = custom_fonts
            .iter()
            .filter_map(|f| {
                let id = f.get("id").and_then(|v| v.as_str())?;
                let lbl = f.get("label").and_then(|v| v.as_str()).unwrap_or(id);
                Some(format!("{} ({})", id, lbl))
            })
            .collect();
        if !font_ids.is_empty() {
            rules.push(format!(
                "사용자 업로드 폰트 사용 가능: `fontFamily` / `captionFontFamily` / `caption.fontFamily` / `titleOverlay.fontFamily` 에 {} 를 지정할 수 있습니다.",
                font_ids.join(", ")
            ));
        }
    }

    if let Some(sec) = target_sec {
        rules.push(format!("목표 영상 길이: 모든 씬 durationSec 의 합계가 약 {}초가 되도록 구성하세요.", sec));
        if let Some(start) = brief.bgm_start_sec {
            rules.push(format!("음악의 {}초부터 사용하고 beatsSec와 sections를 그만큼 앞당겨 컷을 맞추세요.", start));
        }
    } else {
        rules.push("배경음악 전체 길이에 맞춰 구성하세요. work/audio_map.json의 durationSec 전체를 사용하세요.".into());
    }

    if let Some(opts) = options {
        if opts.beat_sync.unwrap_or(true) {
            rules.push("work/audio_map.json 의 박자(beatsSec)와 곡 구간에 맞춰 컷 길이와 전환 타이밍을 조절하세요.".to_string());
        }
        if opts.auto_captions.unwrap_or(true) {
            rules.push("각 장면에 어울리는 1~2줄(20자 내외)의 감성 한국어 손글씨 자막(caption.text)과 오프닝/엔딩 문구를 작성하세요.".to_string());
        }
        if opts.decorations.unwrap_or(true) {
            rules.push("선택된 템플릿 스타일에 맞춰 엽서(postcard), 폴라로이드(polaroid-stack), 35mm 필름(film-strip), 매거진(magazine-grid), 콜라주(collage-grid), 키네틱(kinetic-title) 등 다양한 구성을 자연스럽게 섞어주세요.".to_string());
        }
        if opts.cutout_highlight.unwrap_or(false) {
            rules.push("video-engine/public/cutouts/ 에 누끼 PNG가 있으면 cutout-hero 씬으로 인물 강조 장면을 포함하세요.".to_string());
        }
        if let Some(pace) = opts.pace.as_deref() {
            match pace {
                "calm" => rules.push("전반적인 컷 길이를 여유롭고 차분하게(평균 3.5~5초) 서정적으로 편집하세요.".to_string()),
                "energetic" => rules.push("전반적인 컷 템포를 빠르고 경쾌하게(평균 1.8~3초) 리듬감 있게 편집하세요.".to_string()),
                _ => rules.push("기승전결 흐름에 맞춰 차분한 구간과 경쾌한 구간의 완급을 자연스럽게 조율하세요.".to_string()),
            }
        }
    }

    if !settings.bgm_playlist.is_empty() && settings.bgm_playlist.len() > 1 {
        rules.push(format!(
            "선택된 다중 BGM 목록({}곡)이 work/audio_map.json 의 tracks 와 timeline.json bgmTracks 에 반영되어 있으니 곡 전환 분위기에 맞춰 장면을 구성하세요.",
            settings.bgm_playlist.len()
        ));
    }

    format!(
        "{}\n\n[스튜디오 편집 지침]\n- {}",
        user_prompt.trim(),
        rules.join("\n- ")
    )
}

fn compose_level3_template_prompt(
    root: &Path,
    user_prompt: &str,
    options: Option<&AgentPromptOptions>,
) -> String {
    let settings = load_settings(root);
    let brief = parse_brief(root);
    let target_sec = brief.target_duration_sec;

    let req_aspect = options
        .and_then(|o| o.aspect_ratio.as_deref())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if !brief.aspect_ratio.trim().is_empty() {
                brief.aspect_ratio.trim()
            } else {
                settings.aspect_ratio.trim()
            }
        });
    let resolved_aspect = if req_aspect.is_empty() || req_aspect == "auto" {
        "16:9".to_string()
    } else {
        req_aspect.to_string()
    };
    let (aspect_str, vid_w, vid_h) = aspect_dimensions(&resolved_aspect);

    let custom_name = options
        .and_then(|o| o.custom_name.as_deref())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("AI 맞춤 테마");
    let raw_slug = sanitize_slug(custom_name);
    let slug = if raw_slug.is_empty() || raw_slug == "custom_scene" {
        format!("custom_{}", now_ms() % 1_000_000)
    } else {
        raw_slug
    };
    let autonomous = options.and_then(|o| o.custom_autonomous).unwrap_or(true);
    let gen_art = options.and_then(|o| o.custom_gen_art).unwrap_or(true);

    let mut rules = vec![
        "목표: 기존 프리셋을 단순히 고르는 대신, 사용자 프롬프트와 사진/BGM(`input/brief.md`, `work/media_manifest.json`, `work/audio_map.json`, `work/sheets/`)을 분석해 완전히 새로운 **레벨 3 AI 커스텀 템플릿**을 창작하세요.".to_string(),
        format!(
            "새 커스텀 템플릿 메타: 이름 `{}`, 슬러그 ID `{}` (컴포넌트 파일: `video-engine/src/components/custom/{}.tsx`).",
            custom_name, slug, slug
        ),
        format!(
            "화면 비율 및 캔버스(필수): `aspectRatio`: \"{}\", `width`: {}, `height`: {}. 레이아웃은 {}x{} 캔버스에 맞춰 반응형(useVideoConfig width/height 비율 기반)으로 설계해 16:9, 9:16, 4:5, 1:1 모든 비율로 전환해도 어긋나지 않게 작성하세요.",
            aspect_str, vid_w, vid_h, vid_w, vid_h
        ),
        format!(
            "커스텀 Remotion TSX 컴포넌트 규칙(`video-engine/src/components/custom/{}.tsx`):
  1) Props 타입 `CustomSceneProps` from `./types` 를 구현하고 `export const {}` 또는 `export default` 로 내보내세요.
  2) `import {{ MediaView }} from '../MediaView';` (`<MediaView item={{media}} sceneDurationFrames={{sceneDurationFrames}} palette={{palette}} />`) 와 `import {{ FONT_SANS, FONT_SERIF, useSceneFonts }} from '../../utils/fonts';` (`const {{ resolveTitleFont, resolveCaptionFont }} = useSceneFonts();` → `resolveTitleFont(FONT_SERIF)`, `resolveCaptionFont(FONT_SANS)`) 를 사용하세요.
  3) 절대 금지: `window`, `document`, `fetch(`, `XMLHttpRequest`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `Math.random()`, `Date.now()`, `@import`, `<style>`, CSS `transition`/`animation` 사용 금지 (Rust 정적 린터가 즉시 차단함).
  4) 모든 모션과 시드 난수는 `useCurrentFrame()`, `useVideoConfig()`, `interpolate()`, `spring()`, `random('seed')` 만 사용하세요.
  5) `scene.media`, `scene.caption?.text`, `scene.customAssets`, `scene.customConfig`, `palette` 를 적극 활용해 독창적인 시각 연출(필름 프레임, 네온 HUD, 엽서 아치, 매거진 타이포, 플로팅 데코 등)을 구현하세요.",
            slug, slug
        ),
        format!(
            "맞춤 색상 팔레트 (`timeline.json` 루트 `customPalette`): `primary`, `secondary`, `accent`, `cream`, `navy`, `textDark`, `textLight`, `warmGlow` HEX 색상을 작품 분위기에 맞게 직접 조색하고(선택: `sparkleColors`, `waveColors`, `barColors`, `airmailColors`), 루트에 `\"customTemplateId\": \"{}\"`, `\"customStylePrompt\": \"{}\"` 를 기록하세요.",
            slug,
            user_prompt.trim().replace('"', "'")
        ),
        format!(
            "씬 배치 규칙: `timeline.json` 씬 중 핵심 장면들에 `\"type\": \"custom\", \"customComponent\": \"{}\"` 를 적용하고(원하면 `single`/`split`/`postcard`/`film-strip` 등도 조화롭게 혼합 가능), 다중 사진 씬에는 반드시 `\"photoLayout\": \"spread\"` 를 지정하세요. 모든 `src`는 `work/media_manifest.json` 및 `work/audio_map.json` 의 `publicSrc`만 사용하세요.",
            slug
        ),
    ];

    if autonomous {
        rules.push("자율 아트 디렉션 활성: 분위기·색감·속도감·전환 효과·자막 서체(fontPair)까지 사진과 음악 분석에 맞춰 스스로 최적화하세요.".to_string());
    }
    if gen_art {
        rules.push(format!(
            "배경/스티커 아트워크 생성 가능: 맞춤 투명 PNG 일러스트나 장식 소스가 필요하면 CLI 로 `recap-core generate-image --provider auto --transparent --aspect {} --prompt \"...\" --out video-engine/public/cutouts/{}_decor.png` 를 호출해 `cutouts/{}_decor.png` 를 생성하고 `customAssets` 나 `cutout-hero` 로 배치할 수 있습니다.",
            aspect_str, slug, slug
        ));
    }
    if let Some(sec) = target_sec {
        rules.push(format!("목표 영상 길이: 모든 씬 durationSec 의 합계가 약 {}초가 되도록 구성하세요.", sec));
        if let Some(start) = brief.bgm_start_sec {
            rules.push(format!("음악의 {}초부터 사용하고 beatsSec와 sections를 그만큼 앞당겨 컷을 맞추세요.", start));
        }
    } else {
        rules.push("배경음악 전체 길이에 맞춰 구성하세요. work/audio_map.json의 durationSec 전체를 사용하세요.".into());
    }

    if let Some(opts) = options {
        if opts.beat_sync.unwrap_or(true) {
            rules.push("work/audio_map.json 의 박자(beatsSec)에 맞춰 컷 길이와 전환 타이밍을 조율하세요.".to_string());
        }
        if opts.auto_captions.unwrap_or(true) {
            rules.push("장면 분위기에 어울리는 1~2줄 감성 한국어 자막(caption.text)과 오프닝/엔딩 문구를 작성하세요.".to_string());
        }
        if let Some(pace) = opts.pace.as_deref() {
            match pace {
                "calm" => rules.push("전반적인 템포를 차분하고 여유롭게(평균 3.5~5초) 구성하세요.".to_string()),
                "energetic" => rules.push("전반적인 템포를 빠르고 경쾌하게(평균 1.8~3초) 구성하세요.".to_string()),
                _ => {}
            }
        }
    }

    rules.push(format!(
        "작성 완료 후 `recap-core verify --typecheck --stills 3 --json` 을 실행해 린트·TSX 레지스트리 등록(`registry.generated.ts`)·TypeScript 타입체크·스틸 렌더링을 검증하고, 오류가 0일 때 마무리하세요."
    ));

    format!(
        "[레벨 3 AI 자율 템플릿 창작 요청]\n{}\n\n[스튜디오 커스텀 템플릿 제작 지침]\n- {}",
        user_prompt.trim(),
        rules.join("\n- ")
    )
}

// Compare the selection shown in the consent dialog to this project before indexing.
fn approved_inputs(root: &Path, active: &str, req: &RunJobRequest) -> Result<(Vec<String>, Option<String>)> {
    anyhow::ensure!(req.project_id.as_deref() == Some(active), "프로젝트가 변경되었습니다.");
    let mut expected = req.media_names.clone().context("전송에 동의한 소재 목록이 없습니다.")?;
    let media = root.join("input/media");
    let mut names: Vec<_> = list_dir_files(&media).into_iter().map(|row| row.0)
        .filter(|name| {
            let ext = Path::new(name).extension().and_then(|v|v.to_str()).unwrap_or("").to_ascii_lowercase();
            is_image_ext(&ext) || is_video_ext(&ext)
        }).collect();
    expected.sort();
    names.sort();
    anyhow::ensure!(!names.is_empty() && names.len() <= 200, "사진·영상 1~200개를 추가해 주세요.");
    anyhow::ensure!(names == expected, "동의한 소재 목록이 변경되었습니다.");
    for name in &names {
        anyhow::ensure!(media.join(name).symlink_metadata()?.is_file(), "바로가기 대신 실제 원본을 추가하세요.");
    }
    let bgm = match req.bgm_names.as_deref().unwrap_or_default() {
        [] => None,
        [name] if list_dir_files(&root.join("input/bgm")).iter().any(|row| row.0 == *name) => Some(name.clone()),
        _ => anyhow::bail!("선택한 배경음악이 변경되었습니다."),
    };
    Ok((names, bgm))
}

fn preflight_timeline_bgm_sync(root: &Path) {
    let tl_path = root.join("video-engine/src/data/timeline.json");
    if !tl_path.is_file() {
        return;
    }
    let Ok(raw) = fs::read_to_string(&tl_path) else {
        return;
    };
    let had_bom = raw.starts_with('\u{feff}');
    let clean_raw = raw.trim_start_matches('\u{feff}');
    let Ok(mut val) = serde_json::from_str::<Value>(clean_raw) else {
        return;
    };

    if val.pointer("/editorial/version").is_some() { return; }
    let mut dirty = had_bom;
    if let Some(scenes) = val.get_mut("scenes").and_then(|v| v.as_array_mut()) {
        for sc in scenes.iter_mut() {
            if let Some(obj) = sc.as_object_mut() {
                if obj.get("type").and_then(|v| v.as_str()) == Some("full-bleed") {
                    obj.insert("type".into(), json!("single"));
                    dirty = true;
                }
            }
        }
    }

    let pub_bgm_dir = root.join("video-engine/public/bgm");
    let synced = list_dir_files(&pub_bgm_dir);
    if !synced.is_empty() {
        let cur_src = val
            .pointer("/bgm/src")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let cur_exists = !cur_src.is_empty() && root.join("video-engine/public").join(cur_src).is_file();
        if !cur_exists {
            let pick = synced
                .iter()
                .find(|(n, _, _)| n.starts_with("bgm.") || n.starts_with("track_01."))
                .or_else(|| synced.first())
                .map(|(n, _, _)| format!("bgm/{}", n));
            if let Some(new_src) = pick {
                if let Some(obj) = val.as_object_mut() {
                    if let Some(bgm_obj) = obj.get_mut("bgm").and_then(|v| v.as_object_mut()) {
                        bgm_obj.insert("src".into(), serde_json::json!(new_src));
                        dirty = true;
                    }
                }
            }
        }
    }

    if dirty {
        if let Ok(pretty) = serde_json::to_string_pretty(&val) {
            let _ = crate::safe::atomic(&tl_path, pretty);
        }
    }
}

fn build_output_file_path(root: &Path, default_name: &str, suffix_for_draft: bool) -> PathBuf {
    let dir = resolve_output_dir(root);
    let settings = load_settings(root);
    let custom_base = sanitize_filename(
        settings
            .output_name
            .trim()
            .strip_suffix(".mp4")
            .unwrap_or(settings.output_name.trim()),
    );
    let file_name = match custom_base {
        Some(base) => {
            if suffix_for_draft {
                format!("{}_preview_720p.mp4", base)
            } else {
                format!("{}.mp4", base)
            }
        }
        None => default_name.to_string(),
    };
    dir.join(file_name)
}

enum StepKind {
    Normal,
    AgentDirecting {
        fallback_auto_timeline: bool,
        require_change_on_prep: bool,
        display_cmd: String,
        agent_id: String,
        custom_tpl: String,
        auto_approve: bool,
    },
}

struct JobStep {
    name: String,
    cmd: Command,
    kind: StepKind,
}

fn run_job_thread(ctx: Arc<SharedCtx>, req: RunJobRequest, label: String, job_id: u64) {
    let self_step = |args: Vec<String>| -> Command {
        let mut c = Command::new(&ctx.exe_path);
        c.args(&args).current_dir(&ctx.root);
        configure_no_window(&mut c);
        c
    };

    let mut steps: Vec<JobStep> = Vec::new();
    let push_normal = |list: &mut Vec<JobStep>, name: &str, cmd: Command| {
        list.push(JobStep {
            name: name.to_string(),
            cmd,
            kind: StepKind::Normal,
        });
    };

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

    let mut edited_output: Option<(PathBuf, Vec<u8>, u64)> = None;
    let build_result: Result<()> = (|| {
        match req.action.as_str() {
            "local-create" => {
                push_normal(&mut steps,"사진과 영상 분석",self_step(vec!["index-media".into()]));
                if !list_dir_files(&ctx.root.join("input/bgm")).is_empty(){
                   push_normal(&mut steps,"음악 구간 분석",self_step(vec!["analyze-audio".into(),"--sync-public".into()]));
                }
                push_normal(&mut steps,"내 컴퓨터에서 장면 구성",self_step(vec!["auto-timeline".into(),"--force".into()]));
                push_normal(&mut steps,"영상 점검",self_step(vec!["validate".into()]));
            }
            "demo" => {
                let out_path = resolve_output_dir(&ctx.root).join("demo_recap_optimized.mp4");
                push_normal(&mut steps, "샘플 사진 & BGM 생성", self_step(vec!["demo-assets".into()]));
                push_normal(&mut steps, "오디오 비트 분석", self_step(vec!["analyze-audio".into(), "--sync-public".into()]));
                push_normal(&mut steps, "미디어 SIMD 인덱싱", self_step(vec!["index-media".into()]));
                push_normal(&mut steps, "데모 장면 만들기", self_step(vec!["auto-timeline".into(),"--force".into()]));
                push_normal(&mut steps, "타임라인 검증", self_step(vec!["validate".into()]));
                let mut r_args = vec![
                    "render".into(),
                    "--mode".into(),
                    "draft".into(),
                    "--out".into(),
                    out_path.to_string_lossy().to_string(),
                ];
                if !settings.auto_loudnorm {
                    r_args.push("--no-loudnorm".into());
                }
                push_normal(
                    &mut steps,
                    "720p 데모 영상 만들기",
                    self_step(r_args),
                );
            }
            "analyze" => {
                push_normal(&mut steps, "사진·영상 정리 및 목록 생성", self_step(vec!["index-media".into()]));
                if !list_dir_files(&ctx.root.join("input/bgm")).is_empty() {
                    push_normal(&mut steps, "배경음악 박자 분석", self_step(vec!["analyze-audio".into(), "--sync-public".into()]));
                }
            }
            "index" => {
                push_normal(&mut steps, "사진·영상 정리 및 목록 생성", self_step(vec!["index-media".into()]));
            }
            "audio" => {
                push_normal(&mut steps, "배경음악 박자 분석", self_step(vec!["analyze-audio".into(), "--sync-public".into()]));
            }
            "validate" => {
                preflight_timeline_bgm_sync(&ctx.root);
                push_normal(&mut steps, "영상 구성 검증", self_step(vec!["validate".into()]));
            }
            "render-draft" | "render-final" => {
                let is_draft = req.action == "render-draft";
                let timeline_bytes = fs::read(ctx.root.join(crate::safe::TL)).unwrap_or_default();
                let editorial = serde_json::from_slice::<Value>(&timeline_bytes)
                    .is_ok_and(|v| v.pointer("/editorial/version").is_some());
                let has_raw_media = !list_dir_files(&ctx.root.join("input/media")).is_empty();
                let has_pub_media = !list_dir_files(&ctx.root.join("video-engine/public/media")).is_empty();
                let has_raw_bgm = !list_dir_files(&ctx.root.join("input/bgm")).is_empty();
                let has_pub_bgm = !list_dir_files(&ctx.root.join("video-engine/public/bgm")).is_empty();
                let has_timeline = ctx.root.join("video-engine/src/data/timeline.json").is_file();

                if !editorial && !has_raw_media && !has_pub_media {
                    anyhow::bail!("아직 사진이나 동영상이 없습니다. 좌측 '사진·영상' 탭에 파일을 올리거나 상단 '데모 체험' 버튼을 먼저 눌러주세요.");
                }
                if !editorial && has_raw_media
                    && (!has_pub_media
                        || dir_has_newer_files(
                            &ctx.root.join("input/media"),
                            &ctx.root.join("work/media_manifest.json"),
                        ))
                {
                    push_normal(&mut steps, "소재 자동 정리 (사전 준비)", self_step(vec!["index-media".into()]));
                }
                if !editorial && has_raw_bgm
                    && (!has_pub_bgm
                        || dir_has_newer_files(
                            &ctx.root.join("input/bgm"),
                            &ctx.root.join("work/audio_map.json"),
                        ))
                {
                    push_normal(&mut steps, "배경음악 자동 동기화", self_step(vec!["analyze-audio".into(), "--sync-public".into()]));
                }
                let tl_path = ctx.root.join("video-engine/src/data/timeline.json");
                let is_demo_with_user_media = if tl_path.is_file() && has_raw_media {
                    let is_demo = fs::read_to_string(&tl_path)
                        .ok()
                        .and_then(|s| serde_json::from_str::<Value>(s.trim_start_matches('\u{feff}')).ok())
                        .and_then(|v| v.get("demoOnly").and_then(|d| d.as_bool()))
                        .unwrap_or(false);
                    let media_files = list_dir_files(&ctx.root.join("input/media"));
                    let has_demo_file = media_files.iter().any(|(n, _, _)| n == "01_morning_sky.jpg");
                    is_demo && !has_demo_file
                } else {
                    false
                };
                if !has_timeline || is_demo_with_user_media {
                    push_normal(
                        &mut steps,
                        "기본 영상 구성 자동 생성",
                        self_step(vec!["auto-timeline".into(), "--force".into()]),
                    );
                } else {
                    preflight_timeline_bgm_sync(&ctx.root);
                }

                let export_stamp = now_ms();
                let out_path = if editorial {
                    let label = if is_draft { "preview" } else { "edit" };
                    let out = resolve_output_dir(&ctx.root).join(format!("AI-Recap-{}-{}.mp4", label, export_stamp));
                    anyhow::ensure!(!out.exists(), "같은 이름의 영상이 있습니다. 다시 출력하세요.");
                    out
                } else if is_draft {
                    build_output_file_path(&ctx.root, "draft_recap.mp4", true)
                } else {
                    build_output_file_path(&ctx.root, "final_recap.mp4", false)
                };
                if editorial && !is_draft {
                    edited_output = Some((out_path.clone(), timeline_bytes, export_stamp));
                }

                let mut args = vec![
                    "render".into(),
                    "--mode".into(),
                    if is_draft { "draft".into() } else { "final".into() },
                    "--out".into(),
                    out_path.to_string_lossy().to_string(),
                ];
                if !is_draft && req.nvenc.unwrap_or(true) {
                    args.push("--nvenc".into());
                }
                if !settings.auto_loudnorm {
                    args.push("--no-loudnorm".into());
                }
                push_normal(
                    &mut steps,
                    if is_draft { "720p 빠른 미리보기 만들기" } else { "1080p 고화질 저장하기" },
                    self_step(args),
                );
            }
            "render-still" => {
                let sec_str = format!("{:.2}", req.sec.unwrap_or(2.5));
                let out_path = resolve_output_dir(&ctx.root).join("still_preview.png");
                push_normal(
                    &mut steps,
                    "현재 화면 이미지 저장",
                    self_step(vec![
                        "render".into(),
                        "--mode".into(),
                        "still".into(),
                        "--sec".into(),
                        sec_str,
                        "--out".into(),
                        out_path.to_string_lossy().to_string(),
                    ]),
                );
            }
            "studio" => {
                push_normal(&mut steps, "Remotion 고급 편집기 실행", self_step(vec!["render".into(), "--mode".into(), "studio".into()]));
            }
            "cutout" => {
                let file = req
                    .file
                    .as_deref()
                    .and_then(sanitize_filename)
                    .context("배경 제거할 파일명이 올바르지 않습니다.")?;
                let in_path = ctx.root.join("input/media").join(&file);
                if !in_path.is_file() {
                    anyhow::bail!("사진 파일을 찾을 수 없습니다: {}", in_path.display());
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
                push_normal(&mut steps, "인물 배경 제거(누끼)", c);
            }
            "agent" | "create-custom-template" => {
                let is_l3 = req.action == "create-custom-template";
                let raw_prompt = req.prompt.as_deref().unwrap_or("").trim();
                if raw_prompt.is_empty() && !is_l3 {
                    anyhow::bail!("AI에게 요청할 내용이 비어 있습니다.");
                }
                if is_l3 {
                    let has_raw_media = !list_dir_files(&ctx.root.join("input/media")).is_empty();
                    let has_pub_media = !list_dir_files(&ctx.root.join("video-engine/public/media")).is_empty();
                    if has_raw_media && (!has_pub_media || !ctx.root.join("work/media_manifest.json").is_file()) {
                        push_normal(&mut steps, "1/4 사진·영상 소재 정리", self_step(vec!["index-media".into()]));
                    }
                    if !list_dir_files(&ctx.root.join("input/bgm")).is_empty()
                        && !ctx.root.join("work/audio_map.json").is_file()
                    {
                        push_normal(&mut steps, "2/4 배경음악 박자 분석", self_step(vec!["analyze-audio".into(), "--sync-public".into()]));
                    }
                    let effective_prompt = if raw_prompt.is_empty() {
                        "업로드된 사진과 BGM 분위기를 분석해 완전히 새로운 맞춤형 템플릿을 창작해주세요."
                    } else {
                        raw_prompt
                    };
                    let full_prompt = compose_level3_template_prompt(&ctx.root, effective_prompt, req.options.as_ref());
                    let (c, display_cmd) = make_agent_command(&ctx.root, &agent_id, &full_prompt, &custom_tpl, auto_approve)?;
                    steps.push(JobStep {
                        name: "3/4 레벨 3 AI 자유 템플릿 창작".into(),
                        cmd: c,
                        kind: StepKind::AgentDirecting {
                            fallback_auto_timeline: false,
                            require_change_on_prep: false,
                            display_cmd,
                            agent_id: agent_id.clone(),
                            custom_tpl: custom_tpl.clone(),
                            auto_approve,
                        },
                    });
                    push_normal(
                        &mut steps,
                        "4/4 커스텀 TSX 검증 & 스틸 확인 (Rust)",
                        self_step(vec![
                            "verify".into(),
                            "--typecheck".into(),
                            "--stills".into(),
                            "3".into(),
                            "--auto-quarantine".into(),
                        ]),
                    );
                } else {
                    let input_media_dir = ctx.root.join("input/media");
                    let input_bgm_dir = ctx.root.join("input/bgm");
                    let has_raw_media = !list_dir_files(&input_media_dir).is_empty();
                    let has_pub_media = !list_dir_files(&ctx.root.join("video-engine/public/media")).is_empty();
                    let has_raw_bgm = !list_dir_files(&input_bgm_dir).is_empty();
                    let has_pub_bgm = !list_dir_files(&ctx.root.join("video-engine/public/bgm")).is_empty();

                    if !has_raw_media && !has_pub_media {
                        anyhow::bail!("먼저 좌측 '사진·영상' 탭에 회고 영상에 쓸 사진을 올려주세요.");
                    }

                    let mut prep_ran = false;
                    if has_raw_media
                        && (!has_pub_media
                            || dir_has_newer_files(&input_media_dir, &ctx.root.join("work/media_manifest.json")))
                    {
                        push_normal(&mut steps, "1/5 사진·영상 정리", self_step(vec!["index-media".into()]));
                        prep_ran = true;
                    }
                    if has_raw_bgm
                        && (!has_pub_bgm
                            || dir_has_newer_files(&input_bgm_dir, &ctx.root.join("work/audio_map.json")))
                    {
                        push_normal(&mut steps, "2/5 배경음악 박자 분석", self_step(vec!["analyze-audio".into(), "--sync-public".into()]));
                        prep_ran = true;
                    }

                    let full_prompt = compose_agent_prompt(&ctx.root, raw_prompt, req.options.as_ref());
                    let (c, display_cmd) = make_agent_command(&ctx.root, &agent_id, &full_prompt, &custom_tpl, auto_approve)?;
                    steps.push(JobStep {
                        name: "3/5 AI 요청 기반 영상 구성".into(),
                        cmd: c,
                        kind: StepKind::AgentDirecting {
                            fallback_auto_timeline: true,
                            require_change_on_prep: prep_ran,
                            display_cmd,
                            agent_id: agent_id.clone(),
                            custom_tpl: custom_tpl.clone(),
                            auto_approve,
                        },
                    });
                    push_normal(&mut steps, "4/5 영상 구성 검증", self_step(vec!["validate".into()]));

                    let skip_preview = req
                        .options
                        .as_ref()
                        .and_then(|o| o.skip_preview_render)
                        .unwrap_or(false);
                    if !skip_preview {
                        let out_path = build_output_file_path(&ctx.root, "draft_recap.mp4", true);
                        let mut r_args = vec![
                            "render".into(),
                            "--mode".into(),
                            "draft".into(),
                            "--out".into(),
                            out_path.to_string_lossy().to_string(),
                        ];
                        if !settings.auto_loudnorm {
                            r_args.push("--no-loudnorm".into());
                        }
                        push_normal(
                            &mut steps,
                            "5/5 720p 빠른 미리보기 생성",
                            self_step(r_args),
                        );
                    }
                }
            }
            "editorial-pipeline" => {
                if agent_id != "codex" || req.editorial_consent != Some(true) {
                    anyhow::bail!("원본 기반 자동 편집은 Codex 선택과 사진·대표 프레임 외부 전송 동의가 필요합니다.");
                }
                let (approved, bgm_file) = approved_inputs(&ctx.root, &settings.active_project_id, &req)?;
                let codex = resolve_cli("codex").context("Codex CLI를 설치하고 로그인해 주세요.")?;
                let node = crate::render::resolve_node_exe().context("Node.js 실행 파일을 찾지 못했습니다.")?;
                let ffmpeg = crate::render::resolve_ffmpeg_bin(&ctx.root)
                    .context("대표 프레임 추출에 필요한 FFmpeg를 찾지 못했습니다.")?;
                let opts = req.options.as_ref();
                let template = opts.and_then(|v| v.template_id.as_deref()).unwrap_or("auto");
                let moodboard = if let Some(t) = TEMPLATE_CATALOG.iter().find(|t| t.id == template) {
                    json!({
                        "root": ctx.root.join("gui/assets"),
                        "imageSrc": t.preview_image.trim_start_matches("/assets/"),
                        "description": format!("{}: {}", t.name_ko, t.description_ko)
                    })
                } else if let Some(slug) = template.strip_prefix("custom:") {
                    if let Some(t) = list_custom_templates(&ctx.root).into_iter().find(|t| t.slug == slug) {
                        json!({
                            "root": ctx.root.join("custom_templates").join(sanitize_slug(slug)),
                            "imageSrc": "preview.jpg",
                            "description": format!("{}: {} {}", t.name_ko, t.description_ko, t.style_prompt)
                        })
                    } else { anyhow::bail!("선택한 사용자 템플릿이 없습니다. 다시 선택해 주세요.") }
                } else if template.is_empty() || template == "auto" {
                    Value::Null
                } else { anyhow::bail!("선택한 연출 참고 자료를 찾을 수 없습니다. 다시 선택해 주세요.") };
                let payload = json!({
                    "root": ctx.root, "core": ctx.exe_path,
                    "ffmpeg": ffmpeg, "codex": codex.path, "agentId": "codex", "allowTransfer": true,
                    "projectId": settings.active_project_id, "bgmFile": bgm_file, "templateId":template,
                    "moodboard": moodboard, "prompt": req.prompt.as_deref().unwrap_or(""),
                    "mediaNames": approved,
                    "audioMode": opts.and_then(|v| v.audio_mode.as_deref()).unwrap_or("duck"),
                    "targetDurationSec": opts.and_then(|v| v.target_duration_sec),
                    "bgmStartSec": opts.and_then(|v| v.bgm_start_sec),
                    "aspectRatio": opts.and_then(|v| v.aspect_ratio.as_deref()).unwrap_or(&settings.aspect_ratio),
                    "outputDir": resolve_output_dir(&ctx.root), "noLoudnorm": !settings.auto_loudnorm,
                });
                let mut cmd = Command::new(node);
                cmd.arg(ctx.root.join("scripts/editorial-job.cjs"))
                    .current_dir(&ctx.root).env("RECAP_EDITORIAL_JOB", payload.to_string());
                configure_no_window(&mut cmd);
                push_normal(&mut steps, "Codex 원본 분석 · 편집 · MP4 저장", cmd);
            }
            "full-pipeline" => {
                if list_dir_files(&ctx.root.join("input/media")).is_empty() {
                    anyhow::bail!("먼저 좌측 '사진·영상' 탭에 회고 영상에 쓸 사진을 올려주세요.");
                }
                let raw_prompt = req.prompt.as_deref().unwrap_or(
                    "input/brief.md 와 사진/음악 분석 결과를 바탕으로 감성적인 회고 영상을 구성해주세요.",
                );
                let full_prompt = compose_agent_prompt(&ctx.root, raw_prompt, req.options.as_ref());
                push_normal(&mut steps, "1/5 사진·영상 정리", self_step(vec!["index-media".into()]));
                if !list_dir_files(&ctx.root.join("input/bgm")).is_empty() {
                    push_normal(&mut steps, "2/5 배경음악 박자 분석", self_step(vec!["analyze-audio".into(), "--sync-public".into()]));
                }
                let (c, display_cmd) = make_agent_command(&ctx.root, &agent_id, &full_prompt, &custom_tpl, auto_approve)?;
                steps.push(JobStep {
                    name: "3/5 AI 영상 구성 연출".into(),
                    cmd: c,
                    kind: StepKind::AgentDirecting {
                        fallback_auto_timeline: true,
                        require_change_on_prep: true,
                        display_cmd,
                        agent_id: agent_id.clone(),
                        custom_tpl: custom_tpl.clone(),
                        auto_approve,
                    },
                });
                push_normal(&mut steps, "4/5 영상 구성 검증", self_step(vec!["validate".into()]));
                let out_path = build_output_file_path(&ctx.root, "draft_recap.mp4", true);
                let mut r_args = vec![
                    "render".into(),
                    "--mode".into(),
                    "draft".into(),
                    "--out".into(),
                    out_path.to_string_lossy().to_string(),
                ];
                if !settings.auto_loudnorm {
                    r_args.push("--no-loudnorm".into());
                }
                push_normal(
                    &mut steps,
                    "5/5 720p 미리보기 영상 생성",
                    self_step(r_args),
                );
            }
            other => anyhow::bail!("지원하지 않는 작업 타입: {}", other),
        }
        Ok(())
    })();

    let mut final_code: Option<i32> = None;
    let mut final_status = "succeeded".to_string();

    if let Err(e) = build_result {
        let mut st = ctx.jobs.lock().unwrap();
        if req.action == "editorial-pipeline" {
            st.push_log("err", &format!("[AI 오류] 연결·입력 확인 실패 · {} 확인 후 자동 편집을 다시 실행하세요.", e));
        } else {
            st.push_log("err", &format!("[안내] {}", e));
        }
        final_status = "failed".to_string();
        final_code = Some(-1);
    } else {
        let step_total = steps.len().max(1) as u32;
        let step_titles: Vec<String> = steps.iter().map(|s| s.name.clone()).collect();
        {
            let mut st = ctx.jobs.lock().unwrap();
            if let Some(rec) = &mut st.current_job {
                rec.step_total = step_total;
                rec.steps_list = step_titles;
                rec.sub_detail = "작업을 순서대로 준비하고 있어요...".to_string();
            }
        }
        let tl_path = ctx.root.join("video-engine/src/data/timeline.json");
        for (idx, step) in steps.into_iter().enumerate() {
            if ctx.jobs.lock().unwrap().stop_requested {
                final_status = "stopped".to_string();
                break;
            }
            {
                let mut st = ctx.jobs.lock().unwrap();
                if let Some(rec) = &mut st.current_job {
                    rec.step_index = (idx + 1) as u32;
                    rec.step_name = step.name.clone();
                    rec.step_started_at = Instant::now();
                    let base_pct = ((idx as f64) / (step_total as f64)) * 100.0;
                    if base_pct > rec.progress_pct {
                        rec.progress_pct = base_pct;
                    }
                    rec.sub_detail = format!("{} 진행 중...", step.name);
                }
                st.push_log("info", &format!("--- [진행 중] {} ---", step.name));
                if let StepKind::AgentDirecting { ref display_cmd, .. } = step.kind {
                    st.push_log("info", &format!("[실행] {}", display_cmd));
                }
            }
            let before_mtime = match step.kind {
                StepKind::AgentDirecting { .. } => fs::metadata(&tl_path).and_then(|m| m.modified()).ok(),
                StepKind::Normal => None,
            };
            match spawn_and_stream_command(step.cmd, &ctx) {
                Ok(code) => {
                    let stopped = ctx.jobs.lock().unwrap().stop_requested;
                    if stopped {
                        final_code = Some(code);
                        final_status = "stopped".to_string();
                        break;
                    }
                    match step.kind {
                        StepKind::Normal => {
                            if code == 0 {
                                final_code = Some(0);
                            } else {
                                final_code = Some(code);
                                final_status = "failed".to_string();
                                ctx.jobs.lock().unwrap().push_log(
                                    "err",
                                    &format!("[오류] '{}' 단계가 종료 코드 {} 로 중단되었습니다.", step.name, code),
                                );
                                break;
                            }
                        }
                        StepKind::AgentDirecting {
                            fallback_auto_timeline,
                            require_change_on_prep,
                            agent_id: ref step_agent_id,
                            custom_tpl: ref step_custom_tpl,
                            auto_approve: step_auto_approve,
                            ..
                        } => {
                            let _ = sync_custom_registry(&ctx.root);
                            preflight_timeline_bgm_sync(&ctx.root);
                            let after_mtime = fs::metadata(&tl_path).and_then(|m| m.modified()).ok();
                            let changed = after_mtime != before_mtime && after_mtime.is_some();
                            let stale_after_prep = require_change_on_prep && before_mtime.is_some() && !changed;
                            if code == 0 && !stale_after_prep { crate::duration::sync_saved(&ctx.root); }
                            let mut detailed_res = validate_detailed(&ctx.root, &tl_path);

                            // 1회 자동 재기획: 에이전트 종료가 정상(code == 0)이지만 반복·문구 규칙 위반이 있는 경우
                            let mut rule_errors_remain = false;
                            if code == 0 && !stale_after_prep {
                                if let Ok(ref rep) = detailed_res {
                                    for w in &rep.warnings {
                                        ctx.jobs.lock().unwrap().push_log("info", &format!("[경고] {}", w.message));
                                    }
                                    if !rep.errors.is_empty() {
                                        let err_list: Vec<String> = rep
                                            .errors
                                            .iter()
                                            .map(|e| format!("- [{}] {}", e.code, e.message))
                                            .collect();
                                        let replan_prompt_path = ctx.root.join("work/.agent_replan_prompt.md");
                                        let replan_body = format!(
                                            "방금 생성한 `video-engine/src/data/timeline.json` 에 다음 반복·문구 규칙 위반이 발견되었습니다.\n\n{}\n\n위 위반 항목만 정확히 해소하도록 `video-engine/src/data/timeline.json` 을 1회 수정 저장하세요.\n- 같은 원본 사진 최대 2회, 재등장 간격 최소 4장면\n- 동영상은 겹치지 않는 구간에 한해 +1회 허용\n- 같은 카드·자막·제목 문구 2개 이상 장면 반복 금지, placeholder 문구 금지\n- 같은 scene type 3연속 및 카드형 2연속 회피",
                                            err_list.join("\n")
                                        );
                                        let _ = fs::create_dir_all(ctx.root.join("work"));
                                        let _ = fs::write(&replan_prompt_path, &replan_body);
                                        ctx.jobs.lock().unwrap().push_log(
                                            "info",
                                            &format!(
                                                "[안내] 반복·문구 규칙 위반 {}건이 발견되어 에이전트에게 1회 자동 재기획을 요청합니다.",
                                                rep.errors.len()
                                            ),
                                        );
                                        if let Ok((replan_cmd, _)) = make_agent_command(
                                            &ctx.root,
                                            step_agent_id,
                                            &replan_body,
                                            step_custom_tpl,
                                            step_auto_approve,
                                        ) {
                                            if let Ok(re_code) = spawn_and_stream_command(replan_cmd, &ctx) {
                                                if re_code == 0 {
                                                    preflight_timeline_bgm_sync(&ctx.root);
                                                    crate::duration::sync_saved(&ctx.root);
                                                    detailed_res = validate_detailed(&ctx.root, &tl_path);
                                                }
                                            }
                                        }
                                        if let Ok(ref rep2) = detailed_res {
                                            if !rep2.errors.is_empty() {
                                                rule_errors_remain = true;
                                                for e in &rep2.errors {
                                                    ctx.jobs.lock().unwrap().push_log(
                                                        "info",
                                                        &format!("[경고] 재기획 후 잔여 규칙 위반 (사용자 확인 필요): {}", e.message),
                                                    );
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            let schema_ok_and_valid = detailed_res
                                .as_ref()
                                .map(|r| r.errors.is_empty())
                                .unwrap_or(false);

                            if code == 0 && schema_ok_and_valid && !stale_after_prep {
                                final_code = Some(0);
                                let note = if changed {
                                    "[OK] AI 에이전트가 video-engine/src/data/timeline.json 을 정상 작성했습니다."
                                } else {
                                    "[OK] 유효한 video-engine/src/data/timeline.json 을 확인했습니다."
                                };
                                ctx.jobs.lock().unwrap().push_log("ok", note);
                            } else if code == 0 && !stale_after_prep && rule_errors_remain {
                                // 1회 재기획 후에도 반복/문구 위반이 남으면 사용자에게 맡기고 경고를 남긴 채 진행/완료
                                final_code = Some(0);
                                ctx.jobs.lock().unwrap().push_log(
                                    "info",
                                    "[경고] 1회 자동 재기획 후에도 일부 반복·문구 경고가 남아 있습니다. 장면 편집 상단 배너를 확인해 주세요.",
                                );
                            } else if fallback_auto_timeline {
                                let reason = if stale_after_prep {
                                    "새로운 소재 정리 후 AI 에이전트가 timeline.json 을 갱신하지 않음".to_string()
                                } else {
                                    match &detailed_res {
                                        Ok(rep) if !rep.errors.is_empty() => format!(
                                            "종료 코드: {}, 규칙 오류: {}",
                                            code,
                                            rep.errors[0].message
                                        ),
                                        Ok(_) => format!("에이전트 종료 코드 {}", code),
                                        Err(e) => format!("종료 코드: {}, 검증: {}", code, e),
                                    }
                                };
                                ctx.jobs.lock().unwrap().push_log(
                                    "info",
                                    &format!(
                                        "[안내] AI 에이전트 결과를 보완하여 내장 Rust 자동 구성 엔진으로 선택 템플릿·비율 기준 스토리보드를 생성합니다 ({}).",
                                        reason
                                    ),
                                );
                                let brief_fb = parse_brief(&ctx.root);
                                let fb_dur = brief_fb.target_duration_sec;
                                let fb_tpl = req
                                    .options
                                    .as_ref()
                                    .and_then(|o| o.template_id.clone())
                                    .filter(|s| !s.trim().is_empty())
                                    .or_else(|| {
                                        let t = brief_fb.template_id.trim();
                                        if !t.is_empty() { Some(t.to_string()) } else { None }
                                    })
                                    .or_else(|| {
                                        let t = settings.template_id.trim();
                                        if !t.is_empty() { Some(t.to_string()) } else { None }
                                    });
                                let fb_aspect = req
                                    .options
                                    .as_ref()
                                    .and_then(|o| o.aspect_ratio.clone())
                                    .filter(|s| !s.trim().is_empty())
                                    .or_else(|| {
                                        let a = brief_fb.aspect_ratio.trim();
                                        if !a.is_empty() { Some(a.to_string()) } else { None }
                                    })
                                    .or_else(|| {
                                        let a = settings.aspect_ratio.trim();
                                        if !a.is_empty() { Some(a.to_string()) } else { None }
                                    });
                                match run_auto_timeline(
                                    &ctx.root,
                                    true,
                                    fb_dur,
                                    fb_tpl.as_deref(),
                                    fb_aspect.as_deref(),
                                ) {
                                    Ok(msg) => {
                                        ctx.jobs.lock().unwrap().push_log(
                                            "ok",
                                            &format!("[OK] 자동 기본 구성 완료: {}", msg),
                                        );
                                        final_code = Some(0);
                                    }
                                    Err(auto_err) => {
                                        final_code = Some(-1);
                                        final_status = "failed".to_string();
                                        ctx.jobs.lock().unwrap().push_log(
                                            "err",
                                            &format!("[오류] 내장 자동 구성 생성도 실패했습니다: {}", auto_err),
                                        );
                                        break;
                                    }
                                }
                            } else {
                                final_code = Some(if code == 0 { 1 } else { code });
                                final_status = "failed".to_string();
                                if code != 0 {
                                    ctx.jobs.lock().unwrap().push_log(
                                        "err",
                                        &format!(
                                            "[오류] '{}' 단계가 종료 코드 {} 로 중단되었습니다. (에이전트 로그인 상태 및 권한 옵션을 확인하세요.)",
                                            step.name, code
                                        ),
                                    );
                                } else if let Err(e) = detailed_res {
                                    ctx.jobs.lock().unwrap().push_log(
                                        "err",
                                        &format!(
                                            "[안내] AI 에이전트가 정상 종료(코드 0)했으나 유효한 video-engine/src/data/timeline.json 을 저장하지 못했습니다: {} (우측 '바로 적용' 체크 여부 및 에이전트 로그인 상태를 확인하세요.)",
                                            e
                                        ),
                                    );
                                }
                                break;
                            }
                        }
                    }
                }
                Err(e) => {
                    final_status = "failed".to_string();
                    final_code = Some(-1);
                    ctx.jobs
                        .lock()
                        .unwrap()
                        .push_log("err", &format!("[오류] '{}' 실행 실패: {}", step.name, e));
                    break;
                }
            }
        }
    }

    if let Some((path, source, stamp)) = edited_output.filter(|_| final_status == "succeeded") {
        let update = (|| -> Result<()> {
            let active = ctx.root.join(crate::safe::TL);
            anyhow::ensure!(
                load_settings(&ctx.root).active_project_id == settings.active_project_id
                    && fs::read(&active)? == source,
                "출력 중 편집본이 변경되어 새 MP4를 연결하지 않았습니다. 현재 편집본을 다시 출력하세요."
            );
            let mut saved: Value = serde_json::from_slice(&source)?;
            anyhow::ensure!(path.is_file() && saved["editorial"].is_object(), "저장한 편집본을 확인하세요.");
            saved["editorial"]["outputName"] = json!(path.file_name().unwrap().to_string_lossy());
            let bytes = serde_json::to_vec_pretty(&saved)?;
            let version = crate::safe::history(&ctx.root, &settings.active_project_id)
                .join(format!("v3-{}-edit-editorial.json", stamp));
            anyhow::ensure!(!version.exists(), "같은 시각의 출력 기록이 있습니다. 다시 시도하세요.");
            crate::safe::atomic(&version, &bytes)?;
            crate::safe::atomic(&active, bytes)
        })();
        if let Err(e) = update {
            ctx.jobs.lock().unwrap().push_log("err", &format!("[오류] 재출력 MP4 연결 실패: {}",e));
            final_status = "failed".to_string();
            final_code = Some(-1);
        }
    }
    if final_status == "succeeded" && req.action == "create-custom-template" {
        let auto_save = req
            .options
            .as_ref()
            .and_then(|o| o.custom_auto_save)
            .unwrap_or(true);
        if auto_save {
            let name_ko = req.options.as_ref().and_then(|o| o.custom_name.as_deref());
            let style_prompt = req.prompt.as_deref();
            let verify_dir = ctx.root.join("work/verify_stills");
            let newest_still = list_dir_files(&verify_dir)
                .into_iter()
                .filter(|(n, _, _)| {
                    let l = n.to_ascii_lowercase();
                    l.ends_with(".jpg") || l.ends_with(".jpeg") || l.ends_with(".png")
                })
                .max_by_key(|(_, _, mt)| *mt)
                .map(|(n, _, _)| verify_dir.join(n));
            match save_current_as_custom_template(&ctx.root, name_ko, style_prompt, newest_still.as_deref()) {
                Ok(meta) => {
                    ctx.jobs.lock().unwrap().push_log(
                        "ok",
                        &format!("[OK] 커스텀 템플릿 보관함 저장 완료: {} ({})", meta.name_ko, meta.slug),
                    );
                }
                Err(e) => {
                    ctx.jobs.lock().unwrap().push_log(
                        "info",
                        &format!("[안내] 커스텀 템플릿 자동 보관 건너뜀: {}", e),
                    );
                }
            }
        }
    }

    let mut st = ctx.jobs.lock().unwrap();
    if final_status == "succeeded" {
        st.push_log("ok", &format!("[OK] 완료: {}", label));
    }
    let reason = if req.action == "editorial-pipeline" {
        Some(st.logs.iter().rev().take_while(|l| !l.text.starts_with("=== 작업 시작"))
            .find_map(|l| l.text.strip_prefix("[AI 오류] ").map(String::from))
            .unwrap_or_else(|| "자동 편집 실행 실패 · 로그에서 마지막 단계를 확인한 뒤 다시 실행하세요.".to_string()))
    } else { None };
    if let Some(rec) = &mut st.current_job {
        if rec.id == job_id {
            if final_status == "succeeded" {
                rec.progress_pct = 100.0;
                rec.eta_sec = Some(0);
                rec.step_index = rec.step_total;
                rec.sub_detail = "모든 작업이 완료되었습니다!".to_string();
            } else if final_status == "stopped" {
                rec.eta_sec = None;
                rec.sub_detail = "사용자가 작업을 중지했습니다.".to_string();
            } else {
                rec.eta_sec = None;
                rec.sub_detail = reason.unwrap_or_else(|| "작업 중 확인이 필요한 오류가 발생했습니다.".to_string());
            }
            rec.status = final_status;
            rec.exit_code = final_code;
            rec.finished_elapsed_ms = Some(rec.started_at.elapsed().as_millis() as u64);
        }
    }
    st.active_pid = None;
    st.stop_requested = false;
}

// Reserve the name in the filesystem. An existence check followed by File::create
// would let simultaneous uploads truncate each other or an existing project asset.
fn save_new_upload(
    target: &Path,
    requested: &str,
    body: impl Read,
    expected: Option<u64>,
    limit: u64,
) -> std::io::Result<(String, u64)> {
    use std::io::{Error, ErrorKind, Write};
    if sanitize_filename(requested).as_deref() != Some(requested)
        || requested.starts_with('.') || requested.contains(':') || requested.chars().any(char::is_control)
    {
        return Err(Error::new(ErrorKind::InvalidInput, "올바른 파일 이름이 아닙니다."));
    }
    let too_large = || Error::new(ErrorKind::InvalidData, "파일 크기는 200MB 이하여야 합니다.");
    if expected.is_some_and(|n| n > limit) {
        return Err(too_large());
    }
    fs::create_dir_all(target)?;
    let path = Path::new(requested);
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or(requested);
    let suffix = &requested[stem.len()..];
    let mut name = requested.to_owned();
    let mut counter = 1u64;
    let file = loop {
        match fs::OpenOptions::new().create_new(true).write(true).open(target.join(&name)) {
            Ok(file) => break file,
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {
                counter += 1;
                name = format!("{stem}_{counter}{suffix}");
            }
            Err(e) => return Err(e),
        }
    };
    let result = (|| {
        let mut writer = BufWriter::new(file);
        let bytes = std::io::copy(&mut body.take(limit.saturating_add(1)), &mut writer)?;
        if bytes == 0 {
            return Err(Error::new(ErrorKind::InvalidData, "빈 파일입니다."));
        }
        if bytes > limit {
            return Err(too_large());
        }
        if expected.is_some_and(|n| n != bytes) {
            return Err(Error::new(ErrorKind::UnexpectedEof, "파일 전송이 중간에 끊겼습니다."));
        }
        writer.flush()?;
        writer.get_ref().sync_all()?;
        Ok(bytes)
    })();
    // The writer has been dropped before cleanup, including on Windows.
    if result.is_err() {
        let _ = fs::remove_file(target.join(&name));
    }
    result.map(|bytes| (name, bytes))
}

fn upload_error(error: std::io::Error) -> Response<Cursor<Vec<u8>>> {
    use std::io::ErrorKind;
    let status = match error.kind() {
        ErrorKind::InvalidData | ErrorKind::InvalidInput | ErrorKind::UnexpectedEof => 400,
        _ => 500,
    };
    err_resp(status, &format!("파일을 저장하지 못했습니다. {error}"))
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

    let ext = Path::new(&filename).extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
    if target_dir.ends_with("bgm") {
        if !is_audio_ext(&ext) && ext != "lrc" {
            return err_resp(400, "지원하는 음악 또는 LRC 가사 파일만 추가할 수 있습니다.");
        }
    } else if !is_image_ext(&ext) && !is_video_ext(&ext) {
        return err_resp(400, "원본 분석을 지원하는 사진 또는 영상 파일만 추가할 수 있습니다.");
    }
    let expected = req.body_length().map(|n| n as u64);
    let (filename, bytes) = match save_new_upload(target_dir, &filename, req.as_reader(), expected, u64::MAX) {
        Ok(saved) => saved,
        Err(e) => return upload_error(e),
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

fn handle_upload_font(req: &mut Request, root: &Path) -> Response<Cursor<Vec<u8>>> {
    let raw_hdr = req
        .headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case("x-filename"))
        .map(|h| h.value.as_str().to_string())
        .unwrap_or_default();

    let decoded = urlencoding::decode(&raw_hdr)
        .map(|s| s.into_owned())
        .unwrap_or(raw_hdr);
    let Some((safe_name, display_label)) = sanitize_font_upload_filename(&decoded) else {
        return err_resp(400, "지원하는 폰트 파일(.ttf, .otf, .woff2, .woff)만 올릴 수 있습니다.");
    };

    const MAX_FONT_BYTES: u64 = 30 * 1024 * 1024;
    let mut buf = Vec::new();
    if req
        .as_reader()
        .take(MAX_FONT_BYTES + 1)
        .read_to_end(&mut buf)
        .is_err()
    {
        return err_resp(500, "폰트 파일 데이터를 읽지 못했습니다.");
    }
    if buf.is_empty() {
        return err_resp(400, "비어 있는 폰트 파일입니다.");
    }
    if buf.len() as u64 > MAX_FONT_BYTES {
        return err_resp(400, "폰트 파일 크기는 30MB 이하여야 합니다.");
    }

    let fonts_dir = root.join("video-engine/public/fonts");
    if let Err(e) = fs::create_dir_all(&fonts_dir) {
        return err_resp(500, &format!("폰트 폴더 생성 실패: {}", e));
    }
    let dest = fonts_dir.join(&safe_name);
    if let Err(e) = fs::write(&dest, &buf) {
        return err_resp(500, &format!("폰트 파일 저장 실패: {}", e));
    }

    let mut meta = load_fonts_meta(&fonts_dir);
    meta.insert(safe_name.clone(), display_label.clone());
    let _ = save_fonts_meta(&fonts_dir, &meta);

    json_resp(
        200,
        json!({
            "ok": true,
            "font": font_entry_json(&safe_name, &display_label, buf.len() as u64)
        }),
    )
}

fn handle_upload_scene_media(req: &mut Request, root: &Path) -> Response<Cursor<Vec<u8>>> {
    let raw_hdr = req
        .headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case("x-filename"))
        .map(|h| h.value.as_str().to_string())
        .unwrap_or_default();

    let decoded = urlencoding::decode(&raw_hdr)
        .map(|s| s.into_owned())
        .unwrap_or(raw_hdr);
    let Some(orig_name) = sanitize_filename(&decoded) else {
        return err_resp(400, "올바른 파일 이름이 아닙니다.");
    };

    let ext = Path::new(&orig_name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let kind = if is_preview_image_ext(&ext) {
        "image"
    } else if is_video_ext(&ext) {
        "video"
    } else {
        return err_resp(400, "지원하는 사진 또는 동영상 파일만 첨부할 수 있습니다.");
    };

    let input_dir = root.join("input/media");
    let pub_dir = root.join("video-engine/public/media");
    const MAX_MEDIA_BYTES: u64 = 200 * 1024 * 1024;
    let expected = req.body_length().map(|n| n as u64);
    let (orig_name, bytes) = match save_new_upload(&input_dir, &orig_name, req.as_reader(), expected, MAX_MEDIA_BYTES) {
        Ok(saved) => saved,
        Err(e) => return upload_error(e),
    };
    let raw_dest = input_dir.join(&orig_name);
    let public = File::open(&raw_dest).and_then(|file| {
        save_new_upload(&pub_dir, &format!("UP_{}.{}", now_ms(), ext), file, Some(bytes), MAX_MEDIA_BYTES)
    });
    let pub_name = match public {
        Ok((name, _)) => name,
        Err(e) => {
            let _ = fs::remove_file(&raw_dest);
            return err_resp(500, &format!("장면용 미디어 복사 실패: {}", e));
        }
    };

    json_resp(
        200,
        json!({
            "ok": true,
            "name": orig_name,
            "publicFile": pub_name,
            "src": format!("media/{}", pub_name),
            "kind": kind,
            "sizeBytes": bytes,
            "url": format!("/api/file/public-media/{}", urlencoding::encode(&pub_name))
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

fn find_home_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for key in ["USERPROFILE", "HOME"] {
        if let Ok(v) = std::env::var(key) {
            let trimmed = v.trim();
            if !trimmed.is_empty() {
                let p = PathBuf::from(trimmed);
                if !dirs.contains(&p) {
                    dirs.push(p);
                }
            }
        }
    }
    dirs
}

fn check_antigravity_auth_status() -> Value {
    let loc = resolve_agy_cli();
    let Some(cli) = loc else {
        return json!({
            "installed": false,
            "loggedIn": false,
            "resolvedPath": "",
            "statusText": "Antigravity CLI (agy) 미설치"
        });
    };

    let mut ver_cmd = build_cli_command(&cli, &["--version".into()], Path::new("."));
    ver_cmd.stdin(Stdio::null());
    let ver_txt = match ver_cmd.output() {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .lines()
            .next()
            .unwrap_or("")
            .trim()
            .to_string(),
        _ => String::new(),
    };

    let mut account_email: Option<String> = None;
    let mut found_cred_file = false;
    for home in find_home_dirs() {
        let ga = home.join(".gemini/google_accounts.json");
        if let Ok(raw) = fs::read_to_string(&ga) {
            if let Ok(v) = serde_json::from_str::<Value>(&raw) {
                if let Some(active) = v.get("active").and_then(|x| x.as_str()) {
                    if !active.trim().is_empty() {
                        account_email = Some(active.trim().to_string());
                        found_cred_file = true;
                        break;
                    }
                }
            }
        }
        let oauth = home.join(".gemini/oauth_creds.json");
        if oauth.is_file() && fs::metadata(&oauth).map(|m| m.len() > 20).unwrap_or(false) {
            found_cred_file = true;
            break;
        }
        let cli_oauth = home.join(".gemini/antigravity-cli/oauth_creds.json");
        if cli_oauth.is_file() && fs::metadata(&cli_oauth).map(|m| m.len() > 20).unwrap_or(false) {
            found_cred_file = true;
            break;
        }
        let cli_settings = home.join(".gemini/antigravity-cli/settings.json");
        if cli_settings.is_file() {
            if let Ok(raw) = fs::read_to_string(&cli_settings) {
                let lo = raw.to_ascii_lowercase();
                if lo.contains("selectedauth") || lo.contains("oauth") || lo.contains("account") || lo.contains("refresh_token") {
                    found_cred_file = true;
                    break;
                }
            }
        }
        let agy_auth = home.join(".gemini/antigravity/auth.json");
        if agy_auth.is_file() && fs::metadata(&agy_auth).map(|m| m.len() > 10).unwrap_or(false) {
            found_cred_file = true;
            break;
        }
        let agy_creds = home.join(".antigravity/credentials.json");
        if agy_creds.is_file() && fs::metadata(&agy_creds).map(|m| m.len() > 10).unwrap_or(false) {
            found_cred_file = true;
            break;
        }
        let cfg_vscdb = home.join(".config/Antigravity/User/globalStorage/state.vscdb");
        if cfg_vscdb.is_file() {
            found_cred_file = true;
            break;
        }
    }
    if !found_cred_file {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let win_db = PathBuf::from(appdata).join("Antigravity/User/globalStorage/state.vscdb");
            if win_db.is_file() {
                found_cred_file = true;
            }
        }
    }

    let status_text = if let Some(ref email) = account_email {
        if ver_txt.is_empty() {
            format!("Google 로그인됨 ({})", email)
        } else {
            format!("Google 로그인됨 ({} · {})", email, ver_txt)
        }
    } else if found_cred_file {
        if ver_txt.is_empty() {
            "Antigravity 인증 정보 확인됨 (Pro 모델 사용 가능)".to_string()
        } else {
            format!("Antigravity 인증 확인됨 ({})", ver_txt)
        }
    } else if !ver_txt.is_empty() {
        format!("CLI 확인됨 ({}) · Google 로그인 필요 시 버튼 클릭", ver_txt)
    } else {
        "CLI 설치됨 · Google 로그인 후 상태 새로고침을 눌러주세요".to_string()
    };

    json!({
        "installed": true,
        "loggedIn": found_cred_file,
        "accountEmail": account_email.unwrap_or_default(),
        "version": ver_txt,
        "resolvedPath": cli.path,
        "statusText": status_text
    })
}

pub(crate) fn build_windows_agy_login_cmd_script(cli_path: &str) -> String {
    let escaped_cli = cli_path.replace('"', "");
    format!(
        "@echo off\r\n\
        chcp 65001 >nul\r\n\
        cd /d \"%~dp0..\"\r\n\
        title Google Antigravity Login\r\n\
        echo ====================================================\r\n\
        echo  Recap Studio - Antigravity Google Account Login\r\n\
        echo ====================================================\r\n\
        echo [CLI] \"{}\"\r\n\
        echo.\r\n\
        echo Running: agy acp --login ...\r\n\
        call \"{}\" acp --login\r\n\
        if %errorlevel% equ 0 goto :done\r\n\
        echo.\r\n\
        echo [Info] 'acp --login' exited with code %errorlevel%.\r\n\
        echo Launching interactive Antigravity CLI so you can finish Google sign-in...\r\n\
        call \"{}\"\r\n\
        :done\r\n\
        echo.\r\n\
        echo Sign-in step completed. Return to Recap Studio and click Refresh Status.\r\n\
        pause\r\n",
        escaped_cli, escaped_cli, escaped_cli
    )
}

pub(crate) fn map_aspect_to_openai_size(aspect: &str) -> &'static str {
    match aspect.trim() {
        "16:9" | "3:2" | "landscape" => "1536x1024",
        "9:16" | "4:5" | "3:4" | "portrait" => "1024x1536",
        _ => "1024x1024",
    }
}

struct ImageDestInfo {
    dest_dir: PathBuf,
    dest_file: PathBuf,
    filename: String,
    scope: &'static str,
    public_src: Option<String>,
    url: String,
}

fn resolve_image_destination(
    root: &Path,
    target: Option<&str>,
    prefix: &str,
    ext: &str,
    ts: u64,
    explicit_out: Option<&Path>,
) -> Result<ImageDestInfo> {
    if let Some(p) = explicit_out {
        let abs = if p.is_absolute() {
            p.to_path_buf()
        } else {
            root.join(p)
        };
        if let Some(parent) = abs.parent() {
            fs::create_dir_all(parent)?;
        }
        let filename = abs
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("generated.png")
            .to_string();
        let dest_dir = abs.parent().unwrap_or(root).to_path_buf();
        let pub_dir = root.join("video-engine/public");
        let public_src = abs
            .strip_prefix(&pub_dir)
            .ok()
            .map(|r| r.to_string_lossy().replace('\\', "/"));
        return Ok(ImageDestInfo {
            dest_dir,
            dest_file: abs,
            filename: filename.clone(),
            scope: "custom",
            public_src,
            url: String::new(),
        });
    }

    let (dest_dir, scope, public_src) = match target {
        Some("cutouts") => (root.join("video-engine/public/cutouts"), "cutouts", true),
        Some("custom_assets") | Some("custom-assets") => (
            root.join("video-engine/public/custom_assets"),
            "custom-assets",
            true,
        ),
        _ => (root.join("input/media"), "media", false),
    };
    fs::create_dir_all(&dest_dir)?;
    let filename = format!("{}_{}.{}", prefix, ts, ext);
    let dest_file = dest_dir.join(&filename);
    let public_src_str = if public_src {
        match target {
            Some("cutouts") => Some(format!("cutouts/{}", filename)),
            Some("custom_assets") | Some("custom-assets") => Some(format!("custom_assets/{}", filename)),
            _ => None,
        }
    } else {
        None
    };
    let url = format!("/api/file/{}/{}", scope, urlencoding::encode(&filename));
    Ok(ImageDestInfo {
        dest_dir,
        dest_file,
        filename,
        scope,
        public_src: public_src_str,
        url,
    })
}

fn resolve_safe_public_image(root: &Path, raw_src: &str) -> Result<(PathBuf, &'static str)> {
    let trimmed = raw_src.trim().trim_start_matches('/');
    if trimmed.is_empty() || trimmed.contains("..") || trimmed.contains('\\') {
        anyhow::bail!("원본 이미지 경로가 올바르지 않습니다: {}", raw_src);
    }
    let allowed = trimmed.starts_with("media/")
        || trimmed.starts_with("cutouts/")
        || trimmed.starts_with("custom_assets/");
    if !allowed {
        anyhow::bail!("허용되지 않은 원본 이미지 위치입니다: {}", trimmed);
    }
    let abs = root.join("video-engine/public").join(trimmed);
    if !abs.is_file() {
        anyhow::bail!("원본 이미지 파일을 찾을 수 없습니다: {}", abs.display());
    }
    let ext = abs
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "png" => "image/png",
        _ => anyhow::bail!("이미지 스타일 변환은 PNG, JPG, WEBP 파일만 지원합니다."),
    };
    Ok((abs, mime))
}

fn friendly_nb_model_label(model: &str) -> &'static str {
    match model.trim() {
        "gemini-neon-banana-3" => "Neon Banana 3 (네온 바나나 3 - Vivid Neon & Editorial Studio)",
        "gemini-3.1-flash-image-preview" => "Nano Banana 3 Preview (gemini-3.1-flash-image-preview)",
        "gemini-3-pro-image" => "Gemini 3 Pro Image",
        "gemini-nano-banana-2.1" => "Nano Banana 2.1",
        "gemini-2.5-flash-image" => "Gemini 2.5 Flash Image",
        _ => "Nano Banana 3 (나노 바나나 3 - gemini-nano-banana-3)",
    }
}

fn generate_via_antigravity(
    root: &Path,
    req: &NanoBananaRequest,
    explicit_out: Option<&Path>,
) -> Result<Value> {
    let loc = resolve_agy_cli()
        .context("Antigravity CLI (agy) 를 찾을 수 없습니다. 설치 후 'Google 계정 로그인' 을 진행하거나 Gemini API / GPT Image 방식을 사용하세요.")?;

    let source_file = req
        .source_image
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| resolve_safe_public_image(root, s))
        .transpose()?;

    let ts = now_ms();
    let is_cutout = req.target.as_deref() == Some("cutouts");
    let transparent = req.transparent.unwrap_or(is_cutout);
    let mut dest = resolve_image_destination(root, req.target.as_deref(), "nb", "png", ts, explicit_out)?;

    let before_names: std::collections::HashSet<String> = list_dir_files(&dest.dest_dir)
        .into_iter()
        .map(|(n, _, _)| n)
        .collect();

    let chosen_model = req
        .model
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty() && !s.starts_with("gpt-image") && !s.starts_with("dall-e"))
        .unwrap_or("gemini-nano-banana-3")
        .to_string();
    let model_label = friendly_nb_model_label(&chosen_model);
    let aspect = req.aspect_ratio.as_deref().unwrap_or("16:9");

    let source_section = match &source_file {
        Some((src_abs, _)) => format!(
            "\n         - Mode: IMAGE STYLE TRANSFER / EDIT based on reference photo `{}`\n\
             - Preserve the main subject, faces, framing, and composition from `{}` while transforming its artistic style as requested.",
            src_abs.to_string_lossy(),
            src_abs.to_string_lossy()
        ),
        None => String::new(),
    };

    let agent_prompt = format!(
        "Use your built-in image generation/editing tool right now ({}, id: `{}`) to create the image and save it directly to the exact file path `{}`.\n\
         - Target Model / Look: {} (`{}`)\n\
         - Aspect ratio: {}\n\
         - Background: {}{}\n\
         - Prompt: {}\n\
         Save the output image file at `{}` cleanly and finish.",
        model_label,
        chosen_model,
        dest.dest_file.to_string_lossy(),
        model_label,
        chosen_model,
        aspect,
        if transparent {
            "TRANSPARENT RGBA PNG background (no checkerboard, isolated subject)"
        } else {
            "Clean full bleed background"
        },
        source_section,
        req.prompt.trim(),
        dest.dest_file.to_string_lossy()
    );

    write_agent_prompt_file(root, ".nb_prompt.md", &agent_prompt)?;
    const NB_TRIGGER: &str = "Read work/.nb_prompt.md and use your image generation tool to create and save the requested image to the exact path inside it.";
    let mut cmd = build_cli_command(
        &loc,
        &[
            "-p".into(),
            NB_TRIGGER.into(),
            "--dangerously-skip-permissions".into(),
        ],
        root,
    );
    cmd.stdin(Stdio::null());
    let out = cmd.output().context("Antigravity(agy) 실행에 실패했습니다.")?;
    if !out.status.success() {
        let err_txt = String::from_utf8_lossy(&out.stderr);
        let out_txt = String::from_utf8_lossy(&out.stdout);
        anyhow::bail!(
            "Antigravity 이미지 생성 오류 (Pro 요금제 및 Google 로그인 여부를 확인하세요): {} {}",
            out_txt.trim(),
            err_txt.trim()
        );
    }

    if !dest.dest_file.is_file() {
        let mut newest: Option<(String, u64)> = None;
        for (n, _, mtime) in list_dir_files(&dest.dest_dir) {
            if !before_names.contains(&n) && newest.as_ref().map(|(_, m)| mtime > *m).unwrap_or(true) {
                newest = Some((n, mtime));
            }
        }
        let found = newest
            .map(|(n, _)| n)
            .context("Antigravity가 완료되었으나 저장된 이미지 파일을 찾지 못했습니다. 'Google 계정 로그인' 상태를 확인해주세요.")?;
        dest.dest_file = dest.dest_dir.join(&found);
        dest.filename = found.clone();
        if explicit_out.is_none() {
            dest.url = format!("/api/file/{}/{}", dest.scope, urlencoding::encode(&found));
            if dest.scope == "cutouts" {
                dest.public_src = Some(format!("cutouts/{}", found));
            } else if dest.scope == "custom-assets" {
                dest.public_src = Some(format!("custom_assets/{}", found));
            }
        }
    }

    Ok(json!({
        "ok": true,
        "provider": "antigravity",
        "filename": dest.filename,
        "path": dest.dest_file.to_string_lossy(),
        "publicSrc": dest.public_src,
        "target": dest.scope,
        "model": chosen_model,
        "url": dest.url
    }))
}

fn call_gemini_generate_once(
    root: &Path,
    api_key: &str,
    model: &str,
    prompt: &str,
    aspect_ratio: &str,
    image_size: &str,
    transparent: bool,
    source_file: Option<(&Path, &str)>,
) -> Result<(String, Vec<u8>)> {
    let mut image_cfg = serde_json::Map::new();
    if !aspect_ratio.is_empty() {
        image_cfg.insert("aspectRatio".into(), json!(aspect_ratio));
    }
    if model.contains("nano-banana-3") || model.contains("neon-banana-3") || model.contains("gemini-3") {
        if matches!(image_size, "1K" | "2K" | "4K") {
            image_cfg.insert("imageSize".into(), json!(image_size));
        }
        if transparent && (model.contains("nano-banana-3") || model.contains("neon-banana-3")) {
            image_cfg.insert("background".into(), json!("TRANSPARENT"));
        }
    }

    let gen_cfg = json!({
        "responseModalities": ["TEXT", "IMAGE"],
        "imageConfig": Value::Object(image_cfg)
    });

    let effective_prompt = if model == "gemini-neon-banana-3" {
        format!("{} (vivid crisp neon studio color depth, ultraclean edges)", prompt.trim())
    } else {
        prompt.trim().to_string()
    };

    let mut parts_vec = Vec::new();
    if let Some((src_path, mime)) = source_file {
        let raw_bytes = fs::read(src_path)
            .with_context(|| format!("원본 이미지 읽기 실패: {}", src_path.display()))?;
        let b64 = BASE64_STD.encode(&raw_bytes);
        parts_vec.push(json!({
            "inlineData": {
                "mimeType": mime,
                "data": b64
            }
        }));
    }
    parts_vec.push(json!({ "text": effective_prompt }));

    let payload = json!({
        "contents": [{ "parts": parts_vec }],
        "generationConfig": gen_cfg
    });

    let work_dir = root.join("work");
    fs::create_dir_all(&work_dir)?;
    let ts = now_ms();
    let req_tmp = work_dir.join(format!(".nb_req_{}.json", ts));
    fs::write(&req_tmp, serde_json::to_vec(&payload)?)?;

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent",
        model
    );

    let curl_exe = if cfg!(windows) { "curl.exe" } else { "curl" };
    let mut cmd = Command::new(curl_exe);
    cmd.args([
        "-sS",
        "--max-time",
        "120",
        "-X",
        "POST",
        "-H",
        "Content-Type: application/json",
        "-H",
        &format!("x-goog-api-key: {}", api_key),
        "--data-binary",
        &format!("@{}", req_tmp.to_string_lossy()),
        &url,
    ]);
    configure_no_window(&mut cmd);
    let output = cmd.output();
    let _ = fs::remove_file(&req_tmp);

    let out = output.context("Gemini API 호출(curl)에 실패했습니다.")?;
    if !out.status.success() {
        anyhow::bail!("curl 실행 실패: {}", String::from_utf8_lossy(&out.stderr));
    }

    let resp_json: Value = serde_json::from_slice(&out.stdout)
        .context("Gemini API 응답을 JSON으로 파싱하지 못했습니다.")?;

    if let Some(err) = resp_json.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown Gemini API error");
        anyhow::bail!("Gemini API 오류 ({}): {}", model, msg);
    }

    let parts = resp_json
        .pointer("/candidates/0/content/parts")
        .and_then(|v| v.as_array())
        .context("Gemini 응답에 생성된 이미지 파트가 없습니다.")?;

    for part in parts {
        let inline = part.get("inlineData").or_else(|| part.get("inline_data"));
        if let Some(obj) = inline {
            if let Some(b64) = obj.get("data").and_then(|v| v.as_str()) {
                let mime = obj
                    .get("mimeType")
                    .or_else(|| obj.get("mime_type"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("image/png");
                let ext = if mime.contains("jpeg") || mime.contains("jpg") {
                    "jpg"
                } else if mime.contains("webp") {
                    "webp"
                } else {
                    "png"
                };
                let bytes = BASE64_STD.decode(b64.as_bytes()).context("Base64 디코딩 실패")?;
                return Ok((ext.to_string(), bytes));
            }
        }
    }
    anyhow::bail!("응답에서 이미지 데이터를 찾지 못했습니다.");
}

fn generate_via_gemini_api(
    root: &Path,
    req: &NanoBananaRequest,
    explicit_out: Option<&Path>,
) -> Result<Value> {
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
        .context("Gemini API 키가 설정되지 않았습니다. 'Gemini API 키' 입력창에 키를 저장하거나 'Antigravity (Google 로그인)' / 'OpenAI GPT Image' 탭을 선택하세요.")?;

    let source_file = req
        .source_image
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| resolve_safe_public_image(root, s))
        .transpose()?;

    let mut candidates = Vec::new();
    let requested = req
        .model
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty() && !s.starts_with("gpt-image") && !s.starts_with("dall-e"))
        .unwrap_or(if settings.default_model.is_empty() {
            "gemini-nano-banana-3"
        } else {
            &settings.default_model
        })
        .to_string();
    candidates.push(requested.clone());
    if requested == "gemini-neon-banana-3" || requested == "gemini-nano-banana-3" {
        candidates.push("gemini-3.1-flash-image-preview".to_string());
    } else if requested == "gemini-nano-banana-2.1" {
        candidates.push("gemini-2.5-flash-image".to_string());
    }

    let aspect_ratio = req.aspect_ratio.as_deref().unwrap_or("16:9").trim();
    let transparent = req.transparent.unwrap_or(false);
    let image_size = req.image_size.as_deref().unwrap_or("1K").trim();

    let mut last_err = anyhow::anyhow!("알 수 없는 Gemini API 오류");
    for (idx, m) in candidates.iter().enumerate() {
        let src_ref = source_file.as_ref().map(|(p, mm)| (p.as_path(), *mm));
        match call_gemini_generate_once(root, &api_key, m, &req.prompt, aspect_ratio, image_size, transparent, src_ref) {
            Ok((ext, bytes)) => {
                let ts = now_ms();
                let dest = resolve_image_destination(root, req.target.as_deref(), "nb", &ext, ts, explicit_out)?;
                fs::write(&dest.dest_file, &bytes)?;
                return Ok(json!({
                    "ok": true,
                    "provider": "gemini",
                    "filename": dest.filename,
                    "path": dest.dest_file.to_string_lossy(),
                    "publicSrc": dest.public_src,
                    "target": dest.scope,
                    "model": m,
                    "requestedModel": requested,
                    "url": dest.url
                }));
            }
            Err(e) => {
                let msg = e.to_string().to_ascii_lowercase();
                let is_model_err = msg.contains("not found") || msg.contains("not supported") || msg.contains("404");
                last_err = e;
                if idx + 1 < candidates.len() && is_model_err {
                    continue;
                }
                break;
            }
        }
    }
    Err(last_err)
}

fn call_openai_edit_once(
    api_key: &str,
    model: &str,
    prompt: &str,
    size: &str,
    transparent: bool,
    src_path: &Path,
) -> Result<Vec<u8>> {
    let curl_exe = if cfg!(windows) { "curl.exe" } else { "curl" };
    let mut cmd = Command::new(curl_exe);
    let auth_hdr = format!("Authorization: Bearer {}", api_key);
    let image_arg = format!("image=@{}", src_path.to_string_lossy());
    let prompt_arg = format!("prompt={}", prompt.trim());
    let model_arg = format!("model={}", model);
    let size_arg = format!("size={}", size);
    let mut args = vec![
        "-sS".to_string(),
        "--max-time".to_string(),
        "120".to_string(),
        "-X".to_string(),
        "POST".to_string(),
        "-H".to_string(),
        auth_hdr,
        "-F".to_string(),
        model_arg,
        "-F".to_string(),
        prompt_arg,
        "-F".to_string(),
        size_arg,
        "-F".to_string(),
        image_arg,
    ];
    if model.starts_with("gpt-image") {
        args.push("-F".to_string());
        args.push("output_format=png".to_string());
        if transparent {
            args.push("-F".to_string());
            args.push("background=transparent".to_string());
        }
    } else {
        args.push("-F".to_string());
        args.push("response_format=b64_json".to_string());
    }
    args.push("https://api.openai.com/v1/images/edits".to_string());

    cmd.args(&args);
    configure_no_window(&mut cmd);
    let out = cmd.output().context("OpenAI Image Edit 호출(curl)에 실패했습니다.")?;
    if !out.status.success() {
        anyhow::bail!("curl 실행 실패: {}", String::from_utf8_lossy(&out.stderr));
    }

    let resp_json: Value = serde_json::from_slice(&out.stdout)
        .context("OpenAI API 응답을 JSON으로 파싱하지 못했습니다.")?;

    if let Some(err) = resp_json.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown OpenAI API error");
        anyhow::bail!("OpenAI Image Edit 오류 ({}): {}", model, msg);
    }

    if let Some(b64) = resp_json.pointer("/data/0/b64_json").and_then(|v| v.as_str()) {
        return BASE64_STD
            .decode(b64.as_bytes())
            .context("OpenAI Base64 디코딩 실패");
    }

    if let Some(img_url) = resp_json.pointer("/data/0/url").and_then(|v| v.as_str()) {
        let mut dl = Command::new(curl_exe);
        dl.args(["-sSL", "--max-time", "60", img_url]);
        configure_no_window(&mut dl);
        let dl_out = dl.output().context("OpenAI 이미지 URL 다운로드 실패")?;
        if dl_out.status.success() && !dl_out.stdout.is_empty() {
            return Ok(dl_out.stdout);
        }
    }

    anyhow::bail!("OpenAI Edit 응답에서 이미지 데이터를 찾지 못했습니다.");
}

fn call_openai_generate_once(
    root: &Path,
    api_key: &str,
    model: &str,
    prompt: &str,
    size: &str,
    transparent: bool,
) -> Result<Vec<u8>> {
    let mut body = serde_json::Map::new();
    body.insert("model".into(), json!(model));
    body.insert("prompt".into(), json!(prompt.trim()));
    body.insert("size".into(), json!(size));
    body.insert("n".into(), json!(1));
    if model.starts_with("gpt-image") {
        body.insert("quality".into(), json!("high"));
        body.insert("output_format".into(), json!("png"));
        if transparent {
            body.insert("background".into(), json!("transparent"));
        }
    } else {
        body.insert("response_format".into(), json!("b64_json"));
    }

    let work_dir = root.join("work");
    fs::create_dir_all(&work_dir)?;
    let ts = now_ms();
    let req_tmp = work_dir.join(format!(".oai_req_{}.json", ts));
    fs::write(&req_tmp, serde_json::to_vec(&Value::Object(body))?)?;

    let curl_exe = if cfg!(windows) { "curl.exe" } else { "curl" };
    let mut cmd = Command::new(curl_exe);
    cmd.args([
        "-sS",
        "--max-time",
        "120",
        "-X",
        "POST",
        "-H",
        "Content-Type: application/json",
        "-H",
        &format!("Authorization: Bearer {}", api_key),
        "--data-binary",
        &format!("@{}", req_tmp.to_string_lossy()),
        "https://api.openai.com/v1/images/generations",
    ]);
    configure_no_window(&mut cmd);
    let output = cmd.output();
    let _ = fs::remove_file(&req_tmp);

    let out = output.context("OpenAI API 호출(curl)에 실패했습니다.")?;
    if !out.status.success() {
        anyhow::bail!("curl 실행 실패: {}", String::from_utf8_lossy(&out.stderr));
    }

    let resp_json: Value = serde_json::from_slice(&out.stdout)
        .context("OpenAI API 응답을 JSON으로 파싱하지 못했습니다.")?;

    if let Some(err) = resp_json.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown OpenAI API error");
        anyhow::bail!("OpenAI Image 오류 ({}): {}", model, msg);
    }

    if let Some(b64) = resp_json.pointer("/data/0/b64_json").and_then(|v| v.as_str()) {
        return BASE64_STD
            .decode(b64.as_bytes())
            .context("OpenAI Base64 디코딩 실패");
    }

    if let Some(img_url) = resp_json.pointer("/data/0/url").and_then(|v| v.as_str()) {
        let mut dl = Command::new(curl_exe);
        dl.args(["-sSL", "--max-time", "60", img_url]);
        configure_no_window(&mut dl);
        let dl_out = dl.output().context("OpenAI 이미지 URL 다운로드 실패")?;
        if dl_out.status.success() && !dl_out.stdout.is_empty() {
            return Ok(dl_out.stdout);
        }
    }

    anyhow::bail!("OpenAI 응답에서 이미지 데이터를 찾지 못했습니다.");
}

fn generate_via_openai(
    root: &Path,
    req: &NanoBananaRequest,
    explicit_out: Option<&Path>,
) -> Result<Value> {
    let settings = load_settings(root);
    let api_key = req
        .api_key
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(String::from)
        .or_else(|| {
            let k = settings.openai_api_key.trim();
            if k.is_empty() { None } else { Some(k.to_string()) }
        })
        .or_else(|| std::env::var("OPENAI_API_KEY").ok())
        .context("OpenAI API 키가 설정되지 않았습니다. 'OpenAI GPT Image API 키'를 저장하거나 환경변수 OPENAI_API_KEY 를 설정하세요.")?;

    let source_file = req
        .source_image
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| resolve_safe_public_image(root, s))
        .transpose()?;

    let requested = req
        .model
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty() && (s.starts_with("gpt-image") || s.starts_with("dall-e")))
        .unwrap_or(if settings.openai_image_model.trim().is_empty() {
            "gpt-image-2.5-sunburst"
        } else {
            settings.openai_image_model.trim()
        })
        .to_string();

    let mut candidates = vec![requested.clone()];
    for fb in ["gpt-image-1.5", "gpt-image-1"] {
        if !candidates.iter().any(|c| c == fb) {
            candidates.push(fb.to_string());
        }
    }

    let size = map_aspect_to_openai_size(req.aspect_ratio.as_deref().unwrap_or("16:9"));
    let transparent = req.transparent.unwrap_or(false);

    let mut last_err = anyhow::anyhow!("OpenAI 이미지 생성 실패");
    for (idx, m) in candidates.iter().enumerate() {
        let res = match &source_file {
            Some((src_path, _)) => call_openai_edit_once(&api_key, m, &req.prompt, size, transparent, src_path),
            None => call_openai_generate_once(root, &api_key, m, &req.prompt, size, transparent),
        };
        match res {
            Ok(bytes) => {
                let ts = now_ms();
                let dest = resolve_image_destination(root, req.target.as_deref(), "gpt", "png", ts, explicit_out)?;
                fs::write(&dest.dest_file, &bytes)?;
                return Ok(json!({
                    "ok": true,
                    "provider": "openai",
                    "filename": dest.filename,
                    "path": dest.dest_file.to_string_lossy(),
                    "publicSrc": dest.public_src,
                    "target": dest.scope,
                    "model": m,
                    "requestedModel": requested,
                    "url": dest.url
                }));
            }
            Err(e) => {
                let msg = e.to_string().to_ascii_lowercase();
                let is_model_err = msg.contains("model")
                    && (msg.contains("does not exist")
                        || msg.contains("not found")
                        || msg.contains("invalid")
                        || msg.contains("not_found"));
                last_err = e;
                if idx + 1 < candidates.len() && is_model_err {
                    continue;
                }
                break;
            }
        }
    }
    Err(last_err)
}

fn dispatch_image_generation(
    root: &Path,
    req: &NanoBananaRequest,
    explicit_out: Option<&Path>,
) -> Result<Value> {
    let settings = load_settings(root);
    let model_hint = req.model.as_deref().unwrap_or("").trim();
    let mode = req
        .provider
        .as_deref()
        .or(req.auth_mode.as_deref())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if model_hint.starts_with("gpt-image") || model_hint.starts_with("dall-e") {
                "openai"
            } else {
                settings.nb_auth_mode.as_str()
            }
        });

    match mode {
        "openai" => generate_via_openai(root, req, explicit_out),
        "apikey" | "gemini" => generate_via_gemini_api(root, req, explicit_out),
        _ => generate_via_antigravity(root, req, explicit_out),
    }
}

fn handle_nanobanana_generate(root: &Path, mut req: NanoBananaRequest) -> Result<Value> {
    if let Some(preset) = req.style_preset.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !req.prompt.contains(preset) {
            req.prompt = format!("[Style: {}] {}", preset, req.prompt.trim());
        }
    }
    dispatch_image_generation(root, &req, None)
}

#[derive(Clone)]
struct MediaCandidateScore {
    src: String,
    kind: String,
    label: String,
    aspect_ratio: f64,
    brightness: f64,
    warmth: f64,
    saturation: f64,
    focus_x: f64,
    focus_y: f64,
}

fn load_media_candidates_for_layout(root: &Path) -> Vec<MediaCandidateScore> {
    let mut items = Vec::new();
    let mut seen_src = std::collections::HashSet::new();

    let mf_path = root.join("work/media_manifest.json");
    if let Ok(raw) = fs::read_to_string(&mf_path) {
        if let Ok(val) = serde_json::from_str::<Value>(&raw) {
            if let Some(arr) = val.get("items").and_then(|v| v.as_array()) {
                for it in arr {
                    let Some(pub_src) = it.get("publicSrc").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    if !root.join("video-engine/public").join(pub_src).is_file() {
                        continue;
                    }
                    let orig = it
                        .get("originalFile")
                        .and_then(|v| v.as_str())
                        .and_then(|s| Path::new(s).file_name().and_then(|f| f.to_str()))
                        .unwrap_or(pub_src);
                    let w = it.get("width").and_then(|v| v.as_f64()).unwrap_or(1600.0);
                    let h = it.get("height").and_then(|v| v.as_f64()).unwrap_or(900.0);
                    let ar = it
                        .get("aspectRatio")
                        .and_then(|v| v.as_f64())
                        .unwrap_or_else(|| if h > 0.0 { w / h } else { 1.778 });
                    seen_src.insert(pub_src.to_string());
                    items.push(MediaCandidateScore {
                        src: pub_src.to_string(),
                        kind: it.get("kind").and_then(|v| v.as_str()).unwrap_or("image").to_string(),
                        label: orig.to_string(),
                        aspect_ratio: ar,
                        brightness: it.get("brightness").and_then(|v| v.as_f64()).unwrap_or(0.55),
                        warmth: it.get("warmth").and_then(|v| v.as_f64()).unwrap_or(0.0),
                        saturation: it.get("saturation").and_then(|v| v.as_f64()).unwrap_or(0.35),
                        focus_x: it.get("focusX").and_then(|v| v.as_f64()).unwrap_or(0.5),
                        focus_y: it.get("focusY").and_then(|v| v.as_f64()).unwrap_or(0.45),
                    });
                }
            }
        }
    }

    for (name, _, _) in list_dir_files(&root.join("video-engine/public/media")) {
        let src = format!("media/{}", name);
        if seen_src.contains(&src) {
            continue;
        }
        let ext = Path::new(&name)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let kind = if is_video_ext(&ext) {
            "video"
        } else if is_preview_image_ext(&ext) {
            "image"
        } else {
            continue;
        };
        items.push(MediaCandidateScore {
            src,
            kind: kind.to_string(),
            label: name,
            aspect_ratio: 1.5,
            brightness: 0.55,
            warmth: 0.0,
            saturation: 0.35,
            focus_x: 0.5,
            focus_y: 0.45,
        });
    }
    items
}

pub(crate) fn generate_scene_layout_smart(root: &Path, prompt: &str, aspect_ratio: &str) -> Value {
    let p_lower = prompt.trim().to_ascii_lowercase();
    let p_raw = prompt.trim();
    let aspect = normalize_aspect_choice(aspect_ratio);
    let is_portrait = aspect == "9:16" || aspect == "4:5";
    let is_square = aspect == "1:1";
    let canvas_ar = match aspect.as_str() {
        "9:16" => 9.0 / 16.0,
        "4:5" => 4.0 / 5.0,
        "1:1" => 1.0,
        _ => 16.0 / 9.0,
    };

    let candidates = load_media_candidates_for_layout(root);
    let mut explicit_sum = 0usize;
    let chars: Vec<char> = p_lower.chars().collect();
    for i in 0..chars.len() {
        if let Some(d) = chars[i].to_digit(10) {
            let next_c = chars.get(i + 1).copied();
            if d >= 1 && d <= 4 && matches!(next_c, Some('장') | Some('컷')) {
                explicit_sum += d as usize;
            }
        }
    }
    let requested_count: usize = if explicit_sum > 0 {
        explicit_sum.clamp(1, 4)
    } else if p_lower.contains("격자") || p_lower.contains("콜라주") || p_lower.contains("그리드") {
        4
    } else if p_lower.contains("단독") || p_lower.contains("한장") || p_lower.contains("풀화면") {
        1
    } else if p_lower.contains("분할") || p_lower.contains("비교") || p_lower.contains("투샷") || p_lower.contains("양옆") || p_lower.contains("위아래") {
        2
    } else if p_lower.contains("엽서") || p_lower.contains("매거진") || p_lower.contains("오른쪽") || p_lower.contains("왼쪽") {
        3
    } else if !candidates.is_empty() && candidates.len() <= 2 {
        candidates.len()
    } else {
        3
    };

    let frame_style = if p_lower.contains("폴라로이드") || p_lower.contains("polaroid") {
        "polaroid"
    } else if p_lower.contains("필름") || p_lower.contains("film") || p_lower.contains("시네마") {
        "film"
    } else if p_lower.contains("원형") || p_lower.contains("동그") || p_lower.contains("circle") {
        "circle"
    } else if p_lower.contains("심플") || p_lower.contains("깔끔") || p_lower.contains("미니멀") {
        "clean"
    } else {
        "card"
    };

    let background = if p_lower.contains("크림") || p_lower.contains("엽서") || p_lower.contains("화이트") || p_lower.contains("밝") || p_lower.contains("편지") {
        "cream"
    } else if p_lower.contains("어두") || p_lower.contains("블랙") || p_lower.contains("밤") || p_lower.contains("필름") || p_lower.contains("시네마") {
        "dark-film"
    } else if p_lower.contains("그라데이션") || p_lower.contains("네온") || p_lower.contains("노을") || p_lower.contains("화려") {
        "gradient"
    } else {
        "navy"
    };

    let right_hero = p_lower.contains("오른쪽 큰") || p_lower.contains("오른쪽에 큰") || p_lower.contains("우측 큰");
    let force_side_by_side = p_lower.contains("좌우") || p_lower.contains("양옆");

    let mut slots: Vec<Value> = match requested_count {
        1 => vec![json!({
            "x": if is_portrait { 7 } else { 11 },
            "y": if is_portrait { 12 } else { 8 },
            "w": if is_portrait { 86 } else { 78 },
            "h": if is_portrait { 66 } else { 78 },
            "rot": -0.6,
            "frame": frame_style,
            "role": "메인 대표 사진"
        })],
        2 => {
            if is_portrait && !force_side_by_side {
                vec![
                    json!({ "x": 7, "y": 10, "w": 86, "h": 42, "rot": -1.0, "frame": frame_style, "role": "상단 메인 사진" }),
                    json!({ "x": 7, "y": 54, "w": 86, "h": 34, "rot": 1.0, "frame": frame_style, "role": "하단 보조 사진" }),
                ]
            } else {
                vec![
                    json!({ "x": 5, "y": if is_portrait { 22 } else { 11 }, "w": 43, "h": if is_portrait { 52 } else { 74 }, "rot": -1.5, "frame": frame_style, "role": "왼쪽 사진" }),
                    json!({ "x": 52, "y": if is_portrait { 22 } else { 11 }, "w": 43, "h": if is_portrait { 52 } else { 74 }, "rot": 1.5, "frame": frame_style, "role": "오른쪽 사진" }),
                ]
            }
        }
        4 => vec![
            json!({ "x": 6, "y": 10, "w": 42, "h": 37, "rot": -1.2, "frame": frame_style, "role": "좌상단 사진" }),
            json!({ "x": 52, "y": 10, "w": 42, "h": 37, "rot": 1.2, "frame": frame_style, "role": "우상단 사진" }),
            json!({ "x": 6, "y": 50, "w": 42, "h": 37, "rot": 0.9, "frame": frame_style, "role": "좌하단 사진" }),
            json!({ "x": 52, "y": 50, "w": 42, "h": 37, "rot": -0.9, "frame": frame_style, "role": "우하단 사진" }),
        ],
        _ => {
            if is_portrait {
                vec![
                    json!({ "x": 6, "y": 8, "w": 88, "h": 46, "rot": -0.8, "frame": frame_style, "role": "상단 메인 사진" }),
                    json!({ "x": 6, "y": 57, "w": 42, "h": 28, "rot": -1.8, "frame": frame_style, "role": "하단 왼쪽 사진" }),
                    json!({ "x": 52, "y": 57, "w": 42, "h": 28, "rot": 1.8, "frame": frame_style, "role": "하단 오른쪽 사진" }),
                ]
            } else if is_square {
                if right_hero {
                    vec![
                        json!({ "x": 6, "y": 10, "w": 35, "h": 37, "rot": -1.6, "frame": frame_style, "role": "왼쪽 위 사진" }),
                        json!({ "x": 6, "y": 51, "w": 35, "h": 37, "rot": 1.4, "frame": frame_style, "role": "왼쪽 아래 사진" }),
                        json!({ "x": 44, "y": 10, "w": 50, "h": 78, "rot": 0.8, "frame": frame_style, "role": "오른쪽 대표 사진" }),
                    ]
                } else {
                    vec![
                        json!({ "x": 6, "y": 10, "w": 50, "h": 78, "rot": -0.8, "frame": frame_style, "role": "왼쪽 대표 사진" }),
                        json!({ "x": 59, "y": 10, "w": 35, "h": 37, "rot": 1.6, "frame": frame_style, "role": "오른쪽 위 사진" }),
                        json!({ "x": 59, "y": 51, "w": 35, "h": 37, "rot": -1.4, "frame": frame_style, "role": "오른쪽 아래 사진" }),
                    ]
                }
            } else if right_hero {
                vec![
                    json!({ "x": 5, "y": 9, "w": 34, "h": 37, "rot": -1.6, "frame": frame_style, "role": "왼쪽 위 사진" }),
                    json!({ "x": 5, "y": 50, "w": 34, "h": 37, "rot": 1.4, "frame": frame_style, "role": "왼쪽 아래 사진" }),
                    json!({ "x": 42, "y": 9, "w": 53, "h": 78, "rot": 0.8, "frame": frame_style, "role": "오른쪽 대표 사진" }),
                ]
            } else {
                vec![
                    json!({ "x": 5, "y": 9, "w": 53, "h": 78, "rot": -0.8, "frame": frame_style, "role": "왼쪽 대표 사진" }),
                    json!({ "x": 61, "y": 9, "w": 34, "h": 37, "rot": 1.6, "frame": frame_style, "role": "오른쪽 위 사진" }),
                    json!({ "x": 61, "y": 50, "w": 34, "h": 37, "rot": -1.4, "frame": frame_style, "role": "오른쪽 아래 사진" }),
                ]
            }
        }
    };

    if p_lower.contains("기울기 없") || p_lower.contains("반듯") || p_lower.contains("정갈") {
        for s in &mut slots {
            if let Some(obj) = s.as_object_mut() {
                obj.insert("rot".into(), json!(0.0));
            }
        }
    }

    let mut used = std::collections::HashSet::new();
    let mut recommended_photos = Vec::new();
    for (slot_idx, slot_val) in slots.iter().enumerate() {
        let sw = slot_val.get("w").and_then(|v| v.as_f64()).unwrap_or(50.0);
        let sh = slot_val.get("h").and_then(|v| v.as_f64()).unwrap_or(50.0);
        let slot_ar = (sw / sh.max(1.0)) * canvas_ar;
        let role = slot_val.get("role").and_then(|v| v.as_str()).unwrap_or("사진 슬롯");

        let mut scored: Vec<(f64, &MediaCandidateScore, String)> = candidates
            .iter()
            .map(|c| {
                let ar_diff = (c.aspect_ratio.max(0.2) / slot_ar.max(0.2)).ln().abs();
                let ar_score = 40.0 / (1.0 + ar_diff * 1.4);
                let mut mood_score = 0.0;
                let mut reason_parts = Vec::new();
                if ar_diff < 0.35 {
                    reason_parts.push(if slot_ar >= 1.05 { "가로 구도 일치" } else if slot_ar <= 0.9 { "세로 구도 일치" } else { "구도 균형 적합" });
                } else {
                    reason_parts.push("자연스러운 크롭 배치");
                }
                if (p_lower.contains("따뜻") || p_lower.contains("노을") || p_lower.contains("은혜") || p_lower.contains("감성")) && c.warmth > 0.05 {
                    mood_score += 20.0;
                    reason_parts.push("따뜻한 색감");
                }
                if (p_lower.contains("시원") || p_lower.contains("바다") || p_lower.contains("하늘") || p_lower.contains("청량")) && c.warmth < -0.05 {
                    mood_score += 20.0;
                    reason_parts.push("청량한 색감");
                }
                if (p_lower.contains("밝") || p_lower.contains("화사") || p_lower.contains("아침")) && c.brightness > 0.62 {
                    mood_score += 15.0;
                    reason_parts.push("밝은 노출");
                }
                if (p_lower.contains("밤") || p_lower.contains("야경") || p_lower.contains("별")) && c.brightness < 0.45 {
                    mood_score += 20.0;
                    reason_parts.push("야경 분위기");
                }
                let lbl_low = c.label.to_ascii_lowercase();
                for kw in ["beach", "sky", "bus", "smile", "night", "chapel", "sunset", "group", "sea", "jeju"] {
                    if (p_lower.contains(kw) || (kw == "group" && p_lower.contains("단체")) || (kw == "chapel" && p_lower.contains("예배"))) && lbl_low.contains(kw) {
                        mood_score += 25.0;
                    }
                }
                if c.kind == "video" && p_lower.contains("영상") {
                    mood_score += 18.0;
                    reason_parts.push("현장 영상 클립");
                }
                let dup_penalty = if used.contains(&c.src) { -45.0 } else { 0.0 };
                let total = ar_score + mood_score + (c.saturation * 10.0) + dup_penalty;
                (total, c, reason_parts.into_iter().take(2).collect::<Vec<_>>().join(" · "))
            })
            .collect();

        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        if let Some((_, best, _)) = scored.first() {
            used.insert(best.src.clone());
        }

        let top_cands: Vec<Value> = scored
            .iter()
            .take(6)
            .map(|(sc, c, reason)| {
                json!({
                    "src": c.src,
                    "kind": c.kind,
                    "label": c.label,
                    "focusX": (c.focus_x * 100.0).round() / 100.0,
                    "focusY": (c.focus_y * 100.0).round() / 100.0,
                    "score": sc.round(),
                    "reason": reason,
                    "url": format!("/api/file/public-media/{}", urlencoding::encode(c.src.strip_prefix("media/").unwrap_or(&c.src)))
                })
            })
            .collect();

        let pick = top_cands.first().cloned().unwrap_or_else(|| json!({}));
        recommended_photos.push(json!({
            "slotIndex": slot_idx,
            "role": role,
            "src": pick.get("src").cloned().unwrap_or(json!("media/P01.jpg")),
            "kind": pick.get("kind").cloned().unwrap_or(json!("image")),
            "focusX": pick.get("focusX").cloned().unwrap_or(json!(0.5)),
            "focusY": pick.get("focusY").cloned().unwrap_or(json!(0.45)),
            "label": pick.get("label").cloned().unwrap_or(json!("추천 사진")),
            "reason": pick.get("reason").cloned().unwrap_or(json!("구도 추천")),
            "candidates": top_cands
        }));
    }

    let layout_name = if p_raw.is_empty() {
        format!("AI 맞춤 {}칸 레이아웃 ({})", slots.len(), aspect)
    } else {
        let short: String = p_raw.chars().take(24).collect();
        if p_raw.chars().count() > 24 {
            format!("{}…", short)
        } else {
            short
        }
    };

    json!({
        "ok": true,
        "usedAgent": false,
        "layoutName": layout_name,
        "aspectRatio": aspect,
        "customConfig": {
            "layoutName": layout_name,
            "background": background,
            "frameStyle": frame_style,
            "accentGlow": false,
            "slots": slots
        },
        "recommendedPhotos": recommended_photos
    })
}

fn handle_scene_ai_layout(root: &Path, body: &Value) -> Result<Value> {
    let prompt = body
        .get("prompt")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if prompt.is_empty() {
        anyhow::bail!("원하시는 화면 레이아웃 구성을 간단히 적어주세요.");
    }
    let aspect = body
        .get("aspectRatio")
        .and_then(|v| v.as_str())
        .unwrap_or("16:9");
    let use_agent = body
        .get("useAgent")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let agent_id = body
        .get("agentId")
        .and_then(|v| v.as_str())
        .unwrap_or("claude");
    let auto_approve = body
        .get("autoApprove")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let custom_tpl = body
        .get("customTemplate")
        .and_then(|v| v.as_str())
        .unwrap_or("");

    let mut base = generate_scene_layout_smart(root, prompt, aspect);

    if use_agent {
        let out_json_path = root.join("work/.scene_layout_result.json");
        let _ = fs::remove_file(&out_json_path);
        let cands = load_media_candidates_for_layout(root);
        let media_summary: Vec<String> = cands
            .iter()
            .take(24)
            .map(|c| {
                format!(
                    "{} ({}, ar={:.2}, bright={:.2}, warmth={:.2}, file={})",
                    c.src, c.kind, c.aspect_ratio, c.brightness, c.warmth, c.label
                )
            })
            .collect();
        let agent_prompt = format!(
            "Design a scene photo layout JSON for prompt: \"{}\" (aspectRatio: {}).\n\
             Available media:\n{}\n\n\
             Write valid JSON to `{}` with keys:\n\
             - \"background\": \"cream\" | \"navy\" | \"dark-film\" | \"gradient\"\n\
             - \"frameStyle\": \"card\" | \"polaroid\" | \"film\" | \"circle\" | \"clean\"\n\
             - \"slots\": array of 1..4 non-overlapping objects {{ \"x\": 0..90, \"y\": 0..90, \"w\": 15..95, \"h\": 15..95, \"rot\": -15..15, \"frame\": \"...\", \"role\": \"korean role\" }}\n\
             - \"picks\": array of {{ \"src\": \"media/...\", \"reason\": \"short korean reason\" }} matching slots length.\n\
             Save cleanly and exit.",
            prompt,
            aspect,
            media_summary.join("\n"),
            out_json_path.to_string_lossy()
        );
        if write_agent_prompt_file(root, ".scene_layout_prompt.md", &agent_prompt).is_ok() {
            if let Ok((mut cmd, _)) = make_agent_command(
                root,
                agent_id,
                "Read work/.scene_layout_prompt.md and write valid JSON to work/.scene_layout_result.json.",
                custom_tpl,
                auto_approve,
            ) {
                cmd.stdin(Stdio::null());
                if let Ok(out) = cmd.output() {
                    if out.status.success() && out_json_path.is_file() {
                        if let Ok(raw) = fs::read_to_string(&out_json_path) {
                            if let Ok(agent_val) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) {
                                if let Some(slots_arr) = agent_val.get("slots").and_then(|v| v.as_array()) {
                                    let valid_slots: Vec<Value> = slots_arr
                                        .iter()
                                        .take(4)
                                        .filter_map(|s| {
                                            let x = s.get("x").and_then(|v| v.as_f64())?.clamp(0.0, 85.0);
                                            let y = s.get("y").and_then(|v| v.as_f64())?.clamp(0.0, 85.0);
                                            let w = s.get("w").and_then(|v| v.as_f64())?.clamp(15.0, 100.0 - x);
                                            let h = s.get("h").and_then(|v| v.as_f64())?.clamp(15.0, 100.0 - y);
                                            let rot = s.get("rot").and_then(|v| v.as_f64()).unwrap_or(0.0).clamp(-20.0, 20.0);
                                            let frame = s.get("frame").and_then(|v| v.as_str()).unwrap_or("card");
                                            let role = s.get("role").and_then(|v| v.as_str()).unwrap_or("추천 배치");
                                            Some(json!({ "x": x, "y": y, "w": w, "h": h, "rot": rot, "frame": frame, "role": role }))
                                        })
                                        .collect();
                                    if !valid_slots.is_empty() {
                                        let slot_len = valid_slots.len();
                                        let slot_roles: Vec<String> = valid_slots
                                            .iter()
                                            .map(|sv| {
                                                sv.get("role")
                                                    .and_then(|v| v.as_str())
                                                    .unwrap_or("추천 배치")
                                                    .to_string()
                                            })
                                            .collect();
                                        if let Some(cfg) = base.get_mut("customConfig").and_then(|v| v.as_object_mut()) {
                                            if let Some(bg) = agent_val.get("background").and_then(|v| v.as_str()) {
                                                cfg.insert("background".into(), json!(bg));
                                            }
                                            if let Some(fs_s) = agent_val.get("frameStyle").and_then(|v| v.as_str()) {
                                                cfg.insert("frameStyle".into(), json!(fs_s));
                                            }
                                            cfg.insert("slots".into(), Value::Array(valid_slots));
                                        }
                                        if let Some(obj) = base.as_object_mut() {
                                            obj.insert("usedAgent".into(), json!(true));
                                        }
                                        if let Some(recs) = base.get_mut("recommendedPhotos").and_then(|v| v.as_array_mut()) {
                                            recs.truncate(slot_len);
                                            while recs.len() < slot_len {
                                                let idx = recs.len();
                                                let cand = if !cands.is_empty() {
                                                    Some(&cands[idx % cands.len()])
                                                } else {
                                                    None
                                                };
                                                let src = cand.map(|c| c.src.as_str()).unwrap_or("media/P01.jpg");
                                                let kind = cand.map(|c| c.kind.as_str()).unwrap_or("image");
                                                let label = cand.map(|c| c.label.as_str()).unwrap_or("추천 사진");
                                                let role = slot_roles.get(idx).map(|s| s.as_str()).unwrap_or("추천 배치");
                                                recs.push(json!({
                                                    "slotIndex": idx,
                                                    "role": role,
                                                    "src": src,
                                                    "kind": kind,
                                                    "focusX": cand.map(|c| c.focus_x).unwrap_or(0.5),
                                                    "focusY": cand.map(|c| c.focus_y).unwrap_or(0.45),
                                                    "label": label,
                                                    "reason": "AI 레이아웃 슬롯 추천",
                                                    "candidates": recs.first().and_then(|r| r.get("candidates")).cloned().unwrap_or(json!([]))
                                                }));
                                            }
                                            for (i, rec) in recs.iter_mut().enumerate() {
                                                if let Some(ro) = rec.as_object_mut() {
                                                    ro.insert("slotIndex".into(), json!(i));
                                                    if let Some(role) = slot_roles.get(i) {
                                                        ro.insert("role".into(), json!(role));
                                                    }
                                                }
                                            }
                                            if let Some(picks) = agent_val.get("picks").and_then(|v| v.as_array()) {
                                                for (i, rec) in recs.iter_mut().enumerate() {
                                                    if let Some(pk) = picks.get(i) {
                                                        if let Some(src) = pk.get("src").and_then(|v| v.as_str()) {
                                                            if root.join("video-engine/public").join(src).is_file() {
                                                                if let Some(ro) = rec.as_object_mut() {
                                                                    ro.insert("src".into(), json!(src));
                                                                    if let Some(rsn) = pk.get("reason").and_then(|v| v.as_str()) {
                                                                        ro.insert("reason".into(), json!(rsn));
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    Ok(base)
}

pub fn run_generate_image_cli(
    root: &Path,
    prompt: &str,
    out_path: Option<&Path>,
    provider: &str,
    model: Option<&str>,
    aspect: &str,
    size: &str,
    transparent: bool,
    target: &str,
) -> Result<Value> {
    let settings = load_settings(root);
    let resolved_provider = match provider.trim() {
        "auto" | "" => {
            if !settings.gemini_api_key.trim().is_empty()
                || std::env::var("GEMINI_API_KEY").ok().map(|s| !s.trim().is_empty()).unwrap_or(false)
            {
                if settings.nb_auth_mode == "antigravity" && resolve_agy_cli().is_some() {
                    "antigravity"
                } else {
                    "apikey"
                }
            } else if !settings.openai_api_key.trim().is_empty()
                || std::env::var("OPENAI_API_KEY").ok().map(|s| !s.trim().is_empty()).unwrap_or(false)
            {
                "openai"
            } else if resolve_agy_cli().is_some() {
                "antigravity"
            } else {
                "apikey"
            }
        }
        other => other,
    };

    let req = NanoBananaRequest {
        prompt: prompt.to_string(),
        model: model.map(|s| s.to_string()),
        aspect_ratio: Some(aspect.to_string()),
        image_size: Some(if size.trim().is_empty() { "1K" } else { size.trim() }.to_string()),
        transparent: Some(transparent),
        target: Some(if target.trim().is_empty() { "media" } else { target.trim() }.to_string()),
        auth_mode: Some(resolved_provider.to_string()),
        provider: Some(resolved_provider.to_string()),
        api_key: None,
        source_image: None,
        style_preset: None,
    };

    dispatch_image_generation(root, &req, out_path)
}

fn search_youtube_bgm(root: &Path, query: &str) -> Result<Vec<Value>> {
    let cli = resolve_ytdlp(root)
        .context("yt-dlp 가 설치되어 있지 않습니다. 상단의 'yt-dlp 자동 설치' 버튼을 눌러주세요.")?;
    let trimmed = query.trim();
    if trimmed.is_empty() {
        bail!("검색어 또는 유튜브 링크를 입력하세요.");
    }
    let target = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("ytsearch8:{}", trimmed)
    };

    let args = vec![
        "--flat-playlist".to_string(),
        "--dump-json".to_string(),
        "--no-warnings".to_string(),
        "--encoding".to_string(),
        "utf-8".to_string(),
        target,
    ];
    let mut cmd = build_cli_command(&cli, &args, root);
    let out = cmd.output().context("yt-dlp 검색 실행 실패")?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        bail!("유튜브 검색 오류: {}", err.trim());
    }

    let text = String::from_utf8_lossy(&out.stdout);
    let mut items = Vec::new();
    for line in text.lines() {
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
        let title = v
            .get("title")
            .and_then(|x| x.as_str())
            .unwrap_or("제목 없음")
            .to_string();
        let channel = v
            .get("channel")
            .or_else(|| v.get("uploader"))
            .and_then(|x| x.as_str())
            .unwrap_or("YouTube")
            .to_string();
        let duration_sec = v.get("duration").and_then(|x| x.as_f64()).unwrap_or(0.0);
        let url = v
            .get("webpage_url")
            .or_else(|| v.get("url"))
            .and_then(|x| x.as_str())
            .map(|u| {
                if u.starts_with("http") {
                    u.to_string()
                } else {
                    format!("https://www.youtube.com/watch?v={}", id)
                }
            })
            .unwrap_or_else(|| format!("https://www.youtube.com/watch?v={}", id));
        let thumb = v
            .get("thumbnail")
            .and_then(|x| x.as_str())
            .or_else(|| {
                v.get("thumbnails")
                    .and_then(|t| t.as_array())
                    .and_then(|a| a.last())
                    .and_then(|o| o.get("url"))
                    .and_then(|u| u.as_str())
            })
            .map(String::from)
            .unwrap_or_else(|| format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", id));

        items.push(json!({
            "id": id,
            "title": title,
            "channel": channel,
            "durationSec": duration_sec,
            "thumbnail": thumb,
            "url": url
        }));
    }
    Ok(items)
}

fn download_youtube_bgm(ctx: &Arc<SharedCtx>, url: &str) -> Result<Value> {
    let cli = resolve_ytdlp(&ctx.root)
        .context("yt-dlp 가 설치되어 있지 않습니다. 'yt-dlp 자동 설치' 버튼을 눌러주세요.")?;
    let trimmed = url.trim();
    if trimmed.is_empty() {
        bail!("유튜브 URL을 입력하세요.");
    }
    let bgm_dir = ctx.root.join("input/bgm");
    fs::create_dir_all(&bgm_dir)?;

    let before: std::collections::HashSet<String> = list_dir_files(&bgm_dir)
        .into_iter()
        .map(|(n, _, _)| n)
        .collect();

    let has_ff = resolve_cli("ffmpeg").is_some();
    let template = bgm_dir
        .join("%(title).70s [%(id)s].%(ext)s")
        .to_string_lossy()
        .to_string();

    let mut args = vec![
        "--no-playlist".to_string(),
        "--no-warnings".to_string(),
        "--restrict-filenames".to_string(),
    ];
    if has_ff {
        args.extend([
            "-x".to_string(),
            "--audio-format".to_string(),
            "mp3".to_string(),
            "--audio-quality".to_string(),
            "0".to_string(),
        ]);
    } else {
        args.extend(["-f".to_string(), "bestaudio[ext=m4a]/bestaudio".to_string()]);
    }
    args.extend(["-o".to_string(), template, trimmed.to_string()]);

    ctx.jobs
        .lock()
        .unwrap()
        .push_log("info", &format!("[유튜브 BGM] 다운로드 중: {}", trimmed));

    let mut cmd = build_cli_command(&cli, &args, &ctx.root);
    let out = cmd.output().context("yt-dlp 다운로드 실행 실패")?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        bail!("유튜브 오디오 추출 실패: {}", err.trim());
    }

    let mut newest: Option<(String, u64)> = None;
    for (name, _, mtime) in list_dir_files(&bgm_dir) {
        if !before.contains(&name) {
            if newest.as_ref().map(|(_, m)| mtime > *m).unwrap_or(true) {
                newest = Some((name, mtime));
            }
        }
    }
    let filename = newest
        .map(|(n, _)| n)
        .context("다운로드된 오디오 파일을 찾지 못했습니다 (이미 같은 파일이 존재하거나 지원 포맷이 아닙니다).")?;

    let mut settings = load_settings(&ctx.root);
    if !settings.bgm_playlist.contains(&filename) {
        settings.bgm_playlist.push(filename.clone());
        let _ = save_settings(&ctx.root, &settings);
    }

    // Automatically run playlist sync/analyze cleanly
    let ordered: Vec<PathBuf> = settings
        .bgm_playlist
        .iter()
        .map(|n| bgm_dir.join(n))
        .filter(|p| p.is_file())
        .collect();
    if !ordered.is_empty() {
        let _ = run_analyze_playlist(&ctx.root, &ordered, None, true, false, "medium");
    }

    ctx.jobs
        .lock()
        .unwrap()
        .push_log("ok", &format!("[OK] 유튜브 BGM 추가 및 박자 분석 완료: {}", filename));

    Ok(json!({
        "ok": true,
        "filename": filename,
        "url": format!("/api/file/bgm/{}", urlencoding::encode(&filename))
    }))
}

fn install_ytdlp(root: &Path) -> Result<String> {
    let bin_dir = root.join("bin");
    fs::create_dir_all(&bin_dir)?;
    let (dl_url, dest) = if cfg!(windows) {
        (
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe",
            bin_dir.join("yt-dlp.exe"),
        )
    } else {
        (
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp",
            bin_dir.join("yt-dlp"),
        )
    };

    let curl_exe = if cfg!(windows) { "curl.exe" } else { "curl" };
    let mut cmd = Command::new(curl_exe);
    cmd.args([
        "-fSL",
        "--max-time",
        "120",
        "-o",
        &dest.to_string_lossy(),
        dl_url,
    ]);
    configure_no_window(&mut cmd);
    let out = cmd.output().context("curl 다운로드 실행 실패")?;
    if !out.status.success() {
        let _ = fs::remove_file(&dest);
        bail!("yt-dlp 다운로드 실패: {}", String::from_utf8_lossy(&out.stderr));
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(&dest) {
            let mut perms = meta.permissions();
            perms.set_mode(0o755);
            let _ = fs::set_permissions(&dest, perms);
        }
    }

    Ok(dest.to_string_lossy().to_string())
}

fn format_duration_ko(total_sec: f64) -> String {
    let secs = total_sec.round().max(0.0) as u64;
    let m = secs / 60;
    let s = secs % 60;
    if m == 0 {
        format!("{}초", s)
    } else if s == 0 {
        format!("{}분", m)
    } else {
        format!("{}분 {}초", m, s)
    }
}

fn build_friendly_timeline_summary(tl_opt: Option<&Value>, err_opt: Option<&str>) -> String {
    if let Some(err) = err_opt {
        let low = err.to_ascii_lowercase();
        if low.contains("missing asset") || low.contains("not found") && low.contains("public") {
            return "⚠️ 일부 사진·영상 또는 음악 파일이 아직 정리되지 않았습니다. '소재 정리'를 눌러주세요.".to_string();
        }
        if low.contains("custom font") {
            return "⚠️ 선택한 사용자 폰트 파일을 찾을 수 없습니다. 폰트를 다시 선택해주세요.".to_string();
        }
        if low.contains("volume") || low.contains("bgmducklevel") {
            return "⚠️ 클립 음량 또는 배경음악 감소 설정 범위를 확인해주세요.".to_string();
        }
        if low.contains("json") {
            return "⚠️ 영상 구성 파일 형식에 오류가 있어 다시 생성이 필요합니다.".to_string();
        }
        return "⚠️ 영상 구성에 확인이 필요한 항목이 있습니다. 장면을 점검해 주세요.".to_string();
    }
    let Some(tl) = tl_opt else {
        return String::new();
    };
    let scenes = tl.get("scenes").and_then(|v| v.as_array());
    let count = scenes.map(|a| a.len()).unwrap_or(0);
    let dur: f64 = scenes
        .map(|a| {
            a.iter()
                .map(|s| s.get("durationSec").and_then(|v| v.as_f64()).unwrap_or(0.0))
                .sum()
        })
        .unwrap_or(0.0);
    let w = tl.get("width").and_then(|v| v.as_u64()).unwrap_or(1920);
    let h = tl.get("height").and_then(|v| v.as_u64()).unwrap_or(1080);
    let aspect = tl
        .get("aspectRatio")
        .and_then(|v| v.as_str())
        .unwrap_or(if h > w { "9:16" } else if w == h { "1:1" } else { "16:9" });
    let ratio_ko = match aspect {
        "9:16" => "세로 9:16",
        "4:5" => "세로 4:5",
        "1:1" => "정방형 1:1",
        _ => "가로 16:9",
    };
    format!(
        "✓ 영상 구성 준비 완료 · 총 {}개 장면 · {} ({})",
        count,
        format_duration_ko(dur),
        ratio_ko
    )
}

fn dispatch(mut req: Request, ctx: &Arc<SharedCtx>) {
    let raw_url = req.url().to_string();
    let (path, query) = raw_url
        .split_once('?')
        .map(|(p, q)| (p.to_string(), q.to_string()))
        .unwrap_or((raw_url, String::new()));

    if req.method()==&Method::Get && matches!(path.as_str(),"/monitor.js"|"/studio.js"|"/studio.css"){
      let file=ctx.root.join("gui").join(&path[1..]);
      let r=match fs::read(file){Ok(buf)=>bytes_resp(200,if path.ends_with(".js"){"application/javascript"}else{"text/css"},&buf),Err(_)=>err_resp(404,"빌드 파일이 없습니다")};
      let _=req.respond(r);return;
    }
    if matches!(req.method(),Method::Get|Method::Head)&&path.starts_with("/studio-public/"){
       let base=ctx.root.join("video-engine/public");
       let rel=urlencoding::decode(&path[15..]).unwrap_or_default();
       if let (Ok(root),Ok(file))=(base.canonicalize(),base.join(rel.as_ref()).canonicalize()){
         if file.starts_with(root)&&file.is_file(){
           let response=serve_file_with_range(&req,&file,req.method()==&Method::Head);
           let _=req.respond(response);return;
         }
       }
       let _=req.respond(err_resp(404,"소재를 찾을 수 없습니다"));return;
    }
    static WRITER: Mutex<()> = Mutex::new(());
    let _write=if !matches!(req.method(),Method::Get|Method::Head)||matches!(path.as_str(),"/api/timeline"|"/api/projects"){Some(WRITER.lock().unwrap_or_else(|e|e.into_inner()))}else{None};
    if !matches!(req.method(),Method::Get|Method::Head) && path != "/api/jobs/stop"
        && ctx.jobs.lock().unwrap().current_job.as_ref()
            .is_some_and(|j| j.status=="running" && j.label=="Codex 원본 기반 자동 편집") {
        let _ = req.respond(err_resp(409, "자동 편집 중입니다. 완료하거나 중지한 뒤 변경해 주세요."));
        return;
    }
    if req.method()==&Method::Post && matches!(path.as_str(),"/api/jobs/run"|"/api/templates/apply"|"/api/custom-templates/apply"){
       if let Err(e)=crate::safe::snapshot(&ctx.root,&load_settings(&ctx.root).active_project_id){let _=req.respond(err_resp(409,&e.to_string()));return;}
    }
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
            "/assets/fonts/PretendardVariable.woff2" => {
                let _ = req.respond(bytes_resp(200, "font/woff2", PRETENDARD_VARIABLE_WOFF2));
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
            "/assets/tpl_blue_postcard.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_BLUE_POSTCARD_JPG));
                return;
            }
            "/assets/tpl_cinematic_letterbox.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_CINEMATIC_LETTERBOX_JPG));
                return;
            }
            "/assets/tpl_super8_film.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_SUPER8_FILM_JPG));
                return;
            }
            "/assets/tpl_reels_beat_drop.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_REELS_BEAT_DROP_JPG));
                return;
            }
            "/assets/tpl_editorial_magazine.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_EDITORIAL_MAGAZINE_JPG));
                return;
            }
            "/assets/tpl_diary_scrapbook.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_DIARY_SCRAPBOOK_JPG));
                return;
            }
            "/assets/tpl_warm_worship.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_WARM_WORSHIP_JPG));
                return;
            }
            "/assets/tpl_summer_coastal.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_SUMMER_COASTAL_JPG));
                return;
            }
            "/assets/tpl_city_night_neon.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_CITY_NIGHT_NEON_JPG));
                return;
            }
            "/assets/tpl_minimal_lookbook.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_MINIMAL_LOOKBOOK_JPG));
                return;
            }
            "/assets/tpl_pastel_wes.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_PASTEL_WES_JPG));
                return;
            }
            "/assets/tpl_dynamic_highlights.jpg" => {
                let _ = req.respond(bytes_resp(200, "image/jpeg", TPL_DYNAMIC_HIGHLIGHTS_JPG));
                return;
            }
            "/help/catalog.json" => {
                let disk = ctx.root.join("gui/help/catalog.json");
                let bytes = fs::read(&disk).unwrap_or_else(|_| HELP_CATALOG_JSON.as_bytes().to_vec());
                let _ = req.respond(bytes_resp(200, "application/json; charset=utf-8", &bytes));
                return;
            }
            "/help/compiled.json" => {
                let disk = ctx.root.join("gui/help/compiled.json");
                let bytes = fs::read(&disk).unwrap_or_else(|_| HELP_COMPILED_JSON.as_bytes().to_vec());
                let _ = req.respond(bytes_resp(200, "application/json; charset=utf-8", &bytes));
                return;
            }
            p if p.starts_with("/help/img/") => {
                let raw_name = &p["/help/img/".len()..];
                let decoded = urlencoding::decode(raw_name)
                    .map(|s| s.into_owned())
                    .unwrap_or_else(|_| raw_name.to_string());
                if let Some(filename) = sanitize_filename(&decoded) {
                    let cand1 = ctx.root.join("gui/help/img").join(&filename);
                    let cand2 = std::env::current_exe()
                        .ok()
                        .and_then(|e| e.parent().and_then(|d| d.parent()).map(|r| r.join("gui/help/img").join(&filename)));
                    let chosen = if cand1.is_file() {
                        Some(cand1)
                    } else {
                        cand2.filter(|c| c.is_file())
                    };
                    if let Some(img_path) = chosen {
                        let resp = serve_file_with_range(&req, &img_path, false);
                        let _ = req.respond(resp);
                        return;
                    }
                }
                let _ = req.respond(err_resp(404, "Help image not found"));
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
                    "outputs" => Some(resolve_output_dir(&ctx.root)),
                    "sheets" => Some(ctx.root.join("work/sheets")),
                    "cutouts" => Some(ctx.root.join("video-engine/public/cutouts")),
                    "custom-assets" => Some(ctx.root.join("video-engine/public/custom_assets")),
                    "fonts" => Some(ctx.root.join("video-engine/public/fonts")),
                    "public-media" => Some(ctx.root.join("video-engine/public/media")),
                    "public-bgm" => Some(ctx.root.join("video-engine/public/bgm")),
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

    if req.method() == &Method::Get && path.starts_with("/api/verify/stills/") {
        let enc_name = &path["/api/verify/stills/".len()..];
        let decoded = urlencoding::decode(enc_name)
            .map(|s| s.into_owned())
            .unwrap_or_else(|_| enc_name.to_string());
        if let Some(filename) = sanitize_filename(&decoded) {
            let p = ctx.root.join("work/verify_stills").join(filename);
            let resp = serve_file_with_range(&req, &p, false);
            let _ = req.respond(resp);
            return;
        }
        let _ = req.respond(err_resp(404, "Invalid still filename"));
        return;
    }

    if path.starts_with("/api/custom-templates/") {
        let rest = &path["/api/custom-templates/".len()..];
        if req.method() == &Method::Get && rest.ends_with("/preview.jpg") {
            let raw_slug = &rest[..rest.len() - "/preview.jpg".len()];
            let slug = sanitize_slug(raw_slug);
            let p = ctx
                .root
                .join("custom_templates")
                .join(&slug)
                .join("preview.jpg");
            let resp = serve_file_with_range(&req, &p, false);
            let _ = req.respond(resp);
            return;
        }
        if req.method() == &Method::Delete && !rest.is_empty() && !rest.contains('/') {
            let slug = sanitize_slug(rest);
            let resp = match delete_custom_template(&ctx.root, &slug) {
                Ok(_) => json_resp(200, json!({ "ok": true, "deleted": slug })),
                Err(e) => err_resp(400, &e.to_string()),
            };
            let _ = req.respond(resp);
            return;
        }
    }

    // REST API Routes
    let resp = match (req.method().clone(), path.as_str()) {
        (Method::Post,"/api/editorial/graphic") => {
            let project = load_settings(&ctx.root).active_project_id;
            let header = |key: &'static str, value: &str| req.headers().iter()
                .any(|h|h.field.equiv(key) && h.value.as_str()==value);
            if !header("X-Recap-Editorial","1") || !header("X-Recap-Project",&project) {
                err_resp(403,"현재 프로젝트에서 그래픽을 다시 열어 주세요.")
            } else {
                match read_json_body::<Value>(&mut req).and_then(|v|
                    studio::local_script(&ctx.root,"scripts/editorial-plan.cjs","revise",&v)) {
                    Ok(data)=>json_resp(200,data),
                    Err(e)=>err_resp(400,&format!("그래픽의 크기·문구와 색을 확인하세요. {}", e))
                }
            }
        }
        (Method::Post,"/api/studio")=>match studio::rpc(&mut req,&ctx.root){Ok(data)=>json_resp(200,data),Err(e)=>err_resp(409,&e.to_string())},
        (Method::Get, "/api/health") => {
            json_resp(200, json!({
                "ok": true, "app": "recap-studio", "version": env!("CARGO_PKG_VERSION"),
                "workspaceId": health_path_id(&ctx.root),
                "coreId": health_path_id(&ctx.exe_path)
            }))
        }
        (Method::Get, "/api/fonts") => {
            json_resp(200, json!({ "fonts": list_custom_fonts(&ctx.root) }))
        }
        (Method::Post, "/api/upload/fonts") => handle_upload_font(&mut req, &ctx.root),
        (Method::Delete, p) if p.starts_with("/api/fonts/") => {
            let raw_name = &p["/api/fonts/".len()..];
            let dec = urlencoding::decode(raw_name).map(|s| s.into_owned()).unwrap_or_default();
            if let Some(name) = sanitize_filename(&dec) {
                let fonts_dir = ctx.root.join("video-engine/public/fonts");
                let target = fonts_dir.join(&name);
                if target.is_file() {
                    match fs::remove_file(&target) {
                        Ok(_) => {
                            let mut meta = load_fonts_meta(&fonts_dir);
                            meta.remove(&name);
                            let _ = save_fonts_meta(&fonts_dir, &meta);
                            json_resp(200, json!({ "ok": true, "deleted": name }))
                        }
                        Err(e) => err_resp(500, &format!("Delete failed: {}", e)),
                    }
                } else {
                    err_resp(404, "Font file not found")
                }
            } else {
                err_resp(400, "Invalid font filename")
            }
        }
        (Method::Get, "/api/status") => {
            let settings = ensure_default_project(&ctx.root);
            let out_dir = resolve_output_dir(&ctx.root);
            let media_count = list_dir_files(&ctx.root.join("input/media")).len();
            let bgm_count = list_dir_files(&ctx.root.join("input/bgm")).len();
            let out_count = list_dir_files(&out_dir).len();
            let sheet_count = list_dir_files(&ctx.root.join("work/sheets")).len();
            let cutout_count = list_dir_files(&ctx.root.join("video-engine/public/cutouts")).len();
            let active_job = ctx.jobs.lock().unwrap().snapshot();
            let active_meta = collect_active_project_meta(&ctx.root, &settings.active_project_id, None);
            let brief = parse_brief(&ctx.root);
            let active_tpl = if !brief.template_id.trim().is_empty() {
                brief.template_id
            } else {
                settings.template_id.clone()
            };
            let active_aspect = if !brief.aspect_ratio.trim().is_empty() {
                brief.aspect_ratio
            } else {
                settings.aspect_ratio.clone()
            };
            json_resp(
                200,
                json!({
                    "ok": true,
                    "version": "3.0.0-ai.2",
                    "workspaceRoot": if is_help_capture_mode() { "C:\\RecapDemo".into() } else { ctx.root.to_string_lossy().to_string() },
                    "outputDir": if is_help_capture_mode() { "C:\\RecapDemo\\out".into() } else { out_dir.to_string_lossy().to_string() },
                    "outputName": settings.output_name,
                    "activeProjectId": settings.active_project_id,
                    "activeProjectName": active_meta.name,
                    "activeTemplateId": active_tpl,
                    "activeAspectRatio": active_aspect,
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
                    "hasYtdlp": resolve_ytdlp(&ctx.root).is_some(),
                    "hasNode": resolve_cli("node").is_some() && ctx.root.join("video-engine/node_modules").is_dir(),
                    "activeJob": active_job
                }),
            )
        }
        (Method::Get, "/api/templates") => {
            let settings = ensure_default_project(&ctx.root);
            let brief = parse_brief(&ctx.root);
            let active_tpl = if !brief.template_id.trim().is_empty() {
                brief.template_id
            } else {
                settings.template_id.clone()
            };
            let active_aspect = if !brief.aspect_ratio.trim().is_empty() {
                brief.aspect_ratio
            } else {
                settings.aspect_ratio.clone()
            };
            let analysis = recommend_templates(&ctx.root);
            let custom_templates = list_custom_templates(&ctx.root);
            json_resp(
                200,
                json!({
                    "ok": true,
                    "templates": TEMPLATE_CATALOG,
                    "customTemplates": custom_templates,
                    "analysis": analysis,
                    "activeTemplateId": active_tpl,
                    "activeAspectRatio": active_aspect
                }),
            )
        }
        (Method::Get, "/api/custom-templates") => {
            let custom_templates = list_custom_templates(&ctx.root);
            json_resp(
                200,
                json!({
                    "ok": true,
                    "templates": custom_templates
                }),
            )
        }
        (Method::Post, "/api/templates/apply") => match read_json_body::<Value>(&mut req) {
            Ok(body) => {
                let req_tpl = body.get("templateId").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
                let req_aspect = body.get("aspectRatio").and_then(|v| v.as_str()).map(|s| normalize_aspect_choice(s));
                let regenerate = body.get("regenerateTimeline").and_then(|v| v.as_bool()).unwrap_or(false);

                let mut settings = load_settings(&ctx.root);
                let mut brief = parse_brief(&ctx.root);

                let tpl_setting = req_tpl
                    .clone()
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| {
                        if !brief.template_id.trim().is_empty() {
                            brief.template_id.clone()
                        } else {
                            settings.template_id.clone()
                        }
                    });
                let aspect_setting = req_aspect
                    .clone()
                    .unwrap_or_else(|| {
                        if !brief.aspect_ratio.trim().is_empty() {
                            brief.aspect_ratio.clone()
                        } else {
                            settings.aspect_ratio.clone()
                        }
                    });

                let resolved_id = if tpl_setting == "auto" {
                    recommend_templates(&ctx.root).recommended_template_id
                } else {
                    find_template(&tpl_setting).id.to_string()
                };
                let spec = find_template(&resolved_id);
                let (aspect_str, width, height) = aspect_dimensions(&aspect_setting);

                settings.template_id = tpl_setting.clone();
                settings.aspect_ratio = aspect_str.to_string();
                let _ = save_settings(&ctx.root, &settings);

                brief.template_id = tpl_setting.clone();
                brief.aspect_ratio = aspect_str.to_string();
                if req_tpl.is_some() {
                    brief.theme = spec.theme.to_string();
                }
                let _ = fs::create_dir_all(ctx.root.join("input"));
                let _ = crate::safe::atomic(&ctx.root.join("input/brief.md"), serialize_brief(&brief));

                let p_dir = ctx.root.join("projects").join(&settings.active_project_id);
                if p_dir.is_dir() {
                    let meta = collect_active_project_meta(&ctx.root, &settings.active_project_id, None);
                    let _ = fs::write(p_dir.join("project.json"), serde_json::to_string_pretty(&meta).unwrap_or_default());
                }

                let tl_path = ctx.root.join("video-engine/src/data/timeline.json");
                let has_manifest = ctx.root.join("work/media_manifest.json").is_file();
                let mut regenerated = false;
                let mut msg = String::from("템플릿과 화면 비율이 저장되었습니다.");

                if regenerate && has_manifest {
                    match run_auto_timeline(&ctx.root, true, None, Some(&tpl_setting), Some(aspect_str)) {
                        Ok(m) => {
                            regenerated = true;
                            msg = m;
                        }
                        Err(e) => {
                            let _ = req.respond(err_resp(500, &format!("타임라인 재생성 실패: {}", e)));
                            return;
                        }
                    }
                } else if tl_path.is_file() {
                    if let Ok(raw) = fs::read_to_string(&tl_path) {
                        if let Ok(mut tl_val) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) {
                            if let Some(obj) = tl_val.as_object_mut() {
                                obj.insert("aspectRatio".into(), json!(aspect_str));
                                obj.insert("width".into(), json!(width));
                                obj.insert("height".into(), json!(height));
                                if req_tpl.is_some() {
                                    obj.insert("templateId".into(), json!(spec.id));
                                    obj.insert("theme".into(), json!(spec.theme));
                                    obj.insert("lookPreset".into(), json!(spec.look_preset));
                                }
                                if let Ok(pretty) = serde_json::to_string_pretty(&tl_val) {
                                    let _ = crate::safe::atomic(&tl_path, pretty);
                                }
                            }
                        }
                    }
                }

                json_resp(200, json!({
                    "ok": true,
                    "templateId": tpl_setting,
                    "resolvedTemplateId": spec.id,
                    "theme": spec.theme,
                    "lookPreset": spec.look_preset,
                    "aspectRatio": aspect_str,
                    "width": width,
                    "height": height,
                    "timelineRegenerated": regenerated,
                    "message": msg
                }))
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        }
        (Method::Get, "/api/agents") => {
            let force_refresh = query.split('&').any(|p| p == "refresh=1" || p == "refresh=true");
            json_resp(200, json!({ "agents": list_agents(force_refresh, Some(&ctx.root)) }))
        }
        (Method::Get, "/api/projects") => {
            let (active_id, list) = list_all_projects(&ctx.root);
            json_resp(200, json!({ "activeId": active_id, "projects": list }))
        }
        (Method::Post, "/api/projects/create") => {
            let is_running = ctx.jobs.lock().unwrap().current_job.as_ref().map(|j| j.status == "running").unwrap_or(false);
            if is_running {
                err_resp(409, "작업이 실행 중일 때는 새 프로젝트를 만들 수 없습니다.")
            } else {
                match read_json_body::<ProjectCreateRequest>(&mut req) {
                    Ok(body) => {
                        let name = body.name.trim();
                        if name.is_empty() {
                            err_resp(400, "프로젝트 이름을 입력하세요.")
                        } else {
                            let mut settings = ensure_default_project(&ctx.root);
                            let new_id = format!("p_{}", now_ms());
                            let tpl_id = body
                                .template_id
                                .as_deref()
                                .map(|s| s.trim())
                                .filter(|s| !s.is_empty())
                                .unwrap_or("auto")
                                .to_string();
                            let aspect = normalize_aspect_choice(
                                body.aspect_ratio.as_deref().unwrap_or("16:9"),
                            );
                            let theme = body.theme.unwrap_or_else(|| {
                                if tpl_id == "auto" {
                                    "warm-retreat".to_string()
                                } else {
                                    find_template(&tpl_id).theme.to_string()
                                }
                            });
                            let brief = BriefData {
                                title: name.to_string(),
                                theme: theme.clone(),
                                template_id: tpl_id.clone(),
                                aspect_ratio: aspect.clone(),
                                audio_mode: "duck".to_string(),
                                target_duration_sec: body.target_duration_sec,
                                ..Default::default()
                            };
                            let current=settings.active_project_id.clone();
                            settings.active_project_id = new_id.clone();
                            settings.bgm_playlist.clear();
                            settings.output_name = sanitize_filename(name).unwrap_or_default();
                            settings.target_duration_sec = body.target_duration_sec;
                            settings.template_id = tpl_id;
                            settings.aspect_ratio = aspect;
                            let p_dir=ctx.root.join("projects").join(&new_id);
                            let mut meta=collect_active_project_meta(&ctx.root,&new_id,Some(name.to_string()));
                            let create=(||->Result<()>{
                              let prev=collect_active_project_meta(&ctx.root,&current,None);
                              crate::safe::atomic(&ctx.root.join("projects").join(&current).join("project.json"),serde_json::to_vec_pretty(&prev)?)?;
                              fs::create_dir(&p_dir)?;
                              crate::safe::atomic(&p_dir.join(".duration-v281"),b"new")?;
                              crate::safe::atomic(&p_dir.join("brief.md"),serialize_brief(&brief))?;
                              crate::safe::switch(&ctx.root,&current,&new_id,||{
                               meta=collect_active_project_meta(&ctx.root,&new_id,Some(name.to_string()));
                               meta.bgm_playlist.clear();
                               meta.output_name=settings.output_name.clone();
                               crate::safe::atomic(&p_dir.join("project.json"),serde_json::to_vec_pretty(&meta)?)?;
                               save_settings(&ctx.root,&settings)
                              })
                            })();
                            if let Err(e)=create{let _=req.respond(err_resp(409,&e.to_string()));return;}
                            json_resp(200, json!({ "ok": true, "project": meta }))
                        }
                    }
                    Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
                }
            }
        }
        (Method::Post, "/api/projects/switch") => {
            let is_running = ctx.jobs.lock().unwrap().current_job.as_ref().map(|j| j.status == "running").unwrap_or(false);
            if is_running {
                err_resp(409, "작업이 실행 중일 때는 프로젝트를 전환할 수 없습니다.")
            } else {
                match read_json_body::<Value>(&mut req) {
                    Ok(v) => {
                        let Some(target_id) = v.get("id").and_then(|x| x.as_str()).and_then(sanitize_project_id) else {
                            let _ = req.respond(err_resp(400, "유효한 프로젝트 ID가 아닙니다."));
                            return;
                        };
                        let settings = ensure_default_project(&ctx.root);
                        if settings.active_project_id == target_id {
                            let meta = collect_active_project_meta(&ctx.root, &target_id, None);
                            let _ = req.respond(json_resp(200, json!({ "ok": true, "project": meta })));
                            return;
                        }
                        match change_project(&ctx.root,&target_id){
                            Ok(meta)=>json_resp(200,json!({"ok":true,"project":meta})),
                            Err(e)=>err_resp(409,&e.to_string())
                        }
                    }
                    Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
                }
            }
        }
        (Method::Post, "/api/projects/rename") => match read_json_body::<Value>(&mut req) {
            Ok(v) => {
                let id = v.get("id").and_then(|x| x.as_str()).and_then(sanitize_project_id);
                let name = v.get("name").and_then(|x| x.as_str()).map(|s| s.trim().to_string()).unwrap_or_default();
                if let (Some(pid), false) = (id, name.is_empty()) {
                    let meta_path = ctx.root.join("projects").join(&pid).join("project.json");
                    let mut meta: ProjectMeta = fs::read_to_string(&meta_path)
                        .ok()
                        .and_then(|s| serde_json::from_str(&s).ok())
                        .unwrap_or_else(|| collect_active_project_meta(&ctx.root, &pid, Some(name.clone())));
                    meta.name = name;
                    meta.updated_at_ms = now_ms();
                    let _ = fs::write(&meta_path, serde_json::to_string_pretty(&meta).unwrap_or_default());
                    json_resp(200, json!({ "ok": true, "project": meta }))
                } else {
                    err_resp(400, "유효한 프로젝트 ID와 이름을 입력하세요.")
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Delete, p) if p.starts_with("/api/projects/") => {
            let is_running = ctx.jobs.lock().unwrap().current_job.as_ref().map(|j| j.status == "running").unwrap_or(false);
            if is_running {
                err_resp(409, "작업이 실행 중일 때는 프로젝트를 삭제할 수 없습니다.")
            } else {
                let raw_id = &p["/api/projects/".len()..];
                let Some(pid) = sanitize_project_id(raw_id) else {
                    let _ = req.respond(err_resp(400, "Invalid project ID"));
                    return;
                };
                let settings=ensure_default_project(&ctx.root);
                if settings.active_project_id==pid{
                  let _=req.respond(err_resp(409,"다른 프로젝트를 먼저 열고 보관하세요."));return;
                }
                let trash=ctx.root.join("archived");
                if let Err(e)=fs::create_dir_all(&trash).and_then(|_|fs::rename(ctx.root.join("projects").join(&pid),trash.join(format!("{}-{}",pid,now_ms())))){
                  let _=req.respond(err_resp(409,&e.to_string()));return;
                }
                json_resp(200, json!({ "ok": true }))
            }
        }
        (Method::Get, "/api/brief") => {
            migrate_legacy_sample_brief(&ctx.root);
            let b = parse_brief(&ctx.root);
            let settings = load_settings(&ctx.root);
            let mut data = serde_json::to_value(b).unwrap_or_default();
            data["projectId"] = json!(settings.active_project_id);
            data["legacyDuration"] = json!(!ctx.root.join("projects").join(&settings.active_project_id).join(".duration-v281").exists());
            json_resp(200, data)
        }
        (Method::Post, "/api/duration/seen") => {
            let id = load_settings(&ctx.root).active_project_id;
            match read_json_body::<Value>(&mut req) {
                Ok(v) if v["projectId"] == id => {
                    let dir = ctx.root.join("projects").join(id);
                    match fs::create_dir_all(&dir).and_then(|_| fs::write(dir.join(".duration-v281"), b"seen")) {
                        Ok(()) => json_resp(200, json!({"ok":true})),
                        Err(e) => err_resp(500, &e.to_string()),
                    }
                }
                _ => err_resp(409, "프로젝트가 바뀌었어요"),
            }
        }
        (Method::Post, "/api/brief") => match read_json_body::<BriefPatch>(&mut req) {
            Ok(patch) => {
                let mut cur = parse_brief(&ctx.root);
                if let Some(v) = patch.title { cur.title = v; }
                if let Some(v) = patch.main_title { cur.main_title = v; }
                if let Some(v) = patch.sub_title { cur.sub_title = v; }
                if let Some(v) = patch.date_location { cur.date_location = v; }
                if let Some(v) = patch.theme { cur.theme = v; }
                if let Some(v) = patch.template_id {
                    let t = v.trim();
                    if !t.is_empty() {
                        cur.template_id = t.to_string();
                    }
                }
                if let Some(v) = patch.aspect_ratio {
                    cur.aspect_ratio = normalize_aspect_choice(&v);
                }
                if let Some(v) = patch.tone { cur.tone = v; }
                if let Some(v) = patch.opening_text { cur.opening_text = v; }
                if let Some(v) = patch.ending_text { cur.ending_text = v; }
                if let Some(v) = patch.key_scenes { cur.key_scenes = v; }
                let had_audio_note = patch.audio_note.is_some();
                if let Some(v) = patch.audio_note { cur.audio_note = v; }
                if let Some(v) = patch.audio_mode {
                    cur.audio_mode = v;
                    if !had_audio_note {
                        cur.audio_note = String::new();
                    }
                }
                let previous = (cur.target_duration_sec, cur.bgm_start_sec);
                if let Some(td) = patch.target_duration_sec {
                    if !td.is_null() && !td.as_f64().is_some_and(|n| n >= 5.0) {
                        let _ = req.respond(err_resp(400, "5초 이상으로 입력하세요"));
                        return;
                    }
                    cur.target_duration_sec = td.as_f64();
                    if cur.target_duration_sec != Some(60.0) { cur.bgm_start_sec = None; }
                }
                if let Some(start) = patch.bgm_start_sec {
                    if !start.is_null() && !(cur.target_duration_sec == Some(60.0) && start.as_f64().is_some_and(|n| n >= 0.0)) {
                        let _ = req.respond(err_resp(400, "하이라이트 시작점을 확인하세요"));
                        return;
                    }
                    cur.bgm_start_sec = start.as_f64();
                }
                if patch.duration_choice_confirmed.as_deref() == Some("full") {
                    cur.duration_choice_confirmed = Some("full".into());
                }
                {
                    let mut settings = load_settings(&ctx.root);
                    settings.target_duration_sec = cur.target_duration_sec;
                    if !cur.template_id.trim().is_empty() {
                        settings.template_id = cur.template_id.clone();
                    }
                    if !cur.aspect_ratio.trim().is_empty() {
                        settings.aspect_ratio = cur.aspect_ratio.clone();
                    }
                    let _ = save_settings(&ctx.root, &settings);
                }

                let md = serialize_brief(&cur);
                let _ = fs::create_dir_all(ctx.root.join("input"));
                match crate::safe::atomic(&ctx.root.join("input/brief.md"), md) {
                    Ok(_) => {
                        let settings = load_settings(&ctx.root);
                        if previous != (cur.target_duration_sec, cur.bgm_start_sec) {
                            let _ = fs::write(ctx.root.join("projects").join(&settings.active_project_id).join(".duration-v281"), b"chosen");
                            crate::duration::sync_saved(&ctx.root);
                        }
                        let p_dir = ctx.root.join("projects").join(&settings.active_project_id);
                        if p_dir.is_dir() {
                            let meta = collect_active_project_meta(&ctx.root, &settings.active_project_id, None);
                            let _ = fs::write(p_dir.join("project.json"), serde_json::to_string_pretty(&meta).unwrap_or_default());
                        }
                        json_resp(200, json!({ "ok": true }))
                    }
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
        (Method::Get, "/api/public-media") => {
            let files: Vec<Value> = list_dir_files(&ctx.root.join("video-engine/public/media"))
                .into_iter()
                .filter_map(|(name, size, _)| {
                    let ext = Path::new(&name)
                        .extension()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    let kind = if is_video_ext(&ext) {
                        "video"
                    } else if is_preview_image_ext(&ext) {
                        "image"
                    } else {
                        return None;
                    };
                    Some(json!({
                        "name": name,
                        "src": format!("media/{}", name),
                        "sizeBytes": size,
                        "kind": kind,
                        "url": format!("/api/file/public-media/{}", urlencoding::encode(&name))
                    }))
                })
                .collect();
            json_resp(200, json!({ "files": files }))
        }
        (Method::Post, "/api/upload/media") => handle_upload(&mut req, &ctx.root.join("input/media")),
        (Method::Post, "/api/upload/scene-media") => handle_upload_scene_media(&mut req, &ctx.root),
        (Method::Post, "/api/media/bulk-delete") => match read_json_body::<BulkDeleteRequest>(&mut req) {
            Ok(body) => {
                let dir = ctx.root.join("input/media");
                let mut deleted = 0usize;
                if body.delete_all {
                    for (name, _, _) in list_dir_files(&dir) {
                        if fs::remove_file(dir.join(&name)).is_ok() {
                            deleted += 1;
                        }
                    }
                } else {
                    for raw in body.names {
                        if let Some(name) = sanitize_filename(&raw) {
                            if fs::remove_file(dir.join(&name)).is_ok() {
                                deleted += 1;
                            }
                        }
                    }
                }
                if list_dir_files(&dir).is_empty() {
                    clear_dir_non_hidden(&ctx.root.join("video-engine/public/media"));
                    clear_dir_non_hidden(&ctx.root.join("work/sheets"));
                    let _ = fs::remove_file(ctx.root.join("work/media_manifest.json"));
                }
                json_resp(200, json!({ "ok": true, "deleted": deleted }))
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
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
            let settings = load_settings(&ctx.root);
            let raw_files: Vec<(String, u64)> = list_dir_files(&ctx.root.join("input/bgm"))
                .into_iter()
                .filter_map(|(name, size, _)| {
                    let ext = Path::new(&name)
                        .extension()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    if is_audio_ext(&ext) {
                        Some((name, size))
                    } else {
                        None
                    }
                })
                .collect();

            let mut playlist: Vec<String> = settings
                .bgm_playlist
                .into_iter()
                .filter(|n| raw_files.iter().any(|(f, _)| f == n))
                .collect();
            if playlist.is_empty() && !raw_files.is_empty() {
                playlist.push(raw_files[0].0.clone());
            }

            let files: Vec<Value> = raw_files
                .iter()
                .map(|(name, size)| {
                    let pos = playlist.iter().position(|x| x == name);
                    json!({
                        "name": name,
                        "sizeBytes": size,
                        "selected": pos.is_some(),
                        "order": pos.map(|i| i + 1),
                        "url": format!("/api/file/bgm/{}", urlencoding::encode(name))
                    })
                })
                .collect();
            let ytdlp = resolve_ytdlp(&ctx.root);
            json_resp(
                200,
                json!({
                    "files": files,
                    "playlist": playlist,
                    "ytdlpInstalled": ytdlp.is_some(),
                    "ytdlpPath": ytdlp.map(|y| y.path).unwrap_or_default()
                }),
            )
        }
        (Method::Post, "/api/bgm/playlist") => match read_json_body::<PlaylistUpdateRequest>(&mut req) {
            Ok(body) => {
                let bgm_dir = ctx.root.join("input/bgm");
                let cleaned: Vec<String> = body
                    .playlist
                    .into_iter()
                    .filter_map(|n| sanitize_filename(&n))
                    .filter(|n| bgm_dir.join(n).is_file())
                    .collect();

                let mut settings = load_settings(&ctx.root);
                settings.bgm_playlist = cleaned.clone();
                let _ = save_settings(&ctx.root, &settings);

                if cleaned.is_empty() {
                    clear_dir_non_hidden(&ctx.root.join("video-engine/public/bgm"));
                    let _ = fs::remove_file(ctx.root.join("work/audio_map.json"));
                    json_resp(200, json!({ "ok": true, "playlist": cleaned, "audioMap": Value::Null }))
                } else {
                    let paths: Vec<PathBuf> = cleaned.iter().map(|n| bgm_dir.join(n)).collect();
                    match run_analyze_playlist(&ctx.root, &paths, None, true, false, "medium") {
                        Ok(amap) => json_resp(
                            200,
                            json!({
                                "ok": true,
                                "playlist": cleaned,
                                "audioMap": serde_json::to_value(amap).unwrap_or_default()
                            }),
                        ),
                        Err(e) => err_resp(500, &format!("배경음악 적용 실패: {}", e)),
                    }
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/bgm/bulk-delete") => match read_json_body::<BulkDeleteRequest>(&mut req) {
            Ok(body) => {
                let dir = ctx.root.join("input/bgm");
                let mut deleted = 0usize;
                if body.delete_all {
                    for (name, _, _) in list_dir_files(&dir) {
                        if fs::remove_file(dir.join(&name)).is_ok() {
                            deleted += 1;
                        }
                    }
                } else {
                    for raw in body.names {
                        if let Some(name) = sanitize_filename(&raw) {
                            if fs::remove_file(dir.join(&name)).is_ok() {
                                deleted += 1;
                            }
                        }
                    }
                }
                let mut settings = load_settings(&ctx.root);
                settings.bgm_playlist.retain(|n| dir.join(n).is_file());
                let _ = save_settings(&ctx.root, &settings);

                if list_dir_files(&dir).is_empty() {
                    clear_dir_non_hidden(&ctx.root.join("video-engine/public/bgm"));
                    let _ = fs::remove_file(ctx.root.join("work/audio_map.json"));
                }
                json_resp(200, json!({ "ok": true, "deleted": deleted }))
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/bgm/youtube-search") => match read_json_body::<Value>(&mut req) {
            Ok(v) => {
                let query = v.get("query").and_then(|x| x.as_str()).unwrap_or("");
                match search_youtube_bgm(&ctx.root, query) {
                    Ok(results) => json_resp(200, json!({ "ok": true, "results": results })),
                    Err(e) => err_resp(400, &e.to_string()),
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/bgm/youtube-download") => match read_json_body::<Value>(&mut req) {
            Ok(v) => {
                let url = v.get("url").and_then(|x| x.as_str()).unwrap_or("");
                match download_youtube_bgm(ctx, url) {
                    Ok(res) => json_resp(200, res),
                    Err(e) => err_resp(400, &e.to_string()),
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/tools/install-ytdlp") => match install_ytdlp(&ctx.root) {
            Ok(path) => json_resp(200, json!({ "ok": true, "path": path })),
            Err(e) => err_resp(500, &e.to_string()),
        },
        (Method::Post, "/api/upload/bgm") => {
            let res = handle_upload(&mut req, &ctx.root.join("input/bgm"));
            res
        }
        (Method::Delete, p) if p.starts_with("/api/bgm/") => {
            let raw_name = &p["/api/bgm/".len()..];
            let dec = urlencoding::decode(raw_name).map(|s| s.into_owned()).unwrap_or_default();
            if let Some(name) = sanitize_filename(&dec) {
                let target = ctx.root.join("input/bgm").join(&name);
                match fs::remove_file(&target) {
                    Ok(_) => {
                        let mut settings = load_settings(&ctx.root);
                        settings.bgm_playlist.retain(|x| x != &name);
                        let _ = save_settings(&ctx.root, &settings);
                        json_resp(200, json!({ "ok": true }))
                    }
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
                    let highlight = serde_json::from_value::<crate::audio::AudioMap>(data.clone()).ok()
                        .and_then(|m| crate::duration::highlight(&m));
                    let _ = req.respond(json_resp(200, json!({ "exists": true, "data": data, "highlightStartSec": highlight })));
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
            let out_dir = resolve_output_dir(&ctx.root);
            let mut rows = list_dir_files(&out_dir);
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
                    } else if is_preview_image_ext(&ext) {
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
            let out_str = if is_help_capture_mode() {
                "C:\\RecapDemo\\out".to_string()
            } else {
                out_dir.to_string_lossy().to_string()
            };
            json_resp(200, json!({ "outputDir": out_str, "files": files }))
        }
        (Method::Post, "/api/pick-folder") => {
            let init_dir = resolve_output_dir(&ctx.root).to_string_lossy().to_string();
            json_resp(200, win_dialog::pick_output_folder(Some(&init_dir)))
        }
        (Method::Post, "/api/pick-folder/focus") => json_resp(200, win_dialog::focus_active_dialog()),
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
            if tl_path.is_file() {
                preflight_timeline_bgm_sync(&ctx.root);
                match fs::read_to_string(&tl_path) {
                    Ok(raw) => match serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) {
                        Ok(tl) => {
                            let _ = sync_custom_registry(&ctx.root);
                            let (valid, msg, errs, warns) = match validate_detailed(&ctx.root, &tl_path) {
                                Ok(rep) => {
                                    let is_ok = rep.errors.is_empty();
                                    let out_msg = if is_ok {
                                        rep.formatted
                                    } else {
                                        rep.errors.iter().map(|e| format!("[ERROR] {}", e.message)).collect::<Vec<_>>().join("\n")
                                    };
                                    (is_ok, out_msg, rep.errors, rep.warnings)
                                }
                                Err(e) => (false, format!("[ERROR] {}", e), Vec::new(), Vec::new()),
                            };
                            let friendly = build_friendly_timeline_summary(Some(&tl), if valid { None } else { Some(msg.as_str()) });
                            let _ = req.respond(json_resp(
                                200,
                                json!({
                                    "exists": true,
                                    "revision":crate::safe::revision(raw.as_bytes()),
                                    "modifiedMs":fs::metadata(&tl_path).and_then(|m|m.modified()).ok().and_then(|t|t.duration_since(UNIX_EPOCH).ok()).map(|t|t.as_millis() as u64),
                                    "project":load_settings(&ctx.root).active_project_id,
                                    "timeline": tl,
                                    "valid": valid,
                                    "validationOutput": msg,
                                    "friendlySummary": friendly,
                                    "errors": errs,
                                    "warnings": warns
                                }),
                            ));
                            return;
                        }
                        Err(e) => {
                            let msg = format!("[ERROR] timeline.json JSON 파싱 오류: {}", e);
                            let friendly = build_friendly_timeline_summary(None, Some(&msg));
                            let _ = req.respond(json_resp(
                                200,
                                json!({
                                    "exists": true,
                                    "timeline": Value::Null,
                                    "valid": false,
                                    "validationOutput": msg,
                                    "friendlySummary": friendly,
                                    "errors": [],
                                    "warnings": []
                                }),
                            ));
                            return;
                        }
                    },
                    Err(e) => {
                        let msg = format!("[ERROR] timeline.json 읽기 오류: {}", e);
                        let friendly = build_friendly_timeline_summary(None, Some(&msg));
                        let _ = req.respond(json_resp(
                            200,
                            json!({
                                "exists": true,
                                "timeline": Value::Null,
                                "valid": false,
                                "validationOutput": msg,
                                "friendlySummary": friendly,
                                "errors": [],
                                "warnings": []
                            }),
                        ));
                        return;
                    }
                }
            }
            json_resp(200, json!({ "exists": false, "timeline": Value::Null, "valid": false, "validationOutput": "", "friendlySummary": "", "errors": [], "warnings": [] }))
        }
        (Method::Get,"/api/versions")=>{
          let dir=crate::safe::history(&ctx.root,&load_settings(&ctx.root).active_project_id);
          let mut files:Vec<_>=list_dir_files(&dir).into_iter().map(|x|x.0).filter(|n|n.starts_with("v3-")&&n.ends_with(".json")).collect();files.sort();files.reverse();
            let data=files.iter().find(|n|query==format!("name={}",n)).and_then(|n|fs::read_to_string(dir.join(n)).ok()).and_then(|b|serde_json::from_str::<Value>(b.trim_start_matches('\u{feff}')).ok());
          json_resp(200,json!({"files":files,"timeline":data}))
        }
        (Method::Post, "/api/timeline") => match read_json_body::<Value>(&mut req) {
            Ok(tl_val) => {
                let tl_path = ctx.root.join("video-engine/src/data/timeline.json");
                if let Some(p) = tl_path.parent() {
                    let _ = fs::create_dir_all(p);
                }
                match serde_json::to_string_pretty(&tl_val) {
                    Ok(pretty) => {
                        let active=load_settings(&ctx.root).active_project_id;
                        let rev=crate::safe::revision(&fs::read(&tl_path).unwrap_or_default());
                        let stale=req.headers().iter().any(|h|(h.field.equiv("X-Recap-Project")&&h.value.as_str()!=active)||(h.field.equiv("X-Recap-Revision")&&h.value.as_str()!=rev));
                        if stale || ctx.jobs.lock().unwrap().current_job.as_ref().is_some_and(|j|j.status=="running"){
                          let _=req.respond(err_resp(409,"다른 편집이나 작업이 진행됐습니다. 변경본을 복사하고 다시 열어주세요."));return;
                        }
                        let candidate=tl_path.with_file_name(".candidate-v3.json");
                        if let Err(e) = crate::safe::atomic(&candidate, &pretty) {
                            err_resp(500, &format!("Write failed: {}", e))
                        } else {
                            let _ = sync_custom_registry(&ctx.root);
                            let (valid, msg, errs, warns) = match validate_detailed(&ctx.root, &candidate) {
                                Ok(rep) => {
                                    let is_ok = rep.errors.is_empty();
                                    let out_msg = if is_ok {
                                        rep.formatted
                                    } else {
                                        rep.errors.iter().map(|e| format!("[ERROR] {}", e.message)).collect::<Vec<_>>().join("\n")
                                    };
                                    (is_ok, out_msg, rep.errors, rep.warnings)
                                }
                                Err(e) => (false, format!("[ERROR] {}", e), Vec::new(), Vec::new()),
                            };
                            if valid {
                                if let Err(e)=crate::safe::snapshot(&ctx.root,&active).and_then(|_|Ok(fs::rename(&candidate,&tl_path)?)){
                                  let _=req.respond(err_resp(409,&e.to_string()));return;
                                }
                            }else{let _=fs::remove_file(&candidate);}
                            let friendly = build_friendly_timeline_summary(Some(&tl_val), if valid { None } else { Some(msg.as_str()) });
                            json_resp(
                                200,
                                json!({
                                    "revision":if valid{crate::safe::revision(pretty.as_bytes())}else{rev},"ok": valid,
                                    "valid": valid,
                                    "validationOutput": msg,
                                    "friendlySummary": friendly,
                                    "errors": errs,
                                    "warnings": warns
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
                if job_req.action == "editorial-pipeline" &&
                    (!req.headers().iter().any(|h| h.field.equiv("X-Recap-Editorial") && h.value.as_str() == "1")
                    || job_req.editorial_consent != Some(true)) {
                    let _ = req.respond(err_resp(403, "편집 화면에서 Codex 전송 동의를 확인해 주세요."));
                    return;
                }
                let mut st = ctx.jobs.lock().unwrap();
                let is_running = st
                    .current_job
                    .as_ref()
                    .map(|j| j.status == "running")
                    .unwrap_or(false);
                if is_running {
                    err_resp(409, "이미 실행 중인 작업이 있습니다. '중지' 후 다시 시도하세요.")
                } else {
                    let job_id = st.next_job_id;
                    st.next_job_id += 1;
                    st.stop_requested = false;
                    let label = match job_req.action.as_str() {
                        "demo" => "데모 생성 & 720p 미리보기".to_string(),
                        "analyze" => "사진·영상 + 배경음악 정리".to_string(),
                        "index" => "사진·영상 자동 정리".to_string(),
                        "audio" => "배경음악 박자 분석".to_string(),
                        "validate" => "영상 구성 검증".to_string(),
                        "render-draft" => "빠른 미리보기 (720p)".to_string(),
                        "render-final" => "고화질 저장 (1080p)".to_string(),
                        "render-still" => "현재 화면 사진 저장".to_string(),
                        "studio" => "고급 타임라인 편집기".to_string(),
                        "cutout" => format!("배경 제거 ({})", job_req.file.as_deref().unwrap_or("")),
                        "agent" => format!(
                            "AI 에이전트 연출 ({})",
                            job_req.agent_id.as_deref().unwrap_or("agent")
                        ),
                        "create-custom-template" => format!(
                            "레벨 3 AI 커스텀 템플릿 창작 ({})",
                            job_req.agent_id.as_deref().unwrap_or("agent")
                        ),
                        "local-create" => "로컬 초안 생성".to_string(),
                        "full-pipeline" => "원클릭 자동 제작".to_string(),
                        "editorial-pipeline" => "Codex 원본 기반 자동 편집".to_string(),
                        other => other.to_string(),
                    };
                    st.current_job = Some(JobRecord {
                        id: job_id,
                        label: label.clone(),
                        status: "running".to_string(),
                        started_at: Instant::now(),
                        step_started_at: Instant::now(),
                        finished_elapsed_ms: None,
                        exit_code: None,
                        step_index: 1,
                        step_total: 1,
                        step_name: label.clone(),
                        progress_pct: 4.0,
                        eta_sec: None,
                        sub_detail: "작업을 준비하고 있어요...".to_string(),
                        steps_list: vec![label.clone()],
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
                st.push_log("err", "[안내] 사용자가 작업 중지를 요청했습니다.");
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
                        "out" => resolve_output_dir(&ctx.root),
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
                    "hasOpenaiKey": !s.openai_api_key.trim().is_empty(),
                    "openaiKeyMasked": mask_key(&s.openai_api_key),
                    "openaiImageModel": s.openai_image_model,
                    "defaultModel": s.default_model,
                    "customAgentTemplate": s.custom_agent_template,
                    "preferredAgent": s.preferred_agent,
                    "outputDir": if is_help_capture_mode() { "C:\\RecapDemo\\out".into() } else if is_corrupted_path(&s.output_dir) { String::new() } else { s.output_dir },
                    "effectiveOutputDir": if is_help_capture_mode() { "C:\\RecapDemo\\out".into() } else { resolve_output_dir(&ctx.root).to_string_lossy().to_string() },
                    "outputName": s.output_name,
                    "nbAuthMode": s.nb_auth_mode,
                    "activeProjectId": s.active_project_id,
                    "targetDurationSec": s.target_duration_sec,
                    "templateId": s.template_id,
                    "aspectRatio": s.aspect_ratio,
                    "autoLoudnorm": s.auto_loudnorm,
                    "helpOnboardingSeen": s.help_onboarding_seen || is_help_capture_mode()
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
                if patch.clear_openai_api_key.unwrap_or(false) {
                    s.openai_api_key.clear();
                } else if let Some(k) = patch.openai_api_key {
                    let t = k.trim();
                    if !t.is_empty() {
                        s.openai_api_key = t.to_string();
                    }
                }
                if let Some(om) = patch.openai_image_model {
                    if !om.trim().is_empty() {
                        s.openai_image_model = om.trim().to_string();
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
                if let Some(od) = patch.output_dir {
                    let trimmed = od.trim();
                    if is_corrupted_path(trimmed) {
                        let _ = req.respond(err_resp(
                            400,
                            "저장 경로에 깨진 문자가 포함되어 있습니다. '폴더 찾아보기'로 다시 선택해주세요.",
                        ));
                        return;
                    }
                    if !trimmed.is_empty() {
                        fs::create_dir_all(trimmed).ok();
                    }
                    s.output_dir = trimmed.to_string();
                }
                if let Some(on) = patch.output_name {
                    s.output_name = on.trim().to_string();
                }
                if let Some(am) = patch.nb_auth_mode {
                    if am == "antigravity" || am == "apikey" || am == "openai" {
                        s.nb_auth_mode = am;
                    }
                }
                if let Some(td) = patch.target_duration_sec {
                    if td.is_null() {
                        s.target_duration_sec = None;
                    } else if let Some(n) = td.as_f64() {
                        s.target_duration_sec = if n >= 5.0 { Some(n) } else { None };
                    }
                }
                if let Some(tpl) = patch.template_id {
                    let t = tpl.trim();
                    if !t.is_empty() {
                        s.template_id = t.to_string();
                    }
                }
                if let Some(ar) = patch.aspect_ratio {
                    s.aspect_ratio = normalize_aspect_choice(&ar);
                }
                if let Some(ln) = patch.auto_loudnorm {
                    s.auto_loudnorm = ln;
                }
                if let Some(seen) = patch.help_onboarding_seen {
                    s.help_onboarding_seen = seen;
                }
                match save_settings(&ctx.root, &s) {
                    Ok(_) => json_resp(
                        200,
                        json!({
                            "ok": true,
                            "helpOnboardingSeen": s.help_onboarding_seen,
                            "effectiveOutputDir": if is_help_capture_mode() { "C:\\RecapDemo\\out".into() } else { resolve_output_dir(&ctx.root).to_string_lossy().to_string() }
                        }),
                    ),
                    Err(e) => err_resp(500, &format!("설정 저장 실패: {}", e)),
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Get, "/api/auth/antigravity-status") => {
            json_resp(200, check_antigravity_auth_status())
        }
        (Method::Post, "/api/auth/antigravity-login") => {
            let loc = resolve_agy_cli();
            match loc {
                Some(cli) => {
                    let work_dir = ctx.root.join("work");
                    let _ = fs::create_dir_all(&work_dir);
                    let res = if cfg!(windows) {
                        let script_path = work_dir.join(".agy_login.cmd");
                        let script_body = build_windows_agy_login_cmd_script(&cli.path);
                        match fs::write(&script_path, script_body) {
                            Ok(_) => Command::new("cmd.exe")
                                .current_dir(&ctx.root)
                                .args([
                                    "/C",
                                    "start",
                                    "Google Antigravity Login",
                                    "cmd.exe",
                                    "/K",
                                    "work\\.agy_login.cmd",
                                ])
                                .spawn(),
                            Err(e) => Err(e),
                        }
                    } else {
                        Command::new(&cli.path)
                            .args(["acp", "--login"])
                            .spawn()
                    };
                    match res {
                        Ok(_) => json_resp(
                            200,
                            json!({
                                "ok": true,
                                "cliPath": cli.path,
                                "message": "Antigravity Google 로그인 터미널 및 브라우저가 열렸습니다. Google 로그인을 완료한 뒤 '상태 새로고침' 버튼을 눌러주세요."
                            }),
                        ),
                        Err(e) => err_resp(500, &format!("Antigravity 로그인 실행 실패: {}", e)),
                    }
                }
                None => err_resp(400, "Antigravity CLI ('agy') 가 PC에 설치되어 있지 않습니다. 먼저 Antigravity CLI를 설치하거나 Gemini API / GPT Image 모드를 사용하세요."),
            }
        }
        (Method::Post, "/api/auth/antigravity-logout") => {
            if let Some(cli) = resolve_agy_cli() {
                let mut cmd = build_cli_command(&cli, &["acp".into(), "--logout".into()], &ctx.root);
                cmd.stdin(Stdio::null());
                let _ = cmd.output();
            }
            json_resp(200, json!({ "ok": true }))
        }
        (Method::Post, "/api/nanobanana/generate") => {
            match read_json_body::<NanoBananaRequest>(&mut req) {
                Ok(nb_req) => match handle_nanobanana_generate(&ctx.root, nb_req) {
                    Ok(v) => json_resp(200, v),
                    Err(e) => err_resp(400, &e.to_string()),
                },
                Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
            }
        }
        (Method::Post, "/api/scenes/ai-layout") => match read_json_body::<Value>(&mut req) {
            Ok(body) => match handle_scene_ai_layout(&ctx.root, &body) {
                Ok(v) => json_resp(200, v),
                Err(e) => err_resp(400, &e.to_string()),
            },
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
        (Method::Post, "/api/verify") => {
            let body = read_json_body::<Value>(&mut req).unwrap_or_else(|_| json!({}));
            let stills = body.get("stills").and_then(|v| v.as_u64()).unwrap_or(3) as usize;
            let typecheck = body.get("typecheck").and_then(|v| v.as_bool()).unwrap_or(true);
            let auto_quarantine = body
                .get("autoQuarantine")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            match crate::verify::run_verify(&ctx.root, None, stills, typecheck, auto_quarantine) {
                Ok(rep) => json_resp(200, serde_json::to_value(rep).unwrap_or_else(|_| json!({"ok": false}))),
                Err(e) => err_resp(400, &e.to_string()),
            }
        }
        (Method::Post, "/api/custom-templates/save") => {
            let body = read_json_body::<Value>(&mut req).unwrap_or_else(|_| json!({}));
            let name_ko = body.get("nameKo").and_then(|v| v.as_str()).map(|s| s.to_string());
            let style_prompt = body
                .get("stylePrompt")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let verify_dir = ctx.root.join("work/verify_stills");
            let newest_still = list_dir_files(&verify_dir)
                .into_iter()
                .filter(|(n, _, _)| {
                    let l = n.to_ascii_lowercase();
                    l.ends_with(".jpg") || l.ends_with(".jpeg") || l.ends_with(".png")
                })
                .max_by_key(|(_, _, mt)| *mt)
                .map(|(n, _, _)| verify_dir.join(n));
            match save_current_as_custom_template(
                &ctx.root,
                name_ko.as_deref(),
                style_prompt.as_deref(),
                newest_still.as_deref(),
            ) {
                Ok(meta) => json_resp(200, json!({ "ok": true, "template": meta })),
                Err(e) => err_resp(400, &e.to_string()),
            }
        }
        (Method::Post, "/api/custom-templates/apply") => match read_json_body::<Value>(&mut req) {
            Ok(body) => {
                let slug = body
                    .get("slug")
                    .or_else(|| body.get("id"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let aspect = body
                    .get("aspectRatio")
                    .and_then(|v| v.as_str())
                    .map(|s| normalize_aspect_choice(s));
                let regenerate = body
                    .get("regenerateTimeline")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if slug.is_empty() {
                    err_resp(400, "적용할 커스텀 템플릿 slug 가 비어 있습니다.")
                } else {
                    match apply_custom_template(&ctx.root, &slug, aspect.as_deref(), regenerate) {
                        Ok((meta, tl_val)) => json_resp(
                            200,
                            json!({
                                "ok": true,
                                "template": meta,
                                "timeline": tl_val
                            }),
                        ),
                        Err(e) => err_resp(400, &e.to_string()),
                    }
                }
            }
            Err(e) => err_resp(400, &format!("Invalid JSON: {}", e)),
        },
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
    fs::create_dir_all(root.join("work"))?;
    let guard=fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(root.join("work/.studio-v3.lock"))?;
    guard.try_lock().map_err(|_|anyhow::anyhow!("작업 공간이 이미 열려 있습니다"))?;
    crate::safe::recover(root)?;
    migrate_legacy_sample_brief(root);
    ensure_default_project(root);

    let bind_addr = format!("127.0.0.1:{}", port);
    let server = Arc::new(
        Server::http(&bind_addr)
            .map_err(|e| anyhow::anyhow!("Failed binding {}: {}", bind_addr, e))?,
    );
    let url = format!("http://127.0.0.1:{}", port);
    println!("[OK] Recap Studio v3.0.0-ai.2 GUI server running at {}", url);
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

#[cfg(test)]
mod tests {
    #[test]
    fn editorial_consent_is_bound_to_current_project_and_selection() {
        let temp = std::env::temp_dir().join(format!("recap-consent-{}", std::process::id()));
        std::fs::create_dir_all(temp.join("input/media")).unwrap();
        std::fs::write(temp.join("input/media/P.jpg"), b"placeholder").unwrap();
        let mut req: super::RunJobRequest = serde_json::from_value(serde_json::json!({
            "action":"editorial-pipeline", "projectId":"active", "mediaNames":["P.jpg"], "bgmNames":[]
        })).unwrap();
        assert!(super::approved_inputs(&temp,"other",&req).is_err());
        assert!(super::approved_inputs(&temp,"active",&req).is_ok());
        req.bgm_names=Some(vec!["private.mp3".into()]);
        assert!(super::approved_inputs(&temp,"active",&req).is_err());
        req.bgm_names=None;
        std::fs::write(temp.join("input/media/extra.mp4"), b"placeholder").unwrap();
        assert!(super::approved_inputs(&temp,"active",&req).is_err());
        std::fs::remove_dir_all(temp).unwrap();
    }
    use super::*;

    #[test]
    fn upload_collisions_preserve_originals_and_partial_writes_are_rolled_back() {
        let dir = std::env::temp_dir().join(format!("recap-upload-{}-{}", std::process::id(), now_ms()));
        fs::create_dir(&dir).unwrap();
        let first = "제주.바다.JPG";
        fs::write(dir.join(first), b"original").unwrap();
        fs::write(dir.join("제주.바다_2.JPG"), b"second").unwrap();
        let saved = save_new_upload(&dir, first, &b"new"[..], Some(3), u64::MAX).unwrap();
        assert_eq!(saved, ("제주.바다_3.JPG".to_string(), 3));
        assert_eq!(fs::read(dir.join(&saved.0)).unwrap(), b"new");
        assert!(save_new_upload(&dir, first, &b""[..], None, 10).is_err());
        assert!(save_new_upload(&dir, first, &b"short"[..], Some(9), 10).is_err());
        assert!(save_new_upload(&dir, first, &b"too long"[..], None, 3).is_err());
        assert!(save_new_upload(&dir, "clip.mp4:part.jpg", &b"bad"[..], None, 10).is_err());
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 3);
        assert_eq!(fs::read(dir.join(first)).unwrap(), b"original");
        assert_eq!(fs::read(dir.join("제주.바다_2.JPG")).unwrap(), b"second");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn simultaneous_scene_copies_have_distinct_public_names_and_complete_bytes() {
        let dir = std::env::temp_dir().join(format!("recap-public-upload-{}-{}", std::process::id(), now_ms()));
        fs::create_dir(&dir).unwrap();
        std::thread::scope(|scope| {
            for id in 1u8..=4 {
                let dir = &dir;
                scope.spawn(move || {
                    let payload = vec![id; 12801];
                    let (name, size) = save_new_upload(dir, "UP_123.mp4", payload.as_slice(), None, 20000).unwrap();
                    assert_eq!(size, payload.len() as u64);
                    assert_eq!(fs::read(dir.join(name)).unwrap(), payload);
                });
            }
        });
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 4);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn editorial_selection_matches_indexable_photos_and_keeps_manual_gif_preview() {
        let root = std::env::temp_dir().join(format!("recap-index-ext-{}-{}", std::process::id(), now_ms()));
        let input = root.join("input/media");
        fs::create_dir_all(&input).unwrap();
        fs::write(input.join("photo.TIFF"), b"image").unwrap();
        fs::write(input.join("old.gif"), b"preview").unwrap();
        let req: RunJobRequest = serde_json::from_value(json!({
            "action":"editorial-pipeline", "projectId":"project", "mediaNames":["photo.TIFF"], "bgmNames":[]
        })).unwrap();
        assert_eq!(approved_inputs(&root, "project", &req).unwrap().0, vec!["photo.TIFF"]);
        assert!(is_preview_image_ext("gif"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn test_agent_trigger_is_ascii_single_line_safe() {
        assert!(AGENT_TRIGGER.is_ascii());
        for forbidden in ['\n', '\r', '"', '\'', '(', ')', '%', '&', '|', '<', '>'] {
            assert!(
                !AGENT_TRIGGER.contains(forbidden),
                "AGENT_TRIGGER must not contain {:?}",
                forbidden
            );
        }
        assert!(AGENT_TRIGGER.contains("work/.agent_prompt.md"));
        assert!(AGENT_TRIGGER.contains("video-engine/src/data/timeline.json"));
    }

    #[test]
    fn test_compose_agent_prompt_includes_required_directives() {
        let tmp = std::env::temp_dir().join(format!("recap_prompt_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("input")).unwrap();
        let prompt = compose_agent_prompt(&tmp, "제주 여행 영상", None);
        assert!(prompt.contains("video-engine/src/data/timeline.json"));
        let b = BriefData { aspect_ratio: "9:16".into(), ..Default::default() };
        fs::write(tmp.join("input/brief.md"), serialize_brief(&b)).unwrap();
        let auto = compose_agent_prompt(&tmp, "세로 영상", None);
        assert!(auto.contains("배경음악 전체 길이에 맞춰 구성") && !auto.contains("약 60초"));
        let patch: BriefPatch = serde_json::from_str(r#"{"targetDurationSec":null}"#).unwrap();
        assert_eq!(patch.target_duration_sec, Some(Value::Null));
        assert!(prompt.contains("\"photoLayout\": \"spread\""));
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_brief_aspect_ratio_roundtrip_and_legacy_hint() {
        let tmp = std::env::temp_dir().join(format!("recap_brief_aspect_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("input")).unwrap();
        fs::create_dir_all(tmp.join("work")).unwrap();

        for ratio in ["16:9", "9:16", "4:5", "1:1"] {
            let brief = BriefData {
                title: "테스트 영상".into(),
                main_title: "Test Recap".into(),
                sub_title: "부제".into(),
                date_location: "2026.08".into(),
                theme: "blue-letter".into(),
                template_id: "blue-postcard".into(),
                aspect_ratio: ratio.into(),
                ..Default::default()
            };
            fs::write(tmp.join("input/brief.md"), serialize_brief(&brief)).unwrap();
            let parsed = parse_brief(&tmp);
            assert_eq!(parsed.aspect_ratio, ratio);
        }

        fs::write(
            tmp.join("input/brief.md"),
            "- **주제 / 이벤트명**: 제주 여행\n- **영상 템플릿**: `blue-postcard` (선택: `auto` 또는 12종 템플릿 ID)\n- **화면 비율**: `16:9` (선택: `16:9` | `9:16` | `4:5` | `1:1`)\n",
        ).unwrap();
        assert_eq!(parse_brief(&tmp).aspect_ratio, "16:9");

        fs::write(
            tmp.join("input/brief.md"),
            "- **화면 비율**: `4:5` (선택: `16:9` | `9:16` | `4:5` | `1:1`)\n",
        ).unwrap();
        assert_eq!(parse_brief(&tmp).aspect_ratio, "4:5");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_brief_html_comments_and_legacy_migration() {
        let tmp = std::env::temp_dir().join(format!("recap_brief_migr_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("input")).unwrap();
        fs::create_dir_all(tmp.join("work")).unwrap();

        // 1) HTML 주석만 있는 새 템플릿은 빈 값으로 파싱되어야 함
        fs::write(
            tmp.join("input/brief.md"),
            "- **주제 / 이벤트명**: <!-- 예: 2026 겨울 제주 수련회 & 여행 회고 -->\n- **메인 타이틀 (영문 또는 짧은 문구)**: <!-- 비워두면 생략 -->\n",
        )
        .unwrap();
        let parsed = parse_brief(&tmp);
        assert!(parsed.title.is_empty());
        assert!(parsed.main_title.is_empty());

        // 2) 구버전 기본 샘플과 일치하면 빈 템플릿으로 마이그레이션
        fs::write(
            tmp.join("input/brief.md"),
            include_str!("../fixtures/legacy-brief.md"),
        )
        .unwrap();
        migrate_legacy_sample_brief(&tmp);
        let migrated = parse_brief(&tmp);
        assert!(migrated.title.is_empty());
        assert!(migrated.main_title.is_empty());

        // 3) 사용자가 수정한 내용은 보존되어야 함
        fs::write(
            tmp.join("input/brief.md"),
            "- **주제 / 이벤트명**: 2026 겨울 부산 가족 여행\n- **메인 타이틀**: \n",
        )
        .unwrap();
        migrate_legacy_sample_brief(&tmp);
        let preserved = parse_brief(&tmp);
        assert_eq!(preserved.title, "2026 겨울 부산 가족 여행");

        let edited_sample = format!("{}\n개인 메모\n", include_str!("../fixtures/legacy-brief.md"));
        fs::write(tmp.join("input/brief.md"), &edited_sample).unwrap();
        migrate_legacy_sample_brief(&tmp);
        assert_eq!(fs::read_to_string(tmp.join("input/brief.md")).unwrap(), edited_sample);

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_openai_image_size_mapping() {
        assert_eq!(map_aspect_to_openai_size("16:9"), "1536x1024");
        assert_eq!(map_aspect_to_openai_size("9:16"), "1024x1536");
        assert_eq!(map_aspect_to_openai_size("4:5"), "1024x1536");
        assert_eq!(map_aspect_to_openai_size("3:4"), "1024x1536");
        assert_eq!(map_aspect_to_openai_size("1:1"), "1024x1024");
    }

    #[test]
    fn test_windows_agy_login_batch_script_is_ascii_and_keeps_console_open() {
        let script = build_windows_agy_login_cmd_script("C:\\Users\\User\\.local\\bin\\agy.exe");
        assert!(script.is_ascii());
        assert!(script.contains("acp --login"));
        assert!(script.contains("pause"));
    }

    #[test]
    fn test_studio_settings_openai_and_auth_modes_roundtrip() {
        let tmp = std::env::temp_dir().join(format!("recap_settings_openai_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let mut s = StudioSettings::default();
        s.nb_auth_mode = "openai".into();
        s.openai_api_key = "sk-test-12345678".into();
        s.openai_image_model = "gpt-image-2.5-sunburst".into();
        save_settings(&tmp, &s).unwrap();
        let loaded = load_settings(&tmp);
        assert_eq!(loaded.nb_auth_mode, "openai");
        assert_eq!(loaded.openai_api_key, "sk-test-12345678");
        assert_eq!(loaded.openai_image_model, "gpt-image-2.5-sunburst");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_sanitize_font_upload_filename_and_css_family() {
        let (safe_en, lbl_en) = sanitize_font_upload_filename("Nanum Myeongjo.ttf").unwrap();
        assert_eq!(safe_en, "Nanum_Myeongjo.ttf");
        assert_eq!(lbl_en, "Nanum Myeongjo");
        assert_eq!(custom_font_css_family(&safe_en), "RecapFont_Nanum_Myeongjo_ttf");

        let (safe_ko, lbl_ko) = sanitize_font_upload_filename("배민 주아체 (테스트).otf").unwrap();
        assert!(safe_ko.ends_with(".otf"));
        assert!(safe_ko.is_ascii());
        assert!(!safe_ko.contains(' '));
        assert_eq!(lbl_ko, "배민 주아체 (테스트)");
        let fam = custom_font_css_family(&safe_ko);
        assert!(fam.starts_with("RecapFont_"));
        assert!(fam.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'));

        assert!(sanitize_font_upload_filename("evil.exe").is_none());
        assert!(sanitize_font_upload_filename("../hack.ttf").is_none());
    }

    #[test]
    fn test_preflight_normalizes_bom_and_full_bleed() {
        let tmp = std::env::temp_dir().join(format!("recap_preflight_norm_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("video-engine/src/data")).unwrap();
        fs::create_dir_all(tmp.join("video-engine/public/bgm")).unwrap();
        let tl_path = tmp.join("video-engine/src/data/timeline.json");
        fs::write(
            &tl_path,
            "\u{feff}{\"bgm\":{\"src\":\"bgm/bgm.wav\"},\"scenes\":[{\"id\":\"s1\",\"type\":\"full-bleed\",\"durationSec\":3}]}",
        )
        .unwrap();
        preflight_timeline_bgm_sync(&tmp);
        let written = fs::read_to_string(&tl_path).unwrap();
        assert!(!written.starts_with('\u{feff}'));
        let parsed: Value = serde_json::from_str(&written).unwrap();
        assert_eq!(parsed["scenes"][0]["type"], "single");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_decode_base64_utf8_korean_path_and_reject_corrupted_output_dir() {
        let win_korean_path = "C:\\Users\\User\\Desktop\\유튜브 영상\\친구여행";
        let b64 = BASE64_STD.encode(win_korean_path.as_bytes());
        let decoded = decode_base64_utf8_path(b64.as_bytes()).unwrap();
        assert_eq!(decoded, win_korean_path);

        let corrupted_path = "C:\\Users\\User\\Desktop\\\u{FFFD}\u{FFFD} \u{FFFD}\u{FFFD}\u{FFFD}";
        assert!(is_corrupted_path(corrupted_path));
        let bad_b64 = BASE64_STD.encode(corrupted_path.as_bytes());
        assert!(decode_base64_utf8_path(bad_b64.as_bytes()).is_none());

        let tmp = std::env::temp_dir().join(format!("recap_corrupt_dir_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let mut s = StudioSettings::default();
        s.output_dir = corrupted_path.to_string();
        save_settings(&tmp, &s).unwrap();
        let resolved = resolve_output_dir(&tmp);
        assert_eq!(resolved, tmp.join("out"));
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_job_progress_parser_remotion_and_eta() {
        let (p1, e1, d1) = parse_progress_from_log_line("Bundling 64%");
        assert!((p1.unwrap() - 7.68).abs() < 0.1);
        assert_eq!(e1, None);
        assert!(d1.unwrap().contains("64%"));

        let (p2, e2, d2) = parse_progress_from_log_line("Rendered 405/540, time remaining: 1m 15s");
        assert!(p2.unwrap() > 70.0 && p2.unwrap() < 75.0);
        assert_eq!(e2, Some(75));
        assert!(d2.unwrap().contains("405 / 540"));

        let (p3, e3, _) = parse_progress_from_log_line("Rendered 270/540, time remaining: 18s");
        assert!((p3.unwrap() - 51.0).abs() < 0.1);
        assert_eq!(e3, Some(18));

        let (p4, _, _) = parse_progress_from_log_line("Encoded 270/540");
        assert!(p4.unwrap() > 95.0 && p4.unwrap() < 97.0);
    }

    #[test]
    fn test_generate_scene_layout_smart_aspect_and_recommendations() {
        let tmp = std::env::temp_dir().join(format!("recap_ai_layout_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("video-engine/public/media")).unwrap();
        fs::create_dir_all(tmp.join("work")).unwrap();

        fs::write(tmp.join("video-engine/public/media/P01.jpg"), b"a").unwrap();
        fs::write(tmp.join("video-engine/public/media/P02.jpg"), b"b").unwrap();
        fs::write(tmp.join("video-engine/public/media/P03.jpg"), b"c").unwrap();
        fs::write(
            tmp.join("work/media_manifest.json"),
            r#"{"items":[
              {"publicSrc":"media/P01.jpg","kind":"image","originalFile":"01_beach_wide.jpg","aspectRatio":1.77,"brightness":0.7,"warmth":-0.2,"saturation":0.4,"focusX":0.5,"focusY":0.5},
              {"publicSrc":"media/P02.jpg","kind":"image","originalFile":"02_vertical.jpg","aspectRatio":0.56,"brightness":0.6,"warmth":0.2,"saturation":0.4,"focusX":0.5,"focusY":0.4},
              {"publicSrc":"media/P03.jpg","kind":"image","originalFile":"03_sunset.jpg","aspectRatio":1.33,"brightness":0.5,"warmth":0.4,"saturation":0.5,"focusX":0.5,"focusY":0.5}
            ]}"#,
        )
        .unwrap();

        let res = generate_scene_layout_smart(&tmp, "왼쪽에 큰 대표 사진 1장, 오른쪽에 폴라로이드 2장 배치해줘", "9:16");
        assert_eq!(res["ok"], true);
        let slots = res["customConfig"]["slots"].as_array().unwrap();
        assert_eq!(slots.len(), 3);
        assert_eq!(res["customConfig"]["frameStyle"], "polaroid");
        let recs = res["recommendedPhotos"].as_array().unwrap();
        assert_eq!(recs.len(), 3);
        assert!(recs[0]["src"].as_str().unwrap().starts_with("media/"));

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_agent_status_detection_and_mock_mode() {
        assert_eq!(extract_semver_token("2.1.12 (Claude Code)"), "2.1.12");
        assert_eq!(extract_semver_token("codex-cli v0.42.1"), "0.42.1");
        assert_eq!(extract_semver_token("no version here"), "");

        std::env::set_var("RECAP_MOCK_AGENTS", "demo");
        let list = list_agents(true, None);
        std::env::remove_var("RECAP_MOCK_AGENTS");

        assert_eq!(list.len(), 5);
        assert_eq!(list[0].id, "claude");
        assert_eq!(list[0].status_label, "설치됨 · v2.1.12");
        assert_eq!(list[1].auth_status, "login_needed");
        assert_eq!(list[2].auth_status, "not_installed");
        assert_eq!(list[3].auth_status, "api_key_needed");
        assert_eq!(list[4].auth_status, "custom");
    }
}


