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

- A unified macOS top bar with native window controls, workspace tabs, and toolbar actions. Drag the empty top-bar space to move the window.
- Named workspaces and up to four independent shell panes per workspace.
- ANSI colors, Unicode, scrollback, interactive CLI programs, resizing, and Ctrl+C.
- App-wide command palette (⌘ P / Ctrl+P on non-macOS, or the top-bar search button) to switch open terminals by name, create terminals, and jump to settings.
- In-terminal output search (⌘ F / Ctrl+F on non-macOS, or each terminal pane’s search button) and native copy/paste.
- A hideable sidebar and separate terminal-text and app zoom preferences, saved locally.
- Keyboard navigation across workspaces, sidebar actions, toolbar actions, and pane controls.
- Confirmation before closing live panes and PTY cleanup on session or app exit.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| ⌘ T | New workspace in the active pane’s known folder |
| ⌘ D | Split workspace |
| ⌘ W | Close active pane, with confirmation for a live shell |
| ⌘ 1–9 | Switch terminal in tab/sidebar order |
| ⌘ B | Hide/show sidebar |
| ⌘ P (Ctrl+P on non-macOS) | Open app-wide command palette (switch terminals, create terminals, jump to settings) |
| ⌘ F (Ctrl+F on non-macOS) | Search active terminal output |
| Enter / Shift+Enter in search | Next / previous match |
| ⌘ Delete (Backspace) | Send Ctrl+U to the focused shell to clear the command line (exact behavior follows shell bindings) |
| ⌘ K | Clear terminal scrollback |
| ⌘ + or ⌘ = / ⌘ − | Zoom in / out |
| ⌘ 0 | Reset the current zoom mode |
| ⌘ , | Preferences |

### Focus and arrow navigation

Keyboard navigation is a core product requirement. While typing in a terminal, arrow keys belong to the shell or running program.

Click empty space outside the input to anchor navigation at the active workspace, or the active pane when the sidebar is hidden. The first arrow highlights that terminal; subsequent Down/Right presses move to the next control and Up/Left move back, wrapping through the visible controls. Enter activates the focused control. Enter on a workspace selects it and focuses its shell; Enter on a pane heading focuses that pane. Clicking a button starts navigation from that button. Mouse clicks clear the navigation highlight. Tab is also available.

In the **command palette** (⌘ P / Ctrl+P on non-macOS), type to filter open terminals by name, create new terminals or splits, and jump directly to specific settings (such as Terminal font size, App zoom, sidebar visibility, or Keyboard shortcuts). Up/Down move through matches with wrap-around; Enter activates the highlighted result; Escape, clicking outside, or pressing ⌘ P again dismisses the palette and restores focus.

In **New workspace**, Up/Down cycle between Name, Starting folder, Cancel, and Create workspace without changing text. Left/Right edit text normally. Enter activates the focused button or submits from a field; Escape cancels.

In **Preferences**, Up/Down move between Font size, App zoom, and Done without changing values. Left/Right adjust the selected slider. Enter activates Done; Escape dismisses the dialog.

In the **close confirmation**, arrows switch between Keep open and Close terminal. Keep open is selected initially. Enter activates the selected button; Escape cancels.

### Zoom and sidebar

With focus inside terminal input, zoom shortcuts change terminal text across panes (10–24 px; reset to 12 px). After clicking outside, they zoom the whole interface (80–160% in 10% steps; reset to 100%). The two settings are saved separately and available in Preferences. Desktop zoom uses the native webview; the browser preview approximates it with CSS zoom. The top bar keeps a fixed height and clearance for the native macOS window buttons. In narrow layouts, toolbar actions show icons and tabs scroll to keep the selected tab visible.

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
| `src/palette.ts` | App-wide command palette search, filtering, and keyboard interaction |
| `src/style.css` | Compact black and grayscale interface |
| `src-tauri/src/main.rs` | PTY sessions, byte output, input, resizing, lifecycle |
| `src-tauri/tauri.conf.json` | Window, bundling, content-security policy |
| `src-tauri/capabilities/` | Desktop API permissions |

## Privacy and current limits

No app analytics, accounts, remote fonts, or telemetry. Commands you run can access the network normally. Shell history follows shell configuration; Atelier does not separately persist terminal output. Existing coding-agent CLIs can run in panes, but Atelier does not install or orchestrate agents.

Currently macOS-focused. Layouts and live sessions do not survive restart; quitting ends attached sessions. Detached processes follow shell behavior. Drag the sidebar edge or dividers between split terminals to resize them. Double-click a divider to restore its default size. Split proportions are kept per workspace during the session. Agent status, token accounting, Git panels, session restoration are not implemented.

New panes inherit the known working folder: initially the starting folder, updated when the shell emits OSC 7. Without OSC 7, the original folder remains the fallback. Memory usage and sustained high-output workloads have not been benchmarked.

### Terminal tabs and dragging

Each top tab represents one shell. Split (⌘ D) creates a new shell with its own tab in the current split view. Drag tabs left or right across the top bar to reorder them. Drag a tab over the left or right half of another terminal to move its running session into that split view (up to four terminals). The sidebar lists the same terminals as the top bar and indicates split membership. Moving tabs does not restart their shells.

The sidebar and top tabs list the same terminals in the same order. Drag from either surface to reorder or split; the other stays synchronized. Holding a terminal briefly shows a compact icon-and-name label that follows the pointer. Top tabs appear only while the sidebar is hidden, using the same terminal icons. A terminal already in the destination split cannot be added again. Escape cancels dragging. ⌘ 1–9 follows the shared terminal order.

Split terminals share a bordered group in the sidebar and top tabs. Reordering within a group moves one tab; dragging to another group’s position moves the whole group, keeping its terminals together. Dragging onto a terminal pane still moves the individual session into that split. Click a split group’s header (or navigate to it with arrows and press Enter, or run **Edit split group…** in the command palette) to rename the group or choose a color accent for its border, header, and split panes. Leave the name blank to restore the default **Split** label, or pick **Default** to return to grayscale. Groups disappear when only one terminal remains.

To unsplit, drag a grouped terminal onto **Drop to unsplit** in the sidebar (or the top bar when the sidebar is hidden). You can also use **Unsplit terminal** beside the pane’s close button, reachable with arrows and Enter. The same shell and output are preserved; no process is restarted.
