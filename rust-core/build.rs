use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=../installer/app_icon.rc");
    println!("cargo:rerun-if-changed=../assets/recap_studio.ico");

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os != "windows" {
        return;
    }

    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let rc_dir = manifest_dir.parent().unwrap().join("installer");
    let rc_file = rc_dir.join("app_icon.rc");
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let res_obj = out_dir.join("app_icon.o");

    if !rc_file.is_file() {
        panic!("Missing Windows resource script: {}", rc_file.display());
    }

    let windres = if Command::new("x86_64-w64-mingw32-windres")
        .arg("--version")
        .output()
        .is_ok()
    {
        "x86_64-w64-mingw32-windres"
    } else {
        "windres"
    };

    let status = Command::new(windres)
        .current_dir(&rc_dir)
        .args([
            "-i",
            "app_icon.rc",
            "-o",
            res_obj.to_str().unwrap(),
            "-O",
            "coff",
        ])
        .status()
        .unwrap_or_else(|e| panic!("Failed to launch {}: {}", windres, e));

    if !status.success() {
        panic!("{} failed with exit status {:?}", windres, status.code());
    }

    println!("cargo:rustc-link-arg-bins={}", res_obj.display());
}
