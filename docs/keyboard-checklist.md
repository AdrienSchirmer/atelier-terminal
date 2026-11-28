# Keyboard and focus verification

Use two workspaces and at least one split workspace. Confirm actual focus and visible results after each action. Run the UI checks in preview and, when available, the native macOS app. Shell checks require the native app.

## Navigation

- [ ] Type inside a terminal: arrows reach the shell/CLI, not app navigation.
- [ ] Click empty toolbar/sidebar space: focus anchors to the active workspace, not plus.
- [ ] No navigation outline appears until an arrow is pressed; first arrow highlights the anchored terminal.
- [ ] Down/Right and Up/Left traverse every visible enabled control, including workspaces, New workspace, Preferences, search, Split, New, pane headings, and close buttons; wrapping works.
- [ ] Enter on a workspace selects it and focuses its visible terminal. Enter on a pane heading focuses that pane.
- [ ] Enter on New workspace, Preferences, Split, and New performs the selected action once.
- [ ] Tab/Shift+Tab work; mouse clicks clear the arrow-navigation highlight.
- [ ] Hidden sidebar: active pane becomes the anchor; toggle remains reachable; Cmd+B restores it.
- [ ] Resize, font changes, and zoom changes preserve focus and correctly refit visible panes.

## Dialogs and input fields

- [ ] Preferences: Up/Down cycle Font size, App zoom, Done without changing values.
- [ ] Preferences: Left/Right adjust only the focused slider; Enter activates Done; Escape dismisses.
- [ ] Cmd+W: Keep open has initial focus; all arrows switch buttons; Enter activates the focused button.
- [ ] Keep open and Escape preserve the live session; Close terminal ends only the selected session.
- [ ] Search input supports ordinary editing, Enter/Shift+Enter navigation, and Escape dismissal.
- [ ] New workspace fields support text editing without app arrow interception; validation and submission work.
- [ ] Dialog controls keep focus within the modal; focus returns to a usable location on dismissal.

## Shortcuts and shells

- [ ] Cmd+T, D, W, 1–9, B, F, K, comma work from the documented contexts.
- [ ] Cmd+plus and Cmd+equals zoom in; Cmd+minus zooms out; Cmd+0 resets.
- [ ] Inside input: only text size changes. Outside: whole app zoom changes. Preferences remain separate and persist on restart.
- [ ] Real shell: Up/Down recall history, Left/Right edit a command, Ctrl+C interrupts, Tab completion works.
- [ ] Real interactive CLI: navigation, Unicode output, pasting, resizing, and pane/session closure work.

Record which environment was tested and any checks not performed. Do not present mock-shell checks as native shell verification.
