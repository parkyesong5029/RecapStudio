#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use std::fs;
use std::hash::{Hash, Hasher};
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
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if !cwd.join("video-engine").is_dir() {
        if let Some(parent) = cwd.parent().filter(|p| p.join("video-engine").is_dir()) {
            return parent.to_path_buf();
        }
    }
    cwd
}

fn data_root(app: &Path) -> std::io::Result<PathBuf> {
    if app.join("installed-v3").is_file() && app.join("runtime/node.exe").is_file() {
        let local = std::env::var_os("LOCALAPPDATA").ok_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::NotFound, "사용자 데이터 폴더가 없습니다.")
        })?;
        return Ok(PathBuf::from(local).join("RecapStudioData/Studio"));
    }
    Ok(app.to_path_buf())
}

// Match server::health_path_id and safe::revision for the same build.
fn path_id(path: &Path) -> String {
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    path.to_string_lossy().as_bytes().hash(&mut hash);
    format!("{:016x}", hash.finish())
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

fn http_check_health(port: u16, workspace_id: &str, core_id: &str) -> bool {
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
    let _ = stream.take(16 * 1024).read_to_string(&mut buf);
    let Some((head, body)) = buf.split_once("\r\n\r\n") else { return false };
    if head.split_whitespace().nth(1) != Some("200") { return false; }
    let Ok(data) = serde_json::from_str::<serde_json::Value>(body) else { return false };
    data["ok"] == true && data["app"] == "recap-studio"
        && data["version"] == env!("CARGO_PKG_VERSION")
        && data["workspaceId"] == workspace_id && data["coreId"] == core_id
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

fn choose_port(ports: impl Iterator<Item=u16>, workspace_id: &str, core_id: &str) -> Option<(u16, bool)> {
    let mut free = None;
    for port in ports {
        if TcpListener::bind(("127.0.0.1", port)).is_ok() {
            free.get_or_insert(port);
        } else if http_check_health(port, workspace_id, core_id) {
            return Some((port, true));
        }
    }
    free.map(|port| (port, false))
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

fn spawn_backend(core_bin: &Path, root: &Path, port: u16, log: &Path) -> std::io::Result<Child> {
    let mut cmd = Command::new(core_bin);
    cmd.args(["gui", "--port", &port.to_string(), "--no-open"])
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(fs::File::create(log)?);
    configure_no_window(&mut cmd);
    cmd.spawn()
}

fn launch() -> anyhow::Result<()> {
    let root = find_workspace_root();
    let core_bin = find_core_binary(&root);

    anyhow::ensure!(core_bin.is_file(), "영상 엔진이 없습니다. 설치 파일을 확인해 주세요.");
    let work = data_root(&root)?;
    fs::create_dir_all(work.join("work"))?;
    let workspace_id = path_id(&work);
    let core_id = path_id(&core_bin);
    let (port, reuse) = choose_port(3456..=3475, &workspace_id, &core_id)
        .ok_or_else(|| anyhow::anyhow!("로컬 포트 3456~3475가 모두 사용 중입니다."))?;
    let mut backend_child = None;
    if !reuse {
        let log = work.join(format!("work/launcher-{port}.log"));
        let mut child = spawn_backend(&core_bin, &root, port, &log)?;
        let deadline = Instant::now() + Duration::from_secs(90);
        loop {
            if let Some(status) = child.try_wait()? {
                let detail: String = fs::read_to_string(&log).unwrap_or_default().chars().take(500).collect();
                anyhow::bail!("영상 엔진 실행 실패 ({status})\n{detail}\n기록: {}", log.display());
            }
            if http_check_health(port, &workspace_id, &core_id) { break; }
            if Instant::now() >= deadline {
                anyhow::bail!("편집기 응답 시간이 초과되었습니다. 다시 시도해 주세요.\n기록: {}", log.display());
            }
            std::thread::sleep(Duration::from_millis(80));
        }
        backend_child = Some(child);
    }
    let url = format!("http://127.0.0.1:{}", port);

    // Same startup checks as the desktop shortcut. Let a test runner (or a
    // user with a preferred browser) open the UI in its own isolated profile.
    if std::env::args_os().any(|a| a == "--no-open") {
        writeln!(std::io::stdout(), "{url}")?;
        if let Some(mut child) = backend_child {
            anyhow::ensure!(child.wait()?.success(), "편집기 서버가 비정상 종료되었습니다.");
        }
        return Ok(());
    }

    if let Some(browser) = find_app_browser() {
        let profile_dir = work.join("work/.webview-profile");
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
            if !reuse && t_win.elapsed() > Duration::from_secs(3) && http_check_health(port, &workspace_id, &core_id) {
                send_shutdown(port);
                if let Some(mut bc) = backend_child.take() {
                    let _ = bc.wait();
                }
            }
            return Ok(());
        }
    }

    // Fallback to OS default browser (leaves local server active until GUI '종료' clicked)
    if cfg!(windows) {
        let mut cmd = Command::new("cmd.exe");
        cmd.args(["/C", "start", "", &url]);
        configure_no_window(&mut cmd);
        cmd.spawn()?;
    } else {
        Command::new("xdg-open").arg(&url).spawn()?;
    }
    if let Some(mut bc) = backend_child {
        let _ = bc.wait();
    }
    Ok(())
}

fn main() {
    if let Err(error) = launch() {
        let msg = format!("Recap Studio를 시작하지 못했습니다.\n{error:#}");
        if std::env::args_os().any(|a| a == "--no-open") {
            let _ = writeln!(std::io::stderr(), "{msg}");
            std::process::exit(1);
        }
        #[cfg(windows)]
        {
            #[link(name = "user32")]
            extern "system" {
                fn MessageBoxW(hwnd: *mut std::ffi::c_void, text: *const u16, caption: *const u16, flags: u32) -> i32;
            }
            let message: Vec<u16> = msg.encode_utf16().chain([0]).collect();
            let title: Vec<u16> = "Recap Studio".encode_utf16().chain([0]).collect();
            // Both UTF-16 strings are NUL terminated and live until the call returns.
            unsafe { MessageBoxW(std::ptr::null_mut(), message.as_ptr(), title.as_ptr(), 0x10); }
        }
        #[cfg(not(windows))]
        eprintln!("{msg}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Use the same HTTP library and response encoding as recap-core.
    fn backend(workspace: &str, core: &str, version: &str) -> (u16, std::thread::JoinHandle<()>) {
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let port = server.server_addr().to_ip().unwrap().port();
        let payload = serde_json::json!({
            "app": "recap-studio", "ok": true, "version": version,
            "workspaceId": workspace, "coreId": core
        });
        let handler = std::thread::spawn(move || {
            let req = server.recv_timeout(Duration::from_secs(3)).unwrap().unwrap();
            assert_eq!(req.url(), "/api/health");
            req.respond(tiny_http::Response::from_data(serde_json::to_vec(&payload).unwrap())).unwrap();
        });
        (port, handler)
    }

    #[test]
    fn chooses_matching_workspace_even_when_the_first_port_is_available() {
        let version = env!("CARGO_PKG_VERSION");
        let (other, h1) = backend("portable", "core", version);
        let (correct, h2) = backend("installed", "core", version);
        let free = TcpListener::bind(("127.0.0.1", 0)).unwrap().local_addr().unwrap().port();
        assert_eq!(choose_port([free, other, correct].into_iter(), "installed", "core"), Some((correct, true)));
        h1.join().unwrap();
        h2.join().unwrap();
    }

    #[test]
    fn refuses_other_binary_or_other_build() {
        let (other, h1) = backend("data", "different", env!("CARGO_PKG_VERSION"));
        let (old, h2) = backend("data", "core", "old");
        assert_eq!(choose_port([other, old].into_iter(), "data", "core"), None);
        h1.join().unwrap();
        h2.join().unwrap();
    }
}
