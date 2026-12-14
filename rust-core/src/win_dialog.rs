use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};

use serde_json::{json, Value};

// 현재 폴더 선택 창이 열려 있는지 여부 (연속 중복 클릭 차단)
static ACTIVE_DIALOG_OPEN: AtomicBool = AtomicBool::new(false);
// 현재 열려 있는 대화상자(#32770) 또는 소유자 창 HWND 보관
static ACTIVE_DIALOG_HWND: AtomicIsize = AtomicIsize::new(0);

struct DialogOpenGuard;

impl Drop for DialogOpenGuard {
    fn drop(&mut self) {
        ACTIVE_DIALOG_HWND.store(0, Ordering::SeqCst);
        ACTIVE_DIALOG_OPEN.store(false, Ordering::SeqCst);
    }
}

pub fn pick_output_folder(initial_dir: Option<&str>) -> Value {
    // 도움말 캡처 모드에서는 네이티브 창을 띄우지 않고 데모 경로 반환
    if std::env::var("RECAP_HELP_CAPTURE").ok().as_deref() == Some("1") {
        return json!({ "ok": true, "path": "C:\\RecapDemo\\out" });
    }

    if ACTIVE_DIALOG_OPEN
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        let focused = focus_active_dialog();
        return json!({
            "ok": false,
            "busy": true,
            "focused": focused
        });
    }
    let _guard = DialogOpenGuard;

    #[cfg(windows)]
    {
        return windows_impl::pick_folder_windows(initial_dir);
    }

    #[cfg(not(windows))]
    {
        let _ = initial_dir;
        json!({
            "ok": false,
            "unsupported": true,
            "error": "현재 환경에서는 경로를 직접 입력해 저장 위치를 설정할 수 있습니다."
        })
    }
}

pub fn focus_active_dialog() -> Value {
    #[cfg(windows)]
    {
        let focused = windows_impl::focus_existing_dialog();
        return json!({ "ok": true, "focused": focused });
    }
    #[cfg(not(windows))]
    {
        json!({ "ok": true, "focused": ACTIVE_DIALOG_OPEN.load(Ordering::SeqCst) })
    }
}

// 테스트 전용 중복 잠금 검증 헬퍼
#[cfg(test)]
pub(crate) fn is_dialog_open_for_test() -> bool {
    ACTIVE_DIALOG_OPEN.load(Ordering::SeqCst)
}

#[cfg(windows)]
mod windows_impl {
    use super::ACTIVE_DIALOG_HWND;
    use base64::engine::general_purpose::STANDARD as BASE64_STD;
    use base64::Engine as _;
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;
    use std::path::Path;
    use std::process::Command;
    use std::ptr::null_mut;
    use std::sync::atomic::Ordering;
    use std::thread;
    use std::time::Duration;

    use serde_json::{json, Value};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x4;
    const CLSCTX_INPROC_SERVER: u32 = 0x1;
    const FOS_PICKFOLDERS: u32 = 0x0000_0020;
    const FOS_FORCEFILESYSTEM: u32 = 0x0000_0040;
    const FOS_PATHMUSTEXIST: u32 = 0x0000_0800;
    const SIGDN_FILESYSPATH: u32 = 0x8005_8000;
    const HRESULT_ERROR_CANCELLED: i32 = 0x8007_04C7_u32 as i32;
    const ASFW_ANY: u32 = 0xFFFF_FFFF;
    const HWND_TOPMOST: isize = -1;
    const HWND_NOTOPMOST: isize = -2;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_SHOWWINDOW: u32 = 0x0040;
    const FLASHW_ALL: u32 = 0x0000_0003;
    const FLASHW_TIMERNOFG: u32 = 0x0000_000C;

    #[repr(C)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    const CLSID_FILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xDC1C_5A9C,
        data2: 0xE88A,
        data3: 0x4DDE,
        data4: [0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7],
    };
    const IID_IFILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xD57C_7288,
        data2: 0xD4AD,
        data3: 0x4768,
        data4: [0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60],
    };
    const IID_ISHELL_ITEM: Guid = Guid {
        data1: 0x4382_6D1E,
        data2: 0xE718,
        data3: 0x42EE,
        data4: [0xBC, 0x55, 0xA1, 0xE2, 0x61, 0xC3, 0x7B, 0xFE],
    };

    #[repr(C)]
    struct FlashWInfo {
        cb_size: u32,
        hwnd: isize,
        dw_flags: u32,
        u_count: u32,
        dw_timeout: u32,
    }

    #[repr(C)]
    struct ComVtblObj {
        vtbl: *const *const c_void,
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_coinit: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHCreateItemFromParsingName(
            psz_path: *const u16,
            pbc: *mut c_void,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentThreadId() -> u32;
        fn GetCurrentProcessId() -> u32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(lp_enum_func: unsafe extern "system" fn(isize, isize) -> i32, lparam: isize) -> i32;
        fn IsWindow(hwnd: isize) -> i32;
        fn IsWindowVisible(hwnd: isize) -> i32;
        fn GetWindowTextW(hwnd: isize, lp_string: *mut u16, n_max_count: i32) -> i32;
        fn GetClassNameW(hwnd: isize, lp_class_name: *mut u16, n_max_count: i32) -> i32;
        fn GetForegroundWindow() -> isize;
        fn SetForegroundWindow(hwnd: isize) -> i32;
        fn BringWindowToTop(hwnd: isize) -> i32;
        fn GetWindowThreadProcessId(hwnd: isize, lpdw_process_id: *mut u32) -> u32;
        fn AttachThreadInput(id_attach: u32, id_attach_to: u32, f_attach: i32) -> i32;
        fn AllowSetForegroundWindow(dw_process_id: u32) -> i32;
        fn SetWindowPos(
            hwnd: isize,
            hwnd_insert_after: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            u_flags: u32,
        ) -> i32;
        fn FlashWindowEx(pfwi: *mut FlashWInfo) -> i32;
    }

    fn to_wide_z(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    unsafe fn release_com(obj: *mut c_void) {
        if obj.is_null() {
            return;
        }
        let vtbl = (*(obj as *const ComVtblObj)).vtbl;
        let f: unsafe extern "system" fn(*mut c_void) -> u32 = std::mem::transmute(*vtbl.add(2));
        f(obj);
    }

    unsafe fn read_pwstr_z(p: *mut u16) -> String {
        if p.is_null() {
            return String::new();
        }
        let mut len = 0usize;
        while *p.add(len) != 0 {
            len += 1;
        }
        let slice = std::slice::from_raw_parts(p, len);
        String::from_utf16_lossy(slice)
    }

    // "Recap Studio" 로 시작하는 최상위 창 HWND 탐색 (포그라운드 우선)
    fn find_recap_studio_owner_hwnd() -> isize {
        struct SearchState {
            candidates: Vec<isize>,
        }
        unsafe extern "system" fn enum_cb(hwnd: isize, lparam: isize) -> i32 {
            if IsWindowVisible(hwnd) == 0 {
                return 1;
            }
            let mut buf = [0u16; 256];
            let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
            if len > 0 {
                let title = String::from_utf16_lossy(&buf[..len as usize]);
                if title.starts_with("Recap Studio") {
                    let st = &mut *(lparam as *mut SearchState);
                    st.candidates.push(hwnd);
                }
            }
            1
        }
        unsafe {
            let fg = GetForegroundWindow();
            let mut st = SearchState {
                candidates: Vec::new(),
            };
            EnumWindows(enum_cb, &mut st as *mut SearchState as isize);
            if st.candidates.contains(&fg) {
                return fg;
            }
            st.candidates.into_iter().next().unwrap_or(0)
        }
    }

    // 현재 프로세스가 띄운 대화상자(#32770) HWND 탐색
    fn find_own_dialog_hwnd() -> isize {
        struct DlgSearch {
            pid: u32,
            found: isize,
        }
        unsafe extern "system" fn enum_cb(hwnd: isize, lparam: isize) -> i32 {
            if IsWindowVisible(hwnd) == 0 {
                return 1;
            }
            let st = &mut *(lparam as *mut DlgSearch);
            let mut wp: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut wp);
            if wp != st.pid {
                return 1;
            }
            let mut cls = [0u16; 64];
            let clen = GetClassNameW(hwnd, cls.as_mut_ptr(), cls.len() as i32);
            if clen > 0 {
                let cname = String::from_utf16_lossy(&cls[..clen as usize]);
                if cname == "#32770" {
                    st.found = hwnd;
                    return 0;
                }
            }
            1
        }
        unsafe {
            let mut st = DlgSearch {
                pid: GetCurrentProcessId(),
                found: 0,
            };
            EnumWindows(enum_cb, &mut st as *mut DlgSearch as isize);
            st.found
        }
    }

    // 대상 HWND를 강제로 포그라운드 최상단으로 끌어올리고 필요 시 작업 표시줄 깜빡임
    pub(super) fn force_foreground_hwnd(hwnd: isize) -> bool {
        if hwnd == 0 {
            return false;
        }
        unsafe {
            if IsWindow(hwnd) == 0 {
                return false;
            }
            if GetForegroundWindow() == hwnd {
                return true;
            }
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            let fg = GetForegroundWindow();
            let cur_tid = GetCurrentThreadId();
            let fg_tid = if fg != 0 {
                GetWindowThreadProcessId(fg, null_mut())
            } else {
                0
            };
            let target_tid = GetWindowThreadProcessId(hwnd, null_mut());
            let attach_fg = fg_tid != 0 && fg_tid != cur_tid;
            let attach_tgt = target_tid != 0 && target_tid != cur_tid;

            if attach_fg {
                AttachThreadInput(cur_tid, fg_tid, 1);
            }
            if attach_tgt {
                AttachThreadInput(cur_tid, target_tid, 1);
            }
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
            if attach_tgt {
                AttachThreadInput(cur_tid, target_tid, 0);
            }
            if attach_fg {
                AttachThreadInput(cur_tid, fg_tid, 0);
            }

            if GetForegroundWindow() == hwnd {
                return true;
            }

            // 2차: TOPMOST → NOTOPMOST 토글 + 작업 표시줄 깜빡임
            SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);

            let mut fi = FlashWInfo {
                cb_size: std::mem::size_of::<FlashWInfo>() as u32,
                hwnd,
                dw_flags: FLASHW_ALL | FLASHW_TIMERNOFG,
                u_count: 3,
                dw_timeout: 0,
            };
            FlashWindowEx(&mut fi);
            GetForegroundWindow() == hwnd
        }
    }

    pub(super) fn focus_existing_dialog() -> bool {
        let mut target = ACTIVE_DIALOG_HWND.load(Ordering::SeqCst);
        if target == 0 {
            target = find_own_dialog_hwnd();
        }
        if target == 0 {
            target = find_recap_studio_owner_hwnd();
        }
        force_foreground_hwnd(target)
    }

    // 1차 경로: IFileOpenDialog + FOS_PICKFOLDERS COM 직접 호출
    fn pick_folder_com(initial_dir: Option<&str>, owner_hwnd: isize) -> Result<Option<String>, String> {
        unsafe {
            let hr_init = CoInitializeEx(null_mut(), COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
            let did_init = hr_init == 0 || hr_init == 1;

            struct ComUninit(bool);
            impl Drop for ComUninit {
                fn drop(&mut self) {
                    if self.0 {
                        unsafe { CoUninitialize() };
                    }
                }
            }
            let _com_guard = ComUninit(did_init);

            let mut dlg: *mut c_void = null_mut();
            let hr_cls = CoCreateInstance(
                &CLSID_FILE_OPEN_DIALOG,
                null_mut(),
                CLSCTX_INPROC_SERVER,
                &IID_IFILE_OPEN_DIALOG,
                &mut dlg,
            );
            if hr_cls < 0 || dlg.is_null() {
                return Err(format!("CoCreateInstance failed: 0x{:08X}", hr_cls as u32));
            }

            let vtbl = (*(dlg as *const ComVtblObj)).vtbl;

            // GetOptions (slot 10) & SetOptions (slot 9)
            let get_opts: unsafe extern "system" fn(*mut c_void, *mut u32) -> i32 =
                std::mem::transmute(*vtbl.add(10));
            let set_opts: unsafe extern "system" fn(*mut c_void, u32) -> i32 =
                std::mem::transmute(*vtbl.add(9));
            let mut opts: u32 = 0;
            let _ = get_opts(dlg, &mut opts);
            let _ = set_opts(dlg, opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);

            // SetTitle (slot 17)
            let title_w = to_wide_z("저장할 폴더 고르기 — Recap Studio");
            let set_title: unsafe extern "system" fn(*mut c_void, *const u16) -> i32 =
                std::mem::transmute(*vtbl.add(17));
            let _ = set_title(dlg, title_w.as_ptr());

            // 초기 경로가 실제 존재하는 폴더이면 SetFolder (slot 12)
            if let Some(dir) = initial_dir.map(|s| s.trim()).filter(|s| !s.is_empty() && Path::new(s).is_dir()) {
                let dir_w = to_wide_z(dir);
                let mut psi: *mut c_void = null_mut();
                if SHCreateItemFromParsingName(dir_w.as_ptr(), null_mut(), &IID_ISHELL_ITEM, &mut psi) >= 0
                    && !psi.is_null()
                {
                    let set_folder: unsafe extern "system" fn(*mut c_void, *mut c_void) -> i32 =
                        std::mem::transmute(*vtbl.add(12));
                    let _ = set_folder(dlg, psi);
                    release_com(psi);
                }
            }

            // 300ms 후 포그라운드 점검 워치독 스레드: 뒤에 가려졌으면 AttachThreadInput + SetForegroundWindow/TopMost 강제
            let done_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
            let done_clone = done_flag.clone();
            let watchdog = thread::spawn(move || {
                thread::sleep(Duration::from_millis(300));
                if done_clone.load(Ordering::SeqCst) {
                    return;
                }
                let dlg_hwnd = find_own_dialog_hwnd();
                if dlg_hwnd != 0 {
                    ACTIVE_DIALOG_HWND.store(dlg_hwnd, Ordering::SeqCst);
                    force_foreground_hwnd(dlg_hwnd);
                } else if owner_hwnd != 0 {
                    force_foreground_hwnd(owner_hwnd);
                }
            });

            // Show (slot 3, IModalWindow::Show)
            let show_fn: unsafe extern "system" fn(*mut c_void, isize) -> i32 =
                std::mem::transmute(*vtbl.add(3));
            let hr_show = show_fn(dlg, owner_hwnd);

            done_flag.store(true, Ordering::SeqCst);
            let _ = watchdog.join();

            if hr_show == HRESULT_ERROR_CANCELLED {
                release_com(dlg);
                return Ok(None);
            }
            if hr_show < 0 {
                release_com(dlg);
                return Err(format!("IFileOpenDialog::Show failed: 0x{:08X}", hr_show as u32));
            }

            // GetResult (slot 20)
            let get_res: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> i32 =
                std::mem::transmute(*vtbl.add(20));
            let mut item: *mut c_void = null_mut();
            let hr_res = get_res(dlg, &mut item);
            if hr_res < 0 || item.is_null() {
                release_com(dlg);
                return Ok(None);
            }

            // IShellItem::GetDisplayName (slot 5)
            let item_vtbl = (*(item as *const ComVtblObj)).vtbl;
            let get_name: unsafe extern "system" fn(*mut c_void, u32, *mut *mut u16) -> i32 =
                std::mem::transmute(*item_vtbl.add(5));
            let mut path_ptr: *mut u16 = null_mut();
            let hr_name = get_name(item, SIGDN_FILESYSPATH, &mut path_ptr);
            let picked = if hr_name >= 0 && !path_ptr.is_null() {
                let s = read_pwstr_z(path_ptr);
                CoTaskMemFree(path_ptr as *mut c_void);
                if s.trim().is_empty() { None } else { Some(s) }
            } else {
                None
            };

            release_com(item);
            release_com(dlg);
            Ok(picked)
        }
    }

    // 2차 예비 경로: IFileOpenDialog 실패 시에만 TopMost 숨긴 소유자 폼으로 FolderBrowserDialog 호출
    fn pick_folder_powershell_fallback(initial_dir: Option<&str>) -> Value {
        let ps_script = concat!(
            "Add-Type -AssemblyName System.Windows.Forms; ",
            "$d = New-Object System.Windows.Forms.FolderBrowserDialog; ",
            "$d.Description = 'Select output folder for Recap Studio videos'; ",
            "$d.ShowNewFolderButton = $true; ",
            "if ($env:RECAP_INIT_DIR_B64) { try { ",
            "$init = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:RECAP_INIT_DIR_B64)); ",
            "if (Test-Path -LiteralPath $init) { $d.SelectedPath = $init } ",
            "} catch {} }; ",
            "$f = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen' }; ",
            "$f.Show(); $f.Activate(); ",
            "$r = $d.ShowDialog($f); ",
            "$f.Dispose(); ",
            "if ($r -eq [System.Windows.Forms.DialogResult]::OK) { ",
            "[Console]::Out.Write([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($d.SelectedPath))) ",
            "}"
        );
        let mut cmd = Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-STA", "-Command", ps_script]);
        if let Some(dir) = initial_dir
            .map(|s| s.trim())
            .filter(|s| !s.is_empty() && !crate::server::is_corrupted_path(s))
        {
            cmd.env("RECAP_INIT_DIR_B64", BASE64_STD.encode(dir.as_bytes()));
        } else {
            cmd.env_remove("RECAP_INIT_DIR_B64");
        }
        cmd.creation_flags(CREATE_NO_WINDOW);
        if let Ok(out) = cmd.output() {
            if let Some(selected) = crate::server::decode_base64_utf8_path(&out.stdout) {
                return json!({ "ok": true, "path": selected });
            }
            return json!({ "ok": false, "cancelled": true });
        }
        json!({ "ok": false, "cancelled": true })
    }

    pub(super) fn pick_folder_windows(initial_dir: Option<&str>) -> Value {
        let owner_hwnd = find_recap_studio_owner_hwnd();
        if owner_hwnd != 0 {
            ACTIVE_DIALOG_HWND.store(owner_hwnd, Ordering::SeqCst);
        }
        match pick_folder_com(initial_dir, owner_hwnd) {
            Ok(Some(selected)) => json!({ "ok": true, "path": selected }),
            Ok(None) => json!({ "ok": false, "cancelled": true }),
            Err(_) => pick_folder_powershell_fallback(initial_dir),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_capture_mode_and_duplicate_dialog_guard() {
        // 1) RECAP_HELP_CAPTURE=1 일 때 데모 경로 즉시 반환
        std::env::set_var("RECAP_HELP_CAPTURE", "1");
        let v = pick_output_folder(Some("/tmp"));
        assert_eq!(v["ok"].as_bool(), Some(true));
        assert_eq!(v["path"].as_str(), Some("C:\\RecapDemo\\out"));
        std::env::remove_var("RECAP_HELP_CAPTURE");

        // 2) ACTIVE_DIALOG_OPEN=true 상태일 때 중복 클릭 차단
        assert!(!is_dialog_open_for_test());
        ACTIVE_DIALOG_OPEN.store(true, Ordering::SeqCst);
        let dup = pick_output_folder(None);
        assert_eq!(dup["ok"].as_bool(), Some(false));
        assert_eq!(dup["busy"].as_bool(), Some(true));
        ACTIVE_DIALOG_OPEN.store(false, Ordering::SeqCst);
    }
}
