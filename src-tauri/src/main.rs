#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tauri::{ipc::Channel, Manager, State};

#[derive(Clone, Serialize)]
#[serde(tag = "type", content = "data", rename_all = "camelCase")]
enum TerminalEvent {
    Output(Vec<u8>),
    Exit(Option<u32>),
    Error(String),
}

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    pid: Option<u32>,
}

impl Drop for Session {
    fn drop(&mut self) {
        // Closing a pane or the app must not leave its shell running.
        let _ = self.killer.kill();
    }
}

#[derive(Clone, Default)]
struct Sessions(Arc<Mutex<HashMap<u64, Session>>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionInfo {
    id: u64,
    shell: String,
    cwd: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionState {
    cwd: Option<String>,
    foreground_process: Option<String>,
}

#[cfg(target_os = "macos")]
mod process_info {
    use std::ffi::{c_int, c_void};
    use std::path::Path;

    const PROC_PIDVNODEPATHINFO: c_int = 9;
    const MAXPATHLEN: usize = 1024;
    const PROC_PIDPATHINFO_MAXSIZE: usize = 4 * MAXPATHLEN;

    #[repr(C)]
    struct VinfoStat {
        vst_dev: u32,
        vst_mode: u16,
        vst_nlink: u16,
        vst_ino: u64,
        vst_uid: u32,
        vst_gid: u32,
        vst_atime: i64,
        vst_atimensec: i64,
        vst_mtime: i64,
        vst_mtimensec: i64,
        vst_ctime: i64,
        vst_ctimensec: i64,
        vst_birthtime: i64,
        vst_birthtimensec: i64,
        vst_size: i64,
        vst_blocks: i64,
        vst_blksize: i32,
        vst_flags: u32,
        vst_gen: u32,
        vst_rdev: u32,
        vst_qspare: [i64; 2],
    }

    #[repr(C)]
    struct VnodeInfo {
        vi_stat: VinfoStat,
        vi_type: i32,
        vi_pad: i32,
        vi_fsid: [i32; 2],
    }

    #[repr(C)]
    struct VnodeInfoPath {
        vip_vi: VnodeInfo,
        vip_path: [u8; MAXPATHLEN],
    }

    #[repr(C)]
    struct ProcVnodePathInfo {
        pvi_cdir: VnodeInfoPath,
        pvi_rdir: VnodeInfoPath,
    }

    extern "C" {
        fn proc_pidinfo(
            pid: c_int,
            flavor: c_int,
            arg: u64,
            buffer: *mut c_void,
            buffersize: c_int,
        ) -> c_int;
        fn proc_name(pid: c_int, buffer: *mut c_void, buffersize: u32) -> c_int;
        fn proc_pidpath(pid: c_int, buffer: *mut c_void, buffersize: u32) -> c_int;
    }

    fn cstr_from_buf(buf: &[u8]) -> Option<String> {
        let len = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
        if len == 0 {
            return None;
        }
        let text = String::from_utf8_lossy(&buf[..len]).trim().to_string();
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }

    pub fn process_cwd(pid: i32) -> Option<String> {
        if pid <= 0 {
            return None;
        }
        let mut info = std::mem::MaybeUninit::<ProcVnodePathInfo>::zeroed();
        let size = std::mem::size_of::<ProcVnodePathInfo>() as c_int;
        let written = unsafe {
            proc_pidinfo(
                pid,
                PROC_PIDVNODEPATHINFO,
                0,
                info.as_mut_ptr() as *mut c_void,
                size,
            )
        };
        if written <= 0 {
            return None;
        }
        let info = unsafe { info.assume_init() };
        let path = cstr_from_buf(&info.pvi_cdir.vip_path)?;
        Path::new(&path).is_dir().then_some(path)
    }

    pub fn process_name(pid: i32) -> Option<String> {
        if pid <= 0 {
            return None;
        }
        let mut name_buf = [0u8; 256];
        let name_len = unsafe {
            proc_name(
                pid,
                name_buf.as_mut_ptr() as *mut c_void,
                name_buf.len() as u32,
            )
        };
        if name_len > 0 {
            if let Some(name) = cstr_from_buf(&name_buf) {
                return Some(name);
            }
        }
        let mut path_buf = [0u8; PROC_PIDPATHINFO_MAXSIZE];
        let path_len = unsafe {
            proc_pidpath(
                pid,
                path_buf.as_mut_ptr() as *mut c_void,
                path_buf.len() as u32,
            )
        };
        if path_len > 0 {
            if let Some(full_path) = cstr_from_buf(&path_buf) {
                if let Some(name) = Path::new(&full_path)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .filter(|n| !n.is_empty())
                {
                    return Some(name.to_string());
                }
            }
        }
        None
    }
}

#[cfg(target_os = "linux")]
mod process_info {
    pub fn process_cwd(pid: i32) -> Option<String> {
        if pid <= 0 {
            return None;
        }
        let path = std::fs::read_link(format!("/proc/{pid}/cwd")).ok()?;
        path.is_dir().then(|| path.to_string_lossy().into_owned())
    }

    pub fn process_name(pid: i32) -> Option<String> {
        if pid <= 0 {
            return None;
        }
        let name = std::fs::read_to_string(format!("/proc/{pid}/comm")).ok()?;
        let trimmed = name.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
mod process_info {
    pub fn process_cwd(_pid: i32) -> Option<String> {
        None
    }

    pub fn process_name(_pid: i32) -> Option<String> {
        None
    }
}

fn inspect_session_state(session: &Session) -> SessionState {
    let fg_pid = session.master.process_group_leader().filter(|&p| p > 0);
    let shell_pid = session
        .pid
        .and_then(|p| i32::try_from(p).ok())
        .filter(|&p| p > 0);
    let cwd = fg_pid
        .and_then(process_info::process_cwd)
        .or_else(|| shell_pid.and_then(process_info::process_cwd));
    let foreground_process = fg_pid
        .filter(|&fg| shell_pid != Some(fg))
        .and_then(process_info::process_name);
    SessionState {
        cwd,
        foreground_process,
    }
}

fn query_session_state(sessions: &Sessions, id: u64) -> Result<SessionState, String> {
    let map = sessions.0.lock().map_err(|e| e.to_string())?;
    let session = map.get(&id).ok_or("Session has ended.")?;
    Ok(inspect_session_state(session))
}

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

fn size(rows: u16, cols: u16) -> Result<PtySize, String> {
    if rows == 0 || cols == 0 || rows > 1000 || cols > 1000 {
        return Err("Terminal dimensions must be between 1 and 1000.".into());
    }
    Ok(PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    })
}

fn start_session(
    sessions: Sessions,
    rows: u16,
    cols: u16,
    cwd: Option<String>,
    on_event: impl Fn(TerminalEvent) -> bool + Send + 'static,
) -> Result<SessionInfo, String> {
    let pair = native_pty_system()
        .openpty(size(rows, cols)?)
        .map_err(|e| e.to_string())?;
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());
    let cwd = cwd.filter(|s| !s.trim().is_empty()).unwrap_or(home);
    let cwd = if cwd == "~" {
        std::env::var("HOME").unwrap_or_else(|_| "/".into())
    } else if let Some(path) = cwd.strip_prefix("~/") {
        format!(
            "{}/{path}",
            std::env::var("HOME").unwrap_or_else(|_| "/".into())
        )
    } else {
        cwd
    };
    if !std::path::Path::new(&cwd).is_dir() {
        return Err(format!("Folder does not exist: {cwd}"));
    }
    let mut command = CommandBuilder::new(&shell);
    command.arg("-l");
    command.cwd(&cwd);
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env("TERM_PROGRAM", "Atelier");
    command.env("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"));
    // Acquire handles before spawning so setup failures cannot orphan a child.
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let mut sessions_guard = sessions.0.lock().map_err(|e| e.to_string())?;
    let mut child = pair
        .slave
        .spawn_command(command)
        .map_err(|e| e.to_string())?;
    drop(pair.slave);
    let pid = child.process_id();
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    sessions_guard.insert(
        id,
        Session {
            master: pair.master,
            writer,
            killer: child.clone_killer(),
            pid,
        },
    );
    drop(sessions_guard);
    std::thread::spawn(move || {
        let mut buffer = [0u8; 16384];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(count) => {
                    // Send bytes intact: a UTF-8 character can cross read boundaries.
                    if !on_event(TerminalEvent::Output(buffer[..count].to_vec())) {
                        let _ = child.kill();
                        break;
                    }
                }
                Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                // Unix PTYs may report EIO when their slave closes.
                Err(error) if error.raw_os_error() == Some(5) => break,
                Err(error) => {
                    on_event(TerminalEvent::Error(error.to_string()));
                    let _ = child.kill();
                    break;
                }
            }
        }
        let status = child.wait().ok().map(|status| status.exit_code());
        if let Ok(mut map) = sessions.0.lock() {
            // The child has already been reaped; avoid signalling a reused PID.
            if let Some(mut session) = map.remove(&id) {
                session.killer = Box::new(FinishedChild);
            }
        }
        on_event(TerminalEvent::Exit(status));
    });
    Ok(SessionInfo { id, shell, cwd })
}

// A reaped child no longer needs termination when its session is dropped.
#[derive(Debug)]
struct FinishedChild;
impl ChildKiller for FinishedChild {
    fn kill(&mut self) -> std::io::Result<()> {
        Ok(())
    }
    fn clone_killer(&self) -> Box<dyn ChildKiller + Send + Sync> {
        Box::new(FinishedChild)
    }
}

#[tauri::command]
fn create_session(
    sessions: State<'_, Sessions>,
    rows: u16,
    cols: u16,
    cwd: Option<String>,
    on_event: Channel<TerminalEvent>,
) -> Result<SessionInfo, String> {
    start_session(sessions.inner().clone(), rows, cols, cwd, move |event| {
        on_event.send(event).is_ok()
    })
}

#[tauri::command]
fn write_session(sessions: State<'_, Sessions>, id: u64, data: String) -> Result<(), String> {
    if data.len() > 65536 {
        return Err("Input chunk is too large.".into());
    }
    let mut map = sessions.0.lock().map_err(|e| e.to_string())?;
    let session = map.get_mut(&id).ok_or("Session has ended.")?;
    session
        .writer
        .write_all(data.as_bytes())
        .map_err(|e| e.to_string())?;
    session.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
fn resize_session(
    sessions: State<'_, Sessions>,
    id: u64,
    rows: u16,
    cols: u16,
) -> Result<(), String> {
    let dimensions = size(rows, cols)?;
    let map = sessions.0.lock().map_err(|e| e.to_string())?;
    map.get(&id)
        .ok_or("Session has ended.")?
        .master
        .resize(dimensions)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_session_state(sessions: State<'_, Sessions>, id: u64) -> Result<SessionState, String> {
    query_session_state(sessions.inner(), id)
}

fn clear_sessions(sessions: &Sessions) {
    if let Ok(mut map) = sessions.0.lock() {
        map.clear();
    }
}

#[tauri::command]
fn close_session(sessions: State<'_, Sessions>, id: u64) -> Result<(), String> {
    sessions.0.lock().map_err(|e| e.to_string())?.remove(&id);
    Ok(())
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle, sessions: State<'_, Sessions>) {
    clear_sessions(sessions.inner());
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .manage(Sessions::default())
        .menu(|app| {
            use tauri::menu::{Menu, PredefinedMenuItem, Submenu};
            // Keep native clipboard support, but leave Cmd+W to pane handling.
            Menu::with_items(
                app,
                &[
                    &Submenu::with_items(
                        app,
                        "Atelier",
                        true,
                        &[
                            &PredefinedMenuItem::about(app, None, None)?,
                            &PredefinedMenuItem::separator(app)?,
                            &PredefinedMenuItem::hide(app, None)?,
                            &PredefinedMenuItem::quit(app, None)?,
                        ],
                    )?,
                    &Submenu::with_items(
                        app,
                        "Edit",
                        true,
                        &[
                            &PredefinedMenuItem::copy(app, None)?,
                            &PredefinedMenuItem::paste(app, None)?,
                            &PredefinedMenuItem::select_all(app, None)?,
                        ],
                    )?,
                    &Submenu::with_items(
                        app,
                        "Window",
                        true,
                        &[
                            &PredefinedMenuItem::minimize(app, None)?,
                            &PredefinedMenuItem::fullscreen(app, None)?,
                        ],
                    )?,
                ],
            )
        })
        .invoke_handler(tauri::generate_handler![
            create_session,
            write_session,
            resize_session,
            get_session_state,
            close_session,
            quit_app
        ])
        .build(tauri::generate_context!())
        .expect("Could not start Atelier")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                clear_sessions(app.state::<Sessions>().inner());
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::mpsc, time::Duration};

    #[test]
    fn validates_terminal_dimensions() {
        assert!(size(0, 80).is_err());
        assert!(size(24, 1001).is_err());
        assert_eq!(size(24, 80).unwrap().cols, 80);
    }

    #[test]
    fn real_shell_accepts_input_resizes_and_cleans_up() {
        let sessions = Sessions::default();
        let (tx, rx) = mpsc::channel();
        let info = start_session(
            sessions.clone(),
            24,
            80,
            Some("/private/tmp".into()),
            move |event| tx.send(event).is_ok(),
        )
        .unwrap();
        {
            let mut map = sessions.0.lock().unwrap();
            let session = map.get_mut(&info.id).unwrap();
            session.master.resize(size(32, 110).unwrap()).unwrap();
            session
                .writer
                .write_all(b"printf '\\145\\143\\150\\157-\\342\\234\\223\\n'; stty size; exit 7\n")
                .unwrap();
            session.writer.flush().unwrap();
        }
        let mut output = Vec::new();
        loop {
            match rx
                .recv_timeout(Duration::from_secs(20))
                .expect("Shell did not finish")
            {
                TerminalEvent::Output(bytes) => output.extend(bytes),
                TerminalEvent::Exit(code) => {
                    assert_eq!(code, Some(7));
                    break;
                }
                TerminalEvent::Error(error) => panic!("PTY failed: {error}"),
            }
        }
        let output = String::from_utf8_lossy(&output);
        assert!(output.contains("echo-✓"), "{output}");
        assert!(output.contains("32 110"), "{output}");
        assert!(sessions.0.lock().unwrap().is_empty());
    }

    #[test]
    fn rejects_missing_working_directory() {
        assert!(start_session(
            Sessions::default(),
            24,
            80,
            Some("/nonexistent-atelier-folder".into()),
            |_| true
        )
        .is_err());
    }

    #[test]
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    fn tracks_shell_cwd_and_foreground_process() {
        let sessions = Sessions::default();
        let (tx, rx) = mpsc::channel();
        let info = start_session(
            sessions.clone(),
            24,
            80,
            Some("/private/tmp".into()),
            move |event| tx.send(event).is_ok(),
        )
        .unwrap();
        let target_dir = std::env::temp_dir().join(format!("atelier-cwd-test-{}", info.id));
        std::fs::create_dir_all(&target_dir).unwrap();
        let canonical_target = std::fs::canonicalize(&target_dir)
            .unwrap()
            .to_string_lossy()
            .into_owned();
        {
            let mut map = sessions.0.lock().unwrap();
            let session = map.get_mut(&info.id).unwrap();
            let cmd = format!(
                "cd '{}'; printf 'ATELIER_DIR_READY\\n'; sleep 10\n",
                canonical_target
            );
            session.writer.write_all(cmd.as_bytes()).unwrap();
            session.writer.flush().unwrap();
        }

        let mut output = String::new();
        let deadline = std::time::Instant::now() + Duration::from_secs(15);
        while std::time::Instant::now() < deadline {
            if let Ok(TerminalEvent::Output(bytes)) = rx.recv_timeout(Duration::from_millis(200)) {
                output.push_str(&String::from_utf8_lossy(&bytes));
                if output.contains("ATELIER_DIR_READY") {
                    break;
                }
            }
        }
        assert!(
            output.contains("ATELIER_DIR_READY"),
            "Shell did not reach ready marker: {output}"
        );

        let mut matched = false;
        let mut last_state = None;
        for _ in 0..25 {
            let state = query_session_state(&sessions, info.id).unwrap();
            let cwd_ok = state.cwd.as_deref() == Some(canonical_target.as_str());
            let fg_ok = state.foreground_process.as_deref() == Some("sleep");
            last_state = Some(state);
            if cwd_ok && fg_ok {
                matched = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }

        sessions.0.lock().unwrap().remove(&info.id);
        let _ = std::fs::remove_dir_all(&target_dir);
        assert!(
            matched,
            "Expected cwd={canonical_target} and foreground_process=sleep, got {last_state:?}"
        );
    }

    #[test]
    fn clear_sessions_terminates_all_active_sessions() {
        let sessions = Sessions::default();
        let (tx1, rx1) = mpsc::channel();
        let (tx2, rx2) = mpsc::channel();
        let first = start_session(
            sessions.clone(),
            24,
            80,
            Some("/private/tmp".into()),
            move |event| tx1.send(event).is_ok(),
        )
        .unwrap();
        let second = start_session(
            sessions.clone(),
            24,
            80,
            Some("/private/tmp".into()),
            move |event| tx2.send(event).is_ok(),
        )
        .unwrap();
        assert_eq!(sessions.0.lock().unwrap().len(), 2);
        assert_ne!(first.id, second.id);

        clear_sessions(&sessions);
        assert!(sessions.0.lock().unwrap().is_empty());

        for rx in [rx1, rx2] {
            let deadline = std::time::Instant::now() + Duration::from_secs(10);
            let mut exited = false;
            while std::time::Instant::now() < deadline {
                if let Ok(TerminalEvent::Exit(_)) = rx.recv_timeout(Duration::from_millis(200)) {
                    exited = true;
                    break;
                }
            }
            assert!(exited, "Session did not exit after clear_sessions");
        }
    }
}
