use super::*;
use std::process::Stdio;
pub(super) fn rpc(req: &mut Request, root: &Path) -> Result<Value> {
    if !req
        .headers()
        .iter()
        .any(|h| h.field.equiv("X-Recap-Studio") && h.value.as_str() == "3")
    {
        bail!("앱에서 다시 열어주세요")
    }
    let body = read_json_body::<Value>(req)?;
    let method = body["method"].as_str().unwrap_or("");
    let id = body["id"].as_str().unwrap_or("");
    let pref = root.join("work/.first-run.json");
    if method == "prefs" {
        if std::env::var("RECAP_HELP_CAPTURE").ok().as_deref()==Some("1"){return Ok(json!({"prefs":[]}))}
        let data: Value = fs::read(&pref)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or(Value::Null);
        return Ok(json!({"prefs":data,"root":root,"version":env!("CARGO_PKG_VERSION")}));
    }
    if method == "finish" {
        crate::safe::atomic(&pref, serde_json::to_vec(&body["choices"])?)?;
        return Ok(json!({"ok":true}));
    }
    if method == "install" || method == "login" {
        if !matches!(id, "agy" | "codex" | "claude") {
            bail!("지원되지 않는 도구입니다")
        }
        let loc = if id == "agy" {
            resolve_agy_cli()
        } else {
            resolve_cli(id)
        };
        if method == "login" {
            let tool = loc.context("설치가 필요합니다")?;
            let args: Vec<&str> = match id {
                "codex" => vec!["login"],
                "claude" => vec!["auth", "login"],
                _ => vec![],
            };
            let mut cmd = Command::new(&tool.path);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x10);
            }
            cmd.args(args).current_dir(root).spawn()?;
            return Ok(json!({"ok":true}));
        }
        if loc.is_some() {
            return Ok(json!({"ok":true,"existing":true}));
        }
        let mut cmd = Command::new("powershell.exe");
        let ps=match id{
   "claude"=>"winget install --id Anthropic.ClaudeCode --exact --source winget --disable-interactivity; exit $LASTEXITCODE",
   "codex"=>"$ErrorActionPreference='Stop'; Invoke-RestMethod 'https://chatgpt.com/codex/install.ps1' | Invoke-Expression",
   _=>"$ErrorActionPreference='Stop'; Invoke-RestMethod 'https://antigravity.google/cli/install.ps1' | Invoke-Expression",
  };
        cmd.args(["-NoProfile", "-NonInteractive", "-Command", ps])
            .current_dir(root)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        configure_no_window(&mut cmd);
        let mut child = cmd.spawn()?;
        let start = Instant::now();
        loop {
            if let Some(status) = child.try_wait()? {
                if !status.success() {
                    bail!("도구 설치 실패. 네트워크와 공식 설치 안내를 확인하세요.")
                }
                break;
            }
            if start.elapsed() > Duration::from_secs(420) {
                let _ = child.kill();
                bail!("설치 시간 초과")
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        let tools = list_agents(true, Some(root));
        if !tools
            .iter()
            .any(|a| a.id == id && a.installed && !a.version.is_empty())
        {
            bail!("설치 확인 대기 중입니다. 다시 감지를 눌러주세요.")
        }
        return Ok(json!({"ok":true}));
    }
    if !matches!(
        method,
        "scan" | "prepare" | "migration" | "import" | "updates" | "machine"
    ) {
        bail!("요청을 확인하세요")
    }
    if matches!(method,"import"|"prepare"|"scan") && load_settings(root).active_project_id!=body["project"].as_str().unwrap_or(""){bail!("프로젝트를 다시 확인해 주세요")}
    if method == "import" || method == "prepare" {
        crate::safe::snapshot(root, &load_settings(root).active_project_id)?;
    }
    local_script(root, "scripts/studio.cjs", method, &body)
}

pub(super) fn local_script(root: &Path, script: &str, method: &str, body: &Value) -> Result<Value> {
    let mut cmd = Command::new("node");
    cmd.arg(root.join(script)).arg(method).current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    configure_no_window(&mut cmd);
    let mut child = cmd.spawn()?;
    std::io::Write::write_all(
        &mut child.stdin.take().unwrap(),
        &serde_json::to_vec(&body)?,
    )?;
    let reply = child.wait_with_output()?;
    if !reply.status.success() {
        bail!(
            "{}",
            String::from_utf8_lossy(&reply.stderr)
                .chars()
                .take(600)
                .collect::<String>()
        );
    }
    Ok(serde_json::from_slice(&reply.stdout)?)
}
