// Persistent archive of closed terminals: metadata in index.json, scrollback snapshots in
// one file per entry. Stored only in the app data folder with owner-only permissions.
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{Manager, State};

pub const MAX_ENTRIES: usize = 500;
pub const MAX_TRANSCRIPT_BYTES: usize = 1_000_000;
const INDEX_FILE: &str = "index.json";

#[derive(Default)]
pub struct ArchiveLock(Mutex<()>);

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveMeta {
    pub id: String,
    pub tab_name: String,
    pub cwd: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub foreground_process: Option<String>,
    pub closed_at: u64,
    #[serde(default)]
    pub transcript_bytes: u64,
}

fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

fn clip(text: &str, max_chars: usize) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(max_chars)
        .collect()
}

fn sanitize(mut meta: ArchiveMeta) -> Result<ArchiveMeta, String> {
    if !valid_id(&meta.id) {
        return Err("Invalid archive id".into());
    }
    meta.tab_name = clip(&meta.tab_name, 80);
    if meta.tab_name.trim().is_empty() {
        meta.tab_name = "Terminal".into();
    }
    meta.cwd = clip(&meta.cwd, 4096);
    if meta.cwd.trim().is_empty() {
        meta.cwd = "~".into();
    }
    meta.agent = meta
        .agent
        .map(|value| clip(&value, 16))
        .filter(|v| !v.is_empty());
    meta.foreground_process = meta
        .foreground_process
        .map(|value| clip(&value, 256))
        .filter(|v| !v.is_empty());
    Ok(meta)
}

// Keep the newest output; cut at a line boundary so the snapshot starts cleanly.
fn trim_transcript(transcript: &str) -> &str {
    if transcript.len() <= MAX_TRANSCRIPT_BYTES {
        return transcript;
    }
    let mut start = transcript.len() - MAX_TRANSCRIPT_BYTES;
    while !transcript.is_char_boundary(start) {
        start += 1;
    }
    let tail = &transcript[start..];
    match tail.find('\n') {
        Some(newline) => &tail[newline + 1..],
        None => tail,
    }
}

fn write_private(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp).map_err(|e| e.to_string())?;
    file.write_all(bytes).map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn ensure_dir(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o700));
    }
    Ok(())
}

fn transcript_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.txt"))
}

pub fn read_index(dir: &Path) -> Vec<ArchiveMeta> {
    let Ok(raw) = fs::read_to_string(dir.join(INDEX_FILE)) else {
        return Vec::new();
    };
    let entries: Vec<ArchiveMeta> = serde_json::from_str(&raw).unwrap_or_default();
    entries
        .into_iter()
        .filter_map(|meta| sanitize(meta).ok())
        .take(MAX_ENTRIES)
        .collect()
}

fn write_index(dir: &Path, entries: &[ArchiveMeta]) -> Result<(), String> {
    ensure_dir(dir)?;
    let json = serde_json::to_vec(entries).map_err(|e| e.to_string())?;
    write_private(&dir.join(INDEX_FILE), &json)
}

pub fn put(dir: &Path, meta: ArchiveMeta, transcript: &str) -> Result<ArchiveMeta, String> {
    let mut meta = sanitize(meta)?;
    ensure_dir(dir)?;
    let transcript = trim_transcript(transcript);
    write_private(&transcript_path(dir, &meta.id), transcript.as_bytes())?;
    meta.transcript_bytes = transcript.len() as u64;
    let mut entries = read_index(dir);
    entries.retain(|item| item.id != meta.id);
    entries.insert(0, meta.clone());
    entries.sort_by(|a, b| b.closed_at.cmp(&a.closed_at));
    if entries.len() > MAX_ENTRIES {
        for old in entries.split_off(MAX_ENTRIES) {
            let _ = fs::remove_file(transcript_path(dir, &old.id));
        }
    }
    write_index(dir, &entries)?;
    Ok(meta)
}

pub fn transcript(dir: &Path, id: &str) -> Result<String, String> {
    if !valid_id(id) {
        return Err("Invalid archive id".into());
    }
    match fs::read(transcript_path(dir, id)) {
        Ok(bytes) => Ok(String::from_utf8_lossy(&bytes).into_owned()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(error) => Err(error.to_string()),
    }
}

pub fn remove(dir: &Path, id: &str) -> Result<(), String> {
    if !valid_id(id) {
        return Err("Invalid archive id".into());
    }
    let mut entries = read_index(dir);
    let before = entries.len();
    entries.retain(|item| item.id != id);
    if entries.len() != before {
        write_index(dir, &entries)?;
    }
    let _ = fs::remove_file(transcript_path(dir, id));
    Ok(())
}

pub fn clear(dir: &Path) -> Result<(), String> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in read_index(dir) {
        let _ = fs::remove_file(transcript_path(dir, &entry.id));
    }
    write_index(dir, &[])
}

fn archive_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("archive"))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn archive_list(
    app: tauri::AppHandle,
    lock: State<'_, ArchiveLock>,
) -> Result<Vec<ArchiveMeta>, String> {
    let _guard = lock.0.lock().map_err(|_| "Archive is unavailable")?;
    Ok(read_index(&archive_dir(&app)?))
}

#[tauri::command]
pub fn archive_put(
    app: tauri::AppHandle,
    lock: State<'_, ArchiveLock>,
    entry: ArchiveMeta,
    transcript: String,
) -> Result<ArchiveMeta, String> {
    let _guard = lock.0.lock().map_err(|_| "Archive is unavailable")?;
    put(&archive_dir(&app)?, entry, &transcript)
}

#[tauri::command]
pub fn archive_transcript(
    app: tauri::AppHandle,
    lock: State<'_, ArchiveLock>,
    id: String,
) -> Result<String, String> {
    let _guard = lock.0.lock().map_err(|_| "Archive is unavailable")?;
    transcript(&archive_dir(&app)?, &id)
}

#[tauri::command]
pub fn archive_remove(
    app: tauri::AppHandle,
    lock: State<'_, ArchiveLock>,
    id: String,
) -> Result<(), String> {
    let _guard = lock.0.lock().map_err(|_| "Archive is unavailable")?;
    remove(&archive_dir(&app)?, &id)
}

#[tauri::command]
pub fn archive_clear(app: tauri::AppHandle, lock: State<'_, ArchiveLock>) -> Result<(), String> {
    let _guard = lock.0.lock().map_err(|_| "Archive is unavailable")?;
    clear(&archive_dir(&app)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("atelier-archive-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn meta(id: &str, closed_at: u64) -> ArchiveMeta {
        ArchiveMeta {
            id: id.into(),
            tab_name: format!("Terminal {id}"),
            cwd: "/tmp".into(),
            agent: None,
            foreground_process: None,
            closed_at,
            transcript_bytes: 0,
        }
    }

    #[test]
    fn stores_lists_reads_and_removes_entries() {
        let dir = temp_dir("roundtrip");
        put(&dir, meta("a", 1), "first\n").unwrap();
        put(&dir, meta("b", 2), "second ✓\n").unwrap();
        let entries = read_index(&dir);
        assert_eq!(
            entries.iter().map(|e| e.id.as_str()).collect::<Vec<_>>(),
            ["b", "a"]
        );
        assert_eq!(transcript(&dir, "b").unwrap(), "second ✓\n");
        // Upsert replaces the snapshot without duplicating the entry.
        put(&dir, meta("a", 1), "updated\n").unwrap();
        assert_eq!(read_index(&dir).len(), 2);
        assert_eq!(transcript(&dir, "a").unwrap(), "updated\n");
        remove(&dir, "a").unwrap();
        assert_eq!(read_index(&dir).len(), 1);
        assert_eq!(transcript(&dir, "a").unwrap(), "");
        clear(&dir).unwrap();
        assert!(read_index(&dir).is_empty());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(dir.join(INDEX_FILE))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o077, 0);
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_path_traversal_and_caps_size() {
        let dir = temp_dir("limits");
        assert!(put(&dir, meta("../escape", 1), "x").is_err());
        assert!(transcript(&dir, "../../etc/passwd").is_err());
        assert!(remove(&dir, "a/b").is_err());
        let big = "line of output\n".repeat(MAX_TRANSCRIPT_BYTES / 10);
        let stored = put(&dir, meta("big", 1), &big).unwrap();
        assert!(stored.transcript_bytes as usize <= MAX_TRANSCRIPT_BYTES);
        assert!(transcript(&dir, "big")
            .unwrap()
            .starts_with("line of output\n"));
        for index in 0..(MAX_ENTRIES + 3) {
            put(&dir, meta(&format!("e{index}"), index as u64 + 10), "").unwrap();
        }
        let entries = read_index(&dir);
        assert_eq!(entries.len(), MAX_ENTRIES);
        assert!(!transcript_path(&dir, "big").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
