# Keyboard and focus verification

Use two workspaces and at least one split workspace. Confirm actual focus and visible results after each action. Run the UI checks in preview and, when available, the native macOS app. Shell checks require the native app.

## Navigation

- [ ] Unified top bar: arrows reach workspace tabs and actions; Enter selects a tab and focuses its terminal. Test with the sidebar visible and hidden.
- [ ] Native macOS: window controls share the top row without overlapping tabs at 80–160% app zoom; drag empty top-bar space and check minimize/fullscreen/close.

- [ ] Type inside a terminal: arrows reach the shell/CLI, not app navigation.
- [ ] Click empty toolbar/sidebar space: focus anchors to the active workspace, not plus.
- [ ] No navigation outline appears until an arrow is pressed; first arrow highlights the anchored terminal.
- [ ] Down/Right and Up/Left traverse every visible enabled control, including workspaces, New workspace, Settings, top-bar Command palette search, Split, Split options menu trigger, New, Recently closed menu trigger (only when enabled), pane headings, pane Find in terminal buttons, unsplit buttons, and close buttons; wrapping works.
- [ ] Enter on a workspace selects it and focuses its visible terminal. Enter on a pane heading focuses that pane.
- [ ] Enter on New workspace, Settings, Split, and New performs the selected action once. Enter on Split options opens the split menu and focuses its first item; Up/Down/Home/End move between Split right, Split below, and Stack vertically / Place side by side; Enter activates; Escape closes and returns focus to the trigger. Enter on Recently closed (when enabled) opens the recently closed menu and focuses its first item; Up/Down/Home/End move between closed terminals and Clear recently closed; Enter recovers the selected terminal or clears history; Escape closes and returns focus to the trigger.
- [ ] Sidebar footer: Down/Right from New workspace reaches each installed agent icon, then Archived. Keyboard focus on an agent icon shows its usage card; moving on hides it; Enter re-reads usage once. Hovering an icon shows the card and leaving hides it. Enter on Archived opens the archive with focus in its search field.
- [ ] Archived terminals: closing a terminal (live, ended, or the last one before quitting) adds it and updates the count; Up/Down wrap through entries while Left/Right edit the query; Enter restores the highlighted entry once (live session if still in Recently closed, otherwise saved output + fresh shell in its folder) and removes it; Cmd+Delete removes the highlighted entry only when the search field is empty; Clear archive needs a second press; Escape/backdrop/close button restore focus to the opener. Entries survive quitting and relaunching the desktop app.
- [ ] Tab/Shift+Tab work; mouse clicks clear the arrow-navigation highlight.
- [ ] Hidden sidebar: active pane becomes the anchor; toggle remains reachable; Cmd+B restores it.
- [ ] Resize, font changes, and zoom changes preserve focus and correctly refit visible panes.

## Dialogs and input fields

- [ ] Settings: Up/Down cycle Terminal font size, App zoom, Main color palette trigger (plus Reset when enabled, and Hue/Color/Tone sliders and Hex field when expanded), Agent status switch, Restore terminals on launch switch, and Done without changing values.
- [ ] Settings: Left/Right adjust only the focused slider (or edit Hex text, switch between Main color palette trigger and Reset, or turn Agent status off/on); Space or Enter toggles Agent status when focused; Enter toggles the color palette / activates Reset / activates Done; Escape collapses an open color palette when focused inside it, or dismisses the dialog. Main color updates surfaces, borders, text, xterm theme, and split accents live and persists across reload; Reset restores `#000000`. Agent status persists across reload and updates icons/status indicators live. Restore terminals on launch: Left/Right/Enter switch it with focus staying on it; when on, quitting and reopening restores terminal names, splits (direction and ratio), group names/colors, folders, and the active terminal with fresh shells; turning it off and relaunching starts a single fresh terminal.
- [ ] Cmd+W: Keep open has initial focus; all arrows switch buttons; Enter activates the focused button.
- [ ] Keep open and Escape preserve the live session; Close terminal hides only the selected pane and keeps its live session recoverable in Recently closed until cleared or app exit (Clear recently closed ends parked live sessions). Closing the last open terminal shows Close & quit confirmation when live (or quits immediately when ended) and closes the app instead of creating a new blank terminal.
- [ ] Command palette (`Cmd+P` on macOS / `Ctrl+P` on non-macOS, or top-bar search button via click or arrows + Enter): opens from terminal input and app chrome without triggering browser print; pressing `Cmd+P` again, `Escape`, close button, or clicking backdrop dismisses and restores previous focus.
- [ ] Command palette filtering & actions: Up/Down wrap through results while Left/Right edit query normally; Enter switches to matching open terminals by name, creates new terminals/workspaces/splits, and jumps directly to focused settings in Settings (`Terminal font size`, `App zoom`, `Main color`, `Keyboard shortcuts`), resets font/zoom/main color, or toggles sidebar.
- [ ] In-terminal search (`Cmd+F` / `Ctrl+F` on non-macOS, or each terminal pane's header search button via click or arrows + Enter) remains strictly for searching inside that terminal pane's output and activates the selected pane in splits.
- [ ] Search input supports ordinary editing, Enter/Shift+Enter navigation, and Escape dismissal.
- [ ] New workspace: Up/Down cycle Name, Starting folder, Cancel, Create workspace without editing text; wrapping works. Left/Right preserve cursor editing; Enter activates Cancel/Create or submits from a field; Escape cancels. Custom name is used verbatim with no appended number, and empty or duplicate open-terminal names show an inline error and keep focus in Name.
- [ ] Rename terminal: right-click any sidebar tab, top tab, or terminal pane header bar (`.pane-header`), or run `Rename terminal…` in Command palette. Verify Rename dialog opens with current name selected; Up/Down cycle Name, Cancel, and Rename without editing text; Left/Right edit text in Name or switch between Cancel and Rename; Enter submits or activates the focused button; Escape or backdrop click cancels without changes; empty or duplicate names (case-insensitive against other open terminals) show an inline error while renaming the same terminal (including case changes) succeeds and updates sidebar, top tabs, pane header, and Command palette.
- [ ] Dialog controls keep focus within the modal; focus returns to a usable location on dismissal.

## Shortcuts and shells

- [ ] Cmd+Delete (Backspace) sends Ctrl+U exactly once per keydown to the focused shell; plain Backspace still deletes one character, and text fields retain native editing.

- [ ] Cmd+T, Shift+T, D, Shift+D, W, 1–9, B, F, K, comma work from the documented contexts. Verify `⌘ D` splits to the side, `⌘ ⇧ D` splits below (under the active tab), and `⌘ ⇧ T` (`Ctrl+Shift+T` on non-macOS) recovers the most recently closed terminal (resuming its live shell/CLI in the exact folder and spot, scroll position, name, and split placement/group if the split still exists — or restoring transcript + fresh shell in its last folder if the process already exited) without firing behind an open modal dialog.
- [ ] Cmd+plus and Cmd+equals zoom in; Cmd+minus zooms out; Cmd+0 resets.
- [ ] Inside input: only text size changes. Outside: whole app zoom changes. Settings remain separate and persist on restart.
- [ ] Real shell: Up/Down recall history, Left/Right edit a command, Ctrl+C interrupts, Tab completion works.
- [ ] Real interactive CLI: navigation, Unicode output, pasting, resizing, and pane/session closure work.

Record which environment was tested and any checks not performed. Do not present mock-shell checks as native shell verification.

- At 80%, 100%, and 160% app zoom, check the top bar remains 44 macOS points tall with 88 points reserved for native window controls. At 720 px window width, verify toolbar actions remain visible and the active tab scrolls into view when tabs overflow. Check native traffic lights separately in the desktop app.

- Drag the sidebar edge and split dividers with 2, 3, and 4 panes; verify terminal columns/rows refit and shell output remains usable. Check both zoom limits, minimum sizes, releasing outside the pane, double-click reset, and preserving ratios while switching workspaces.

- Split creates one new terminal and one new top tab. Reorder tabs by dragging left/right, then use arrows and Enter to focus the matching terminal. Move a terminal between split views and verify its existing session/output survives, closing affects only that terminal, and divider resizing still works.

- Drag from the sidebar, top bar, and each terminal pane's own header bar (`.pane-header` / `.pane-heading`, excluding action buttons): verify matching order and selected terminal, a pointer-following preview with direction hint on hold (180 ms) or drag, 4-way split drop highlights (left, right, top/above, bottom/below) including repositioning a pane inside an existing split onto a sibling pane's edge, dragging a pane header to `Drop to unsplit` (in both sidebar visible and hidden modes), short clicks on `.pane-heading` still focusing the terminal, short clicks on empty `.pane-header` space still anchoring keyboard navigation, action buttons (Find, Unsplit, Close) unaffected, no drop highlight when hovering over itself or a full 4-pane split, Escape/cancel cleanup, and no accidental selection after dropping. Verify ⌘ 1–9 matches the shared order after reordering.
- Right-click any tab (sidebar or top bar) or pane header bar (`.pane-header`): verify Tab context menu opens at the pointer with Rename terminal…, Split right, Split below, orientation flip / Edit split group / Unsplit (when split), and Close terminal; verify Up/Down/Enter/Escape work inside the menu and restore focus on Escape.

- Split members share one group in both navigation surfaces. Check arrow/Enter navigation inside groups, shared shortcut order after dragging a group, and removal of the group wrapper when only one terminal remains.
- Split group rename, color & layout: reach a split group header button via click, arrows + Enter (both sidebar and top-tabs modes), or Command palette (`Edit split group…`). Verify Up/Down cycle Name, Color swatch group, Custom color palette trigger (and Hue/Color/Tone sliders and Hex input when expanded), Layout radiogroup (Side by side / Stacked), Cancel, and Save without editing text or changing selections; Left/Right edit text in Name or Hex, cycle presets in Color, adjust sliders in the custom color palette, and toggle Side by side / Stacked in Layout; Enter toggles the custom color palette on its trigger or submits from Name, Color, Layout, or Save; Escape collapses an open custom color palette when focused inside it, or cancels without changes (as does backdrop click); custom name, preset or custom palette color, and layout appear in sidebar, top tabs, split panes, and Command palette, and clear when unsplit down to one pane.

- Unsplit from 2/3/4 panes using the navigation drop zone and the pane button (arrows/Enter). Check both sidebar modes, unchanged session/output, repaired source layout, independent destination, synchronized order, hidden unsplit button for single panes, and Escape leaving the layout unchanged. Verify live processes in desktop macOS separately from browser preview.
