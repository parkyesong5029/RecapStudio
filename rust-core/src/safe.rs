//! 같은 볼륨에서만 이름을 바꾸며 실패하면 이전 파일을 보존한다.
use anyhow::{ensure, Context, Result};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};
static NEXT: AtomicU64 = AtomicU64::new(0);
pub const TL: &str = "video-engine/src/data/timeline.json";
pub fn temp(p: &Path) -> Result<PathBuf> {
    let parent = p.parent().context("저장 경로 오류")?;
    fs::create_dir_all(parent)?;
    Ok(parent.join(format!(
        ".pending-{}-{}.json",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    )))
}
pub fn atomic(p: &Path, b: impl AsRef<[u8]>) -> Result<()> {
    let t = temp(p)?;
    let mut f = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&t)?;
    let result = (|| -> Result<()> {
        f.write_all(b.as_ref())?;
        f.sync_all()?;
        drop(f);
        fs::rename(&t, p)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&t);
    }
    result
}
pub fn revision(b: &[u8]) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    b.hash(&mut h);
    format!("{:016x}", h.finish())
}
pub fn history(root: &Path, id: &str) -> PathBuf {
    root.join("projects").join(id).join("versions")
}
pub fn snapshot(root: &Path, id: &str) -> Result<()> {
    let path = root.join(TL);
    if !path.is_file() {
        return Ok(());
    }
    let bytes = fs::read(path)?;
    let dir = history(root, id);
    let tag = revision(&bytes);
    fs::create_dir_all(&dir)?;
    let mut names = fs::read_dir(&dir)?
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| n.ends_with(".json") && n.starts_with("v3-"))
        .filter(|n| !n.ends_with("-editorial.json") && !n.ends_with("-before.json"))
        .collect::<Vec<_>>();
    names.sort();
    if names.last().is_some_and(|n| n.contains(&tag)) {
        return Ok(());
    }
    atomic(
        &dir.join(format!("v3-{}-{}.json", crate::server::now_ms(), tag)),
        bytes,
    )?;
    for n in names.iter().take(names.len().saturating_sub(49)) {
        let _ = fs::remove_file(dir.join(n));
    }
    Ok(())
}
const SLOTS: [(&str, &str); 10] = [
    ("input/media", "media"),
    ("input/bgm", "bgm"),
    ("work/sheets", "sheets"),
    ("video-engine/public/media", "public_media"),
    ("video-engine/public/bgm", "public_bgm"),
    ("video-engine/public/cutouts", "public_cutouts"),
    ("input/brief.md", "brief.md"),
    ("work/audio_map.json", "audio_map.json"),
    ("work/media_manifest.json", "media_manifest.json"),
    (TL, "timeline.json"),
];
fn journal(root: &Path) -> PathBuf {
    root.join("work/.project-moves.json")
}
fn dirs(root: &Path) -> Result<()> {
    for (active, _) in &SLOTS[..6] {
        fs::create_dir_all(root.join(active))?;
    }
    Ok(())
}
pub fn recover(root: &Path) -> Result<()> {
    let j = journal(root);
    if !j.exists() {
        return Ok(());
    }
    let (old, moves): (String, Vec<(PathBuf, PathBuf)>) = serde_json::from_slice(&fs::read(&j)?)?;
    if crate::server::load_settings(root).active_project_id == old {
        for (from, to) in moves.iter().rev() {
            ensure!(
                from.starts_with(root)
                    && to.starts_with(root)
                    && !from
                        .components()
                        .chain(to.components())
                        .any(|c| matches!(c, std::path::Component::ParentDir)),
                "복원 기록 오류"
            );
            if to.exists() {
                if from.is_dir() && fs::read_dir(from)?.next().is_none() {
                    fs::remove_dir(from)?;
                }
                ensure!(
                    !from.exists(),
                    "복원 경로 충돌 {}. 두 파일 모두 유지합니다",
                    from.display()
                );
                fs::rename(to, from)?;
            }
        }
    }
    dirs(root)?;
    fs::remove_file(j)?;
    Ok(())
}
pub fn switch(
    root: &Path,
    old: &str,
    new: &str,
    commit: impl FnOnce() -> Result<()>,
) -> Result<()> {
    recover(root)?;
    snapshot(root, old)?;
    let mut moves = vec![];
    for (id, out) in [(old, true), (new, false)] {
        let d = root.join("projects").join(id);
        fs::create_dir_all(&d)?;
        for (a, b) in SLOTS {
            let (a, b) = (root.join(a), d.join(b));
            let (src, dst) = if out { (a, b) } else { (b, a) };
            if src.exists() {
                if out {
                    ensure!(
                        !dst.exists(),
                        "보관 파일 충돌 {}. 원본을 유지합니다",
                        dst.display()
                    );
                }
                moves.push((src, dst));
            }
        }
    }
    let j = journal(root);
    let result = (|| -> Result<()> {
        for i in 0..moves.len() {
            let (from, to) = &moves[i];
            fs::create_dir_all(to.parent().unwrap())?;
            ensure!(!to.exists(), "대상 파일이 이미 있습니다");
            atomic(&j, serde_json::to_vec(&(old, &moves[..=i]))?)?;
            fs::rename(from, to).with_context(|| format!("이동 실패 {}", from.display()))?;
        }
        dirs(root)?;
        commit()?;
        Ok(())
    })();
    recover(root)?;
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rollback_100() {
        let base = std::env::temp_dir().join(format!(
            "recap-tx-{}-{}",
            std::process::id(),
            crate::server::now_ms()
        ));
        for i in 0..100 {
            let root = base.join(i.to_string());
            dirs(&root).unwrap();
            let old = crate::server::load_settings(&root).active_project_id;
            let src = root.join("input/media/원본.jpg");
            atomic(&src, b"preserved").unwrap();
            let other = root.join("projects/other/media/second.jpg");
            atomic(&other, b"other").unwrap();
            assert!(switch(&root, &old, "other", || anyhow::bail!("강제 중단")).is_err());
            assert_eq!(fs::read(&src).unwrap(), b"preserved");
            assert_eq!(fs::read(other).unwrap(), b"other");
        }
        fs::remove_dir_all(base).unwrap();
    }
}
