# Atelier Terminal

[English](README.md) · [Español](README.es.md)

A minimal, keyboard-first macOS terminal with a black interface, workspaces, split panes, and local preferences. Inspired by the idea behind Midudev’s personal terminal; this is an independent implementation.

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

- Named workspaces and up to four independent shell panes per workspace.
- ANSI colors, Unicode, scrollback, interactive CLI programs, resizing, and Ctrl+C.
- Terminal search and native copy/paste.
- A hideable sidebar and separate terminal-text and app zoom preferences, saved locally.
- Keyboard navigation across workspaces, sidebar actions, toolbar actions, and pane controls.
- Confirmation before closing live panes and PTY cleanup on session or app exit.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| ⌘ T | New workspace in the active pane’s known folder |
| ⌘ D | Split workspace |
| ⌘ W | Close active pane, with confirmation for a live shell |
| ⌘ 1–9 | Switch workspace |
| ⌘ B | Hide/show sidebar |
| ⌘ F | Search terminal output |
| Enter / Shift+Enter in search | Next / previous match |
| ⌘ K | Clear terminal scrollback |
| ⌘ + or ⌘ = / ⌘ − | Zoom in / out |
| ⌘ 0 | Reset the current zoom mode |
| ⌘ , | Preferences |

### Focus and arrow navigation

Keyboard navigation is a core product requirement. While typing in a terminal, arrow keys belong to the shell or running program.

Click empty space outside the input to anchor navigation at the active workspace, or the active pane when the sidebar is hidden. The first arrow highlights that terminal; subsequent Down/Right presses move to the next control and Up/Left move back, wrapping through the visible controls. Enter activates the focused control. Enter on a workspace selects it and focuses its shell; Enter on a pane heading focuses that pane. Clicking a button starts navigation from that button. Mouse clicks clear the navigation highlight. Tab is also available.

In **Preferences**, Up/Down move between Font size, App zoom, and Done without changing values. Left/Right adjust the selected slider. Enter activates Done; Escape dismisses the dialog.

In the **close confirmation**, arrows switch between Keep open and Close terminal. Keep open is selected initially. Enter activates the selected button; Escape cancels.

### Zoom and sidebar

With focus inside terminal input, zoom shortcuts change terminal text across panes (10–24 px; reset to 12 px). After clicking outside, they zoom the whole interface (80–160% in 10% steps; reset to 100%). The two settings are saved separately and available in Preferences. Desktop zoom uses the native webview; the browser preview approximates it with CSS zoom.

Use the top-left sidebar button or ⌘ B to hide/show the sidebar. This choice is saved, and visible panes resize to use the available width.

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
| `src/style.css` | Compact black and grayscale interface |
| `src-tauri/src/main.rs` | PTY sessions, byte output, input, resizing, lifecycle |
| `src-tauri/tauri.conf.json` | Window, bundling, content-security policy |
| `src-tauri/capabilities/` | Desktop API permissions |

## Privacy and current limits

No app analytics, accounts, remote fonts, or telemetry. Commands you run can access the network normally. Shell history follows shell configuration; Atelier does not separately persist terminal output. Existing coding-agent CLIs can run in panes, but Atelier does not install or orchestrate agents.

Currently macOS-focused. Layouts and live sessions do not survive restart; quitting ends attached sessions. Detached processes follow shell behavior. Pane sizes are evenly distributed. Agent status, token accounting, Git panels, drag resizing, and session restoration are not implemented.

New panes inherit the known working folder: initially the starting folder, updated when the shell emits OSC 7. Without OSC 7, the original folder remains the fallback. Memory usage and sustained high-output workloads have not been benchmarked.
