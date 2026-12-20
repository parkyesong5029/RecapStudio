mod audio;
mod auto_timeline;
mod contact_sheet;
mod custom_templates;
mod demo;
mod duration;
mod media;
mod render;
mod server;
mod safe;
mod templates;
mod validate;
mod verify;
mod win_dialog;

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
    /// Launch local Recap Studio v2.8.1 Desktop GUI server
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
        #[arg(long)]
        keyframes_dir: Option<PathBuf>,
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
    /// Static lint custom Level-3 TSX scenes and regenerate registry.generated.ts
    LintCustom {
        #[arg(long, alias = "sync")]
        sync_registry: bool,
        #[arg(long)]
        json: bool,
    },
    /// Fast multi-stage Rust verifier (Lint + Validate + Incremental TSC + Cached Bundle + Parallel Stills + Luma Inspect)
    Verify {
        #[arg(long)]
        timeline: Option<PathBuf>,
        #[arg(long, default_value_t = 3)]
        stills: usize,
        #[arg(long)]
        typecheck: bool,
        #[arg(long)]
        auto_quarantine: bool,
        #[arg(long)]
        json: bool,
    },
    /// Generate AI artwork/transparent PNG via Nano Banana 3, Neon Banana 3, Preview, or GPT Image
    GenerateImage {
        #[arg(long)]
        prompt: String,
        #[arg(long)]
        out: Option<PathBuf>,
        #[arg(long, default_value = "auto")]
        provider: String,
        #[arg(long)]
        model: Option<String>,
        #[arg(long, default_value = "16:9")]
        aspect: String,
        #[arg(long, default_value = "2K")]
        size: String,
        #[arg(long)]
        transparent: bool,
        #[arg(long, default_value = "media")]
        target: String,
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
        /// 후처리 음량 자동 보정(loudnorm) 건너뛰기
        #[arg(long)]
        no_loudnorm: bool,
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
    if let Some(app)=std::env::current_exe()?.parent().and_then(std::path::Path::parent){
        if app.join("runtime/node.exe").is_file(){
            let mut paths=vec![app.join("runtime"),app.join("bin")];
            paths.extend(std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()));
            std::env::set_var("PATH",std::env::join_paths(paths)?);
            std::env::set_var("RECAP_APP",app);
            if app.join("installed-v3").is_file(){
                let mut launcher=std::process::Command::new(app.join("runtime/node.exe"));
                #[cfg(windows)] {use std::os::windows::process::CommandExt;launcher.creation_flags(0x08000000);}
                let bootstrap=launcher.arg(app.join("scripts/bootstrap.cjs")).current_dir(app).output()?;
                if !bootstrap.status.success(){anyhow::bail!("{}",String::from_utf8_lossy(&bootstrap.stderr))}
                std::env::set_current_dir(String::from_utf8(bootstrap.stdout)?.trim())?;
            }
        }
    }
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
            keyframes_dir,
            max_image_px,
        } => {
            media::run_index_media(&root, input, out, sheets_dir, public_dir, keyframes_dir, max_image_px)?;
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
        Commands::LintCustom {
            sync_registry,
            json,
        } => {
            let rep = custom_templates::sync_custom_registry(&root)?;
            let _ = sync_registry;
            if json {
                println!("{}", serde_json::to_string_pretty(&rep)?);
            } else {
                println!(
                    "[OK] Custom TSX lint: {} checked, {} registered, {} rejected ({:.2}ms)",
                    rep.lint.checked_files,
                    rep.registered.len(),
                    rep.rejected.len(),
                    rep.lint.elapsed_ms
                );
                for iss in &rep.lint.issues {
                    println!("  - [{}:{}] {}:{} {}", iss.severity, iss.rule, iss.file, iss.line, iss.message);
                }
            }
            if !rep.rejected.is_empty() && !json {
                anyhow::bail!("{} custom TSX component(s) had Remotion lint errors", rep.rejected.len());
            }
        }
        Commands::Verify {
            timeline,
            stills,
            typecheck,
            auto_quarantine,
            json,
        } => {
            let rep = verify::run_verify(
                &root,
                timeline.as_deref(),
                stills,
                typecheck,
                auto_quarantine,
            )?;
            if json {
                println!("{}", serde_json::to_string_pretty(&rep)?);
            } else {
                println!("{}", rep.summary_text);
                for st in &rep.stills {
                    println!(
                        "  still {:.2}s (f{}): {}x{} luma={:.1} std={:.1} ok={} warnings={:?}",
                        st.sec, st.frame, st.width, st.height, st.mean_luma, st.std_luma, st.ok, st.warnings
                    );
                }
            }
            if !rep.ok {
                anyhow::bail!("Verification failed quality/lint checks");
            }
        }
        Commands::GenerateImage {
            prompt,
            out,
            provider,
            model,
            aspect,
            size,
            transparent,
            target,
        } => {
            let res = server::run_generate_image_cli(
                &root,
                &prompt,
                out.as_deref(),
                &provider,
                model.as_deref(),
                &aspect,
                &size,
                transparent,
                &target,
            )?;
            println!("{}", serde_json::to_string_pretty(&res)?);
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
            no_loudnorm,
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
                no_loudnorm,
            )?;
        }
        Commands::DemoAssets => {
            demo::run_demo_assets(&root)?;
        }
    }
    Ok(())
}
