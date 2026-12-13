mod audio;
mod auto_timeline;
mod contact_sheet;
mod demo;
mod media;
mod render;
mod server;
mod templates;
mod validate;

use std::path::PathBuf;
use anyhow::Result;
use clap::{Parser, Subcommand, ValueEnum};

#[derive(Parser)]
#[command(
    name = "recap-core",
    version = env!("CARGO_PKG_VERSION"),
    about = "Native multi-threaded SIMD engine and Desktop Studio GUI for Recap Studio"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Copy, Clone, PartialEq, Eq, ValueEnum)]
pub enum RenderMode {
    Draft,
    Final,
    Still,
    Studio,
}

#[derive(Subcommand)]
enum Commands {
    /// Launch local Recap Studio v2.2 Desktop GUI server
    Gui {
        #[arg(long, default_value_t = 3456)]
        port: u16,
        #[arg(long)]
        no_open: bool,
    },
    /// Analyze BGM BPM, beats, energy curve, and song sections (MP3/WAV/M4A/FLAC/OGG)
    AnalyzeAudio {
        #[arg(long)]
        bgm: Option<PathBuf>,
        #[arg(long)]
        out: Option<PathBuf>,
        #[arg(long)]
        sync_public: bool,
        #[arg(long)]
        transcribe: bool,
        #[arg(long, default_value = "medium")]
        whisper_model: String,
    },
    /// Index photos and videos chronologically in parallel, resize with SIMD, and build contact sheets
    IndexMedia {
        #[arg(long)]
        input: Option<PathBuf>,
        #[arg(long)]
        out: Option<PathBuf>,
        #[arg(long)]
        sheets_dir: Option<PathBuf>,
        #[arg(long)]
        public_dir: Option<PathBuf>,
        #[arg(long, default_value_t = 2400)]
        max_image_px: u32,
    },
    /// Auto-generate a valid schema-compliant timeline.json from indexed media, audio, and brief
    AutoTimeline {
        #[arg(long)]
        force: bool,
        #[arg(long)]
        target_sec: Option<f64>,
        #[arg(long)]
        template: Option<String>,
        #[arg(long)]
        aspect: Option<String>,
    },
    /// Validate timeline.json structure and asset references in <2ms
    Validate {
        #[arg(long)]
        timeline: Option<PathBuf>,
    },
    /// Optimized Remotion renderer & preview launcher
    Render {
        #[arg(long, value_enum, default_value_t = RenderMode::Draft)]
        mode: RenderMode,
        #[arg(long)]
        out: Option<PathBuf>,
        #[arg(long)]
        frame: Option<u64>,
        #[arg(long)]
        sec: Option<f64>,
        #[arg(long)]
        timeline: Option<PathBuf>,
        #[arg(long)]
        nvenc: bool,
        #[arg(long)]
        concurrency: Option<usize>,
        #[arg(long)]
        browser: Option<String>,
        #[arg(long)]
        typecheck: bool,
    },
    /// Generate built-in synthetic demo photos and 18s 100BPM WAV BGM
    DemoAssets,
}

pub fn find_workspace_root() -> Result<PathBuf> {
    let cwd = std::env::current_dir()?;
    for candidate in [&cwd, cwd.parent().unwrap_or(&cwd)] {
        if candidate.join("video-engine").is_dir() {
            return Ok(candidate.to_path_buf());
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(p1) = exe.parent() {
            if p1.join("video-engine").is_dir() {
                return Ok(p1.to_path_buf());
            }
            if let Some(p2) = p1.parent() {
                if p2.join("video-engine").is_dir() {
                    return Ok(p2.to_path_buf());
                }
            }
        }
    }
    Ok(cwd)
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let root = find_workspace_root()?;

    match cli.command {
        Commands::Gui { port, no_open } => {
            server::run_gui_server(&root, port, no_open)?;
        }
        Commands::AnalyzeAudio {
            bgm,
            out,
            sync_public,
            transcribe,
            whisper_model,
        } => {
            audio::run_analyze_audio(&root, bgm, out, sync_public, transcribe, &whisper_model)?;
        }
        Commands::IndexMedia {
            input,
            out,
            sheets_dir,
            public_dir,
            max_image_px,
        } => {
            media::run_index_media(&root, input, out, sheets_dir, public_dir, max_image_px)?;
        }
        Commands::AutoTimeline {
            force,
            target_sec,
            template,
            aspect,
        } => {
            let msg = auto_timeline::run_auto_timeline(
                &root,
                force,
                target_sec,
                template.as_deref(),
                aspect.as_deref(),
            )?;
            println!("{}", msg);
        }
        Commands::Validate { timeline } => {
            let path = timeline.unwrap_or_else(|| root.join("video-engine/src/data/timeline.json"));
            validate::run_validate(&root, &path)?;
        }
        Commands::Render {
            mode,
            out,
            frame,
            sec,
            timeline,
            nvenc,
            concurrency,
            browser,
            typecheck,
        } => {
            render::run_render(
                &root,
                mode,
                out,
                frame,
                sec,
                timeline,
                nvenc,
                concurrency,
                browser,
                typecheck,
            )?;
        }
        Commands::DemoAssets => {
            demo::run_demo_assets(&root)?;
        }
    }
    Ok(())
}
