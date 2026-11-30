# Exact agent status (optional hooks)

By default Atelier infers agent activity from process CPU, terminal titles, and on-screen text. That works without setup, but it is a heuristic. Coding agents that support lifecycle hooks can instead report their state exactly. Atelier never installs these for you: add them to your own agent configuration only if you want them.

Each hook writes an invisible escape sequence to its terminal (`ESC ] 6973 ; agent ; <signal> ; <agent> BEL`). The `TERM_PROGRAM` check makes the hooks do nothing in other terminals, and every command exits 0, so a hook can never block or fail the agent.

| Signal | Meaning | Indicator |
| --- | --- | --- |
| `thinking` | A turn started or resumed after a tool | Spinner |
| `waiting` | The agent needs permission or an answer | Yellow |
| `done` | The turn finished | Green |
| `idle` | Session started, nothing running | None |
| `end` | Session ended | Agent icon cleared |

Once an agent reports `thinking`, its hooks are authoritative for that session and Atelier's text heuristics stand down. Pressing Esc or Ctrl+C during a turn (which does not run Stop hooks) ends the spinner shortly after. Agents that only report some signals, such as Codex's `done`, keep the heuristics for the rest.

## Claude Code

Merge this into `~/.claude/settings.json` (or a project's `.claude/settings.json`). If you already have a `hooks` object, add these entries to it instead of replacing it.

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "test \"$TERM_PROGRAM\" = Atelier && printf '\\033]6973;agent;idle;claude\\007' 2>/dev/null >/dev/tty; exit 0" }] }
    ],
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "test \"$TERM_PROGRAM\" = Atelier && printf '\\033]6973;agent;thinking;claude\\007' 2>/dev/null >/dev/tty; exit 0" }] }
    ],
    "PostToolUse": [
      { "matcher": "*", "hooks": [{ "type": "command", "command": "test \"$TERM_PROGRAM\" = Atelier && printf '\\033]6973;agent;thinking;claude\\007' 2>/dev/null >/dev/tty; exit 0" }] }
    ],
    "Notification": [
      { "matcher": "permission_prompt|elicitation_dialog", "hooks": [{ "type": "command", "command": "test \"$TERM_PROGRAM\" = Atelier && printf '\\033]6973;agent;waiting;claude\\007' 2>/dev/null >/dev/tty; exit 0" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "test \"$TERM_PROGRAM\" = Atelier && printf '\\033]6973;agent;done;claude\\007' 2>/dev/null >/dev/tty; exit 0" }] }
    ],
    "SessionEnd": [
      { "hooks": [{ "type": "command", "command": "test \"$TERM_PROGRAM\" = Atelier && printf '\\033]6973;agent;end;claude\\007' 2>/dev/null >/dev/tty; exit 0" }] }
    ]
  }
}
```

Restart Claude Code (or run `/hooks` to review them) after editing.

## Codex

Codex can run one `notify` program when a turn completes. Add this to `~/.codex/config.toml` if you do not already use `notify`:

```toml
notify = ["sh", "-c", "test \"$TERM_PROGRAM\" = Atelier && printf '\\033]6973;agent;done;codex\\007' 2>/dev/null >/dev/tty; exit 0"]
```

This makes green exact for Codex. Thinking and yellow still use heuristics.

## Gemini (agy)

No setup needed: Gemini's terminal title already reports working (✦) and needs-action (✋) states, which Atelier reads directly.

## Remote sessions

Hooks in an agent running over `ssh` reach Atelier only if `TERM_PROGRAM` is forwarded to the remote shell. Otherwise the remote agent falls back to the heuristics.
