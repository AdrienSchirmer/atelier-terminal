import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import '@xterm/xterm/css/xterm.css';
import './style.css';
import { createCommandPalette, type PaletteItem } from './palette';

type SessionInfo = { id: number; shell: string; cwd: string };
type TerminalEvent = { type: 'output'; data: number[] } | { type: 'exit'; data: number | null } | { type: 'error'; data: string };
type Pane = {
  key: string; tabName: string; rehome: (owner: Workspace) => void; terminal: Terminal; fit: FitAddon; search: SearchAddon;
  element: HTMLElement; observer: ResizeObserver; info?: SessionInfo;
  status: 'starting' | 'running' | 'ended' | 'error' | 'preview';
  title: string; cwd: string; disposed: boolean; ready: Promise<void>;
};
type SplitColorId = 'default' | 'red' | 'amber' | 'green' | 'cyan' | 'blue' | 'purple' | 'rose';
type SplitColorOption = { id: SplitColorId; label: string; accent?: string };
const SPLIT_COLORS: SplitColorOption[] = [
  { id: 'default', label: 'Default' },
  { id: 'red', label: 'Red', accent: '#e69494' },
  { id: 'amber', label: 'Amber', accent: '#dbbd87' },
  { id: 'green', label: 'Green', accent: '#a6c7a0' },
  { id: 'cyan', label: 'Cyan', accent: '#91c5c9' },
  { id: 'blue', label: 'Blue', accent: '#8db5dc' },
  { id: 'purple', label: 'Purple', accent: '#bba8d6' },
  { id: 'rose', label: 'Rose', accent: '#dfa0be' },
];
type Workspace = {
  key: string; name: string; cwd: string; panes: Pane[]; activePane: string; element: HTMLElement;
  groupName?: string; groupColor?: SplitColorId;
};

const desktop = isTauri();
const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
const formatShortcut = (key: string) => (isMac ? `⌘ ${key}` : `Ctrl+${key}`);
const hasPrimaryModifier = (event: KeyboardEvent) =>
  isMac ? (event.metaKey && !event.ctrlKey) : (event.ctrlKey && !event.metaKey);
const workspaces: Workspace[] = [];
let activeWorkspace = '';
let workspaceCount = 0;
let terminalCount = 0;
const terminalOrder: string[] = [];
let draggingTerminal = false;
const FONT_SIZE_KEY = 'atelier.fontSize.v2';
const APP_ZOOM_KEY = 'atelier.appZoom';
const SIDEBAR_HIDDEN_KEY = 'atelier.sidebarHidden';
let sidebarHidden = localStorage.getItem(SIDEBAR_HIDDEN_KEY) === 'true';
let appZoom = Math.min(1.6, Math.max(0.8, Number(localStorage.getItem(APP_ZOOM_KEY)) || 1));
let appliedAppZoom = 1;
let zoomUpdates = Promise.resolve();
let zoomScope: 'terminal' | 'app' = 'terminal';
// Apply the compact default once; keep subsequent user adjustments.
let fontSize = Math.min(24, Math.max(10, Number(localStorage.getItem(FONT_SIZE_KEY)) || Math.min(12, Number(localStorage.getItem('atelier.fontSize')) || 12)));
let toastTimer: ReturnType<typeof setTimeout>;

const icons: Record<string, string> = {
  terminal: '<path d="m5 6 5 6-5 6m8 0h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  split: '<path d="M8 4H3v16h5m8-16h5v16h-5M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3"/>',
  unsplit: '<path d="M10 4H4v16h16v-6M14 3h7v7m0-7L10 14"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  folder: '<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11H3Z"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
  arrow: '<path d="m8 5 7 7-7 7"/>',
  edit: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
};
const icon = (name: string) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
    <header class="toolbar" data-tauri-drag-region><div class="window-controls-space" data-tauri-drag-region aria-hidden="true"></div><div class="titlebar-sidebar"><button id="toggle-sidebar" class="icon-button" title="Hide sidebar (⌘ B)" aria-label="Hide sidebar" aria-controls="sidebar" aria-expanded="true">${icon('sidebar')}</button></div><nav id="top-tabs" aria-label="Terminal tabs"></nav><div class="titlebar-drag-space" data-tauri-drag-region></div><div class="tools"><button id="command-palette" class="icon-button" title="Command palette (${formatShortcut('P')})" aria-label="Command palette" aria-haspopup="dialog">${icon('search')}</button><button id="split" class="toolbar-button" aria-label="Split terminal" title="Split terminal (⌘ D)">${icon('split')}<span>Split</span></button><button id="new-tab" class="toolbar-button" aria-label="New terminal workspace" title="New workspace (⌘ T)">${icon('plus')}<span>New</span></button><button id="settings" class="icon-button" title="Preferences (⌘ ,)" aria-label="Preferences">${icon('settings')}</button></div></header>
  <aside id="sidebar" class="sidebar">
    <div class="sidebar-label"><span>Terminals</span><button id="add-workspace" class="icon-button" title="New workspace" aria-label="New workspace">${icon('plus')}</button></div>
    <nav id="workspaces" aria-label="Terminals"></nav>
    <button id="new-workspace" class="new-workspace">${icon('plus')}<span>New workspace</span><kbd>⌘ T</kbd></button>
  </aside>
  <main>

    <div id="search-bar" class="search-bar" hidden><label for="search-input">Find in terminal</label><input id="search-input" placeholder="Search output…" autocomplete="off"/><span id="search-result" role="status"></span><button id="search-prev" title="Previous match" aria-label="Previous match">↑</button><button id="search-next" title="Next match" aria-label="Next match">↓</button><button id="search-close" class="icon-button" aria-label="Close search">${icon('close')}</button></div>
    <section id="stage" aria-label="Terminal panes"></section>
  </main>
  <div id="toast" role="status" hidden></div>
  <dialog id="palette-dialog" closedby="any" aria-labelledby="palette-title">
    <h1 id="palette-title" class="visually-hidden">Command palette</h1>
    <div class="palette-header">
      <span class="palette-search-icon">${icon('search')}</span>
      <label for="palette-input" class="visually-hidden">Search terminals, actions, and settings</label>
      <input id="palette-input" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="palette-list" placeholder="Search terminals, actions, or settings…" autocomplete="off" spellcheck="false" autofocus/>
      <button id="palette-close" type="button" class="icon-button" aria-label="Close command palette" title="Close (Esc)">${icon('close')}</button>
    </div>
    <div id="palette-list" class="palette-list" role="listbox" aria-label="Command palette results"></div>
    <span id="palette-status" class="visually-hidden" role="status" aria-live="polite"></span>
    <div class="palette-footer" aria-hidden="true"><span>↑↓ navigate</span><span>↵ select</span><span>Esc close</span></div>
  </dialog>
  <dialog id="workspace-dialog"><form id="workspace-form"><h1>New workspace</h1><label for="workspace-name">Name</label><input id="workspace-name" required maxlength="40" placeholder="My project"/><label for="workspace-folder">Starting folder</label><input id="workspace-folder" placeholder="~" value="~" spellcheck="false"/><p class="field-hint">Use an absolute path or ~/your-project.</p><div class="dialog-actions"><button type="button" data-dismiss>Cancel</button><button class="primary" type="submit">Create workspace ${icon('arrow')}</button></div></form></dialog>
  <dialog id="split-group-dialog" closedby="any" aria-labelledby="split-group-title"><form id="split-group-form"><h1 id="split-group-title">Split group</h1><label for="split-group-name">Name</label><input id="split-group-name" maxlength="40" placeholder="Split" autocomplete="off" autofocus/><p class="field-hint">Leave blank to use the default Split label.</p><fieldset class="color-fieldset"><legend>Color <output id="split-group-color-value">Default</output></legend><div id="split-group-colors" class="color-swatches" role="radiogroup" aria-label="Split group color"></div></fieldset><p class="field-hint">↑ / ↓ move between options. ← / → choose a color.</p><div class="dialog-actions"><button type="button" data-dismiss>Cancel</button><button class="primary" type="submit">Save ${icon('arrow')}</button></div></form></dialog>
  <dialog id="preferences-dialog"><h1>Preferences</h1><p class="field-hint">↑ / ↓ move between options. ← / → adjust a slider.</p><label for="font-size">Terminal font size <output id="font-size-value">${fontSize} px</output></label><input id="font-size" type="range" min="10" max="24" value="${fontSize}"/><label for="app-zoom">App zoom <output id="app-zoom-value">${Math.round(appZoom * 100)}%</output></label><input id="app-zoom" type="range" min="80" max="160" step="10" value="${Math.round(appZoom * 100)}"/><p class="field-hint">⌘ + / − changes text inside a terminal. Click outside to zoom the whole app. ⌘ 0 resets the selected zoom.</p><div id="preferences-shortcuts" class="shortcut-list"><span>Command palette</span><kbd>${formatShortcut('P')}</kbd><span>New workspace</span><kbd>⌘ T</kbd><span>Split terminal</span><kbd>⌘ D</kbd><span>Close pane</span><kbd>⌘ W</kbd><span>Find in terminal</span><kbd>${formatShortcut('F')}</kbd><span>Toggle sidebar</span><kbd>⌘ B</kbd><span>Switch terminal</span><kbd>⌘ 1–9</kbd><span>Clear scrollback</span><kbd>⌘ K</kbd><span>Zoom in / out</span><kbd>⌘ + / −</kbd><span>Reset zoom</span><kbd>⌘ 0</kbd></div><p class="field-hint">Uses your login shell and its existing configuration. Preferences stay on this device.</p><div class="dialog-actions"><button class="primary" data-dismiss>Done</button></div></dialog>
  <dialog id="close-dialog"><h1>Close this terminal?</h1><p>This ends the shell and may interrupt commands running in this pane.</p><div class="dialog-actions"><button data-dismiss>Keep open</button><button id="confirm-close" class="danger">Close terminal</button></div></dialog>
`;

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const current = () => workspaces.find(workspace => workspace.key === activeWorkspace);
const activePane = () => current()?.panes.find(pane => pane.key === current()?.activePane);
function toast(message: string) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4500);
}
function focusTerminal() { activePane()?.terminal.focus(); }
function shortPath(path: string) { return path.replace(/^\/Users\/[^/]+(?=\/|$)/, '~'); }

function splitGroupDisplayName(workspace: Workspace) {
  return workspace.groupName?.trim() || 'Split';
}
function splitColorInfo(color?: SplitColorId): SplitColorOption {
  return SPLIT_COLORS.find(option => option.id === color) ?? SPLIT_COLORS[0];
}
function syncWorkspaceGroupState(workspace: Workspace) {
  if (workspace.panes.length < 2) {
    workspace.groupName = undefined;
    workspace.groupColor = undefined;
    delete workspace.element.dataset.groupColor;
    return;
  }
  if (workspace.groupColor && workspace.groupColor !== 'default') {
    workspace.element.dataset.groupColor = workspace.groupColor;
  } else {
    delete workspace.element.dataset.groupColor;
  }
}

function setSidebarHidden(hidden: boolean) {
  sidebarHidden = hidden;
  const sidebar = $('#sidebar');
  const toggle = $('#toggle-sidebar');
  // Transfer focus to the visible navigation when its counterpart disappears.
  const focusedKey = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.tabKey : undefined;
  const focusedGroupKey = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.groupKey : undefined;
  if ((hidden && sidebar.contains(document.activeElement)) || (!hidden && $('#top-tabs').contains(document.activeElement))) toggle.focus();
  sidebar.hidden = hidden;
  app.classList.toggle('sidebar-hidden', hidden);
  if (focusedKey) document.querySelector<HTMLButtonElement>(`${hidden ? '#top-tabs' : '#workspaces'} [data-tab-key="${focusedKey}"]`)?.focus();
  else if (focusedGroupKey) document.querySelector<HTMLButtonElement>(`${hidden ? '#top-tabs' : '#workspaces'} [data-group-key="${focusedGroupKey}"]`)?.focus();
  toggle.setAttribute('aria-expanded', String(!hidden));
  toggle.setAttribute('aria-label', hidden ? 'Show sidebar' : 'Hide sidebar');
  toggle.title = `${hidden ? 'Show' : 'Hide'} sidebar (⌘ B)`;
  localStorage.setItem(SIDEBAR_HIDDEN_KEY, String(hidden));
  // Each pane's ResizeObserver refits its terminal and updates the PTY size.
}

function updateChrome() {
  const workspace = current();
  $('#split').toggleAttribute('disabled', !workspace || workspace.panes.length >= 4);
  for (const item of workspaces) {
    for (const itemPane of item.panes) {
      itemPane.element.classList.toggle('is-active', itemPane.key === item.activePane);
      itemPane.element.querySelector<HTMLButtonElement>('.unsplit-pane')!.hidden = item.panes.length < 2;
    }
  }
  renderSidebar();
}

// Keep split members contiguous in both navigation surfaces and shortcuts.
function normalizeTerminalOrder() {
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const key of terminalOrder) {
    const owner = workspaces.find(item => item.panes.some(pane => pane.key === key));
    if (!owner || seen.has(owner.key)) continue;
    seen.add(owner.key);
    ordered.push(...terminalOrder.filter(id => owner.panes.some(pane => pane.key === id)));
  }
  terminalOrder.splice(0, terminalOrder.length, ...ordered);
}
function reorderTerminal(key: string, targetKey: string, before: boolean) {
  const source = workspaces.find(item => item.panes.some(pane => pane.key === key));
  const target = workspaces.find(item => item.panes.some(pane => pane.key === targetKey));
  if (!source || !target) return;
  const moving = source === target ? [key] : terminalOrder.filter(id => source.panes.some(pane => pane.key === id));
  const remaining = terminalOrder.filter(id => !moving.includes(id));
  const targets = source === target ? [targetKey] : remaining.filter(id => target.panes.some(pane => pane.key === id));
  const index = before ? remaining.indexOf(targets[0]) : remaining.indexOf(targets[targets.length - 1]) + 1;
  remaining.splice(index, 0, ...moving);
  terminalOrder.splice(0, terminalOrder.length, ...remaining);
}
function navigationGroup(parent: HTMLElement, owner: Workspace, groups: Map<string, HTMLElement>, horizontal: boolean) {
  if (owner.panes.length < 2) return parent;
  let group = groups.get(owner.key);
  if (!group) {
    const displayName = splitGroupDisplayName(owner);
    const color = splitColorInfo(owner.groupColor);
    group = document.createElement('div');
    group.className = `split-navigation-group ${horizontal ? 'horizontal' : 'vertical'}`;
    if (color.id !== 'default') group.dataset.groupColor = color.id;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', `${displayName} · split · ${owner.panes.length} terminals`);
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'split-group-label';
    label.dataset.groupKey = owner.key;
    label.title = `${displayName} · ${owner.panes.length} terminals · Click to rename or change color`;
    label.setAttribute('aria-label', `Edit split group ${displayName} (${owner.panes.length} terminals, ${color.label} color)`);
    if (color.id !== 'default') {
      const swatch = document.createElement('span');
      swatch.className = 'split-group-swatch';
      swatch.setAttribute('aria-hidden', 'true');
      label.append(swatch);
    }
    label.insertAdjacentHTML('beforeend', icon('split'));
    if (!horizontal) {
      const nameSpan = document.createElement('span');
      nameSpan.className = 'split-group-name';
      nameSpan.textContent = displayName;
      const countSpan = document.createElement('span');
      countSpan.className = 'split-group-count';
      countSpan.textContent = `· ${owner.panes.length}`;
      const editSpan = document.createElement('span');
      editSpan.className = 'split-group-edit';
      editSpan.setAttribute('aria-hidden', 'true');
      editSpan.innerHTML = icon('edit');
      label.append(nameSpan, countSpan, editSpan);
    } else if (owner.groupName?.trim()) {
      const nameSpan = document.createElement('span');
      nameSpan.className = 'split-group-name';
      nameSpan.textContent = displayName;
      label.append(nameSpan);
    }
    label.onclick = () => openSplitGroupDialog(owner);
    group.append(label);
    parent.append(group);
    groups.set(owner.key, group);
  }
  return group;
}

function renderSidebar() {
  const tabs = $('#top-tabs');
  const focusedTab = document.activeElement instanceof HTMLElement && tabs.contains(document.activeElement) ? document.activeElement.dataset.tabKey : undefined;
  const focusedTopGroup = document.activeElement instanceof HTMLElement && tabs.contains(document.activeElement) ? document.activeElement.dataset.groupKey : undefined;
  if (draggingTerminal) return;
  normalizeTerminalOrder();
  tabs.replaceChildren();
  const topGroups = new Map<string, HTMLElement>();
  const sideGroups = new Map<string, HTMLElement>();
  const allPanes = workspaces.flatMap(workspace => workspace.panes);
  for (const key of terminalOrder) {
    const pane = allPanes.find(item => item.key === key);
    if (!pane) continue;
    const selected = pane.key === activePane()?.key;
    const tab = document.createElement('button');
    tab.className = `top-tab ${selected ? 'selected' : ''}`;
    tab.dataset.tabKey = pane.key;
    tab.setAttribute('aria-current', selected ? 'page' : 'false');
    tab.innerHTML = `${icon('terminal')}<span class="tab-name"></span>`;
    tab.querySelector('.tab-name')!.textContent = pane.tabName;
    tab.title = `${pane.tabName} · drag to reorder or to a terminal's left/right edge to split`;
    tab.onclick = () => { selectTerminal(pane.key, false); };
    installTabDrag(tab, pane);
    const owner = workspaces.find(item => item.panes.includes(pane))!;
    navigationGroup(tabs, owner, topGroups, true).append(tab);
    if (pane.key === focusedTab) tab.focus();
  }
  if (focusedTopGroup) tabs.querySelector<HTMLButtonElement>(`[data-group-key="${focusedTopGroup}"]`)?.focus();
  const visibleTab = Array.from(tabs.querySelectorAll<HTMLButtonElement>('button')).find(tab =>
    focusedTopGroup ? tab.dataset.groupKey === focusedTopGroup : tab.dataset.tabKey === (focusedTab || activePane()?.key)
  );
  visibleTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  const nav = $('#workspaces');
  const focusedKey = document.activeElement instanceof HTMLElement && nav.contains(document.activeElement) ? document.activeElement.dataset.tabKey : undefined;
  const focusedSideGroup = document.activeElement instanceof HTMLElement && nav.contains(document.activeElement) ? document.activeElement.dataset.groupKey : undefined;
  nav.replaceChildren();
  for (const [index, key] of terminalOrder.entries()) {
    const pane = allPanes.find(item => item.key === key);
    if (!pane) continue;
    const owner = workspaces.find(item => item.panes.includes(pane))!;
    const button = document.createElement('button');
    button.dataset.tabKey = key;
    button.className = `workspace-item ${key === activePane()?.key ? 'selected' : ''}`;
    button.setAttribute('aria-current', key === activePane()?.key ? 'page' : 'false');
    button.innerHTML = `<span class="workspace-icon">${icon('terminal')}</span><span class="workspace-copy"><span class="workspace-name"></span></span><span class="workspace-number"></span>`;
    button.querySelector('.workspace-name')!.textContent = pane.tabName;
    button.querySelector('.workspace-number')!.textContent = index < 9 ? `${index + 1}` : '';
    button.title = `${pane.tabName} · ${owner.panes.length > 1 ? splitGroupDisplayName(owner) : owner.name}`;
    button.onclick = () => { selectTerminal(key, false); $('#workspaces').querySelector<HTMLButtonElement>(`[data-tab-key="${key}"]`)?.focus(); };
    installTabDrag(button, pane);
    navigationGroup(nav, owner, sideGroups, false).append(button);
    if (key === focusedKey) button.focus();
  }
  if (focusedSideGroup) nav.querySelector<HTMLButtonElement>(`[data-group-key="${focusedSideGroup}"]`)?.focus();
}

function selectTerminal(key: string, focusInput = true) {
  const workspace = workspaces.find(item => item.panes.some(pane => pane.key === key));
  if (!workspace) return;
  workspace.activePane = key;
  selectWorkspace(workspace.key, focusInput);
  if (!focusInput) $(sidebarHidden ? '#top-tabs' : '#workspaces').querySelector<HTMLButtonElement>(`[data-tab-key="${key}"]`)?.focus();
}
function moveTerminal(pane: Pane, target: Pane, before: boolean) {
  const source = workspaces.find(item => item.panes.includes(pane));
  const destination = workspaces.find(item => item.panes.includes(target));
  if (!source || !destination || source === destination) return;
  if (source !== destination && destination.panes.length >= 4) { toast('A split view supports up to four terminals.'); return; }
  source.panes = source.panes.filter(item => item !== pane);
  destination.panes.splice(destination.panes.indexOf(target) + (before ? 0 : 1), 0, pane);
  pane.rehome(destination);
  if (source.activePane === pane.key) source.activePane = source.panes[0]?.key || '';
  destination.activePane = pane.key;
  for (const workspace of new Set([source, destination])) {
    workspace.panes.forEach(item => workspace.element.append(item.element));
    workspace.element.dataset.count = String(workspace.panes.length);
    syncWorkspaceGroupState(workspace);
    updatePaneDividers(workspace);
  }
  if (!source.panes.length) { source.element.remove(); workspaces.splice(workspaces.indexOf(source), 1); }
  selectTerminal(pane.key);
}
function unsplitTerminal(pane: Pane) {
  const source = workspaces.find(item => item.panes.includes(pane));
  if (!source || source.panes.length < 2 || pane.disposed) return;
  const element = document.createElement('div');
  element.className = 'workspace-panes';
  const destination: Workspace = { key: crypto.randomUUID(), name: pane.tabName, cwd: pane.cwd, panes: [pane], activePane: pane.key, element };
  source.panes = source.panes.filter(item => item !== pane);
  if (source.activePane === pane.key) source.activePane = source.panes[0].key;
  pane.rehome(destination);
  element.append(pane.element);
  $('#stage').append(element);
  workspaces.splice(workspaces.indexOf(source) + 1, 0, destination);
  // Place the detached terminal just after its former group in both lists.
  terminalOrder.splice(terminalOrder.indexOf(pane.key), 1);
  const lastSibling = Math.max(...source.panes.map(item => terminalOrder.indexOf(item.key)));
  terminalOrder.splice(lastSibling + 1, 0, pane.key);
  for (const owner of [source, destination]) {
    owner.element.dataset.count = String(owner.panes.length);
    syncWorkspaceGroupState(owner);
    updatePaneDividers(owner);
  }
  selectTerminal(pane.key);
}

let suppressDragClick = false;
document.addEventListener('click', event => {
  if (!suppressDragClick) return;
  suppressDragClick = false;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
function installTabDrag(tab: HTMLButtonElement, pane: Pane) {
  tab.onpointerdown = event => {
    if (event.button !== 0) return;
    const startX = event.clientX, startY = event.clientY;
    let x = startX, y = startY, started = false, frame = 0;
    let ghost: HTMLElement | undefined;
    let detachZone: HTMLElement | undefined;
    let marked: HTMLElement | undefined;
    let drop: { key: string; before: boolean; kind: 'order' | 'split' | 'unsplit' } | undefined;
    // Keep the source node stable from press to release, even during shell updates.
    draggingTerminal = true;
    tab.setPointerCapture(event.pointerId);
    const clearMark = () => { marked?.classList.remove('drop-before', 'drop-after', 'split-drop-left', 'split-drop-right', 'detach-target'); marked = undefined; };
    const paint = () => {
      frame = 0;
      if (!ghost) return;
      const scale = desktop ? 1 : appliedAppZoom;
      ghost.style.transform = `translate(${Math.min(x + 16, window.innerWidth - ghost.getBoundingClientRect().width - 8) / scale}px, ${Math.max(8, Math.min(y + 16, window.innerHeight - ghost.getBoundingClientRect().height - 8)) / scale}px)`;
      clearMark(); drop = undefined;
      const hit = document.elementFromPoint(x, y);
      const item = hit?.closest<HTMLElement>('[data-tab-key]');
      const element = hit?.closest<HTMLElement>('.pane');
      let message = 'Drop on a terminal to split';
      const emptyNavigation = hit === $('#sidebar') || hit?.classList.contains('titlebar-drag-space');
      if (detachZone && (hit?.closest('.unsplit-drop-zone') || emptyNavigation)) {
        drop = { key: pane.key, before: false, kind: 'unsplit' };
        marked = detachZone; detachZone.classList.add('detach-target');
        message = 'Separate terminal';
      } else if (item && item.dataset.tabKey !== pane.key) {
        const rect = item.getBoundingClientRect();
        const before = item.closest('#workspaces') ? y < rect.top + rect.height / 2 : x < rect.left + rect.width / 2;
        drop = { key: item.dataset.tabKey!, before, kind: 'order' };
        marked = item; item.classList.add(before ? 'drop-before' : 'drop-after');
        const owner = workspaces.find(w => w.panes.includes(pane));
        const sameGroup = owner?.panes.some(p => p.key === item.dataset.tabKey);
        message = !sameGroup && owner && owner.panes.length > 1 ? 'Move split group' : 'Reorder terminal';
      } else if (element) {
        const owner = workspaces.find(item => item.panes.some(p => p.element === element));
        if (owner?.panes.includes(pane)) message = 'Already in this split';
        else if (owner && owner.panes.length >= 4) message = 'Split is full';
        else if (owner) {
          const target = owner.panes.find(p => p.element === element)!;
          const rect = element.getBoundingClientRect();
          const before = x < rect.left + rect.width / 2;
          drop = { key: target.key, before, kind: 'split' };
          marked = element; element.classList.add(before ? 'split-drop-left' : 'split-drop-right');
          message = before ? 'Split to the left' : 'Split to the right';
        }
      }
      ghost.title = message;
      ghost.classList.toggle('invalid-drop', !drop);
    };
    const begin = () => {
      if (started) return;
      started = true;
      document.body.classList.add('terminal-dragging');
      tab.classList.add('dragging-tab');
      ghost = document.createElement('div');
      ghost.className = 'terminal-drag-preview';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.innerHTML = `${icon('terminal')}<span class="drag-title"></span>`;
      ghost.querySelector('.drag-title')!.textContent = pane.tabName;
      document.body.append(ghost);
      const owner = workspaces.find(item => item.panes.includes(pane));
      if (owner && owner.panes.length > 1) {
        detachZone = document.createElement('div');
        detachZone.className = 'unsplit-drop-zone';
        detachZone.innerHTML = `${icon('unsplit')}<span>Drop to unsplit</span>`;
        if (sidebarHidden) $('.titlebar-drag-space').append(detachZone);
        else $('#sidebar').insertBefore(detachZone, $('#new-workspace'));
      }
      paint();
    };
    const hold = setTimeout(begin, 180);
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) return;
      x = next.clientX; y = next.clientY;
      if (Math.hypot(x - startX, y - startY) >= 4) begin();
      if (started && !frame) frame = requestAnimationFrame(paint);
    };
    const finish = (commit: boolean) => {
      clearTimeout(hold); cancelAnimationFrame(frame);
      if (commit && started) paint();
      const result = drop;
      clearMark(); ghost?.remove(); detachZone?.remove(); tab.classList.remove('dragging-tab');
      document.body.classList.remove('terminal-dragging');
      draggingTerminal = false;
      tab.removeEventListener('pointermove', move);
      tab.removeEventListener('pointerup', up);
      tab.removeEventListener('lostpointercapture', cancel);
      tab.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('keydown', keydown, true);
      if (tab.hasPointerCapture(event.pointerId)) tab.releasePointerCapture(event.pointerId);
      if (!started) return;
      suppressDragClick = true;
      setTimeout(() => { suppressDragClick = false; }, 0);
      if (commit && result) {
        if (result.kind === 'unsplit') {
          unsplitTerminal(pane);
        } else if (result.kind === 'order') {
          reorderTerminal(pane.key, result.key, result.before);
        } else {
          const target = workspaces.flatMap(item => item.panes).find(p => p.key === result.key);
          if (target) moveTerminal(pane, target, result.before);
        }
      }
      renderSidebar();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const keydown = (key: KeyboardEvent) => { if (key.key === 'Escape') { key.preventDefault(); key.stopImmediatePropagation(); cancel(); } };
    tab.addEventListener('pointermove', move);
    tab.addEventListener('pointerup', up);
    tab.addEventListener('lostpointercapture', cancel);
    tab.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    document.addEventListener('keydown', keydown, true);
  };
}

function selectWorkspace(key: string, focusInput = true) {
  activeWorkspace = key;
  $('#search-bar').hidden = true;
  for (const workspace of workspaces) workspace.element.hidden = workspace.key !== key;
  requestAnimationFrame(() => {
    current()?.panes.forEach(pane => pane.fit.fit());
    updateChrome();
    if (focusInput) focusTerminal();
  });
  updateChrome();
  if (!focusInput) {
    const selected = Array.from($('#workspaces').querySelectorAll<HTMLButtonElement>('button')).find(button => button.dataset.tabKey === current()?.activePane);
    (sidebarHidden ? $('#toggle-sidebar') : selected)?.focus();
  }
}

// Pointer capture keeps a divider drag active even over the terminal canvas.
function resizeHandle(axis: 'x' | 'y', label: string, move: (event: PointerEvent) => void, reset: () => void) {
  const handle = document.createElement('div');
  handle.className = `resize-handle resize-${axis}`;
  handle.title = `${label} · double-click to reset`;
  handle.setAttribute('aria-label', label);
  handle.onpointerdown = event => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('dragging');
    document.body.classList.add(`resizing-${axis}`);
  };
  handle.onpointermove = event => { if (handle.hasPointerCapture(event.pointerId)) move(event); };
  const finish = () => {
    handle.classList.remove('dragging');
    document.body.classList.remove('resizing-x', 'resizing-y');
  };
  handle.onpointerup = event => { if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId); finish(); };
  handle.onlostpointercapture = finish;
  handle.onpointercancel = finish;
  handle.ondblclick = reset;
  return handle;
}
function updatePaneDividers(workspace: Workspace) {
  workspace.element.querySelectorAll('.resize-handle').forEach(handle => handle.remove());
  const count = workspace.panes.length;
  for (const axis of (count > 2 ? ['x', 'y'] : count === 2 ? ['x'] : []) as ('x' | 'y')[]) {
    const property = axis === 'x' ? '--split-x' : '--split-y';
    const handle = resizeHandle(axis, axis === 'x' ? 'Resize terminal columns' : 'Resize terminal rows', event => {
      const rect = workspace.element.getBoundingClientRect();
      const size = axis === 'x' ? rect.width : rect.height;
      const offset = axis === 'x' ? event.clientX - rect.left : event.clientY - rect.top;
      const minimum = Math.min(.4, (axis === 'x' ? 140 : 90) * appliedAppZoom / size);
      const ratio = Math.max(minimum, Math.min(1 - minimum, offset / size));
      workspace.element.style.setProperty(property, `${ratio * 100}%`);
    }, () => workspace.element.style.removeProperty(property));
    workspace.element.append(handle);
  }
}
const sidebarDivider = resizeHandle('x', 'Resize sidebar', event => {
  const rect = app.getBoundingClientRect();
  const width = Math.max(120, Math.min(rect.width / appliedAppZoom - 240, 420, (event.clientX - rect.left) / appliedAppZoom));
  app.style.setProperty('--sidebar-width', `${width}px`);
}, () => app.style.removeProperty('--sidebar-width'));
$('#sidebar').append(sidebarDivider);

function createWorkspace(name = `Terminal ${++workspaceCount}`, cwd = '~') {
  const element = document.createElement('div');
  element.className = 'workspace-panes';
  const workspace: Workspace = { key: crypto.randomUUID(), name, cwd, panes: [], activePane: '', element };
  workspaces.push(workspace);
  $('#stage').append(element);
  activeWorkspace = workspace.key;
  addPane(workspace, cwd);
  selectWorkspace(workspace.key);
}

function addPane(workspace: Workspace, cwd = workspace.cwd) {
  if (workspace.panes.length >= 4) return;
  const element = document.createElement('article');
  element.className = 'pane';
  element.innerHTML = `<div class="pane-header"><button class="pane-heading" data-enter-pane aria-label="Focus terminal">${icon('terminal')}<span class="shell-name">shell</span><span class="pane-path"></span></button><div class="pane-actions"><button class="icon-button find-pane" aria-label="Find in terminal" title="Find in terminal (${formatShortcut('F')})">${icon('search')}</button><button class="icon-button unsplit-pane" aria-label="Unsplit terminal" title="Unsplit terminal">${icon('unsplit')}</button><button class="icon-button close-pane" aria-label="Close terminal" title="Close terminal (⌘ W)">${icon('close')}</button></div></div><div class="terminal-host"></div>`;
  workspace.element.append(element);
  const terminal = new Terminal({
    cursorBlink: true, cursorStyle: 'bar', fontSize, lineHeight: 1.15,
    fontFamily: '"SFMono-Regular", Menlo, Monaco, "Liberation Mono", monospace',
    scrollback: 10000, allowProposedApi: false,
    theme: {
      background: '#000000', foreground: '#c4c4c4', cursor: '#d4d4d4', selectionBackground: '#303030',
      black: '#262626', red: '#e69494', green: '#a6c7a0', yellow: '#dbbd87', blue: '#8db5dc',
      magenta: '#bba8d6', cyan: '#91c5c9', white: '#c4c4c4', brightBlack: '#808080',
      brightRed: '#f3b0aa', brightGreen: '#bedcb3', brightYellow: '#ebd1a1', brightBlue: '#afd0ef',
      brightMagenta: '#d4c3ea', brightCyan: '#b4dedf', brightWhite: '#eeeeee',
    },
  });
  const fit = new FitAddon();
  const search = new SearchAddon();
  terminal.loadAddon(fit);
  terminal.loadAddon(search);
  terminal.open(element.querySelector<HTMLElement>('.terminal-host')!);
  const pane: Pane = { key: crypto.randomUUID(), tabName: `${/^Terminal(?: \d+)?$/.test(workspace.name) ? 'Terminal' : workspace.name} ${++terminalCount}`, rehome: owner => { workspace = owner; }, terminal, fit, search, element, observer: new ResizeObserver(() => {
    if (!pane.disposed && !workspace.element.hidden) { fit.fit(); if (activePane() === pane) updateChrome(); }
  }), status: desktop ? 'starting' : 'preview', title: 'shell', cwd, disposed: false, ready: Promise.resolve() };
  terminalOrder.push(pane.key);
  workspace.panes.push(pane);
  workspace.activePane = pane.key;
  workspace.element.dataset.count = String(workspace.panes.length);
  syncWorkspaceGroupState(workspace);
  updatePaneDividers(workspace);
  pane.observer.observe(element.querySelector('.terminal-host')!);
  element.addEventListener('pointerdown', () => {
    workspace.activePane = pane.key;
    updateChrome();
  });
  element.addEventListener('focusin', () => {
    if (workspace.activePane !== pane.key) { workspace.activePane = pane.key; updateChrome(); }
  });
  element.querySelector<HTMLButtonElement>('[data-enter-pane]')!.onclick = () => { workspace.activePane = pane.key; updateChrome(); terminal.focus(); };
  element.querySelector<HTMLButtonElement>('.find-pane')!.onclick = () => {
    for (const other of workspace.panes) if (other !== pane) other.search.clearDecorations();
    workspace.activePane = pane.key;
    updateChrome();
    openSearch();
  };
  element.querySelector<HTMLButtonElement>('.unsplit-pane')!.onclick = () => unsplitTerminal(pane);
  element.querySelector<HTMLButtonElement>('.close-pane')!.onclick = () => requestClose(workspace, pane);
  terminal.onTitleChange(title => {
    pane.title = title || 'shell';
    element.querySelector('.shell-name')!.textContent = pane.title;
    updateChrome();
  });
  terminal.parser.registerOscHandler(7, data => {
    try {
      const url = new URL(data);
      if (url.protocol === 'file:') {
        pane.cwd = decodeURIComponent(url.pathname);
        element.querySelector('.pane-path')!.textContent = shortPath(pane.cwd);
        updateChrome();
      }
    } catch { /* Ignore malformed shell metadata. */ }
    return true;
  });
  terminal.onResize(({ rows, cols }) => {
    if (pane.info && pane.status === 'running') void invoke('resize_session', { id: pane.info.id, rows, cols }).catch(error => toast(String(error)));
  });
  let writes = Promise.resolve();
  terminal.onData(data => {
    writes = writes.then(async () => {
      await pane.ready;
      if (!pane.info || pane.disposed || pane.status !== 'running') return;
      // Serialize input, including large pastes, without splitting surrogate pairs.
      for (let offset = 0; offset < data.length;) {
        let end = Math.min(offset + 8192, data.length);
        if (end < data.length && /[\uD800-\uDBFF]/.test(data[end - 1])) end--;
        await invoke('write_session', { id: pane.info.id, data: data.slice(offset, end) });
        offset = end;
      }
    }).catch(error => toast(String(error)));
  });
  terminal.attachCustomKeyEventHandler(event => {
    // macOS labels Backspace as Delete. Translate Cmd+Delete to the shell's
    // Ctrl+U line-kill command instead of xterm's ordinary single-character DEL.
    if (!event.isComposing && event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.key === 'Backspace') {
      if (event.type === 'keydown') {
        event.preventDefault();
        event.stopPropagation();
        terminal.input('\x15', true);
      }
      return false;
    }
    // Let application shortcuts bubble to our document handler.
    const key = event.key.toLowerCase();
    if (!event.isComposing && !event.altKey && !event.shiftKey && hasPrimaryModifier(event) && (key === 'p' || key === 'f')) return false;
    if (event.metaKey && ['t', 'd', 'w', 'f', 'p', 'k', 'b', ',', 'r', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(key)) return false;
    return true;
  });
  fit.fit();
  element.querySelector('.pane-path')!.textContent = shortPath(cwd);
  if (desktop) {
    const onEvent = new Channel<TerminalEvent>();
    onEvent.onmessage = event => {
      if (pane.disposed) return;
      if (event.type === 'output') terminal.write(new Uint8Array(event.data));
      if (event.type === 'exit') {
        pane.status = 'ended';
        terminal.write(`\r\n\x1b[90m[Session ended${event.data === null ? '' : ` · exit ${event.data}`} — ⌘ T opens a new shell]\x1b[0m\r\n`);
        updateChrome();
      }
      if (event.type === 'error') { pane.status = 'error'; toast(event.data); updateChrome(); }
    };
    pane.ready = invoke<SessionInfo>('create_session', { rows: terminal.rows, cols: terminal.cols, cwd, onEvent }).then(async info => {
      if (pane.disposed) { await invoke('close_session', { id: info.id }); return; }
      pane.info = info;
      pane.cwd = info.cwd;
      if (pane.status === 'starting') pane.status = 'running';
      pane.title = info.shell.split('/').pop() || 'shell';
      element.querySelector('.shell-name')!.textContent = pane.title;
      element.querySelector('.pane-path')!.textContent = shortPath(info.cwd);
      fit.fit();
      if (pane.status === 'running') await invoke('resize_session', { id: info.id, rows: terminal.rows, cols: terminal.cols });
      updateChrome();
    }).catch(error => {
      if (pane.disposed) return;
      pane.status = 'error';
      terminal.writeln('Could not start your shell.');
      // Render backend errors as plain text, never as terminal control sequences.
      terminal.writeln(String(error).replace(/[\x00-\x1f\x7f-\x9f]/g, ' '));
      terminal.writeln('\r\nCreate a workspace with a valid starting folder to try again.');
      updateChrome();
    });
  } else {
    terminal.writeln('\x1b[90mBrowser preview · open the desktop app to use your shell.\x1b[0m');
    terminal.writeln('\r\nnpm run desktop');
  }
  updateChrome();
  requestAnimationFrame(() => { fit.fit(); terminal.focus(); });
}

function requestClose(workspace: Workspace, pane: Pane) {
  if (pane.status === 'running' || pane.status === 'starting') {
    $('#confirm-close').onclick = () => {
      $('#close-dialog').querySelector('button')?.focus();
      $<HTMLDialogElement>('#close-dialog').close();
      void closePane(workspace, pane);
    };
    $<HTMLDialogElement>('#close-dialog').showModal();
    $('#close-dialog').querySelector<HTMLButtonElement>('[data-dismiss]')!.focus();
  } else void closePane(workspace, pane);
}

async function closePane(workspace: Workspace, pane: Pane) {
  if (pane.info) {
    try { await invoke('close_session', { id: pane.info.id }); }
    catch (error) { toast(`Could not close terminal: ${String(error)}`); return; }
  }
  terminalOrder.splice(terminalOrder.indexOf(pane.key), 1);
  pane.disposed = true;
  pane.observer.disconnect();
  pane.terminal.dispose();
  pane.element.remove();
  workspace.panes = workspace.panes.filter(item => item !== pane);
  workspace.activePane = workspace.panes[0]?.key ?? '';
  workspace.element.dataset.count = String(workspace.panes.length);
  syncWorkspaceGroupState(workspace);
  updatePaneDividers(workspace);
  if (!workspace.panes.length) {
    workspace.element.remove();
    workspaces.splice(workspaces.indexOf(workspace), 1);
    if (!workspaces.length) createWorkspace('Terminal', '~');
    else selectWorkspace(workspaces[0].key);
  } else { updateChrome(); focusTerminal(); }
}

function openWorkspaceDialog() {
  $<HTMLInputElement>('#workspace-name').value = '';
  $<HTMLInputElement>('#workspace-folder').value = activePane()?.cwd || '~';
  $<HTMLDialogElement>('#workspace-dialog').showModal();
  $('#workspace-name').focus();
}
function openPreferences(target?: 'font-size' | 'app-zoom' | 'shortcuts') {
  const dialog = $<HTMLDialogElement>('#preferences-dialog');
  dialog.querySelectorAll('.setting-target').forEach(element => element.classList.remove('setting-target'));
  if (!dialog.open) dialog.showModal();
  if (target === 'font-size' || target === 'app-zoom') {
    const input = $<HTMLInputElement>(`#${target}`);
    dialog.querySelector<HTMLElement>(`label[for="${target}"]`)?.classList.add('setting-target');
    input.focus();
    input.scrollIntoView({ block: 'nearest' });
  } else if (target === 'shortcuts') {
    const shortcuts = $('#preferences-shortcuts');
    shortcuts.classList.add('setting-target');
    shortcuts.scrollIntoView({ block: 'nearest' });
    dialog.querySelector<HTMLButtonElement>('[data-dismiss]')?.focus();
  } else {
    $<HTMLInputElement>('#font-size').focus();
  }
}
function paletteItems(): PaletteItem[] {
  normalizeTerminalOrder();
  const items: PaletteItem[] = [];
  const allPanes = workspaces.flatMap(workspace => workspace.panes);
  const currentPane = activePane();
  const currentWorkspace = current();

  for (const [index, key] of terminalOrder.entries()) {
    const pane = allPanes.find(item => item.key === key);
    if (!pane) continue;
    const owner = workspaces.find(item => item.panes.includes(pane));
    const isActive = pane.key === currentPane?.key;
    const isSplit = !!owner && owner.panes.length > 1;
    const groupColor = isSplit ? splitColorInfo(owner.groupColor) : undefined;
    const subtitleParts: string[] = [];
    if (isSplit) subtitleParts.push(`${splitGroupDisplayName(owner)} (${owner.panes.length})`);
    if (pane.title && pane.title !== 'shell') subtitleParts.push(pane.title);
    subtitleParts.push(shortPath(pane.cwd));
    items.push({
      id: `terminal:${pane.key}`,
      category: 'Terminals',
      title: pane.tabName,
      subtitle: subtitleParts.join(' · '),
      badge: isActive ? 'Active' : undefined,
      shortcut: index < 9 ? `⌘ ${index + 1}` : undefined,
      accentColor: groupColor?.accent,
      icon: 'terminal',
      keywords: [
        'terminal', 'switch', 'tab', 'pane', 'open',
        owner?.name ?? '', owner?.groupName ?? '', groupColor?.label ?? '', pane.title, pane.cwd,
      ],
      action: () => selectTerminal(pane.key, true),
    });
  }

  items.push(
    {
      id: 'action:new-terminal',
      category: 'Actions',
      title: 'New terminal',
      subtitle: `Open in ${shortPath(currentPane?.cwd || '~')}`,
      shortcut: '⌘ T',
      icon: 'plus',
      keywords: ['create', 'terminal', 'new', 'tab', 'shell', 'open', 'workspace'],
      action: () => createWorkspace(undefined, activePane()?.cwd || '~'),
    },
    {
      id: 'action:new-workspace',
      category: 'Actions',
      title: 'New workspace…',
      subtitle: 'Create a named terminal with a starting folder',
      icon: 'folder',
      keywords: ['create', 'new', 'terminal', 'workspace', 'named', 'folder', 'directory', 'project'],
      action: () => openWorkspaceDialog(),
    },
    {
      id: 'action:split-terminal',
      category: 'Actions',
      title: 'Split terminal',
      subtitle: currentWorkspace && currentWorkspace.panes.length >= 4
        ? 'Maximum of 4 terminals in this split view'
        : 'Open a new terminal pane in the current view',
      shortcut: '⌘ D',
      icon: 'split',
      keywords: ['create', 'new', 'terminal', 'split', 'pane', 'side by side'],
      action: () => {
        const workspace = current();
        if (!workspace) return;
        if (workspace.panes.length >= 4) {
          toast('A split view supports up to four terminals.');
          focusTerminal();
          return;
        }
        split();
      },
    },
  );

  if (currentWorkspace && currentWorkspace.panes.length > 1 && currentPane) {
    items.push(
      {
        id: 'action:edit-split-group',
        category: 'Actions',
        title: 'Edit split group…',
        subtitle: `Rename or change color of ${splitGroupDisplayName(currentWorkspace)}`,
        accentColor: splitColorInfo(currentWorkspace.groupColor).accent,
        icon: 'split',
        keywords: ['rename', 'color', 'colour', 'split', 'group', 'label', 'edit', 'tint', 'tag', 'appearance'],
        action: () => openSplitGroupDialog(currentWorkspace),
      },
      {
        id: 'action:unsplit-terminal',
        category: 'Actions',
        title: 'Unsplit terminal',
        subtitle: `Move ${currentPane.tabName} to its own view`,
        icon: 'unsplit',
        keywords: ['separate', 'detach', 'unsplit', 'pane', 'terminal'],
        action: () => unsplitTerminal(currentPane),
      },
    );
  }

  items.push(
    {
      id: 'setting:font-size',
      category: 'Settings',
      title: 'Terminal font size',
      subtitle: `${fontSize} px · Preferences`,
      icon: 'settings',
      keywords: ['settings', 'preferences', 'font', 'text', 'size', 'typography', 'terminal'],
      action: () => openPreferences('font-size'),
    },
    {
      id: 'setting:app-zoom',
      category: 'Settings',
      title: 'App zoom',
      subtitle: `${Math.round(appZoom * 100)}% · Preferences`,
      icon: 'settings',
      keywords: ['settings', 'preferences', 'zoom', 'scale', 'interface', 'ui'],
      action: () => openPreferences('app-zoom'),
    },
    {
      id: 'setting:sidebar',
      category: 'Settings',
      title: sidebarHidden ? 'Show sidebar' : 'Hide sidebar',
      subtitle: sidebarHidden ? 'Sidebar hidden' : 'Sidebar visible',
      shortcut: '⌘ B',
      icon: 'sidebar',
      keywords: ['settings', 'preferences', 'sidebar', 'toggle', 'hide', 'show', 'navigation', 'layout'],
      action: () => {
        setSidebarHidden(!sidebarHidden);
        focusTerminal();
      },
    },
    {
      id: 'setting:preferences',
      category: 'Settings',
      title: 'Preferences',
      subtitle: 'All settings and keyboard shortcuts',
      shortcut: '⌘ ,',
      icon: 'settings',
      keywords: ['settings', 'preferences', 'options', 'config', 'configuration'],
      action: () => openPreferences(),
    },
    {
      id: 'setting:shortcuts',
      category: 'Settings',
      title: 'Keyboard shortcuts',
      subtitle: 'View shortcuts in Preferences',
      icon: 'settings',
      keywords: ['settings', 'preferences', 'shortcuts', 'hotkeys', 'keybindings', 'help'],
      action: () => openPreferences('shortcuts'),
    },
    {
      id: 'setting:reset-font-size',
      category: 'Settings',
      title: 'Reset terminal font size',
      subtitle: 'Restore 12 px default',
      icon: 'settings',
      keywords: ['settings', 'preferences', 'reset', 'default', 'font', 'size', '12'],
      action: () => {
        setFontSize(12);
        toast('Terminal font size reset to 12 px.');
        focusTerminal();
      },
    },
    {
      id: 'setting:reset-app-zoom',
      category: 'Settings',
      title: 'Reset app zoom',
      subtitle: 'Restore 100% default',
      icon: 'settings',
      keywords: ['settings', 'preferences', 'reset', 'default', 'zoom', '100'],
      action: () => {
        setAppZoom(1);
        toast('App zoom reset to 100%.');
        focusTerminal();
      },
    },
  );

  return items;
}
const commandPalette = createCommandPalette({
  dialog: $<HTMLDialogElement>('#palette-dialog'),
  input: $<HTMLInputElement>('#palette-input'),
  list: $('#palette-list'),
  status: $('#palette-status'),
  closeButton: $<HTMLButtonElement>('#palette-close'),
  getItems: paletteItems,
  renderIcon: icon,
  fallbackFocus: focusTerminal,
});
function openSearch() {
  $('#search-bar').hidden = false;
  $('#search-result').textContent = '';
  $('#search-input').focus();
  $<HTMLInputElement>('#search-input').select();
}
function find(previous = false) {
  const query = $<HTMLInputElement>('#search-input').value;
  const pane = activePane();
  if (!pane) return;
  if (!query) { pane.search.clearDecorations(); $('#search-result').textContent = ''; return; }
  const found = previous ? pane.search.findPrevious(query) : pane.search.findNext(query);
  $('#search-result').textContent = found ? 'Match found' : 'No matches';
}
function split() { const workspace = current(); if (workspace) addPane(workspace, activePane()?.cwd || workspace.cwd); }

$('#add-workspace').onclick = openWorkspaceDialog;
$('#toggle-sidebar').onclick = () => setSidebarHidden(!sidebarHidden);
$('#new-workspace').onclick = openWorkspaceDialog;
$('#new-tab').onclick = () => createWorkspace(undefined, activePane()?.cwd || '~');
$('#split').onclick = split;
$('#command-palette').onclick = () => {
  if (!document.querySelector('dialog[open]')) commandPalette.open();
};
$('#settings').onclick = () => openPreferences();
$('#search-prev').onclick = () => find(true);
$('#search-next').onclick = () => find();
$('#search-input').oninput = () => find();
$('#search-input').onkeydown = event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    if (event.isComposing || event.keyCode === 229) return;
    find(event.shiftKey);
  }
};
$('#search-close').onclick = () => { $('#search-bar').hidden = true; activePane()?.search.clearDecorations(); focusTerminal(); };
$('#workspace-form').onsubmit = event => {
  event.preventDefault();
  const name = $<HTMLInputElement>('#workspace-name').value.trim();
  if (!name) return;
  const cwd = $<HTMLInputElement>('#workspace-folder').value.trim() || '~';
  $<HTMLDialogElement>('#workspace-dialog').close();
  createWorkspace(name, cwd);
};
const splitGroupDialog = $<HTMLDialogElement>('#split-group-dialog');
const splitGroupColors = $('#split-group-colors');
let editingGroupWorkspace: Workspace | undefined;
let selectedGroupColor: SplitColorId = 'default';
let splitGroupOpenedFromNav = false;
function selectSplitGroupColor(color: SplitColorId, moveFocus = false) {
  selectedGroupColor = color;
  $('#split-group-color-value').textContent = splitColorInfo(color).label;
  for (const button of splitGroupColors.querySelectorAll<HTMLButtonElement>('.color-swatch')) {
    const checked = button.dataset.color === color;
    button.setAttribute('aria-checked', String(checked));
    button.tabIndex = checked ? 0 : -1;
    if (checked && moveFocus) button.focus();
  }
}
for (const option of SPLIT_COLORS) {
  const swatch = document.createElement('button');
  swatch.type = 'button';
  swatch.className = 'color-swatch';
  swatch.setAttribute('role', 'radio');
  swatch.setAttribute('aria-checked', 'false');
  swatch.setAttribute('aria-label', option.label);
  swatch.title = option.label;
  swatch.dataset.color = option.id;
  swatch.tabIndex = -1;
  const dot = document.createElement('span');
  dot.className = 'color-swatch-dot';
  if (option.accent) dot.style.setProperty('--swatch-color', option.accent);
  else dot.dataset.default = '';
  dot.innerHTML = icon('check');
  swatch.append(dot);
  swatch.onclick = () => selectSplitGroupColor(option.id, true);
  splitGroupColors.append(swatch);
}
function openSplitGroupDialog(workspace: Workspace) {
  if (workspace.panes.length < 2 || document.querySelector('dialog[open]')) return;
  editingGroupWorkspace = workspace;
  splitGroupOpenedFromNav = document.body.classList.contains('app-navigation')
    && document.activeElement instanceof HTMLElement
    && document.activeElement.dataset.groupKey === workspace.key;
  const nameInput = $<HTMLInputElement>('#split-group-name');
  nameInput.value = workspace.groupName ?? '';
  selectSplitGroupColor(workspace.groupColor ?? 'default');
  splitGroupDialog.showModal();
  nameInput.focus();
  nameInput.select();
}
$('#split-group-name').addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
});
$('#split-group-form').onsubmit = event => {
  event.preventDefault();
  const workspace = editingGroupWorkspace;
  if (workspace && workspace.panes.length >= 2) {
    const trimmed = $<HTMLInputElement>('#split-group-name').value.trim();
    workspace.groupName = trimmed || undefined;
    workspace.groupColor = selectedGroupColor === 'default' ? undefined : selectedGroupColor;
    syncWorkspaceGroupState(workspace);
    updateChrome();
  }
  splitGroupDialog.close();
};
splitGroupDialog.addEventListener('close', () => {
  const workspaceKey = editingGroupWorkspace?.key;
  const restoreNav = splitGroupOpenedFromNav && document.body.classList.contains('app-navigation');
  editingGroupWorkspace = undefined;
  splitGroupOpenedFromNav = false;
  if (document.querySelector('dialog[open]')) return;
  if (restoreNav && workspaceKey) {
    const target = $(sidebarHidden ? '#top-tabs' : '#workspaces').querySelector<HTMLButtonElement>(`[data-group-key="${workspaceKey}"]`);
    if (target) { target.focus(); return; }
  }
  focusTerminal();
});
splitGroupDialog.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const inColors = !!active?.classList.contains('color-swatch');
  const inActions = !!active?.closest('.dialog-actions');
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    event.stopPropagation();
    const activeSwatch = splitGroupColors.querySelector<HTMLButtonElement>('.color-swatch[aria-checked="true"]')
      ?? splitGroupColors.querySelector<HTMLButtonElement>('.color-swatch');
    const controls = [
      $<HTMLInputElement>('#split-group-name'),
      activeSwatch,
      ...Array.from(splitGroupDialog.querySelectorAll<HTMLButtonElement>('.dialog-actions button:not(:disabled)')),
    ].filter((el): el is HTMLInputElement | HTMLButtonElement => !!el && el.getClientRects().length > 0);
    const index = controls.findIndex(control => control === active || (control === activeSwatch && inColors));
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    const next = controls[index < 0 ? 0 : (index + direction + controls.length) % controls.length];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (inColors && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    event.stopPropagation();
    const index = SPLIT_COLORS.findIndex(option => option.id === selectedGroupColor);
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    const next = SPLIT_COLORS[(index + delta + SPLIT_COLORS.length) % SPLIT_COLORS.length];
    selectSplitGroupColor(next.id, true);
    return;
  }
  if (inColors && event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) $<HTMLFormElement>('#split-group-form').requestSubmit();
    return;
  }
  if (inActions && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    event.stopPropagation();
    const buttons = Array.from(splitGroupDialog.querySelectorAll<HTMLButtonElement>('.dialog-actions button:not(:disabled)'));
    const index = buttons.findIndex(button => button === active);
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    buttons[(index + delta + buttons.length) % buttons.length]?.focus();
  }
});
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (event: PointerEvent) => {
    const rect = splitGroupDialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  let pressedOutside = false;
  splitGroupDialog.addEventListener('pointerdown', event => { pressedOutside = outside(event); });
  splitGroupDialog.addEventListener('pointerup', event => {
    if (pressedOutside && outside(event)) splitGroupDialog.close();
    pressedOutside = false;
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-dismiss]')) button.onclick = () => {
  const dialog = button.closest('dialog')!;
  dialog.close();
  if (dialog !== splitGroupDialog) focusTerminal();
};
for (const selector of ['#preferences-dialog', '#workspace-dialog', '#close-dialog']) {
  const dialog = $<HTMLDialogElement>(selector);
  dialog.addEventListener('close', () => {
    dialog.querySelectorAll('.setting-target').forEach(element => element.classList.remove('setting-target'));
    if (document.querySelector('dialog[open]')) return;
    if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest('dialog:not([open])')) {
      focusTerminal();
    }
  });
}
$('#close-dialog').addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const buttons = Array.from($('#close-dialog').querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  const index = buttons.findIndex(button => button === document.activeElement);
  const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
  buttons[index < 0 ? 0 : (index + direction + buttons.length) % buttons.length]?.focus();
});
for (const selector of ['#preferences-dialog', '#workspace-dialog']) $(selector).addEventListener('keydown', event => {
  if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  event.stopPropagation();
  const controls = Array.from($(selector).querySelectorAll<HTMLInputElement | HTMLButtonElement>('input:not(:disabled), button:not(:disabled)')).filter(control => control.getClientRects().length > 0);
  const index = controls.findIndex(control => control === document.activeElement);
  const direction = event.key === 'ArrowUp' ? -1 : 1;
  const next = controls[index < 0 ? 0 : (index + direction + controls.length) % controls.length];
  next?.focus();
  next?.scrollIntoView({ block: 'nearest' });
});
function setFontSize(value: number) {
  fontSize = Math.min(24, Math.max(10, value));
  $<HTMLInputElement>('#font-size').value = String(fontSize);
  $('#font-size-value').textContent = `${fontSize} px`;
  localStorage.setItem(FONT_SIZE_KEY, String(fontSize));
  for (const workspace of workspaces) for (const pane of workspace.panes) {
    pane.terminal.options.fontSize = fontSize;
    if (!workspace.element.hidden) pane.fit.fit();
  }
  updateChrome();
}
$('#font-size').oninput = () => setFontSize(Number($<HTMLInputElement>('#font-size').value));
function updateAppZoomControls() {
  $<HTMLInputElement>('#app-zoom').value = String(Math.round(appZoom * 100));
  $('#app-zoom-value').textContent = `${Math.round(appZoom * 100)}%`;
}
function setAppZoom(value: number) {
  appZoom = Math.min(1.6, Math.max(0.8, Math.round(value * 10) / 10));
  const requestedZoom = appZoom;
  updateAppZoomControls();
  // Serialize native updates so holding a shortcut cannot apply them out of order.
  zoomUpdates = zoomUpdates.then(async () => {
    if (desktop) {
      await getCurrentWebview().setZoom(requestedZoom);
    } else {
      document.documentElement.style.zoom = String(requestedZoom);
      document.documentElement.style.setProperty('--preview-zoom', String(requestedZoom));
    }
    // Match the unscaled native traffic-light region at every app zoom level.
    document.documentElement.style.setProperty('--app-zoom', String(requestedZoom));
    appliedAppZoom = requestedZoom;
    localStorage.setItem(APP_ZOOM_KEY, String(requestedZoom));
    requestAnimationFrame(() => {
      current()?.panes.forEach(pane => pane.fit.fit());
      updateChrome();
    });
  }).catch(error => {
    if (appZoom === requestedZoom) { appZoom = appliedAppZoom; updateAppZoomControls(); }
    toast(`Could not change app zoom: ${String(error)}`);
  });
}
$('#app-zoom').oninput = () => setAppZoom(Number($<HTMLInputElement>('#app-zoom').value) / 100);
for (const type of ['pointerdown', 'focusin']) {
  document.addEventListener(type, event => {
    zoomScope = event.target instanceof Element && event.target.closest('.terminal-host') ? 'terminal' : 'app';
  }, { capture: true });
}
// Capture zoom before xterm handles the key or the webview zooms the whole UI.
document.addEventListener('keydown', event => {
  if (!event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key;
  if (!['+', '=', '-', '0'].includes(key)) return;
  event.preventDefault();
  event.stopPropagation();
  if (zoomScope === 'terminal') {
    setFontSize(key === '0' ? 12 : fontSize + (key === '-' ? -1 : 1));
  } else {
    setAppZoom(key === '0' ? 1 : appZoom + (key === '-' ? -0.1 : 0.1));
  }
}, { capture: true });
// One navigation order covers all visible controls, including pane entry buttons.
function navigationControls(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>(
    '#sidebar button, .toolbar button, .pane-header button'
  )).filter(button => !button.disabled && button.getClientRects().length > 0);
}
function isEditable(target: Element | null): boolean {
  return !!target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
}
let navigationStartsAtTerminal = false;
function terminalNavigationAnchor(): HTMLElement {
  const workspaceButton = Array.from($('#workspaces').querySelectorAll<HTMLButtonElement>('button')).find(button => button.dataset.tabKey === activePane()?.key);
  return (!sidebarHidden && workspaceButton) || activePane()?.element.querySelector<HTMLButtonElement>('[data-enter-pane]') || $('#toggle-sidebar');
}
document.addEventListener('pointerdown', () => {
  document.body.classList.remove('app-navigation');
  navigationStartsAtTerminal = false;
}, { capture: true });
// WebKit does not consistently focus buttons on mouse clicks. Explicitly leave
// the terminal textarea when clicking application chrome or its empty space.
document.addEventListener('click', event => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target || target.closest('.terminal-host, dialog') || isEditable(target)) return;
  const control = target.closest<HTMLButtonElement>('button');
  navigationStartsAtTerminal = !control;
  (control || terminalNavigationAnchor()).focus();
}, { capture: true });
document.addEventListener('focusin', event => {
  if (event.target instanceof Element && event.target.closest('.terminal-host')) {
    document.body.classList.remove('app-navigation');
    navigationStartsAtTerminal = false;
  }
});
document.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || document.querySelector('dialog[open]')) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('.terminal-host') || isEditable(target)) return;
  if (event.key === 'Tab') {
    navigationStartsAtTerminal = false;
    document.body.classList.add('app-navigation');
    return;
  }
  if (event.key === 'Enter') {
    const button = target?.closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (button.dataset.tabKey) selectTerminal(button.dataset.tabKey);
    else if (button.dataset.workspaceKey) selectWorkspace(button.dataset.workspaceKey);
    else button.click();
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  document.body.classList.add('app-navigation');
  if (navigationStartsAtTerminal) {
    navigationStartsAtTerminal = false;
    terminalNavigationAnchor().focus();
    return;
  }
  const buttons = navigationControls();
  const index = buttons.findIndex(button => button === document.activeElement);
  const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
  const next = buttons[index < 0 ? (direction > 0 ? 0 : buttons.length - 1) : (index + direction + buttons.length) % buttons.length];
  next?.focus();
  next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}, { capture: true });
// Capture command palette before xterm or the browser Print dialog handles Cmd+P / Ctrl+P.
document.addEventListener('keydown', event => {
  if (event.isComposing || event.altKey || event.shiftKey || !hasPrimaryModifier(event)) return;
  if (event.key.toLowerCase() !== 'p') return;
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return;
  if (commandPalette.isOpen()) commandPalette.close();
  else if (!document.querySelector('dialog[open]')) commandPalette.open();
}, { capture: true });
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && !$('#search-bar').hidden) { $('#search-close').click(); return; }
  const key = event.key.toLowerCase();
  if (!event.isComposing && !event.altKey && !event.shiftKey && hasPrimaryModifier(event) && key === 'f') {
    event.preventDefault();
    openSearch();
    return;
  }
  if (!event.metaKey) return;
  const handlers: Record<string, () => void> = {
    t: () => createWorkspace(undefined, activePane()?.cwd || '~'), d: split,
    w: () => { const workspace = current(); const pane = activePane(); if (workspace && pane) requestClose(workspace, pane); },
    f: openSearch, k: () => activePane()?.terminal.clear(), ',': () => openPreferences(),
    b: () => { if (!event.repeat) setSidebarHidden(!sidebarHidden); },
    r: () => toast('Open a new workspace with ⌘ T for a fresh shell.'),
  };
  if (handlers[key]) { event.preventDefault(); handlers[key](); }
  else if (/^[1-9]$/.test(key)) {
    event.preventDefault();
    const terminalKey = terminalOrder[Number(key) - 1];
    if (terminalKey) selectTerminal(terminalKey);
  }
});

setSidebarHidden(sidebarHidden);
createWorkspace('Terminal', '~');
if (appZoom !== 1) setAppZoom(appZoom);
