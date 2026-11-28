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
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    sessions_guard.insert(
        id,
        Session {
            master: pair.master,
            writer,
            killer: child.clone_killer(),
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
fn close_session(sessions: State<'_, Sessions>, id: u64) -> Result<(), String> {
    sessions.0.lock().map_err(|e| e.to_string())?.remove(&id);
    Ok(())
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
            close_session
        ])
        .build(tauri::generate_context!())
        .expect("Could not start Atelier")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Ok(mut map) = app.state::<Sessions>().0.lock() {
                    map.clear();
                }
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
}
