// Installed coding-agent CLIs and the usage data they already write to local files.
// Read-only: no network requests, no credential or Keychain access.
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::HashSet,
    fs,
    io::{BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

// (id, executable) in display order.
pub const KNOWN_AGENTS: &[(&str, &str)] = &[
    ("claude", "claude"),
    ("codex", "codex"),
    ("gemini", "gemini"),
    ("agy", "agy"),
    ("qwen", "qwen"),
    ("opencode", "opencode"),
    ("kimi", "kimi"),
    ("cursor", "cursor-agent"),
];

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAgent {
    pub id: String,
    pub path: String,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageWindow {
    pub label: String,
    pub used_percent: Option<f64>,
    pub window_minutes: Option<u64>,
    pub resets_at: Option<i64>,
    pub tokens: Option<u64>,
    pub replies: Option<u64>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentUsage {
    pub id: String,
    pub signed_in: Option<bool>,
    pub plan: Option<String>,
    pub windows: Vec<UsageWindow>,
    pub updated_at: Option<i64>,
    // When the plan-limit percentages were last fetched, if they come from a cache
    // separate from the activity that `updated_at` describes.
    pub limits_updated_at: Option<i64>,
    pub source: Option<String>,
}

fn home() -> PathBuf {
    PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/".into()))
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn is_executable(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::metadata(path)
            .map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
            .unwrap_or(false)
    }
    #[cfg(not(unix))]
    {
        path.is_file()
    }
}

fn parse_probe_output(output: &str) -> Vec<InstalledAgent> {
    let mut found = Vec::new();
    for line in output.lines() {
        let mut parts = line.splitn(3, '\t');
        if parts.next() != Some("__atelier_agent__") {
            continue;
        }
        let (Some(name), Some(path)) = (parts.next(), parts.next()) else {
            continue;
        };
        let Some((id, _)) = KNOWN_AGENTS.iter().find(|(_, exe)| *exe == name) else {
            continue;
        };
        let path = path.trim();
        // `command -v` prints alias definitions for aliases; only keep real files.
        if path.starts_with('/') && !found.iter().any(|a: &InstalledAgent| a.id == *id) {
            found.push(InstalledAgent {
                id: (*id).into(),
                path: path.into(),
            });
        }
    }
    found
}

// GUI apps inherit a minimal PATH, so ask the login shell where each CLI lives.
fn probe_login_shell() -> Option<String> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let names: Vec<&str> = KNOWN_AGENTS.iter().map(|(_, exe)| *exe).collect();
    let script = format!(
        "for c in {}; do p=$(whence -p \"$c\" 2>/dev/null || command -v \"$c\" 2>/dev/null) && printf '__atelier_agent__\\t%s\\t%s\\n' \"$c\" \"$p\"; done",
        names.join(" ")
    );
    let mut child = Command::new(shell)
        .args(["-i", "-l", "-c", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let deadline = Instant::now() + Duration::from_secs(8);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(40)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let mut output = String::new();
    child.stdout.take()?.read_to_string(&mut output).ok()?;
    Some(output)
}

fn fallback_dirs() -> Vec<PathBuf> {
    let home = home();
    let mut dirs: Vec<PathBuf> = std::env::var("PATH")
        .unwrap_or_default()
        .split(':')
        .filter(|p| !p.is_empty())
        .map(PathBuf::from)
        .collect();
    for extra in [
        ".local/bin",
        ".bun/bin",
        ".npm-global/bin",
        ".cargo/bin",
        ".opencode/bin",
    ] {
        dirs.push(home.join(extra));
    }
    dirs.push("/opt/homebrew/bin".into());
    dirs.push("/usr/local/bin".into());
    dirs
}

#[tauri::command]
pub async fn detect_agents() -> Vec<InstalledAgent> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut found = probe_login_shell()
            .map(|out| parse_probe_output(&out))
            .unwrap_or_default();
        let dirs = fallback_dirs();
        for (id, exe) in KNOWN_AGENTS {
            if found.iter().any(|a| a.id == *id) {
                continue;
            }
            if let Some(path) = dirs.iter().map(|d| d.join(exe)).find(|p| is_executable(p)) {
                found.push(InstalledAgent {
                    id: (*id).into(),
                    path: path.to_string_lossy().into_owned(),
                });
            }
        }
        found.sort_by_key(|a| KNOWN_AGENTS.iter().position(|(id, _)| *id == a.id));
        found
    })
    .await
    .unwrap_or_default()
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

// Minimal RFC 3339 parser (e.g. 2026-11-30T12:34:56.789Z or +01:00) to Unix seconds.
pub fn parse_rfc3339(value: &str) -> Option<i64> {
    let b = value.as_bytes();
    if b.len() < 19 || b[4] != b'-' || b[7] != b'-' || !matches!(b[10], b'T' | b't' | b' ') {
        return None;
    }
    let num = |range: std::ops::Range<usize>| value.get(range)?.parse::<i64>().ok();
    let (year, month, day) = (num(0..4)?, num(5..7)?, num(8..10)?);
    let (hour, minute, second) = (num(11..13)?, num(14..16)?, num(17..19)?);
    let mut rest = &value[19..];
    if let Some(stripped) = rest.strip_prefix('.') {
        let digits = stripped.bytes().take_while(u8::is_ascii_digit).count();
        rest = &stripped[digits..];
    }
    let offset = match rest.as_bytes().first() {
        Some(b'Z') | Some(b'z') | None => 0,
        Some(sign @ (b'+' | b'-')) => {
            let hours: i64 = rest.get(1..3)?.parse().ok()?;
            let minutes: i64 = rest.get(4..6)?.parse().ok()?;
            let total = hours * 3600 + minutes * 60;
            if *sign == b'+' {
                total
            } else {
                -total
            }
        }
        _ => return None,
    };
    if !(1..=12).contains(&month)
        || !(1..=31).contains(&day)
        || hour > 23
        || minute > 59
        || second > 60
    {
        return None;
    }
    Some(days_from_civil(year, month, day) * 86_400 + hour * 3600 + minute * 60 + second - offset)
}

fn read_tail(path: &Path, max_bytes: u64) -> Option<String> {
    let mut file = fs::File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    if len > max_bytes {
        file.seek(SeekFrom::Start(len - max_bytes)).ok()?;
    }
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

fn collect_jsonl(
    dir: &Path,
    depth: usize,
    since: SystemTime,
    out: &mut Vec<(SystemTime, PathBuf)>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            if depth > 0 {
                collect_jsonl(&path, depth - 1, since, out);
            }
        } else if path.extension().is_some_and(|ext| ext == "jsonl") {
            if let Ok(modified) = meta.modified() {
                if modified >= since {
                    out.push((modified, path));
                }
            }
        }
    }
}

fn window_label(minutes: Option<u64>, fallback: &str) -> String {
    match minutes {
        Some(m) if m % 10_080 == 0 => {
            if m == 10_080 {
                "Weekly".into()
            } else {
                format!("{} weeks", m / 10_080)
            }
        }
        Some(m) if m % 1440 == 0 => format!("{} d", m / 1440),
        Some(m) if m % 60 == 0 => format!("{} h", m / 60),
        Some(m) => format!("{m} min"),
        None => fallback.into(),
    }
}

fn codex_window(value: &Value, fallback: &str) -> Option<UsageWindow> {
    let used = value.get("used_percent")?.as_f64()?;
    let minutes = value.get("window_minutes").and_then(Value::as_u64);
    Some(UsageWindow {
        label: window_label(minutes, fallback),
        used_percent: Some(used.clamp(0.0, 100.0)),
        window_minutes: minutes,
        resets_at: value.get("resets_at").and_then(Value::as_i64),
        ..Default::default()
    })
}

// Codex records its plan rate limits in every token_count event of a session log.
pub fn codex_usage_from_line(
    line: &str,
) -> Option<(Vec<UsageWindow>, Option<String>, Option<i64>)> {
    if !line.contains("\"rate_limits\"") {
        return None;
    }
    let value: Value = serde_json::from_str(line).ok()?;
    let limits = value.pointer("/payload/rate_limits")?;
    let mut windows = Vec::new();
    if let Some(primary) = limits
        .get("primary")
        .and_then(|v| codex_window(v, "Short window"))
    {
        windows.push(primary);
    }
    if let Some(secondary) = limits
        .get("secondary")
        .and_then(|v| codex_window(v, "Long window"))
    {
        windows.push(secondary);
    }
    if windows.is_empty() {
        return None;
    }
    let plan = limits
        .get("plan_type")
        .and_then(Value::as_str)
        .map(str::to_owned);
    let at = value
        .get("timestamp")
        .and_then(Value::as_str)
        .and_then(parse_rfc3339);
    Some((windows, plan, at))
}

fn codex_usage() -> AgentUsage {
    let root = home().join(".codex");
    let mut usage = AgentUsage {
        id: "codex".into(),
        signed_in: Some(root.join("auth.json").is_file()),
        source: Some("Codex session logs".into()),
        ..Default::default()
    };
    let since = SystemTime::now() - Duration::from_secs(60 * 60 * 24 * 60);
    let mut files = Vec::new();
    collect_jsonl(&root.join("sessions"), 4, since, &mut files);
    files.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path) in files.iter().take(25) {
        let Some(text) = read_tail(path, 16 * 1024 * 1024) else {
            continue;
        };
        if let Some((windows, plan, at)) = text.lines().rev().find_map(codex_usage_from_line) {
            usage.windows = windows;
            usage.plan = plan;
            usage.updated_at = at;
            break;
        }
    }
    usage
}

#[derive(Default)]
pub struct TokenTally {
    seen: HashSet<String>,
    pub short_tokens: u64,
    pub short_replies: u64,
    pub long_tokens: u64,
    pub long_replies: u64,
    pub latest: Option<i64>,
}

impl TokenTally {
    fn record(&mut self, at: i64, now: i64, tokens: u64) {
        let age = now - at;
        if (0..=7 * 86_400).contains(&age) {
            self.long_tokens += tokens;
            self.long_replies += 1;
            if age <= 5 * 3600 {
                self.short_tokens += tokens;
                self.short_replies += 1;
            }
            self.latest = Some(self.latest.map_or(at, |l| l.max(at)));
        }
    }

    // Claude Code writes one assistant record per content block; count each message once.
    pub fn add_claude_line(&mut self, line: &str, now: i64) {
        if !line.contains("\"usage\"") || !line.contains("\"assistant\"") {
            return;
        }
        let Ok(value) = serde_json::from_str::<Value>(line) else {
            return;
        };
        if value.get("type").and_then(Value::as_str) != Some("assistant") {
            return;
        }
        let Some(at) = value
            .get("timestamp")
            .and_then(Value::as_str)
            .and_then(parse_rfc3339)
        else {
            return;
        };
        let Some(usage) = value.pointer("/message/usage") else {
            return;
        };
        let key = format!(
            "{}:{}",
            value
                .pointer("/message/id")
                .and_then(Value::as_str)
                .unwrap_or(""),
            value.get("requestId").and_then(Value::as_str).unwrap_or("")
        );
        if key != ":" && !self.seen.insert(key) {
            return;
        }
        let field = |name: &str| usage.get(name).and_then(Value::as_u64).unwrap_or(0);
        let tokens =
            field("input_tokens") + field("output_tokens") + field("cache_creation_input_tokens");
        self.record(at, now, tokens);
    }

    // Antigravity writes one PLANNER_RESPONSE record per model turn in transcript.jsonl.
    pub fn add_agy_line(&mut self, conv_id: &str, line: &str, now: i64) {
        if !line.contains("\"PLANNER_RESPONSE\"") {
            return;
        }
        let Ok(value) = serde_json::from_str::<Value>(line) else {
            return;
        };
        if value.get("type").and_then(Value::as_str) != Some("PLANNER_RESPONSE") {
            return;
        }
        let Some(at) = value
            .get("created_at")
            .and_then(Value::as_str)
            .and_then(parse_rfc3339)
        else {
            return;
        };
        let input = value.get("input_tokens").and_then(Value::as_u64);
        let output = value.get("output_tokens").and_then(Value::as_u64);
        if input.is_none() && output.is_none() {
            return;
        }
        if let Some(step) = value.get("step_index").and_then(Value::as_u64) {
            if !self.seen.insert(format!("{conv_id}:{step}")) {
                return;
            }
        }
        let tokens = input.unwrap_or(0) + output.unwrap_or(0);
        self.record(at, now, tokens);
    }

    fn windows(&self) -> Vec<UsageWindow> {
        vec![
            UsageWindow {
                label: "Last 5 h".into(),
                tokens: Some(self.short_tokens),
                replies: Some(self.short_replies),
                ..Default::default()
            },
            UsageWindow {
                label: "Last 7 days".into(),
                tokens: Some(self.long_tokens),
                replies: Some(self.long_replies),
                ..Default::default()
            },
        ]
    }
}

// Claude Code caches the plan utilization it shows in /usage under
// `cachedUsageUtilization` in ~/.claude.json. The format is internal and may change,
// so anything unexpected yields no windows and the card falls back to token counts.
// Returns the windows and when they were fetched (Unix seconds).
pub fn claude_limits_from_config(config: &Value) -> Option<(Vec<UsageWindow>, Option<i64>)> {
    let cache = config.get("cachedUsageUtilization")?;
    // Ignore a cache left behind by a different account.
    let cached_account = cache.get("accountUuid").and_then(Value::as_str);
    let current_account = config
        .pointer("/oauthAccount/accountUuid")
        .and_then(Value::as_str);
    if let (Some(cached), Some(current)) = (cached_account, current_account) {
        if cached != current {
            return None;
        }
    }
    let utilization = cache.get("utilization")?;
    let windows: Vec<UsageWindow> = [
        ("five_hour", "5 h", 300),
        ("seven_day", "Weekly", 10_080),
        ("seven_day_opus", "Weekly Opus", 10_080),
        ("seven_day_sonnet", "Weekly Sonnet", 10_080),
    ]
    .iter()
    .filter_map(|(key, label, minutes)| {
        let window = utilization.get(*key)?;
        let used = window.get("utilization")?.as_f64()?;
        Some(UsageWindow {
            label: (*label).into(),
            used_percent: Some(used.clamp(0.0, 100.0)),
            window_minutes: Some(*minutes),
            resets_at: window
                .get("resets_at")
                .and_then(Value::as_str)
                .and_then(parse_rfc3339),
            ..Default::default()
        })
    })
    .collect();
    if windows.is_empty() {
        return None;
    }
    let fetched_at = cache
        .get("fetchedAtMs")
        .and_then(Value::as_i64)
        .map(|ms| ms / 1000);
    Some((windows, fetched_at))
}

fn claude_usage() -> AgentUsage {
    let home = home();
    let config: Option<Value> = fs::read_to_string(home.join(".claude.json"))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok());
    let signed_in = config
        .as_ref()
        .map(|c| c.get("oauthAccount").is_some_and(Value::is_object));
    let (mut windows, limits_updated_at) = config
        .as_ref()
        .and_then(claude_limits_from_config)
        .unwrap_or_default();
    let mut tally = TokenTally::default();
    let since = SystemTime::now() - Duration::from_secs(7 * 86_400 + 3600);
    let mut files = Vec::new();
    collect_jsonl(&home.join(".claude").join("projects"), 4, since, &mut files);
    let now = now_secs();
    for (_, path) in files {
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        for line in text.lines() {
            tally.add_claude_line(line, now);
        }
    }
    windows.extend(tally.windows());
    AgentUsage {
        id: "claude".into(),
        signed_in,
        plan: None,
        windows,
        updated_at: tally.latest,
        limits_updated_at,
        source: Some("Claude Code transcripts and usage cache".into()),
    }
}

fn collect_agy_transcripts(brain_dir: &Path, since: SystemTime) -> Vec<(String, PathBuf)> {
    let Ok(entries) = fs::read_dir(brain_dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_dir() {
            continue;
        }
        let transcript = path.join(".system_generated/logs/transcript.jsonl");
        let Ok(t_meta) = fs::metadata(&transcript) else {
            continue;
        };
        if t_meta.is_file() && t_meta.modified().is_ok_and(|m| m >= since) {
            let conv_id = entry.file_name().to_string_lossy().into_owned();
            out.push((conv_id, transcript));
        }
    }
    out
}

fn agy_usage() -> AgentUsage {
    let brain_dir = home().join(".gemini/antigravity-cli/brain");
    let since = SystemTime::now() - Duration::from_secs(7 * 86_400 + 3600);
    let mut tally = TokenTally::default();
    let now = now_secs();
    for (conv_id, path) in collect_agy_transcripts(&brain_dir, since) {
        let Ok(file) = fs::File::open(&path) else {
            continue;
        };
        for line in BufReader::new(file).lines().map_while(Result::ok) {
            tally.add_agy_line(&conv_id, &line, now);
        }
    }
    AgentUsage {
        id: "agy".into(),
        signed_in: None,
        plan: None,
        windows: tally.windows(),
        updated_at: tally.latest,
        limits_updated_at: None,
        source: Some("Antigravity transcripts".into()),
    }
}

fn basic_usage(id: &str) -> AgentUsage {
    let home = home();
    let signed_in = match id {
        "gemini" => Some(home.join(".gemini/oauth_creds.json").is_file()),
        "qwen" => Some(home.join(".qwen/oauth_creds.json").is_file()).filter(|v| *v),
        _ => None,
    };
    AgentUsage {
        id: id.into(),
        signed_in,
        ..Default::default()
    }
}

#[tauri::command]
pub async fn agent_usage(id: String) -> Result<AgentUsage, String> {
    if !KNOWN_AGENTS.iter().any(|(known, _)| *known == id) {
        return Err("Unknown agent".into());
    }
    tauri::async_runtime::spawn_blocking(move || match id.as_str() {
        "codex" => codex_usage(),
        "claude" => claude_usage(),
        "agy" => agy_usage(),
        other => basic_usage(other),
    })
    .await
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_rfc3339_timestamps() {
        assert_eq!(parse_rfc3339("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(
            parse_rfc3339("2026-11-30T12:00:00.123Z"),
            Some(1_796_040_000)
        );
        assert_eq!(
            parse_rfc3339("2026-11-30T13:00:00+01:00"),
            Some(1_796_040_000)
        );
        assert_eq!(parse_rfc3339("not a date"), None);
    }

    #[test]
    fn reads_claude_cached_limits() {
        let config: Value = serde_json::from_str(
            r#"{"oauthAccount":{"accountUuid":"a"},"cachedUsageUtilization":{"fetchedAtMs":1796047820788,"accountUuid":"a","utilization":{"five_hour":{"utilization":11,"resets_at":"2026-11-30T18:49:59.631242+00:00"},"seven_day":{"utilization":124,"resets_at":"2026-12-03T18:59:59+00:00"},"seven_day_opus":null}}}"#,
        )
        .unwrap();
        let (windows, fetched) = claude_limits_from_config(&config).unwrap();
        assert_eq!(fetched, Some(1_796_047_820));
        assert_eq!(windows.len(), 2);
        assert_eq!(windows[0].label, "5 h");
        assert_eq!(windows[0].used_percent, Some(11.0));
        assert_eq!(windows[0].resets_at, parse_rfc3339("2026-11-30T18:49:59Z"));
        assert_eq!(windows[1].label, "Weekly");
        assert_eq!(windows[1].used_percent, Some(100.0));

        let other_account: Value = serde_json::from_str(
            r#"{"oauthAccount":{"accountUuid":"b"},"cachedUsageUtilization":{"accountUuid":"a","utilization":{"five_hour":{"utilization":11}}}}"#,
        )
        .unwrap();
        assert!(claude_limits_from_config(&other_account).is_none());
        assert!(claude_limits_from_config(
            &serde_json::json!({"cachedUsageUtilization":{"utilization":"changed"}})
        )
        .is_none());
    }

    #[test]
    fn reads_codex_rate_limits() {
        let line = r#"{"timestamp":"2026-11-28T12:03:35.000Z","type":"event_msg","payload":{"type":"token_count","rate_limits":{"primary":{"used_percent":63.0,"window_minutes":300,"resets_at":1795906615},"secondary":{"used_percent":10.0,"window_minutes":10080,"resets_at":1796493415},"plan_type":"plus"}}}"#;
        let (windows, plan, at) = codex_usage_from_line(line).unwrap();
        assert_eq!(windows.len(), 2);
        assert_eq!(windows[0].label, "5 h");
        assert_eq!(windows[0].used_percent, Some(63.0));
        assert_eq!(windows[1].label, "Weekly");
        assert_eq!(windows[1].resets_at, Some(1_796_493_415));
        assert_eq!(plan.as_deref(), Some("plus"));
        assert!(at.is_some());
        assert!(codex_usage_from_line(r#"{"payload":{"rate_limits":null}}"#).is_none());
    }

    #[test]
    fn tallies_claude_usage_once_per_message() {
        let now = parse_rfc3339("2026-11-30T12:00:00Z").unwrap();
        let line = |id: &str, at: &str| {
            format!(
                r#"{{"type":"assistant","timestamp":"{at}","requestId":"r-{id}","message":{{"id":"{id}","usage":{{"input_tokens":10,"output_tokens":5,"cache_creation_input_tokens":100,"cache_read_input_tokens":9999}}}}}}"#
            )
        };
        let mut tally = TokenTally::default();
        tally.add_claude_line(&line("a", "2026-11-30T11:00:00Z"), now);
        tally.add_claude_line(&line("a", "2026-11-30T11:00:00Z"), now);
        tally.add_claude_line(&line("b", "2026-11-27T11:00:00Z"), now);
        tally.add_claude_line(&line("c", "2026-11-01T11:00:00Z"), now);
        tally.add_claude_line(r#"{"type":"user","message":{"usage":{}}}"#, now);
        assert_eq!((tally.short_tokens, tally.short_replies), (115, 1));
        assert_eq!((tally.long_tokens, tally.long_replies), (230, 2));
    }

    #[test]
    fn tallies_agy_usage_excluding_cache_reads() {
        let now = parse_rfc3339("2026-11-30T12:00:00Z").unwrap();
        let line = |step: u64, at: &str, input: u64, output: u64, cache: u64| {
            format!(
                r#"{{"step_index":{step},"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"{at}","input_tokens":{input},"cache_read_tokens":{cache},"output_tokens":{output}}}"#
            )
        };
        let mut tally = TokenTally::default();
        tally.add_agy_line(
            "conv-1",
            &line(1, "2026-11-30T11:00:00Z", 100, 25, 9999),
            now,
        );
        // Duplicate step in the same conversation is ignored.
        tally.add_agy_line(
            "conv-1",
            &line(1, "2026-11-30T11:00:00Z", 100, 25, 9999),
            now,
        );
        // Same step index in a different conversation is counted.
        tally.add_agy_line(
            "conv-2",
            &line(1, "2026-11-27T11:00:00Z", 200, 50, 5000),
            now,
        );
        // Older than 7 days is excluded.
        tally.add_agy_line(
            "conv-3",
            &line(1, "2026-11-01T11:00:00Z", 300, 60, 1000),
            now,
        );
        // Non-planner and tokenless entries are ignored.
        tally.add_agy_line(
            "conv-1",
            r#"{"step_index":0,"type":"USER_INPUT","created_at":"2026-11-30T11:00:00Z"}"#,
            now,
        );
        tally.add_agy_line(
            "conv-1",
            r#"{"step_index":2,"type":"PLANNER_RESPONSE","created_at":"2026-11-30T11:00:00Z"}"#,
            now,
        );
        assert_eq!((tally.short_tokens, tally.short_replies), (125, 1));
        assert_eq!((tally.long_tokens, tally.long_replies), (375, 2));
        assert_eq!(tally.latest, parse_rfc3339("2026-11-30T11:00:00Z"));
    }

    #[test]
    fn collects_only_compact_agy_transcripts() {
        let base = std::env::temp_dir().join(format!("atelier-agy-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let logs = base.join("conv-a/.system_generated/logs");
        fs::create_dir_all(&logs).unwrap();
        fs::write(logs.join("transcript.jsonl"), "{}\n").unwrap();
        fs::write(logs.join("transcript_full.jsonl"), "{}\n").unwrap();
        fs::create_dir_all(base.join("conv-empty")).unwrap();

        let found = collect_agy_transcripts(&base, SystemTime::now() - Duration::from_secs(60));
        let _ = fs::remove_dir_all(&base);

        assert_eq!(found.len(), 1);
        assert_eq!(found[0].0, "conv-a");
        assert!(found[0].1.ends_with("transcript.jsonl"));
    }

    #[test]
    fn parses_shell_probe_output_and_ignores_aliases() {
        let out = "noise\n__atelier_agent__\tclaude\t/Users/me/.local/bin/claude\n__atelier_agent__\tcodex\tcodex: aliased to foo\n__atelier_agent__\tcursor-agent\t/opt/bin/cursor-agent\n";
        let found = parse_probe_output(out);
        assert_eq!(
            found.iter().map(|a| a.id.as_str()).collect::<Vec<_>>(),
            ["claude", "cursor"]
        );
    }
}
