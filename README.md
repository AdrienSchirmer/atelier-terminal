# Atelier Terminal

[English](README.md) · [Español](README.es.md)

A minimal, keyboard-first macOS terminal with a black interface, workspaces, split panes, customizable colors, and local settings. Inspired by the idea behind Midudev’s personal terminal; this is an independent implementation.

Rust manages real pseudo-terminal (PTY) sessions, Tauri provides the desktop window, and TypeScript, CSS, and xterm.js provide the interface and terminal emulation.

## Getting started

Requirements: macOS, Node.js 22.12+ or a newer compatible release, Rust/Cargo, and Xcode Command Line Tools (`xcode-select --install` if needed).

```sh
npm ci
npm run desktop
```

The app uses your login shell (`$SHELL`, falling back to `/bin/zsh`) and its configuration. Create a named workspace using **New workspace**, with an absolute starting path or `~/project`.

```sh
npm run desktop:build
open src-tauri/target/release/bundle/macos/Atelier.app
```

You can copy the built app to Applications. Builds are not signed with a distribution certificate or notarized. Quit and reopen the newly built app to use changes; running windows do not update automatically.

`npm run dev` starts a browser preview at `http://127.0.0.1:1420`. It does not execute shell commands. Stop an existing preview server before starting `npm run desktop`, which uses the same port.

## Features

- A unified macOS top bar with native window controls, workspace tabs, and toolbar actions. Drag the empty top-bar space to move the window.
- Named workspaces with unique terminal names (exact custom names without appended numbers, while default-created terminals continue as `Terminal 1`, `Terminal 2`, …), terminal renaming from any tab or pane header right-click menu (or the command palette), and up to four independent shell panes per workspace.
- ANSI colors, Unicode, scrollback, interactive CLI programs, resizing, and Ctrl+C.
- App-wide command palette (⌘ P / Ctrl+P on non-macOS, or the top-bar search button) to switch open terminals by name, recover recently closed terminals, create terminals, and jump to settings.
- Recover recently closed terminals during the current session with ⌘ ⇧ T (Ctrl+Shift+T on non-macOS), the top-bar Recently closed menu, the tab right-click menu, or the command palette—keeping live closed sessions parked so recovery restores the exact running shell or CLI (such as coding agents, editors, or interactive TUIs), current folder, scroll position, history, name, and split placement without restarting, and falling back to a transcript snapshot plus fresh shell in its last folder if the process has already exited. Use **Clear recently closed** (or quit Atelier) to end parked live sessions.
- **Archived** terminals at the bottom of the sidebar: every closed terminal is saved (name, folder, agent, and scrollback) and survives restarts. Open the archive to search it, restore a terminal (its saved output plus a fresh shell in its folder, or the live session itself while it is still parked in Recently closed), remove entries, or clear it.
- A row of installed coding-agent CLIs (Claude Code, Codex, Gemini CLI, Antigravity `agy`, Qwen Code, opencode, Kimi CLI, Cursor Agent) above **Archived**. Hover or arrow to an icon to see the usage those CLIs record locally. Press and hold an icon, then drag it to reorder the row (⌥ ← / ⌥ → on a focused icon does the same); the order is saved locally.
- In-terminal output search (⌘ F / Ctrl+F on non-macOS, or each terminal pane’s search button) and native copy/paste.
- A hideable sidebar, separate terminal-text and app zoom settings, a customizable main terminal color (with automatically derived surfaces, borders, and text tones), optional coding-agent status indicators for `agy` (Gemini), `claude`, and `codex`, and an optional **Restore terminals on launch** setting, all saved locally.
- Keyboard navigation across workspaces, sidebar actions, toolbar actions, and pane controls.
- Confirmation before closing live panes and PTY cleanup on session or app exit.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| ⌘ T | New workspace in the active pane’s known folder |
| ⌘ ⇧ T (Ctrl+Shift+T on non-macOS) | Recover the most recently closed terminal (resumes its live shell/CLI in the exact folder and spot, or restores its transcript and opens a fresh shell in its last folder if it already exited) |
| ⌘ D | Split terminal right (side by side) |
| ⌘ ⇧ D | Split terminal below (under the active tab) |
| ⌘ W | Close active pane, with confirmation for a live shell (quits Atelier when closing the last open terminal) |
| ⌘ 1–9 | Switch terminal in tab/sidebar order |
| ⌘ B | Hide/show sidebar |
| ⌘ P (Ctrl+P on non-macOS) | Open app-wide command palette (switch terminals, create terminals, jump to settings) |
| ⌘ F (Ctrl+F on non-macOS) | Search active terminal output |
| Enter / Shift+Enter in search | Next / previous match |
| ⌘ Delete (Backspace) | Send Ctrl+U to the focused shell to clear the command line (exact behavior follows shell bindings) |
| ⌘ K | Clear terminal scrollback |
| ⌘ + or ⌘ = / ⌘ − | Zoom in / out |
| ⌘ 0 | Reset the current zoom mode |
| ⌘ , | Settings |
| ⌥ ← / ⌥ → on a focused agent icon | Move it earlier / later in the agent row |

### Focus and arrow navigation

Keyboard navigation is a core product requirement. While typing in a terminal, arrow keys belong to the shell or running program.

Click empty space outside the input to anchor navigation at the active workspace, or the active pane when the sidebar is hidden. The first arrow highlights that terminal; subsequent Down/Right presses move to the next control and Up/Left move back, wrapping through the visible controls. Enter activates the focused control. Enter on a workspace selects it and focuses its shell; Enter on a pane heading focuses that pane. Clicking a button starts navigation from that button. Mouse clicks clear the navigation highlight. Tab is also available.

In the **command palette** (⌘ P / Ctrl+P on non-macOS), type to filter open terminals by name, create new terminals or splits, and jump directly to specific settings (such as Terminal font size, App zoom, Main color, sidebar visibility, or Keyboard shortcuts). Up/Down move through matches with wrap-around; Enter activates the highlighted result; Escape, clicking outside, or pressing ⌘ P again dismisses the palette and restores focus.

The sidebar footer's agent icons and **Archived** button are part of the same arrow order. Focusing an agent icon with the keyboard shows its usage card (as hovering does); Enter re-reads its usage. Option+Left/Up and Option+Right/Down move the focused agent icon one place earlier or later and keep focus on it. With the mouse, press and hold an icon for half a second until it lifts, drag it to a new place, and release; Escape during the drag cancels it. Enter on **Archived** opens the archive.

In **Archived terminals**, type to filter by name, folder, or agent. Up/Down move through entries with wrap-around; Enter restores the highlighted terminal; ⌘ Delete (Backspace) removes it while the search field is empty (otherwise it edits text normally). **Clear archive** (reachable with Tab) asks for a second press before deleting everything. Escape, clicking outside, or the close button dismisses and restores focus.

In **New workspace**, Up/Down cycle between Name, Starting folder, Cancel, and Create workspace without changing text. Left/Right edit text normally. Enter activates the focused button or submits from a field; Escape cancels. Custom workspace names are used as-is and must be unique among open terminals.

In **Rename terminal** (right-click any sidebar tab, top tab, or terminal pane header bar, or run **Rename terminal…** in the command palette), Up/Down cycle between Name, Cancel, and Rename without changing text, Left/Right edit text in Name or switch between Cancel and Rename, Enter submits or activates the focused button, and Escape or clicking outside cancels. Names must be unique among open terminals.

In **Settings**, Up/Down move between Terminal font size, App zoom, Main color palette (and its Reset button and Hue/Color/Tone sliders and Hex input when expanded), Agent status, Restore terminals on launch, and Done without changing values. Left/Right adjust the focused slider, edit hex text, or switch Agent status / Restore terminals on launch off/on. Enter activates the focused button (or toggles the color palette or the focused switch); Escape collapses an open color palette when focused inside it, or dismisses the dialog.

In the **close confirmation**, arrows switch between Keep open and Close terminal (or Close & quit for the last open terminal). Keep open is selected initially. Enter activates the selected button; Escape cancels.

### Zoom, colors, and sidebar

With focus inside terminal input, zoom shortcuts change terminal text across panes (10–24 px; reset to 12 px). After clicking outside, they zoom the whole interface (80–160% in 10% steps; reset to 100%). The two settings are saved separately and available in **Settings**. Desktop zoom uses the native webview; the browser preview approximates it with CSS zoom. The top bar keeps a fixed height and clearance for the native macOS window buttons. In narrow layouts, toolbar actions show icons and tabs scroll to keep the selected tab visible.

In **Settings** (⌘ ,), open **Main color**’s **Color palette** to choose any base color and tone using the 2D color/tone pad, Hue/Color/Tone sliders, or Hex input. Derived surfaces, panels, borders, text, and terminal colors adapt automatically to the selected main color while preserving relative tone differences and readable contrast. Use **Reset** (or **Reset main color** in the command palette) to restore the default `#000000` theme.

Use the top-left sidebar button or ⌘ B to hide/show the sidebar. This choice is saved, and visible panes resize to use the available width.

### Coding-agent indicators

When **Agent status** is enabled in **Settings** (⌘ ,) or toggled from the command palette (⌘ P), Atelier inspects each terminal’s process tree (and terminal title metadata for remote sessions) to detect `agy` / `gemini` (Gemini), `claude` (Claude), and `codex` (Codex). The terminal icon in the sidebar, top tabs, pane header, drag preview, and command palette switches to that agent’s icon, paired with a live activity indicator:

- **Thinking** (animated spinner): the agent is working on a prompt (its title spinner or interrupt hint is showing). Typing in the agent's prompt never starts it.
- **Just responded** (green): the agent finished its turn. It stays green until you click, focus, or type in that terminal.
- **Needs confirmation** (yellow): the agent is blocked on a permission or approval prompt (for example, Claude Code's “Do you want to proceed?”, Codex's “Would you like to run…”, or Gemini's ✋). It stays yellow until you answer the prompt. Idle terminals show no indicator.

Disabling **Agent status** restores the standard terminal icon everywhere and turns off background agent status polling.

These states are inferred from process activity and terminal output. For exact states, you can optionally add lifecycle hooks to Claude Code (and a `notify` command to Codex) that report thinking, needs-confirmation, and finished directly to Atelier. Atelier never edits agent configuration for you; see [docs/agent-hooks.md](docs/agent-hooks.md) for the snippets.

### Archived terminals and agent usage

Closing a terminal saves it to **Archived** as well as Recently closed. A still-running terminal is archived with its output at the moment you close it, and its snapshot is refreshed when it exits, is evicted from Recently closed, or when you quit Atelier from the last terminal. Restoring from the archive removes the entry; recovering it from Recently closed does too. The archive keeps the newest 500 terminals and up to about 1 MB of output each, stored in Atelier's app data folder (`~/Library/Application Support/<app id>/archive`) with owner-only permissions. Terminals still open when you quit with ⌘ Q are not closed, so they are not archived.

The agent row lists CLIs found through your login shell's `PATH` (plus common install folders). Usage cards read only files the CLIs already write; Atelier makes no network requests and reads no credentials or Keychain items:

- **Codex**: the plan and the 5-hour and weekly rate limits (percent used, percent left, reset time) from the latest `~/.codex/sessions` log. The figures are as of your last Codex activity; a window whose reset time has passed shows as reset.
- **Claude Code**: the 5-hour and weekly plan limits (percent used, percent left, reset time) from the usage cache Claude Code keeps in `~/.claude.json`, plus tokens (input, output, and cache writes; cache reads excluded) and replies in the last 5 hours and 7 days, from `~/.claude/projects` transcripts. The limits are as of Claude Code's last usage check (`/usage` refreshes them) and cover your whole Claude account, not only Claude Code. The cache is an internal Claude Code format; if it is missing or changes, the card shows only token counts.
- **Antigravity (`agy`)**: tokens (input and output; cache reads excluded) and replies in the last 5 hours and 7 days, from `~/.gemini/antigravity-cli/brain` transcripts. Antigravity does not store the remaining plan allowance locally, so the card does not show a percentage.
- **Gemini CLI, Qwen Code, opencode, Kimi CLI, Cursor Agent**: shown as installed (with sign-in state where a local file indicates it); these CLIs do not record quota locally.

## Development

Read [AGENTS.md](AGENTS.md) before making changes. [CONTRIBUTING.md](CONTRIBUTING.md) explains the workflow, and the [keyboard verification checklist](docs/keyboard-checklist.md) covers interaction regressions.

```sh
npm run build
npm run test:backend
cargo fmt --manifest-path src-tauri/Cargo.toml --check
```

Backend tests launch a real login shell, verify input, Unicode, resizing, exit status, and cleanup, and reject invalid sizes and missing folders. Browser preview checks cover UI behavior; verify native macOS shortcuts in the desktop app as well. A successful build alone does not validate keyboard behavior.

| Path | Purpose |
| --- | --- |
| `src/main.ts` | Workspaces, terminal views, keyboard/focus handling, Tauri IPC |
| `src/layout.ts` | Pure split-layout tree helpers and drop-edge geometry |
| `src/menus.ts` | Popup-menu popover/focusgroup fallbacks, keyboard movement, and dismissal |
| `src/app-markup.ts`, `src/icons.ts` | Static app shell markup and interface icons |
| `src/types.ts`, `src/platform.ts` | Shared workspace/pane types and platform shortcut helpers |
| `src/agent.ts` | Coding-agent icons and thinking/responded/needs-confirmation activity state machine |
| `src/color.ts` | Color conversion, contrast checks, and derived theme/split palettes |
| `src/color-picker.ts` | Reusable inline color and tone palette picker |
| `src/palette.ts` | App-wide command palette search, filtering, and keyboard interaction (also used by Archived terminals) |
| `src/archive.ts` | Archived terminals store (desktop: Rust backend on disk; browser preview: memory only) |
| `src/agent-bar.ts` | Installed agent icons and local usage cards |
| `src/transcript.ts` | In-memory xterm normal-buffer serialization for closed-terminal recovery |
| `src/style.css` | Compact themeable interface (black/grayscale by default) |
| `src-tauri/src/main.rs` | PTY sessions, byte output, input, resizing, lifecycle |
| `src-tauri/src/archive.rs` | On-disk archive of closed terminals |
| `src-tauri/src/agents.rs` | Installed agent detection and local usage parsing |
| `src-tauri/tauri.conf.json` | Window, bundling, content-security policy |
| `src-tauri/capabilities/` | Desktop API permissions |

## Privacy and current limits

No app analytics, accounts, remote fonts, or telemetry. Commands you run can access the network normally. Shell history follows shell configuration; Atelier keeps closed-terminal state (live parked sessions and ended-session scrollback snapshots) only in memory during the current session (ended and cleared by **Clear recently closed**, eviction past 15 entries, or quitting). **Archived** is the exception: closed terminals' names, folders, and scrollback are written to the app data folder (owner-only permissions) so they survive restarts, until you remove them or use **Clear archive**. Agent usage cards only read local files written by the agent CLIs. **Restore terminals on launch** is off by default; when enabled, Atelier stores only terminal names, split layout, split group names/colors, and each terminal's folder in local app storage, then starts fresh shells there on the next launch (falling back to your home folder if a folder was removed). Running programs, output, and history are never saved. Turning the setting off deletes the saved layout immediately, and closing every terminal clears it. Existing coding-agent CLIs can run in panes, but Atelier does not install or orchestrate agents.

Currently macOS-focused. Layouts and live sessions do not survive restart; quitting ends all open and parked sessions. Detached processes follow shell behavior. Drag the sidebar edge or dividers between split terminals to resize them. Double-click a divider to restore its default size. Split proportions are kept per workspace during the session. Git panels and restoring live sessions across restarts are not implemented; the archive restores saved output with a fresh shell.

New panes and closed-terminal recovery track each session’s live working folder via both OSC 7 and macOS process inspection (`proc_pidinfo` / foreground process group), so changing directories works even when a shell does not emit OSC 7. Memory usage and sustained high-output workloads have not been benchmarked.

### Terminal tabs and dragging

Each top tab represents one shell. Split right (⌘ D) creates a new shell beside the active terminal, and Split below (⌘ ⇧ D) creates a new shell underneath it. Use the Split options chevron beside **Split**, right-click any tab in the sidebar, top bar, or terminal pane header bar (for **Rename terminal…**, split actions, recovery, and close), or run **Rename terminal…**, **Split terminal right**, **Split terminal below**, or **Stack split vertically / Place split side by side** in the command palette to manage terminals and side-by-side or stacked layouts (up to four terminals per split).

Drag tabs across the sidebar or top bar to reorder them. Drag a tab—or hold and drag directly from a terminal pane’s header bar—over the left, right, top, or bottom edge of another terminal pane to place its running session beside, above, or underneath that terminal. You can also drag a pane header or tab within the same split onto another pane’s edge to reposition it side-by-side or underneath without restarting its shell. Moving terminals preserves live shells and output. While dragging, the visible split rearranges live into the layout the drop would produce, with a highlight on the area the terminal will occupy (terminals are resized only once you release); positions that would leave the layout unchanged (such as the right half of the left pane when the dragged terminal is already on the right) are not offered. In splits with three or more terminals, dropping right at the outer edge of the split view places the terminal along that whole edge.

The sidebar and top tabs list the same terminals in the same order. Drag from either surface or from a pane header to reorder, rearrange splits, or unsplit; both lists stay synchronized. Holding a terminal briefly shows a compact icon-and-name label (plus the target direction while hovering a drop zone) that follows the pointer. Top tabs appear only while the sidebar is hidden, using the same terminal icons. Escape cancels dragging. ⌘ 1–9 follows the shared terminal order.

Split terminals share a bordered group in the sidebar and top tabs. Reordering within a group moves one tab; dragging to another group’s position moves the whole group, keeping its terminals together. Dragging onto a terminal pane moves the individual session into that split edge. Click a split group’s header (or navigate to it with arrows and press Enter, or run **Edit split group…** in the command palette) to rename the group, choose a preset accent or open **Custom color palette** to pick any color and tone for its border, header, and split panes, or switch its root layout between **Side by side** and **Stacked**. Leave the name blank to restore the default **Split** label, or pick **Default** to return to the theme’s neutral tones. Groups disappear when only one terminal remains.

To unsplit, drag a grouped terminal from the sidebar, top bar, or its own pane header onto **Drop to unsplit** in the sidebar (or the top bar when the sidebar is hidden). You can also use **Unsplit terminal** beside the pane’s close button (reachable with arrows and Enter) or from the tab’s right-click menu. The same shell and output are preserved; no process is restarted.
