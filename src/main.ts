import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import '@xterm/xterm/css/xterm.css';
import './style.css';

type SessionInfo = { id: number; shell: string; cwd: string };
type TerminalEvent = { type: 'output'; data: number[] } | { type: 'exit'; data: number | null } | { type: 'error'; data: string };
type Pane = {
  key: string; terminal: Terminal; fit: FitAddon; search: SearchAddon;
  element: HTMLElement; observer: ResizeObserver; info?: SessionInfo;
  status: 'starting' | 'running' | 'ended' | 'error' | 'preview';
  title: string; cwd: string; disposed: boolean; ready: Promise<void>;
};
type Workspace = { key: string; name: string; cwd: string; panes: Pane[]; activePane: string; element: HTMLElement };

const desktop = isTauri();
const workspaces: Workspace[] = [];
let activeWorkspace = '';
let workspaceCount = 0;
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
  split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  folder: '<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11H3Z"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
  arrow: '<path d="m8 5 7 7-7 7"/>',
};
const icon = (name: string) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <aside id="sidebar" class="sidebar">
    <div class="brand"><span class="brand-mark">${icon('terminal')}</span><span>Atelier</span></div>
    <div class="sidebar-label"><span>Workspaces</span><button id="add-workspace" class="icon-button" title="New workspace" aria-label="New workspace">${icon('plus')}</button></div>
    <nav id="workspaces" aria-label="Terminal workspaces"></nav>
    <button id="new-workspace" class="new-workspace">${icon('plus')}<span>New workspace</span><kbd>⌘ T</kbd></button>
    <div class="sidebar-bottom"><button id="settings" class="settings-button">${icon('settings')}<span>Preferences</span><kbd>⌘ ,</kbd></button></div>
  </aside>
  <main>
    <header class="toolbar"><div class="breadcrumb"><button id="toggle-sidebar" class="icon-button" title="Hide sidebar (⌘ B)" aria-label="Hide sidebar" aria-controls="sidebar" aria-expanded="true">${icon('sidebar')}</button><span id="workspace-title">Terminal</span><span class="breadcrumb-divider">/</span><span id="pane-title">shell</span></div><div class="tools"><button id="find" class="icon-button" title="Find in terminal (⌘ F)" aria-label="Find in terminal">${icon('search')}</button><button id="split" class="toolbar-button" title="Split terminal (⌘ D)">${icon('split')}<span>Split</span></button><button id="new-tab" class="toolbar-button" title="New workspace (⌘ T)">${icon('plus')}<span>New</span></button></div></header>
    <div id="search-bar" class="search-bar" hidden><label for="search-input">Find in terminal</label><input id="search-input" placeholder="Search output…" autocomplete="off"/><span id="search-result" role="status"></span><button id="search-prev" title="Previous match" aria-label="Previous match">↑</button><button id="search-next" title="Next match" aria-label="Next match">↓</button><button id="search-close" class="icon-button" aria-label="Close search">${icon('close')}</button></div>
    <section id="stage" aria-label="Terminal panes"></section>
    <footer><span class="footer-left"><span class="status-dot" id="connection-dot"></span><span id="connection">Starting shell</span><span class="footer-divider">/</span><span id="folder-label">Home</span></span><span class="footer-right"><span id="dimensions"></span><span class="footer-divider">/</span><span>⌘ K clear</span><span class="footer-divider">/</span><span>UTF-8</span></span></footer>
  </main>
  <div id="toast" role="status" hidden></div>
  <dialog id="workspace-dialog"><form id="workspace-form"><h1>New workspace</h1><label for="workspace-name">Name</label><input id="workspace-name" required maxlength="40" placeholder="My project"/><label for="workspace-folder">Starting folder</label><input id="workspace-folder" placeholder="~" value="~" spellcheck="false"/><p class="field-hint">Use an absolute path or ~/your-project.</p><div class="dialog-actions"><button type="button" data-dismiss>Cancel</button><button class="primary" type="submit">Create workspace ${icon('arrow')}</button></div></form></dialog>
  <dialog id="preferences-dialog"><h1>Preferences</h1><p class="field-hint">↑ / ↓ move between options. ← / → adjust a slider.</p><label for="font-size">Terminal font size <output id="font-size-value">${fontSize} px</output></label><input id="font-size" type="range" min="10" max="24" value="${fontSize}"/><label for="app-zoom">App zoom <output id="app-zoom-value">${Math.round(appZoom * 100)}%</output></label><input id="app-zoom" type="range" min="80" max="160" step="10" value="${Math.round(appZoom * 100)}"/><p class="field-hint">⌘ + / − changes text inside a terminal. Click outside to zoom the whole app. ⌘ 0 resets the selected zoom.</p><div class="shortcut-list"><span>New workspace</span><kbd>⌘ T</kbd><span>Split terminal</span><kbd>⌘ D</kbd><span>Close pane</span><kbd>⌘ W</kbd><span>Search output</span><kbd>⌘ F</kbd><span>Toggle sidebar</span><kbd>⌘ B</kbd><span>Switch workspace</span><kbd>⌘ 1–9</kbd><span>Clear scrollback</span><kbd>⌘ K</kbd><span>Zoom in / out</span><kbd>⌘ + / −</kbd><span>Reset zoom</span><kbd>⌘ 0</kbd></div><p class="field-hint">Uses your login shell and its existing configuration. Preferences stay on this device.</p><div class="dialog-actions"><button class="primary" data-dismiss>Done</button></div></dialog>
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

function setSidebarHidden(hidden: boolean) {
  sidebarHidden = hidden;
  const sidebar = $('#sidebar');
  const toggle = $('#toggle-sidebar');
  // Keep keyboard focus reachable if the focused sidebar control disappears.
  if (hidden && sidebar.contains(document.activeElement)) toggle.focus();
  sidebar.hidden = hidden;
  app.classList.toggle('sidebar-hidden', hidden);
  toggle.setAttribute('aria-expanded', String(!hidden));
  toggle.setAttribute('aria-label', hidden ? 'Show sidebar' : 'Hide sidebar');
  toggle.title = `${hidden ? 'Show' : 'Hide'} sidebar (⌘ B)`;
  localStorage.setItem(SIDEBAR_HIDDEN_KEY, String(hidden));
  // Each pane's ResizeObserver refits its terminal and updates the PTY size.
}

function updateChrome() {
  const workspace = current();
  const pane = activePane();
  $('#workspace-title').textContent = workspace?.name ?? 'Terminal';
  $('#pane-title').textContent = pane?.title ?? 'shell';
  $('#folder-label').textContent = shortPath(pane?.cwd || workspace?.cwd || '~');
  $('#folder-label').title = 'Starting folder (updated if your shell emits OSC 7)';
  $('#dimensions').textContent = pane ? `${pane.terminal.cols} × ${pane.terminal.rows}` : '';
  $('#connection').textContent = pane ? ({ starting: 'Starting shell', running: 'Shell connected', ended: 'Session ended', error: 'Connection failed', preview: 'Browser preview' })[pane.status] : 'No active shell';
  $('#connection-dot').classList.toggle('inactive', pane?.status !== 'running');
  $('#split').toggleAttribute('disabled', !workspace || workspace.panes.length >= 4);
  for (const item of workspaces) {
    for (const itemPane of item.panes) itemPane.element.classList.toggle('is-active', itemPane.key === item.activePane);
  }
  renderSidebar();
}

function renderSidebar() {
  const nav = $('#workspaces');
  const focusedKey = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.workspaceKey : undefined;
  nav.replaceChildren();
  for (const [index, workspace] of workspaces.entries()) {
    const button = document.createElement('button');
    button.dataset.workspaceKey = workspace.key;
    button.className = `workspace-item ${workspace.key === activeWorkspace ? 'selected' : ''}`;
    button.setAttribute('aria-current', workspace.key === activeWorkspace ? 'page' : 'false');
    button.innerHTML = `<span class="workspace-icon">${icon('terminal')}</span><span class="workspace-copy"><span class="workspace-name"></span></span><span class="workspace-number"></span>`;
    button.querySelector('.workspace-name')!.textContent = workspace.name;
    const running = workspace.panes.filter(pane => pane.status === 'running').length;
    button.title = desktop ? `${workspace.name} — ${workspace.panes.length} terminals, ${running} connected` : `${workspace.name} — desktop preview`;
    button.querySelector('.workspace-number')!.textContent = index < 9 ? `${index + 1}` : '';
    button.onclick = () => selectWorkspace(workspace.key, false);
    nav.append(button);
    if (workspace.key === focusedKey) button.focus();
  }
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
    const selected = Array.from($('#workspaces').querySelectorAll<HTMLButtonElement>('button')).find(button => button.dataset.workspaceKey === key);
    (sidebarHidden ? $('#toggle-sidebar') : selected)?.focus();
  }
}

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
  element.innerHTML = `<div class="pane-header"><button class="pane-heading" data-enter-pane aria-label="Focus terminal">${icon('terminal')}<span class="shell-name">shell</span><span class="pane-path"></span></button><button class="icon-button close-pane" aria-label="Close terminal" title="Close terminal (⌘ W)">${icon('close')}</button></div><div class="terminal-host"></div>`;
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
  const pane: Pane = { key: crypto.randomUUID(), terminal, fit, search, element, observer: new ResizeObserver(() => {
    if (!pane.disposed && !workspace.element.hidden) { fit.fit(); if (activePane() === pane) updateChrome(); }
  }), status: desktop ? 'starting' : 'preview', title: 'shell', cwd, disposed: false, ready: Promise.resolve() };
  workspace.panes.push(pane);
  workspace.activePane = pane.key;
  workspace.element.dataset.count = String(workspace.panes.length);
  pane.observer.observe(element.querySelector('.terminal-host')!);
  element.addEventListener('pointerdown', () => {
    workspace.activePane = pane.key;
    updateChrome();
  });
  element.addEventListener('focusin', () => {
    if (workspace.activePane !== pane.key) { workspace.activePane = pane.key; updateChrome(); }
  });
  element.querySelector<HTMLButtonElement>('[data-enter-pane]')!.onclick = () => { workspace.activePane = pane.key; updateChrome(); terminal.focus(); };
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
    // Let application shortcuts bubble to our document handler.
    if (event.metaKey && ['t', 'd', 'w', 'f', 'k', 'b', ',', 'r', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(event.key.toLowerCase())) return false;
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
  pane.disposed = true;
  pane.observer.disconnect();
  pane.terminal.dispose();
  pane.element.remove();
  workspace.panes = workspace.panes.filter(item => item !== pane);
  workspace.activePane = workspace.panes[0]?.key ?? '';
  workspace.element.dataset.count = String(workspace.panes.length);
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
$('#find').onclick = openSearch;
$('#settings').onclick = () => $<HTMLDialogElement>('#preferences-dialog').showModal();
$('#search-prev').onclick = () => find(true);
$('#search-next').onclick = () => find();
$('#search-input').oninput = () => find();
$('#search-input').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); find(event.shiftKey); } };
$('#search-close').onclick = () => { $('#search-bar').hidden = true; activePane()?.search.clearDecorations(); focusTerminal(); };
$('#workspace-form').onsubmit = event => {
  event.preventDefault();
  const name = $<HTMLInputElement>('#workspace-name').value.trim();
  if (!name) return;
  const cwd = $<HTMLInputElement>('#workspace-folder').value.trim() || '~';
  $<HTMLDialogElement>('#workspace-dialog').close();
  createWorkspace(name, cwd);
};
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-dismiss]')) button.onclick = () => { button.closest('dialog')!.close(); focusTerminal(); };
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
$('#preferences-dialog').addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  event.stopPropagation();
  const controls = Array.from($('#preferences-dialog').querySelectorAll<HTMLInputElement | HTMLButtonElement>('input:not(:disabled), button:not(:disabled)'));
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
  const workspaceButton = Array.from($('#workspaces').querySelectorAll<HTMLButtonElement>('button')).find(button => button.dataset.workspaceKey === activeWorkspace);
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
    if (button.dataset.workspaceKey) selectWorkspace(button.dataset.workspaceKey);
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
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && !$('#search-bar').hidden) { $('#search-close').click(); return; }
  if (!event.metaKey) return;
  const key = event.key.toLowerCase();
  const handlers: Record<string, () => void> = {
    t: () => createWorkspace(undefined, activePane()?.cwd || '~'), d: split,
    w: () => { const workspace = current(); const pane = activePane(); if (workspace && pane) requestClose(workspace, pane); },
    f: openSearch, k: () => activePane()?.terminal.clear(), ',': () => $('#settings').click(),
    b: () => { if (!event.repeat) setSidebarHidden(!sidebarHidden); },
    r: () => toast('Open a new workspace with ⌘ T for a fresh shell.'),
  };
  if (handlers[key]) { event.preventDefault(); handlers[key](); }
  else if (/^[1-9]$/.test(key)) {
    event.preventDefault();
    const workspace = workspaces[Number(key) - 1];
    if (workspace) selectWorkspace(workspace.key);
  }
});

setSidebarHidden(sidebarHidden);
createWorkspace('Terminal', '~');
if (appZoom !== 1) setAppZoom(appZoom);
