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

mod agents;
mod archive;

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

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum AgentKind {
    Agy,
    Claude,
    Codex,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionState {
    cwd: Option<String>,
    foreground_process: Option<String>,
    agent: Option<AgentKind>,
    agent_cpu_ns: Option<u64>,
}

#[cfg(target_os = "macos")]
mod process_info {
    use std::collections::{HashSet, VecDeque};
    use std::ffi::{c_int, c_uint, c_void};
    use std::path::Path;
    use std::sync::OnceLock;

    const PROC_PIDTASKINFO: c_int = 4;
    const PROC_PIDVNODEPATHINFO: c_int = 9;
    const MAXPATHLEN: usize = 1024;
    const PROC_PIDPATHINFO_MAXSIZE: usize = 4 * MAXPATHLEN;
    const CTL_KERN: c_int = 1;
    const KERN_PROCARGS2: c_int = 49;

    #[repr(C)]
    struct MachTimebaseInfo {
        numer: u32,
        denom: u32,
    }

    #[repr(C)]
    struct ProcTaskInfo {
        pti_virtual_size: u64,
        pti_resident_size: u64,
        pti_total_user: u64,
        pti_total_system: u64,
        pti_threads_user: u64,
        pti_threads_system: u64,
        pti_policy: i32,
        pti_faults: i32,
        pti_pageins: i32,
        pti_cow_faults: i32,
        pti_messages_sent: i32,
        pti_messages_received: i32,
        pti_syscalls_mach: i32,
        pti_syscalls_unix: i32,
        pti_csw: i32,
        pti_threadnum: i32,
        pti_numrunning: i32,
        pti_priority: i32,
    }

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
        fn proc_listchildpids(ppid: c_int, buffer: *mut c_void, buffersize: c_int) -> c_int;
        fn sysctl(
            name: *mut c_int,
            namelen: c_uint,
            oldp: *mut c_void,
            oldlenp: *mut usize,
            newp: *mut c_void,
            newlen: usize,
        ) -> c_int;
        fn mach_timebase_info(info: *mut MachTimebaseInfo) -> c_int;
    }

    fn timebase() -> (u64, u64) {
        static TIMEBASE: OnceLock<(u64, u64)> = OnceLock::new();
        *TIMEBASE.get_or_init(|| {
            let mut info = MachTimebaseInfo { numer: 1, denom: 1 };
            let rc = unsafe { mach_timebase_info(&mut info) };
            if rc == 0 && info.denom > 0 {
                (u64::from(info.numer), u64::from(info.denom))
            } else {
                (1, 1)
            }
        })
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

    pub fn process_path(pid: i32) -> Option<String> {
        if pid <= 0 {
            return None;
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
            cstr_from_buf(&path_buf)
        } else {
            None
        }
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
        if let Some(full_path) = process_path(pid) {
            if let Some(name) = Path::new(&full_path)
                .file_name()
                .and_then(|n| n.to_str())
                .filter(|n| !n.is_empty())
            {
                return Some(name.to_string());
            }
        }
        None
    }

    pub fn process_args(pid: i32) -> Vec<String> {
        if pid <= 0 {
            return Vec::new();
        }
        let mut mib = [CTL_KERN, KERN_PROCARGS2, pid];
        let mut buf = vec![0u8; 8192];
        let mut size = buf.len();
        let rc = unsafe {
            sysctl(
                mib.as_mut_ptr(),
                mib.len() as c_uint,
                buf.as_mut_ptr() as *mut c_void,
                &mut size,
                std::ptr::null_mut(),
                0,
            )
        };
        if rc != 0 || size < 4 {
            return Vec::new();
        }
        let data = &buf[..size.min(buf.len())];
        let argc = i32::from_ne_bytes([data[0], data[1], data[2], data[3]]);
        if argc <= 0 {
            return Vec::new();
        }
        let mut pos = 4usize;
        // Skip exec_path\0
        while pos < data.len() && data[pos] != 0 {
            pos += 1;
        }
        // Skip padding NULs between exec_path and argv[0]
        while pos < data.len() && data[pos] == 0 {
            pos += 1;
        }
        let max_args = (argc as usize).min(10);
        let mut args = Vec::with_capacity(max_args);
        while args.len() < max_args && pos < data.len() {
            let start = pos;
            while pos < data.len() && data[pos] != 0 {
                pos += 1;
            }
            if pos > start {
                args.push(String::from_utf8_lossy(&data[start..pos]).into_owned());
            } else {
                args.push(String::new());
            }
            if pos < data.len() {
                pos += 1;
            }
        }
        args
    }

    pub fn child_pids(ppid: i32) -> Vec<i32> {
        if ppid <= 0 {
            return Vec::new();
        }
        let mut pids = [0i32; 64];
        let bytes = unsafe {
            proc_listchildpids(
                ppid,
                pids.as_mut_ptr() as *mut c_void,
                std::mem::size_of_val(&pids) as c_int,
            )
        };
        if bytes <= 0 {
            return Vec::new();
        }
        let count = (bytes as usize / std::mem::size_of::<i32>()).min(pids.len());
        pids[..count]
            .iter()
            .copied()
            .filter(|&pid| pid > 0 && pid != ppid)
            .collect()
    }

    pub fn descendant_pids(root_pid: i32, max_nodes: usize) -> Vec<i32> {
        if root_pid <= 0 {
            return Vec::new();
        }
        let mut visited = HashSet::new();
        let mut queue = VecDeque::new();
        let mut out = Vec::new();
        visited.insert(root_pid);
        queue.push_back((root_pid, 0usize));
        while let Some((pid, depth)) = queue.pop_front() {
            if depth >= 6 || out.len() >= max_nodes {
                break;
            }
            for child in child_pids(pid) {
                if visited.insert(child) {
                    out.push(child);
                    if out.len() >= max_nodes {
                        break;
                    }
                    queue.push_back((child, depth + 1));
                }
            }
        }
        out
    }

    pub fn process_cpu_ns(pid: i32) -> Option<u64> {
        if pid <= 0 {
            return None;
        }
        let mut info = std::mem::MaybeUninit::<ProcTaskInfo>::zeroed();
        let size = std::mem::size_of::<ProcTaskInfo>() as c_int;
        let written = unsafe {
            proc_pidinfo(
                pid,
                PROC_PIDTASKINFO,
                0,
                info.as_mut_ptr() as *mut c_void,
                size,
            )
        };
        if written <= 0 {
            return None;
        }
        let info = unsafe { info.assume_init() };
        let ticks = info.pti_total_user.saturating_add(info.pti_total_system);
        let (numer, denom) = timebase();
        let ns = (u128::from(ticks) * u128::from(numer)) / u128::from(denom);
        Some(ns.min(u128::from(u64::MAX)) as u64)
    }
}

#[cfg(target_os = "linux")]
mod process_info {
    use std::collections::{HashSet, VecDeque};

    pub fn process_cwd(pid: i32) -> Option<String> {
        if pid <= 0 {
            return None;
        }
        let path = std::fs::read_link(format!("/proc/{pid}/cwd")).ok()?;
        path.is_dir().then(|| path.to_string_lossy().into_owned())
    }

    pub fn process_path(pid: i32) -> Option<String> {
        if pid <= 0 {
            return None;
        }
        std::fs::read_link(format!("/proc/{pid}/exe"))
            .ok()
            .map(|p| p.to_string_lossy().into_owned())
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

    pub fn process_args(pid: i32) -> Vec<String> {
        if pid <= 0 {
            return Vec::new();
        }
        let Ok(bytes) = std::fs::read(format!("/proc/{pid}/cmdline")) else {
            return Vec::new();
        };
        bytes
            .split(|&b| b == 0)
            .filter(|part| !part.is_empty())
            .take(10)
            .map(|part| String::from_utf8_lossy(part).into_owned())
            .collect()
    }

    pub fn child_pids(ppid: i32) -> Vec<i32> {
        if ppid <= 0 {
            return Vec::new();
        }
        let Ok(text) = std::fs::read_to_string(format!("/proc/{ppid}/task/{ppid}/children")) else {
            return Vec::new();
        };
        text.split_whitespace()
            .filter_map(|part| part.parse::<i32>().ok())
            .filter(|&pid| pid > 0 && pid != ppid)
            .collect()
    }

    pub fn descendant_pids(root_pid: i32, max_nodes: usize) -> Vec<i32> {
        if root_pid <= 0 {
            return Vec::new();
        }
        let mut visited = HashSet::new();
        let mut queue = VecDeque::new();
        let mut out = Vec::new();
        visited.insert(root_pid);
        queue.push_back((root_pid, 0usize));
        while let Some((pid, depth)) = queue.pop_front() {
            if depth >= 6 || out.len() >= max_nodes {
                break;
            }
            for child in child_pids(pid) {
                if visited.insert(child) {
                    out.push(child);
                    if out.len() >= max_nodes {
                        break;
                    }
                    queue.push_back((child, depth + 1));
                }
            }
        }
        out
    }

    pub fn process_cpu_ns(_pid: i32) -> Option<u64> {
        None
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
mod process_info {
    pub fn process_cwd(_pid: i32) -> Option<String> {
        None
    }

    pub fn process_path(_pid: i32) -> Option<String> {
        None
    }

    pub fn process_name(_pid: i32) -> Option<String> {
        None
    }

    pub fn process_args(_pid: i32) -> Vec<String> {
        Vec::new()
    }

    pub fn descendant_pids(_root_pid: i32, _max_nodes: usize) -> Vec<i32> {
        Vec::new()
    }

    pub fn process_cpu_ns(_pid: i32) -> Option<u64> {
        None
    }
}

fn token_basename(raw: &str) -> String {
    let trimmed = raw.trim().trim_start_matches('-');
    let base = trimmed.rsplit(['/', '\\']).next().unwrap_or(trimmed);
    base.to_ascii_lowercase()
}

fn match_agent_basename(base: &str) -> Option<AgentKind> {
    match base {
        "agy" | "agy-cli" | "gemini" | "gemini-cli" | "gemini.js" | "gemini.mjs" | "gemini.cjs" => {
            Some(AgentKind::Agy)
        }
        "claude" | "claude-code" | "claude.js" | "claude.mjs" | "claude.cjs" => {
            Some(AgentKind::Claude)
        }
        "codex" | "codex-cli" | "codex.js" | "codex.mjs" | "codex.cjs" => Some(AgentKind::Codex),
        _ => {
            if base.starts_with("agy-") || base.starts_with("gemini-cli-") {
                Some(AgentKind::Agy)
            } else if base.starts_with("claude-code-") || base.starts_with("claude-darwin-") {
                Some(AgentKind::Claude)
            } else if base.starts_with("codex-aarch64-")
                || base.starts_with("codex-x86_64-")
                || base.starts_with("codex-darwin-")
                || base.starts_with("codex-linux-")
                || base.starts_with("codex-cli-")
            {
                Some(AgentKind::Codex)
            } else {
                None
            }
        }
    }
}

fn match_agent_path(path: &str) -> Option<AgentKind> {
    let lower = path.to_ascii_lowercase();
    if lower.contains("/@google/gemini-cli")
        || lower.contains("/gemini-cli/")
        || lower.contains("/antigravity-cli/")
        || lower.contains("/.local/bin/agy")
    {
        return Some(AgentKind::Agy);
    }
    if lower.contains("/@anthropic-ai/claude-code")
        || lower.contains("/claude-code/")
        || lower.contains("/.local/share/claude/versions/")
        || lower.contains("/.claude/local/")
    {
        return Some(AgentKind::Claude);
    }
    if lower.contains("/@openai/codex") || lower.contains("/codex-cli/") {
        return Some(AgentKind::Codex);
    }
    None
}

fn is_script_runtime(base: &str) -> bool {
    matches!(
        base,
        "node"
            | "nodejs"
            | "bun"
            | "deno"
            | "npx"
            | "pnpx"
            | "bunx"
            | "npm"
            | "pnpm"
            | "yarn"
            | "tsx"
            | "ts-node"
            | "python"
            | "python3"
            | "uv"
            | "uvx"
            | "env"
            | "sh"
            | "bash"
            | "zsh"
    )
}

fn classify_agent_process(
    proc_name: Option<&str>,
    exec_path: Option<&str>,
    argv: &[String],
) -> Option<AgentKind> {
    if let Some(name) = proc_name {
        if let Some(agent) = match_agent_basename(&token_basename(name)) {
            return Some(agent);
        }
    }
    if let Some(path) = exec_path {
        if let Some(agent) =
            match_agent_basename(&token_basename(path)).or_else(|| match_agent_path(path))
        {
            return Some(agent);
        }
    }
    if let Some(arg0) = argv.first() {
        let base0 = token_basename(arg0);
        if let Some(agent) = match_agent_basename(&base0).or_else(|| match_agent_path(arg0)) {
            return Some(agent);
        }
    }

    let runtime_base = argv
        .first()
        .map(|arg| token_basename(arg))
        .or_else(|| exec_path.map(token_basename))
        .or_else(|| proc_name.map(token_basename));
    let Some(runtime_base) = runtime_base.filter(|base| is_script_runtime(base)) else {
        return None;
    };

    let is_shell = matches!(runtime_base.as_str(), "sh" | "bash" | "zsh");
    let mut skip_next = false;
    for arg in argv.iter().skip(1) {
        if skip_next {
            skip_next = false;
            continue;
        }
        if arg.is_empty() {
            continue;
        }
        if is_shell && (arg == "-c" || arg == "-lc" || arg == "-cl") {
            // Do not classify arbitrary shell `-c "..."` strings as an agent;
            // if the command actually spawns an agent, it appears as its own process.
            return None;
        }
        if arg == "--" {
            continue;
        }
        if arg.starts_with('-') {
            if matches!(
                arg.as_str(),
                "-e" | "--eval"
                    | "-p"
                    | "--print"
                    | "-r"
                    | "--require"
                    | "--import"
                    | "--loader"
                    | "--package"
                    | "-C"
                    | "--prefix"
            ) {
                skip_next = true;
            }
            continue;
        }
        if runtime_base == "env" && arg.contains('=') {
            continue;
        }
        if matches!(runtime_base.as_str(), "npm" | "pnpm" | "yarn")
            && matches!(arg.as_str(), "exec" | "dlx" | "run")
        {
            continue;
        }
        // Strip optional `@version` suffix for package specifiers like `@openai/codex@latest` or `claude-code@1.0`.
        let cleaned = match arg.rfind('@') {
            Some(idx) if idx > 0 && !arg[idx + 1..].contains('/') => &arg[..idx],
            _ => arg.as_str(),
        };
        if let Some(agent) = match_agent_path(cleaned)
            .or_else(|| match_agent_basename(&token_basename(cleaned)))
            .or_else(|| match cleaned.to_ascii_lowercase().as_str() {
                "@google/gemini-cli" => Some(AgentKind::Agy),
                "@anthropic-ai/claude-code" => Some(AgentKind::Claude),
                "@openai/codex" => Some(AgentKind::Codex),
                _ => None,
            })
        {
            return Some(agent);
        }
        // If `env` is invoking another runtime (e.g. `env node .../gemini.js`), keep scanning.
        if runtime_base == "env" && is_script_runtime(&token_basename(cleaned)) {
            continue;
        }
        // Only inspect the executed script/package target, never ordinary data arguments.
        break;
    }
    None
}

fn detect_session_agent(
    shell_pid: Option<i32>,
    fg_pid: Option<i32>,
) -> (Option<AgentKind>, Option<u64>) {
    let mut candidates = Vec::new();
    if let Some(spid) = shell_pid {
        candidates.extend(process_info::descendant_pids(spid, 64));
    }
    if let Some(fpid) = fg_pid {
        if shell_pid != Some(fpid) && !candidates.contains(&fpid) {
            candidates.push(fpid);
        }
    }
    for pid in candidates {
        let name = process_info::process_name(pid);
        let path = process_info::process_path(pid);
        let args = process_info::process_args(pid);
        if let Some(agent) = classify_agent_process(name.as_deref(), path.as_deref(), &args) {
            let mut total_cpu = process_info::process_cpu_ns(pid).unwrap_or(0);
            let mut has_cpu = process_info::process_cpu_ns(pid).is_some();
            for child in process_info::descendant_pids(pid, 32) {
                if let Some(child_cpu) = process_info::process_cpu_ns(child) {
                    total_cpu = total_cpu.saturating_add(child_cpu);
                    has_cpu = true;
                }
            }
            return (Some(agent), has_cpu.then_some(total_cpu));
        }
    }
    (None, None)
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
    let (agent, agent_cpu_ns) = detect_session_agent(shell_pid, fg_pid);
    SessionState {
        cwd,
        foreground_process,
        agent,
        agent_cpu_ns,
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
        .manage(archive::ArchiveLock::default())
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
            quit_app,
            archive::archive_list,
            archive::archive_put,
            archive::archive_transcript,
            archive::archive_remove,
            archive::archive_clear,
            agents::detect_agents,
            agents::agent_usage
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

    #[test]
    fn classifies_agent_processes_without_false_positives() {
        let s = |items: &[&str]| {
            items
                .iter()
                .map(|item| (*item).to_string())
                .collect::<Vec<_>>()
        };

        assert_eq!(
            classify_agent_process(Some("agy"), Some("/Users/u/.local/bin/agy"), &s(&["agy"])),
            Some(AgentKind::Agy)
        );
        assert_eq!(
            classify_agent_process(
                Some("node"),
                Some("/opt/homebrew/bin/node"),
                &s(&["node", "/opt/homebrew/bin/gemini"]),
            ),
            Some(AgentKind::Agy)
        );
        assert_eq!(
            classify_agent_process(
                Some("node"),
                Some("/usr/local/bin/node"),
                &s(&[
                    "node",
                    "/opt/homebrew/lib/node_modules/@google/gemini-cli/bundle/gemini.js"
                ]),
            ),
            Some(AgentKind::Agy)
        );
        assert_eq!(
            classify_agent_process(
                Some("2.1.50"),
                Some("/Users/u/.local/share/claude/versions/2.1.50"),
                &s(&["claude"]),
            ),
            Some(AgentKind::Claude)
        );
        assert_eq!(
            classify_agent_process(
                Some("node"),
                Some("/usr/local/bin/node"),
                &s(&[
                    "node",
                    "/Users/u/.nvm/lib/node_modules/@anthropic-ai/claude-code/cli.js"
                ]),
            ),
            Some(AgentKind::Claude)
        );
        assert_eq!(
            classify_agent_process(
                Some("codex-aarch64-apple-darwin"),
                Some("/opt/homebrew/lib/node_modules/@openai/codex/bin/codex-aarch64-apple-darwin"),
                &s(&["codex"]),
            ),
            Some(AgentKind::Codex)
        );
        assert_eq!(
            classify_agent_process(
                Some("npx"),
                Some("/opt/homebrew/bin/npx"),
                &s(&["npx", "-y", "@openai/codex@latest"]),
            ),
            Some(AgentKind::Codex)
        );

        // Negative cases: ordinary tools mentioning agent names as arguments must not match.
        assert_eq!(
            classify_agent_process(Some("vim"), Some("/usr/bin/vim"), &s(&["vim", "claude.md"])),
            None
        );
        assert_eq!(
            classify_agent_process(
                Some("git"),
                Some("/usr/bin/git"),
                &s(&["git", "commit", "-m", "add claude and codex"]),
            ),
            None
        );
        assert_eq!(
            classify_agent_process(
                Some("node"),
                Some("/opt/homebrew/bin/node"),
                &s(&["node", "server.js", "--gemini"]),
            ),
            None
        );
        assert_eq!(
            classify_agent_process(
                Some("bash"),
                Some("/bin/bash"),
                &s(&["bash", "-c", "echo codex"]),
            ),
            None
        );
        assert_eq!(
            classify_agent_process(Some("zsh"), Some("/bin/zsh"), &s(&["-zsh"])),
            None
        );
    }

    #[test]
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    fn detects_agent_process_in_real_pty_subtree() {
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

        let dir = std::env::temp_dir().join(format!("atelier-agent-test-{}", info.id));
        std::fs::create_dir_all(&dir).unwrap();
        // Build a real executable named `claude` so it is detected by its process name,
        // independent of how the host's `/bin/sh` re-execs shebang scripts or exposes argv.
        // (Copies of signed system binaries such as `sleep` are killed on macOS.) `cc` is
        // always present where Rust links on macOS and Linux.
        let agent = dir.join("claude");
        let source = dir.join("agent.c");
        std::fs::write(
            &source,
            "#include <unistd.h>\nint main(void) { sleep(10); return 0; }\n",
        )
        .unwrap();
        let status = std::process::Command::new("cc")
            .arg(&source)
            .arg("-o")
            .arg(&agent)
            .status()
            .expect("run cc");
        assert!(status.success(), "cc failed to build the test agent");

        {
            let mut map = sessions.0.lock().unwrap();
            let session = map.get_mut(&info.id).unwrap();
            let cmd = format!(
                "printf 'ATELIER_AGENT_%s\\n' UP; '{}' 10\n",
                agent.to_string_lossy()
            );
            session.writer.write_all(cmd.as_bytes()).unwrap();
            session.writer.flush().unwrap();
        }

        let mut output = String::new();
        let deadline = std::time::Instant::now() + Duration::from_secs(15);
        while std::time::Instant::now() < deadline {
            if let Ok(TerminalEvent::Output(bytes)) = rx.recv_timeout(Duration::from_millis(200)) {
                output.push_str(&String::from_utf8_lossy(&bytes));
                if output.contains("ATELIER_AGENT_UP") {
                    break;
                }
            }
        }
        assert!(
            output.contains("ATELIER_AGENT_UP"),
            "Test agent script did not start: {output}"
        );

        let mut matched = false;
        let mut last_state = None;
        for _ in 0..25 {
            let state = query_session_state(&sessions, info.id).unwrap();
            let agent_ok = state.agent == Some(AgentKind::Claude);
            #[cfg(target_os = "macos")]
            let cpu_ok = state.agent_cpu_ns.is_some();
            #[cfg(not(target_os = "macos"))]
            let cpu_ok = true;
            last_state = Some(state);
            if agent_ok && cpu_ok {
                matched = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }

        sessions.0.lock().unwrap().remove(&info.id);
        let _ = std::fs::remove_dir_all(&dir);
        assert!(
            matched,
            "Expected detected Claude agent with CPU metrics, got {last_state:?}"
        );
    }
}
