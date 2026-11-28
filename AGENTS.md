# Agent instructions

Applies to this entire repository. Read this file, both READMEs, and the relevant source before changing behavior. User instructions take precedence.

## Product priorities

1. Keyboard navigation and shortcuts are core functionality, not polish.
2. Preserve the minimal black/grayscale appearance, compact controls, and 12 px default terminal font. Do not add decorative branding, colorful UI accents, marketing copy, or unrelated features.
3. Preserve real shell behavior, process cleanup, privacy, and responsive resizing.

## Keyboard and focus contract

- While a terminal input is focused, arrows and ordinary input belong to xterm/the shell or running CLI. Do not globally intercept them for app navigation.
- Clicking empty space outside terminal input anchors navigation at the active workspace, or active pane if the sidebar is hidden. It must not jump to the plus button.
- The first arrow highlights the anchored terminal. Further Down/Right and Up/Left traverse visible, enabled controls in forward/reverse order, wrapping through workspaces, New workspace, Preferences, toolbar actions, and pane controls.
- Enter activates the focused control exactly once. Enter on a workspace selects it and focuses its shell. Enter on a pane heading focuses that pane.
- Mouse clicks clear the app navigation highlight. Arrow navigation shows a visible focus indicator. Tab and Shift+Tab must continue to work.
- New workspace: Up/Down cycle between Name, Starting folder, Cancel, and Create workspace without changing text; Left/Right preserve text editing; Enter activates the focused button or submits from a field; Escape cancels.
- Preferences: Up/Down move between controls without changing slider values; Left/Right adjust sliders; Enter activates Done; Escape dismisses.
- Close confirmation: arrows move between buttons; Keep open starts focused; Enter activates; Escape cancels without ending the session.
- Search and text fields keep normal editing behavior. Respect composition/IME input and modifier combinations. Dialog focus must stay within the dialog.
- Preserve all shortcuts documented in README.md. Cmd+plus and Cmd+equals both zoom in. Cmd+minus zooms out. Cmd+0 resets. Inside terminal input these affect terminal text; outside they affect the entire app. Keep these preferences independent.
- Cmd+B hides/restores the sidebar without losing access to its toggle or breaking navigation. Refit visible xterm panes and resize PTYs after layout/font/zoom changes.
- Account for macOS/WebKit focus behavior: pointer clicks do not reliably focus native HTML buttons. Keep explicit focus handling where required. Rendering sidebar items must preserve the intended keyboard focus.
- Avoid delayed callbacks stealing focus after the user has moved to another control. Do not make hidden/disabled controls keyboard destinations.

## Implementation rules

- Use TypeScript strict mode and existing xterm APIs. Keep PTY/process management in Rust and UI/focus state in the frontend.
- Preserve raw-byte output handling (UTF-8 can span reads), serialized input, paste chunking, shell configuration, dimensions validation, and process reaping/cleanup.
- Keep backend errors plain text when displaying them. Do not render shell output as application HTML.
- Keep the content-security policy and Tauri permissions narrowly scoped. Add permissions only for a concrete feature.
- No app telemetry, remote fonts, external assets, secrets, or automatic agent/network activity without explicit user direction.
- Do not change the user's shell dotfiles or global environment to work around application bugs.
- Keep changes focused. Do not add a dependency or rewrite working architecture without a specific reason. Commit lockfiles when dependencies change.
- Update README.md and README.es.md together when behavior, shortcuts, setup, or limits change.

## Validation and delivery

- Run `npm run build` for frontend changes. Run `npm run test:backend` and `cargo fmt --manifest-path src-tauri/Cargo.toml --check` when changing Rust.
- For keyboard/focus changes, exercise the actual controls with keyboard input using docs/keyboard-checklist.md. Verify focus location and action results, not just the build or static source.
- Browser preview does not run a shell. Mocks may test UI but must never be reported as real PTY/native validation. Keep test hooks out of production builds and remove temporary harnesses.
- Check desktop/macOS behavior when available. State any unverified native behavior honestly; do not claim a browser check proves it.
- Build `npm run desktop:build` when delivering an updated desktop app. Tell the user to quit and reopen the rebuilt app.
- Never commit node_modules, dist, target, generated schemas, credentials, shell history, terminal transcripts, or temporary screenshots/harnesses.
- Do not push, publish releases, change repository visibility, or send messages unless the user has authorized it. Do not force-push or discard user work.
- Report what changed, relevant checks, and any remaining limitations concisely.
