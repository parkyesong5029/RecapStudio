#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

fn find_workspace_root() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(p1) = exe.parent() {
            if p1.join("video-engine").is_dir() {
                return p1.to_path_buf();
            }
            if let Some(p2) = p1.parent() {
                if p2.join("video-engine").is_dir() {
                    return p2.to_path_buf();
                }
            }
        }
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn find_core_binary(root: &Path) -> PathBuf {
    let exe_name = if cfg!(windows) {
        "recap-core.exe"
    } else {
        "recap-core"
    };
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sibling = dir.join(exe_name);
            if sibling.is_file() {
                return sibling;
            }
        }
    }
    let bin_cand = root.join("bin").join(exe_name);
    if bin_cand.is_file() {
        return bin_cand;
    }
    PathBuf::from(exe_name)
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

fn http_check_health(port: u16) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(250)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    let req = format!(
        "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
        port
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = String::new();
    let _ = stream.read_to_string(&mut buf);
    buf.contains("recap-studio") && buf.contains(env!("CARGO_PKG_VERSION"))
}

fn send_shutdown(port: u16) {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(400)) {
        let req = format!(
            "POST /api/shutdown HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            port
        );
        let _ = stream.write_all(req.as_bytes());
    }
}

fn pick_free_port() -> u16 {
    for port in 3456..=3475 {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
            drop(listener);
            return port;
        }
    }
    3456
}

fn find_app_browser() -> Option<PathBuf> {
    if cfg!(windows) {
        let mut cands = Vec::new();
        for env_key in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
            if let Ok(base) = std::env::var(env_key) {
                let p = PathBuf::from(&base);
                cands.push(p.join("Microsoft/Edge/Application/msedge.exe"));
                cands.push(p.join("Google/Chrome/Application/chrome.exe"));
                cands.push(p.join("BraveSoftware/Brave-Browser/Application/brave.exe"));
            }
        }
        cands.into_iter().find(|p| p.is_file())
    } else {
        [
            "/usr/bin/google-chrome",
            "/usr/bin/microsoft-edge",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
        ]
        .iter()
        .map(PathBuf::from)
        .find(|p| p.is_file())
    }
}

fn spawn_backend(core_bin: &Path, root: &Path, port: u16) -> Option<Child> {
    let mut cmd = Command::new(core_bin);
    cmd.args(["gui", "--port", &port.to_string(), "--no-open"])
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    configure_no_window(&mut cmd);
    cmd.spawn().ok()
}

fn main() {
    let root = find_workspace_root();
    let core_bin = find_core_binary(&root);

    let (port, started_backend, mut backend_child): (u16, bool, Option<Child>) =
        if http_check_health(3456) {
            (3456, false, None)
        } else {
            let p = pick_free_port();
            let child = spawn_backend(&core_bin, &root, p);
            let deadline = Instant::now() + Duration::from_secs(90);
            while Instant::now() < deadline {
                if http_check_health(p) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(80));
            }
            (p, true, child)
        };

    if !http_check_health(port){return;}
    let url = format!("http://127.0.0.1:{}", port);

    if let Some(browser) = find_app_browser() {
        let profile_dir = root.join("work/.webview-profile");
        let _ = fs::create_dir_all(&profile_dir);
        let t_win = Instant::now();
        let mut cmd = Command::new(browser);
        cmd.args([
            &format!("--app={}", url),
            "--window-size=1440,900",
            &format!("--user-data-dir={}", profile_dir.to_string_lossy()),
            "--no-first-run",
            "--disable-features=msEdgeSidebarV2",
        ]);
        if let Ok(mut win_child) = cmd.spawn() {
            let _ = win_child.wait();
            if started_backend && t_win.elapsed() > Duration::from_secs(3) {
                send_shutdown(port);
                if let Some(mut bc) = backend_child.take() {
                    let _ = bc.wait();
                }
            }
            return;
        }
    }

    // Fallback to OS default browser (leaves local server active until GUI '종료' clicked)
    if cfg!(windows) {
        let mut cmd = Command::new("cmd.exe");
        cmd.args(["/C", "start", "", &url]);
        configure_no_window(&mut cmd);
        let _ = cmd.spawn();
    } else {
        let _ = Command::new("xdg-open").arg(&url).spawn();
    }
    if let Some(mut bc) = backend_child {
        let _ = bc.wait();
    }
}
