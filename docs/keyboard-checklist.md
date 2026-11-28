# Keyboard and focus verification

Use two workspaces and at least one split workspace. Confirm actual focus and visible results after each action. Run the UI checks in preview and, when available, the native macOS app. Shell checks require the native app.

## Navigation

- [ ] Unified top bar: arrows reach workspace tabs and actions; Enter selects a tab and focuses its terminal. Test with the sidebar visible and hidden.
- [ ] Native macOS: window controls share the top row without overlapping tabs at 80–160% app zoom; drag empty top-bar space and check minimize/fullscreen/close.

- [ ] Type inside a terminal: arrows reach the shell/CLI, not app navigation.
- [ ] Click empty toolbar/sidebar space: focus anchors to the active workspace, not plus.
- [ ] No navigation outline appears until an arrow is pressed; first arrow highlights the anchored terminal.
- [ ] Down/Right and Up/Left traverse every visible enabled control, including workspaces, New workspace, Preferences, top-bar Command palette search, Split, New, pane headings, pane Find in terminal buttons, unsplit buttons, and close buttons; wrapping works.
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
- [ ] Command palette (`Cmd+P` on macOS / `Ctrl+P` on non-macOS, or top-bar search button via click or arrows + Enter): opens from terminal input and app chrome without triggering browser print; pressing `Cmd+P` again, `Escape`, close button, or clicking backdrop dismisses and restores previous focus.
- [ ] Command palette filtering & actions: Up/Down wrap through results while Left/Right edit query normally; Enter switches to matching open terminals by name, creates new terminals/workspaces/splits, and jumps directly to focused settings in Preferences (`Terminal font size`, `App zoom`, `Keyboard shortcuts`) or toggles sidebar.
- [ ] In-terminal search (`Cmd+F` / `Ctrl+F` on non-macOS, or each terminal pane's header search button via click or arrows + Enter) remains strictly for searching inside that terminal pane's output and activates the selected pane in splits.
- [ ] Search input supports ordinary editing, Enter/Shift+Enter navigation, and Escape dismissal.
- [ ] New workspace: Up/Down cycle Name, Starting folder, Cancel, Create workspace without editing text; wrapping works. Left/Right preserve cursor editing; Enter activates Cancel/Create or submits from a field; Escape cancels. Validation still works.
- [ ] Dialog controls keep focus within the modal; focus returns to a usable location on dismissal.

## Shortcuts and shells

- [ ] Cmd+Delete (Backspace) sends Ctrl+U exactly once per keydown to the focused shell; plain Backspace still deletes one character, and text fields retain native editing.

- [ ] Cmd+T, D, W, 1–9, B, F, K, comma work from the documented contexts.
- [ ] Cmd+plus and Cmd+equals zoom in; Cmd+minus zooms out; Cmd+0 resets.
- [ ] Inside input: only text size changes. Outside: whole app zoom changes. Preferences remain separate and persist on restart.
- [ ] Real shell: Up/Down recall history, Left/Right edit a command, Ctrl+C interrupts, Tab completion works.
- [ ] Real interactive CLI: navigation, Unicode output, pasting, resizing, and pane/session closure work.

Record which environment was tested and any checks not performed. Do not present mock-shell checks as native shell verification.

- At 80%, 100%, and 160% app zoom, check the top bar remains 44 macOS points tall with 88 points reserved for native window controls. At 720 px window width, verify toolbar actions remain visible and the active tab scrolls into view when tabs overflow. Check native traffic lights separately in the desktop app.

- Drag the sidebar edge and split dividers with 2, 3, and 4 panes; verify terminal columns/rows refit and shell output remains usable. Check both zoom limits, minimum sizes, releasing outside the pane, double-click reset, and preserving ratios while switching workspaces.

- Split creates one new terminal and one new top tab. Reorder tabs by dragging left/right, then use arrows and Enter to focus the matching terminal. Move a terminal between split views and verify its existing session/output survives, closing affects only that terminal, and divider resizing still works.

- Drag from both the sidebar and top bar: verify matching order and selected terminal, a pointer-following preview on hold, no drop highlight for an existing split member or full split, Escape/cancel cleanup, and no accidental selection after dropping. Verify ⌘ 1–9 matches the shared order after reordering.

- Split members share one group in both navigation surfaces. Check arrow/Enter navigation inside groups, shared shortcut order after dragging a group, and removal of the group wrapper when only one terminal remains.
- Split group rename & color: reach a split group header button via click, arrows + Enter (both sidebar and top-tabs modes), or Command palette (`Edit split group…`). Verify Up/Down cycle Name, Color swatch group, Cancel, and Save without editing text or changing color; Left/Right edit text in Name and cycle/select colors in the Color radiogroup; Enter submits from Name, Color, or Save; Escape or backdrop click cancels without changes; custom name and color appear in sidebar, top tabs, split panes, and Command palette, and clear when unsplit down to one pane.

- Unsplit from 2/3/4 panes using the navigation drop zone and the pane button (arrows/Enter). Check both sidebar modes, unchanged session/output, repaired source layout, independent destination, synchronized order, hidden unsplit button for single panes, and Escape leaving the layout unchanged. Verify live processes in desktop macOS separately from browser preview.
