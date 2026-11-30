import { Channel, invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import '@xterm/xterm/css/xterm.css';
import './style.css';
import { createCommandPalette, type PaletteItem } from './palette';
import {
  applyTerminalThemeToRoot,
  contrastingTextColor,
  DEFAULT_CUSTOM_SPLIT_COLOR,
  DEFAULT_MAIN_COLOR,
  deriveSplitGroupPalette,
  deriveTerminalTheme,
  isCustomSplitColor,
  isPresetSplitColor,
  normalizeHex,
  SPLIT_COLORS,
  splitColorDisplay,
  type TerminalThemeTokens,
} from './color';
import { createColorPalette } from './color-picker';
import { formatRecoveredTranscript, serializeTerminalTranscript } from './transcript';
import {
  AGENT_HOOK_OSC,
  AGENT_META,
  AGENT_STATE_LABELS,
  createAgentTracker,
  parseAgentHookPayload,
  renderAgentStatusIndicator,
  type AgentActivityState,
  type AgentKind,
} from './agent';
import { appMarkup } from './app-markup';
import { createAgentBar } from './agent-bar';
import { createArchiveStore, type ArchivedTerminal } from './archive';
import { icon } from './icons';
import {
  anyPopupMenuOpen as findOpenMenu,
  closeMenuPopover,
  installMenuDismissal,
  installMenuKeyboard,
  isMenuOpen,
  menuItems,
  openMenuPopover,
  positionMenuFallback,
} from './menus';
import {
  findParentSplit,
  FULL_RECT,
  layoutLeafRect,
  layoutPaneOrder,
  outerDropEdge,
  removeFromLayout,
  sameLayoutShape,
  splitDropEdge,
  splitLayoutAt,
  wrapLayout,
  type LayoutRect,
  type SplitBranchNode,
  type SplitDirection,
  type SplitEdge,
  type SplitNode,
} from './layout';
import { desktop, formatShiftShortcut, formatShortcut, hasPrimaryModifier } from './platform';
import {
  parseSavedSession,
  readRestoreEnabled,
  RESTORE_SESSION_KEY,
  SAVED_SESSION_KEY,
  type SavedSession,
} from './session-restore';
import type { ClosedTerminal, Pane, SessionInfo, SessionState, SplitColorValue, TerminalEvent, Workspace } from './types';

const workspaces: Workspace[] = [];
const recentlyClosed: ClosedTerminal[] = [];
const MAX_CLOSED_TERMINALS = 15;
let recentMenuVersion = 0;
let renderedRecentMenuVersion = -1;
let activeWorkspace = '';
let terminalCount = 0;
const terminalOrder: string[] = [];
let draggingTerminal = false;
let sidebarRenderPending = false;
const FONT_SIZE_KEY = 'atelier.fontSize.v2';
const APP_ZOOM_KEY = 'atelier.appZoom';
const SIDEBAR_HIDDEN_KEY = 'atelier.sidebarHidden';
const THEME_COLOR_KEY = 'atelier.themeColor';
const AGENT_INDICATORS_KEY = 'atelier.agentIndicators';
let sidebarHidden = localStorage.getItem(SIDEBAR_HIDDEN_KEY) === 'true';
let agentIndicatorsEnabled = localStorage.getItem(AGENT_INDICATORS_KEY) !== 'false';
let restoreSessionEnabled = readRestoreEnabled();
let lastSavedSession = '';
let sessionSaveTimer: ReturnType<typeof setTimeout> | undefined;
let restoringSession = false;
let lastFocusedPaneKey = '';
let appZoom = Math.min(1.6, Math.max(0.8, Number(localStorage.getItem(APP_ZOOM_KEY)) || 1));
let appliedAppZoom = 1;
let zoomUpdates = Promise.resolve();
let zoomScope: 'terminal' | 'app' = 'terminal';
// Apply the compact default once; keep subsequent user adjustments.
let fontSize = Math.min(24, Math.max(10, Number(localStorage.getItem(FONT_SIZE_KEY)) || Math.min(12, Number(localStorage.getItem('atelier.fontSize')) || 12)));
let themeColor = normalizeHex(localStorage.getItem(THEME_COLOR_KEY) ?? '') ?? DEFAULT_MAIN_COLOR;
let currentTheme: TerminalThemeTokens = deriveTerminalTheme(themeColor);
applyTerminalThemeToRoot(currentTheme);
let toastTimer: ReturnType<typeof setTimeout>;

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = appMarkup({ fontSize, appZoom, themeColor, agentIndicatorsEnabled, restoreSessionEnabled });

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const current = () => workspaces.find(workspace => workspace.key === activeWorkspace);
const activePane = () => current()?.panes.find(pane => pane.key === current()?.activePane);
const archive = createArchiveStore(() => { updateArchivedButton(); archivePalette?.refresh(); }, message => toast(message));
function toast(message: string) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4500);
}
function focusTerminal() { activePane()?.terminal.focus(); }
function shortPath(path: string) { return path.replace(/^\/Users\/[^/]+(?=\/|$)/, '~'); }
function normalizeTerminalName(name: string): string {
  return name.trim().toLowerCase();
}
function findTerminalByName(name: string, excludePaneKey?: string): Pane | undefined {
  const normalized = normalizeTerminalName(name);
  if (!normalized) return undefined;
  for (const workspace of workspaces) {
    for (const pane of workspace.panes) {
      if (pane.key === excludePaneKey || pane.disposed || pane.parked) continue;
      if (normalizeTerminalName(pane.tabName) === normalized) return pane;
    }
  }
  return undefined;
}
function nextDefaultTerminalName(): string {
  let candidate = '';
  do {
    candidate = `Terminal ${++terminalCount}`;
  } while (findTerminalByName(candidate));
  return candidate;
}
function uniqueRecoveredTerminalName(preferredName: string): string {
  const base = preferredName.trim() || nextDefaultTerminalName();
  if (!findTerminalByName(base)) return base;
  let suffix = 2;
  while (findTerminalByName(`${base} (${suffix})`)) suffix++;
  return `${base} (${suffix})`;
}

function paneIconName(source: { agent?: AgentKind }): string {
  return agentIndicatorsEnabled && source.agent ? AGENT_META[source.agent].iconKey : 'terminal';
}
function paneAgentState(pane: Pane): AgentActivityState | undefined {
  return agentIndicatorsEnabled && pane.agent ? pane.agentState : undefined;
}
function paneAgentStatusText(pane: Pane): string | undefined {
  if (!agentIndicatorsEnabled || !pane.agent) return undefined;
  return `${AGENT_META[pane.agent].label} · ${AGENT_STATE_LABELS[pane.agentState]}`;
}
function isPaneFocused(pane: Pane): boolean {
  return !pane.disposed && !pane.parked && activePane() === pane;
}
function syncPaneAgentHeader(pane: Pane) {
  const iconName = paneIconName(pane);
  const agentState = paneAgentState(pane);
  const sig = `${pane.tabName}:${iconName}:${agentState ?? 'none'}`;
  if (pane.renderedAgentSig === sig) return;
  pane.renderedAgentSig = sig;
  const heading = pane.element.querySelector<HTMLButtonElement>('.pane-heading');
  const iconHost = pane.element.querySelector<HTMLElement>('.pane-icon');
  const statusHost = pane.element.querySelector<HTMLElement>('.pane-agent-status');
  if (iconHost) {
    iconHost.innerHTML = icon(iconName);
    if (agentState) iconHost.dataset.agentState = agentState;
    else delete iconHost.dataset.agentState;
  }
  if (statusHost) {
    const showIndicator = agentState === 'thinking' || agentState === 'responded' || agentState === 'waiting';
    statusHost.hidden = !showIndicator;
    if (showIndicator) {
      statusHost.dataset.agentState = agentState;
      statusHost.innerHTML = renderAgentStatusIndicator(agentState);
      statusHost.title = paneAgentStatusText(pane) ?? '';
    } else {
      delete statusHost.dataset.agentState;
      statusHost.replaceChildren();
      statusHost.title = '';
    }
  }
  if (heading) {
    const statusText = paneAgentStatusText(pane);
    heading.title = statusText
      ? `${pane.tabName} · ${statusText} · focus terminal · hold or drag to move or unsplit · right-click for options`
      : `${pane.tabName} · focus terminal · hold or drag to move or unsplit · right-click for options`;
    heading.setAttribute('aria-label', statusText ? `Focus ${pane.tabName} (${statusText})` : `Focus ${pane.tabName}`);
  }
}
function syncPaneAgentSnapshot(pane: Pane): boolean {
  const next = pane.agentTracker.snapshot();
  const changed = pane.agent !== next.agent || pane.agentState !== next.state;
  pane.agent = next.agent;
  pane.agentState = next.state;
  syncPaneAgentHeader(pane);
  return changed;
}
// Clicking or focusing inside a pane clears its green "just responded" indicator.
function acknowledgePaneAgent(pane: Pane) {
  if (pane.disposed || !pane.agentTracker.onEngage()) return;
  if (syncPaneAgentSnapshot(pane)) renderSidebar();
}
function syncPaneFocusStates() {
  const currentActive = activePane();
  const nextKey = currentActive && !currentActive.disposed && !currentActive.parked ? currentActive.key : '';
  if (nextKey === lastFocusedPaneKey) return;
  const allPanes = workspaces.flatMap(workspace => workspace.panes);
  const prevPane = lastFocusedPaneKey ? allPanes.find(item => item.key === lastFocusedPaneKey) : undefined;
  lastFocusedPaneKey = nextKey;
  let changed = false;
  if (prevPane && !prevPane.disposed && prevPane.agentTracker.onFocusChange(false)) {
    changed = syncPaneAgentSnapshot(prevPane) || changed;
  }
  if (currentActive && !currentActive.disposed && currentActive.agentTracker.onFocusChange(true)) {
    changed = syncPaneAgentSnapshot(currentActive) || changed;
  }
  if (changed) renderSidebar();
}

function splitGroupDisplayName(workspace: Workspace) {
  return workspace.groupName?.trim() || 'Split';
}
function applySplitGroupPalette(element: HTMLElement, color?: SplitColorValue) {
  const palette = color ? deriveSplitGroupPalette(color, currentTheme) : null;
  if (!palette) {
    delete element.dataset.groupColor;
    element.style.removeProperty('--group-accent');
    element.style.removeProperty('--group-border');
    element.style.removeProperty('--group-border-strong');
    element.style.removeProperty('--group-bg');
    element.style.removeProperty('--group-text');
    return;
  }
  element.dataset.groupColor = isPresetSplitColor(color) ? color : 'custom';
  element.style.setProperty('--group-accent', palette.accent);
  element.style.setProperty('--group-border', palette.border);
  element.style.setProperty('--group-border-strong', palette.borderStrong);
  element.style.setProperty('--group-bg', palette.bg);
  element.style.setProperty('--group-text', palette.text);
}
function syncWorkspaceGroupState(workspace: Workspace) {
  if (workspace.panes.length < 2) {
    workspace.groupName = undefined;
    workspace.groupColor = undefined;
    applySplitGroupPalette(workspace.element, undefined);
    return;
  }
  applySplitGroupPalette(workspace.element, workspace.groupColor);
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

function activeSplitBranch(workspace: Workspace | undefined, paneKey?: string): SplitBranchNode | null {
  if (!workspace?.layout || workspace.layout.type !== 'split') return null;
  return (paneKey ? findParentSplit(workspace.layout, paneKey) : null) ?? workspace.layout;
}
function syncWorkspacePaneOrder(workspace: Workspace) {
  const order = layoutPaneOrder(workspace.layout);
  workspace.panes.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
function renderWorkspaceLayout(workspace: Workspace) {
  if (!workspace.layout) {
    workspace.element.replaceChildren();
    return;
  }
  const buildBranch = (node: SplitNode): HTMLElement => {
    if (node.type === 'pane') {
      const pane = workspace.panes.find(item => item.key === node.paneKey)!;
      return pane.element;
    }
    const branch = document.createElement('div');
    branch.className = 'split-branch';
    branch.dataset.direction = node.direction;
    branch.style.setProperty('--split-ratio', `${node.ratio * 100}%`);
    const firstEl = buildBranch(node.first);
    const secondEl = buildBranch(node.second);
    const axis = node.direction === 'row' ? 'x' : 'y';
    const handle = resizeHandle(
      axis,
      axis === 'x' ? 'Resize terminal columns' : 'Resize terminal rows',
      event => {
        const rect = branch.getBoundingClientRect();
        const size = axis === 'x' ? rect.width : rect.height;
        if (size <= 0) return;
        const offset = axis === 'x' ? event.clientX - rect.left : event.clientY - rect.top;
        const minimum = Math.min(0.4, (axis === 'x' ? 140 : 90) * appliedAppZoom / size);
        node.ratio = Math.max(minimum, Math.min(1 - minimum, offset / size));
        branch.style.setProperty('--split-ratio', `${node.ratio * 100}%`);
        scheduleSessionSave();
      },
      () => {
        node.ratio = 0.5;
        branch.style.setProperty('--split-ratio', '50%');
        scheduleSessionSave();
      },
    );
    branch.append(firstEl, secondEl, handle);
    return branch;
  };
  const root = buildBranch(workspace.layout);
  if (workspace.element.childElementCount === 1 && workspace.element.firstElementChild === root) return;
  workspace.element.replaceChildren(root);
}
function toggleSplitDirection(workspace: Workspace, paneKey?: string) {
  const branch = activeSplitBranch(workspace, paneKey ?? workspace.activePane);
  if (!branch) return;
  branch.direction = branch.direction === 'row' ? 'column' : 'row';
  renderWorkspaceLayout(workspace);
  requestAnimationFrame(() => {
    workspace.panes.forEach(pane => pane.fit.fit());
    updateChrome();
    focusTerminal();
  });
}

function updateSplitMenuState() {
  const workspace = current();
  const canSplit = !!workspace && workspace.panes.length < 4;
  const branch = activeSplitBranch(workspace, activePane()?.key);
  $('#split').toggleAttribute('disabled', !canSplit);
  $('#split-menu-button').toggleAttribute('disabled', !workspace || (!canSplit && !branch));
  $('#menu-split-right').toggleAttribute('disabled', !canSplit);
  $('#menu-split-below').toggleAttribute('disabled', !canSplit);
  const showFlip = !!branch;
  $('#menu-split-separator').hidden = !showFlip;
  const flipBtn = $<HTMLButtonElement>('#menu-split-flip');
  flipBtn.hidden = !showFlip;
  if (branch) {
    const toStacked = branch.direction === 'row';
    flipBtn.innerHTML = `${icon(toStacked ? 'splitDown' : 'splitRight')}<span class="menu-item-label">${toStacked ? 'Stack vertically' : 'Place side by side'}</span>`;
  }
}

function closedEntryMeta(entry: ClosedTerminal): string {
  const parts: string[] = [];
  const isLive = Boolean(entry.livePane && !entry.livePane.disposed && (entry.livePane.status === 'running' || entry.livePane.status === 'starting'));
  if (agentIndicatorsEnabled && entry.agent) {
    parts.push(AGENT_META[entry.agent].shortLabel);
  } else if (entry.foregroundProcess) {
    parts.push(entry.foregroundProcess);
  } else if (desktop) {
    parts.push(isLive ? 'live' : 'ended');
  }
  parts.push(shortPath(entry.cwd));
  return parts.join(' · ');
}

function updateRecentMenuState() {
  if (renderedRecentMenuVersion === recentMenuVersion) return;
  renderedRecentMenuVersion = recentMenuVersion;
  const trigger = $<HTMLButtonElement>('#recent-menu-button');
  const list = $('#recent-menu-list');
  const focusedRecoverId = document.activeElement instanceof HTMLElement && list.contains(document.activeElement)
    ? document.activeElement.dataset.recoverId
    : undefined;
  const focusedRecoverAction = document.activeElement instanceof HTMLElement && list.contains(document.activeElement)
    ? document.activeElement.dataset.recoverAction
    : undefined;
  const count = recentlyClosed.length;
  trigger.disabled = count === 0;
  trigger.setAttribute('aria-label', count ? `Recently closed terminals (${count})` : 'Recently closed terminals');
  trigger.title = count
    ? `Recently closed terminals (${formatShiftShortcut('T')})`
    : `No recently closed terminals (${formatShiftShortcut('T')})`;
  list.replaceChildren();
  if (!count) return;
  const needsMenuitemRole = !('focusGroup' in HTMLElement.prototype);
  let liveCount = 0;
  for (const [index, entry] of recentlyClosed.entries()) {
    if (entry.livePane && !entry.livePane.disposed && (entry.livePane.status === 'running' || entry.livePane.status === 'starting')) {
      liveCount++;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.recoverId = entry.id;
    if (needsMenuitemRole) button.setAttribute('role', 'menuitem');
    const copy = document.createElement('span');
    copy.className = 'recent-item-copy';
    const nameEl = document.createElement('span');
    nameEl.className = 'recent-item-name';
    nameEl.textContent = entry.tabName;
    const pathEl = document.createElement('span');
    pathEl.className = 'recent-item-path';
    pathEl.textContent = closedEntryMeta(entry);
    copy.append(nameEl, pathEl);
    button.insertAdjacentHTML('beforeend', icon(paneIconName(entry)));
    button.append(copy);
    if (index === 0) {
      const hint = document.createElement('span');
      hint.className = 'hint';
      hint.setAttribute('aria-hidden', 'true');
      hint.textContent = formatShiftShortcut('T');
      button.append(hint);
    }
    list.append(button);
  }
  const separator = document.createElement('hr');
  const clearButton = document.createElement('button');
  clearButton.type = 'button';
  clearButton.dataset.recoverAction = 'clear';
  if (liveCount > 0) {
    clearButton.title = `Clear list and end ${liveCount} live ${liveCount === 1 ? 'session' : 'sessions'}`;
  }
  if (needsMenuitemRole) clearButton.setAttribute('role', 'menuitem');
  clearButton.innerHTML = `${icon('close')}<span>Clear recently closed</span>`;
  list.append(separator, clearButton);
  if (focusedRecoverId) {
    list.querySelector<HTMLButtonElement>(`[data-recover-id="${focusedRecoverId}"]`)?.focus({ preventScroll: true });
  } else if (focusedRecoverAction) {
    list.querySelector<HTMLButtonElement>(`[data-recover-action="${focusedRecoverAction}"]`)?.focus({ preventScroll: true });
  }
}

function updateChrome() {
  syncPaneFocusStates();
  updateSplitMenuState();
  updateRecentMenuState();
  for (const item of workspaces) {
    for (const itemPane of item.panes) {
      itemPane.element.classList.toggle('is-active', itemPane.key === item.activePane);
      itemPane.element.querySelector<HTMLButtonElement>('.unsplit-pane')!.hidden = item.panes.length < 2;
      syncPaneAgentHeader(itemPane);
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
    const color = splitColorDisplay(owner.groupColor);
    group = document.createElement('div');
    group.className = `split-navigation-group ${horizontal ? 'horizontal' : 'vertical'}`;
    applySplitGroupPalette(group, owner.groupColor);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', `${displayName} · split · ${owner.panes.length} terminals`);
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'split-group-label';
    label.dataset.groupKey = owner.key;
    label.title = `${displayName} · ${owner.panes.length} terminals · Click to rename or change color`;
    label.setAttribute('aria-label', `Edit split group ${displayName} (${owner.panes.length} terminals, ${color.label} color)`);
    if (color.accent) {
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
  scheduleSessionSave();
  const tabs = $('#top-tabs');
  const focusedTab = document.activeElement instanceof HTMLElement && tabs.contains(document.activeElement) ? document.activeElement.dataset.tabKey : undefined;
  const focusedTopGroup = document.activeElement instanceof HTMLElement && tabs.contains(document.activeElement) ? document.activeElement.dataset.groupKey : undefined;
  if (draggingTerminal) { sidebarRenderPending = true; return; }
  sidebarRenderPending = false;
  normalizeTerminalOrder();
  tabs.replaceChildren();
  const topGroups = new Map<string, HTMLElement>();
  const sideGroups = new Map<string, HTMLElement>();
  const allPanes = workspaces.flatMap(workspace => workspace.panes);
  for (const key of terminalOrder) {
    const pane = allPanes.find(item => item.key === key);
    if (!pane) continue;
    const selected = pane.key === activePane()?.key;
    const agentState = paneAgentState(pane);
    const statusText = paneAgentStatusText(pane);
    const showStatus = agentState === 'thinking' || agentState === 'responded' || agentState === 'waiting';
    const tab = document.createElement('button');
    tab.className = `top-tab ${selected ? 'selected' : ''}`;
    tab.dataset.tabKey = pane.key;
    if (agentState) tab.dataset.agentState = agentState;
    tab.setAttribute('aria-current', selected ? 'page' : 'false');
    if (statusText) tab.setAttribute('aria-label', `${pane.tabName}, ${statusText}`);
    tab.innerHTML = `<span class="top-tab-icon"${agentState ? ` data-agent-state="${agentState}"` : ''}>${icon(paneIconName(pane))}</span><span class="tab-name"></span>${showStatus ? `<span class="agent-status tab-agent-status" data-agent-state="${agentState}" aria-hidden="true">${renderAgentStatusIndicator(agentState)}</span>` : ''}`;
    tab.querySelector('.tab-name')!.textContent = pane.tabName;
    tab.title = statusText
      ? `${pane.tabName} · ${statusText} · drag to reorder or onto any edge of a terminal to split · right-click for options`
      : `${pane.tabName} · drag to reorder or onto any edge of a terminal to split · right-click for options`;
    tab.onclick = () => { selectTerminal(pane.key, false); };
    tab.oncontextmenu = event => openTabContextMenu(event, pane);
    installTerminalDrag(tab, pane);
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
    const agentState = paneAgentState(pane);
    const statusText = paneAgentStatusText(pane);
    const showStatus = agentState === 'thinking' || agentState === 'responded' || agentState === 'waiting';
    const button = document.createElement('button');
    button.dataset.tabKey = key;
    button.className = `workspace-item ${key === activePane()?.key ? 'selected' : ''}`;
    if (agentState) button.dataset.agentState = agentState;
    button.setAttribute('aria-current', key === activePane()?.key ? 'page' : 'false');
    if (statusText) button.setAttribute('aria-label', `${pane.tabName}, ${statusText}`);
    button.innerHTML = `<span class="workspace-icon"${agentState ? ` data-agent-state="${agentState}"` : ''}>${icon(paneIconName(pane))}</span><span class="workspace-copy"><span class="workspace-name"></span></span><span class="workspace-meta">${showStatus ? `<span class="agent-status workspace-agent-status" data-agent-state="${agentState}" aria-hidden="true">${renderAgentStatusIndicator(agentState)}</span>` : ''}<span class="workspace-number"></span></span>`;
    button.querySelector('.workspace-name')!.textContent = pane.tabName;
    button.querySelector('.workspace-number')!.textContent = index < 9 ? `${index + 1}` : '';
    const titleParts = [pane.tabName];
    if (statusText) titleParts.push(statusText);
    if (owner.panes.length > 1) titleParts.push(splitGroupDisplayName(owner));
    titleParts.push('right-click for options');
    button.title = titleParts.join(' · ');
    button.onclick = () => { selectTerminal(key, false); $('#workspaces').querySelector<HTMLButtonElement>(`[data-tab-key="${key}"]`)?.focus(); };
    button.oncontextmenu = event => openTabContextMenu(event, pane);
    installTerminalDrag(button, pane);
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
type SplitDropPlan = { workspace: Workspace; targetKey?: string; edge: SplitEdge; layout: SplitNode };
// Computes the layout a drop would produce without touching live state.
function planSplitDrop(pane: Pane, destination: Workspace, edge: SplitEdge, targetKey?: string): SplitDropPlan | null {
  const sameWorkspace = destination.panes.includes(pane);
  let base = destination.layout ? structuredClone(destination.layout) : null;
  if (sameWorkspace) base = removeFromLayout(base, pane.key);
  const layout = targetKey ? splitLayoutAt(base, targetKey, pane.key, edge) : wrapLayout(base, pane.key, edge);
  if (sameWorkspace && sameLayoutShape(layout, destination.layout)) return null;
  return { workspace: destination, targetKey, edge, layout };
}
function moveTerminal(pane: Pane, plan: SplitDropPlan) {
  const source = workspaces.find(item => item.panes.includes(pane));
  const destination = plan.workspace;
  if (!source || !workspaces.includes(destination)) return;
  if (source !== destination && destination.panes.length >= 4) { toast('A split view supports up to four terminals.'); return; }
  const before = plan.edge === 'left' || plan.edge === 'top';
  source.panes = source.panes.filter(item => item !== pane);
  source.layout = removeFromLayout(source.layout, pane.key);
  destination.panes.push(pane);
  destination.layout = plan.layout;
  syncWorkspacePaneOrder(destination);
  if (source !== destination) pane.rehome(destination);
  const oldIdx = terminalOrder.indexOf(pane.key);
  if (oldIdx >= 0) terminalOrder.splice(oldIdx, 1);
  // Edge drops sit next to their target; root drops go before or after the whole group.
  const neighbours = layoutPaneOrder(plan.layout).filter(key => key !== pane.key);
  const anchorKey = plan.targetKey ?? (before ? neighbours[0] : neighbours[neighbours.length - 1]);
  const targetIdx = anchorKey ? terminalOrder.indexOf(anchorKey) : -1;
  if (targetIdx >= 0) terminalOrder.splice(targetIdx + (before ? 0 : 1), 0, pane.key);
  else terminalOrder.push(pane.key);
  if (source !== destination && source.activePane === pane.key) source.activePane = source.panes[0]?.key || '';
  destination.activePane = pane.key;
  for (const workspace of new Set([source, destination])) {
    syncWorkspacePaneOrder(workspace);
    workspace.element.dataset.count = String(workspace.panes.length);
    syncWorkspaceGroupState(workspace);
    renderWorkspaceLayout(workspace);
  }
  if (!source.panes.length) { source.element.remove(); workspaces.splice(workspaces.indexOf(source), 1); }
  selectTerminal(pane.key);
}
function unsplitTerminal(pane: Pane) {
  const source = workspaces.find(item => item.panes.includes(pane));
  if (!source || source.panes.length < 2 || pane.disposed) return;
  const element = document.createElement('div');
  element.className = 'workspace-panes';
  const destination: Workspace = {
    key: crypto.randomUUID(), name: pane.tabName, cwd: pane.cwd, panes: [pane], activePane: pane.key, element,
    layout: { type: 'pane', paneKey: pane.key },
  };
  source.panes = source.panes.filter(item => item !== pane);
  source.layout = removeFromLayout(source.layout, pane.key);
  syncWorkspacePaneOrder(source);
  if (source.activePane === pane.key) source.activePane = source.panes[0].key;
  pane.rehome(destination);
  $('#stage').append(element);
  workspaces.splice(workspaces.indexOf(source) + 1, 0, destination);
  // Place the detached terminal just after its former group in both lists.
  terminalOrder.splice(terminalOrder.indexOf(pane.key), 1);
  const lastSibling = Math.max(...source.panes.map(item => terminalOrder.indexOf(item.key)));
  terminalOrder.splice(lastSibling + 1, 0, pane.key);
  for (const owner of [source, destination]) {
    owner.element.dataset.count = String(owner.panes.length);
    syncWorkspaceGroupState(owner);
    renderWorkspaceLayout(owner);
  }
  selectTerminal(pane.key);
}

const DROP_EDGE_LABELS: Record<SplitEdge, { hint: string; splitTitle: string; moveTitle: string; outerHint: string; outerTitle: string }> = {
  left: { hint: 'Left', splitTitle: 'Split to the left', moveTitle: 'Move to the left', outerHint: 'Far left', outerTitle: 'Place along the left edge' },
  right: { hint: 'Right', splitTitle: 'Split to the right', moveTitle: 'Move to the right', outerHint: 'Far right', outerTitle: 'Place along the right edge' },
  top: { hint: 'Above', splitTitle: 'Split above', moveTitle: 'Move above', outerHint: 'Top', outerTitle: 'Place along the top edge' },
  bottom: { hint: 'Below', splitTitle: 'Split below', moveTitle: 'Move below', outerHint: 'Bottom', outerTitle: 'Place along the bottom edge' },
};

// While dragging, the visible split reflows its real panes into the layout a drop would produce.
// Terminals are not refit (and PTYs not resized) until the drop commits.
function applyLayoutPreview(workspace: Workspace, layout: SplitNode | null) {
  workspace.element.classList.add('layout-preview');
  for (const item of workspace.panes) {
    const rect = layout ? layoutLeafRect(layout, item.key, FULL_RECT) : null;
    item.element.classList.toggle('preview-hidden', !rect);
    if (!rect) continue;
    const style = item.element.style;
    style.left = `${rect.left}%`;
    style.top = `${rect.top}%`;
    style.width = `${rect.width}%`;
    style.height = `${rect.height}%`;
    item.element.classList.toggle('preview-edge-right', rect.left + rect.width < 99.9);
    item.element.classList.toggle('preview-edge-bottom', rect.top + rect.height < 99.9);
  }
}
function clearLayoutPreview(workspace: Workspace) {
  workspace.element.classList.remove('layout-preview');
  for (const item of workspace.panes) {
    item.element.classList.remove('preview-hidden', 'preview-edge-right', 'preview-edge-bottom');
    for (const prop of ['left', 'top', 'width', 'height']) item.element.style.removeProperty(prop);
  }
}

let suppressDragClick = false;
document.addEventListener('click', event => {
  if (!suppressDragClick) return;
  suppressDragClick = false;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
function installTerminalDrag(handle: HTMLElement, pane: Pane, options?: { ignoreSelector?: string }) {
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || draggingTerminal) return;
    if (options?.ignoreSelector && event.target instanceof Element && event.target.closest(options.ignoreSelector)) return;
    const pointerId = event.pointerId;
    const startX = event.clientX, startY = event.clientY;
    let x = startX, y = startY, started = false, finished = false, captured = false, frame = 0;
    let ghost: HTMLElement | undefined;
    let detachZone: HTMLElement | undefined;
    let marked: HTMLElement | undefined;
    let preview: HTMLElement | undefined;
    let stage: Workspace | undefined;
    let stageBounds: LayoutRect = FULL_RECT;
    let drop: { key: string; before?: boolean; plan?: SplitDropPlan; kind: 'order' | 'split' | 'unsplit' } | undefined;
    // Keep the source node stable from press to release, even during shell updates.
    draggingTerminal = true;
    const sourceTabs = () => Array.from(document.querySelectorAll<HTMLElement>(`[data-tab-key="${pane.key}"]`));
    const clearMark = () => {
      marked?.classList.remove('drop-before', 'drop-after', 'detach-target');
      marked = undefined;
    };
    const paint = () => {
      frame = 0;
      if (!ghost) return;
      const scale = desktop ? 1 : appliedAppZoom;
      ghost.style.transform = `translate(${Math.min(x + 16, window.innerWidth - ghost.getBoundingClientRect().width - 8) / scale}px, ${Math.max(8, Math.min(y + 16, window.innerHeight - ghost.getBoundingClientRect().height - 8)) / scale}px)`;
      clearMark(); drop = undefined;
      const hit = document.elementFromPoint(x, y);
      const item = hit?.closest<HTMLElement>('[data-tab-key]');
      let message = 'Drop on a terminal edge to split';
      let hint = '';
      let landing: LayoutRect | null = null;
      let previewLayout = stage?.layout ?? null;
      const emptyNavigation = hit === $('#sidebar') || hit?.classList.contains('titlebar-drag-space');
      if (detachZone && (hit?.closest('.unsplit-drop-zone') || emptyNavigation)) {
        drop = { key: pane.key, kind: 'unsplit' };
        if (stage?.panes.includes(pane)) previewLayout = removeFromLayout(stage.layout ? structuredClone(stage.layout) : null, pane.key);
        marked = detachZone; detachZone.classList.add('detach-target');
        message = 'Separate terminal';
        hint = 'Unsplit';
      } else if (item && item.dataset.tabKey !== pane.key) {
        const rect = item.getBoundingClientRect();
        const before = item.closest('#workspaces') ? y < rect.top + rect.height / 2 : x < rect.left + rect.width / 2;
        drop = { key: item.dataset.tabKey!, before, kind: 'order' };
        marked = item; item.classList.add(before ? 'drop-before' : 'drop-after');
        const owner = workspaces.find(w => w.panes.includes(pane));
        const sameGroup = owner?.panes.some(p => p.key === item.dataset.tabKey);
        message = !sameGroup && owner && owner.panes.length > 1 ? 'Move split group' : 'Reorder terminal';
      } else if (stage && hit?.closest('.workspace-panes') === stage.element) {
        const owner = stage;
        const sameSplit = owner.panes.includes(pane);
        // Hit-test against the layout without the dragged pane, captured at drag start, so
        // the live reflow never moves the targets out from under the pointer.
        const base = sameSplit ? removeFromLayout(owner.layout ? structuredClone(owner.layout) : null, pane.key) : owner.layout;
        const targetKey = layoutPaneOrder(base).find(key => {
          const rect = base && layoutLeafRect(base, key, stageBounds);
          return rect && x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
        });
        const targetRect = base && targetKey ? layoutLeafRect(base, targetKey, stageBounds) : null;
        if (!targetKey || !targetRect) {
          message = sameSplit && owner.panes.length === 1 ? 'Already here' : 'Drop on a terminal edge to split';
        } else if (!sameSplit && owner.panes.length >= 4) {
          message = 'Split is full';
          hint = 'Full';
        } else {
          // Outer edges only differ from pane edges when other panes would remain beside the target.
          const outer = owner.panes.length - (sameSplit ? 1 : 0) > 1 ? outerDropEdge(stageBounds, x, y) : null;
          const edge = outer ?? splitDropEdge(targetRect, x, y);
          const plan = outer ? planSplitDrop(pane, owner, outer) : planSplitDrop(pane, owner, edge, targetKey);
          if (!plan) {
            message = 'Already here';
          } else {
            drop = { key: targetKey, plan, kind: 'split' };
            const copy = DROP_EDGE_LABELS[edge];
            message = outer ? copy.outerTitle : sameSplit ? copy.moveTitle : copy.splitTitle;
            hint = outer ? copy.outerHint : copy.hint;
            previewLayout = plan.layout;
            landing = layoutLeafRect(plan.layout, pane.key, FULL_RECT);
          }
        }
      }
      if (stage) applyLayoutPreview(stage, previewLayout);
      if (preview) {
        preview.hidden = !landing;
        if (landing) {
          preview.style.left = `${landing.left}%`;
          preview.style.top = `${landing.top}%`;
          preview.style.width = `${landing.width}%`;
          preview.style.height = `${landing.height}%`;
        }
      }
      ghost.title = message;
      const hintEl = ghost.querySelector<HTMLElement>('.drag-hint');
      if (hintEl) hintEl.textContent = hint;
      ghost.classList.toggle('invalid-drop', !drop);
    };
    const begin = () => {
      if (started || finished) return;
      started = true;
      // Capture only once dragging begins so quick clicks on child buttons still fire natively.
      try {
        handle.setPointerCapture(pointerId);
        captured = true;
      } catch { /* Pointer may have ended or handle disconnected. */ }
      document.body.classList.add('terminal-dragging');
      pane.element.classList.add('dragging-pane');
      for (const tabEl of sourceTabs()) tabEl.classList.add('dragging-tab');
      ghost = document.createElement('div');
      ghost.className = 'terminal-drag-preview';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.innerHTML = `${icon(paneIconName(pane))}<span class="drag-title"></span><span class="drag-hint"></span>`;
      ghost.querySelector('.drag-title')!.textContent = pane.tabName;
      preview = document.createElement('div');
      preview.className = 'split-drop-preview';
      preview.setAttribute('aria-hidden', 'true');
      preview.hidden = true;
      document.body.append(ghost);
      stage = current();
      if (stage?.layout && !stage.element.hidden) {
        const bounds = stage.element.getBoundingClientRect();
        stageBounds = { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height };
        stage.element.append(preview);
        applyLayoutPreview(stage, stage.layout);
      } else {
        stage = undefined;
      }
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
      if (next.pointerId !== pointerId) return;
      x = next.clientX; y = next.clientY;
      if (Math.hypot(x - startX, y - startY) >= 4) begin();
      if (started && !frame) frame = requestAnimationFrame(paint);
    };
    const finish = (commit: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(hold); cancelAnimationFrame(frame);
      if (commit && started) paint();
      const result = drop;
      clearMark(); ghost?.remove(); preview?.remove(); detachZone?.remove();
      if (stage) clearLayoutPreview(stage);
      pane.element.classList.remove('dragging-pane');
      for (const tabEl of sourceTabs()) tabEl.classList.remove('dragging-tab');
      document.body.classList.remove('terminal-dragging');
      draggingTerminal = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', pointerCancel);
      handle.removeEventListener('lostpointercapture', lostCapture);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('keydown', keydown, true);
      if (captured && handle.hasPointerCapture(pointerId)) {
        try { handle.releasePointerCapture(pointerId); } catch { /* Ignore release after disconnect. */ }
      }
      if (!started) {
        if (sidebarRenderPending) renderSidebar();
        return;
      }
      suppressDragClick = true;
      setTimeout(() => { suppressDragClick = false; }, 0);
      if (commit && result) {
        if (result.kind === 'unsplit') {
          unsplitTerminal(pane);
        } else if (result.kind === 'order') {
          reorderTerminal(pane.key, result.key, !!result.before);
        } else if (result.plan) {
          moveTerminal(pane, result.plan);
        }
      }
      renderSidebar();
    };
    const up = (next: PointerEvent) => { if (next.pointerId === pointerId) finish(true); };
    const pointerCancel = (next: PointerEvent) => { if (next.pointerId === pointerId) finish(false); };
    const lostCapture = (next: PointerEvent) => { if (next.pointerId === pointerId) finish(false); };
    const cancel = () => finish(false);
    const keydown = (key: KeyboardEvent) => { if (key.key === 'Escape') { key.preventDefault(); key.stopImmediatePropagation(); cancel(); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', pointerCancel);
    handle.addEventListener('lostpointercapture', lostCapture);
    window.addEventListener('blur', cancel);
    document.addEventListener('keydown', keydown, true);
  });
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
const sidebarDivider = resizeHandle('x', 'Resize sidebar', event => {
  const rect = app.getBoundingClientRect();
  const width = Math.max(120, Math.min(rect.width / appliedAppZoom - 240, 420, (event.clientX - rect.left) / appliedAppZoom));
  app.style.setProperty('--sidebar-width', `${width}px`);
}, () => app.style.removeProperty('--sidebar-width'));
$('#sidebar').append(sidebarDivider);

const closingPanes = new WeakSet<Pane>();

function syncParkedEntry(pane: Pane) {
  const entry = recentlyClosed.find(item => item.livePane === pane);
  if (!entry) return;
  const changed = entry.cwd !== pane.cwd
    || entry.title !== pane.title
    || entry.foregroundProcess !== pane.foregroundProcess
    || entry.agent !== pane.agent;
  if (!changed) return;
  entry.cwd = pane.cwd;
  entry.title = pane.title;
  entry.foregroundProcess = pane.foregroundProcess;
  entry.agent = pane.agent;
  recentMenuVersion++;
  updateRecentMenuState();
}

async function refreshPaneState(pane: Pane) {
  if (!desktop || !pane.info || pane.status !== 'running' || pane.disposed) return;
  pane.lastStateRefreshAt = Date.now();
  try {
    const state = await invoke<SessionState>('get_session_state', { id: pane.info.id });
    if (pane.disposed) return;
    const prevAgent = pane.agent;
    pane.foregroundProcess = state.foregroundProcess || undefined;
    const agentChanged = pane.agentTracker.onProcessState(
      state.agent ?? undefined,
      state.agentCpuNs ?? undefined,
      pane.foregroundProcess,
      isPaneFocused(pane),
    );
    const snapshotChanged = syncPaneAgentSnapshot(pane);
    // When a running agent disappears on one check, confirm quickly so exiting an agent clears promptly.
    if (prevAgent && !state.agent && pane.agent && !pane.parked) {
      clearTimeout(pane.stateTimer);
      pane.stateTimer = setTimeout(() => {
        pane.stateTimer = undefined;
        void refreshPaneState(pane);
      }, 600);
    }
    if (state.cwd) {
      const osc7Fresh = pane.sawOsc7 && Date.now() - (pane.lastOsc7At ?? 0) < 600;
      const kernelChanged = state.cwd !== pane.lastKernelCwd;
      pane.lastKernelCwd = state.cwd;
      if ((!pane.sawOsc7 || (kernelChanged && !osc7Fresh)) && pane.cwd !== state.cwd) {
        pane.cwd = state.cwd;
        pane.element.querySelector('.pane-path')!.textContent = shortPath(pane.cwd);
      }
    }
    if (pane.parked) {
      syncParkedEntry(pane);
    } else if (agentChanged || snapshotChanged) {
      renderSidebar();
    }
  } catch { /* Ignore transient query errors if the session just exited. */ }
}

function schedulePaneStateRefresh(pane: Pane, delay = 450) {
  if (!desktop || !pane.info || pane.status !== 'running' || pane.disposed || pane.parked) return;
  clearTimeout(pane.stateTimer);
  const elapsed = Date.now() - (pane.lastStateRefreshAt ?? 0);
  const wait = elapsed < 1000 ? Math.max(delay, 1000 - elapsed) : delay;
  pane.stateTimer = setTimeout(() => {
    pane.stateTimer = undefined;
    void refreshPaneState(pane);
  }, wait);
}

function detachAndDisposePane(pane: Pane) {
  if (pane.disposed) return;
  clearTimeout(pane.stateTimer);
  pane.stateTimer = undefined;
  pane.disposed = true;
  pane.parked = false;
  pane.onParkedExit = undefined;
  pane.observer.disconnect();
  pane.terminal.dispose();
  pane.element.remove();
}

async function terminateAndDisposePane(pane: Pane) {
  const sessionId = pane.info?.id;
  detachAndDisposePane(pane);
  if (sessionId !== undefined) {
    try { await invoke('close_session', { id: sessionId }); }
    catch { /* Session may have already exited. */ }
  }
}

function createWorkspace(name?: string, cwd = '~', options?: { workspaceKey?: string; paneKey?: string; tabName?: string; orderIndex?: number; transcript?: string; fallbackCwd?: string }) {
  const element = document.createElement('div');
  element.className = 'workspace-panes';
  const reuseKey = options?.workspaceKey && !workspaces.some(item => item.key === options.workspaceKey)
    ? options.workspaceKey
    : crypto.randomUUID();
  const resolvedName = options?.tabName?.trim() || name?.trim() || nextDefaultTerminalName();
  const workspace: Workspace = { key: reuseKey, name: resolvedName, cwd, panes: [], activePane: '', element, layout: null };
  workspaces.push(workspace);
  $('#stage').append(element);
  activeWorkspace = workspace.key;
  for (const item of workspaces) item.element.hidden = item.key !== workspace.key;
  addPane(workspace, cwd, {
    edge: 'right',
    paneKey: options?.paneKey,
    tabName: resolvedName,
    orderIndex: options?.orderIndex,
    transcript: options?.transcript,
    fallbackCwd: options?.fallbackCwd,
  });
  selectWorkspace(workspace.key);
}

async function createWorkspaceFromActive() {
  const pane = activePane();
  if (pane) await refreshPaneState(pane);
  createWorkspace(undefined, activePane()?.cwd || '~');
}

function addPane(workspace: Workspace, cwd = workspace.cwd, splitOptions?: { targetKey?: string; edge: SplitEdge; paneKey?: string; tabName?: string; orderIndex?: number; transcript?: string; fallbackCwd?: string }) {
  if (workspace.panes.length >= 4) return;
  const element = document.createElement('article');
  element.className = 'pane';
  element.innerHTML = `<div class="pane-header"><button class="pane-heading" data-enter-pane aria-label="Focus terminal" title="Focus terminal · hold or drag to move or unsplit"><span class="pane-icon">${icon('terminal')}</span><span class="shell-name">shell</span><span class="pane-path"></span><span class="agent-status pane-agent-status" aria-hidden="true" hidden></span></button><div class="pane-actions"><button class="icon-button find-pane" aria-label="Find in terminal" title="Find in terminal (${formatShortcut('F')})">${icon('search')}</button><button class="icon-button unsplit-pane" aria-label="Unsplit terminal" title="Unsplit terminal">${icon('unsplit')}</button><button class="icon-button close-pane" aria-label="Close terminal" title="Close terminal (⌘ W)">${icon('close')}</button></div></div><div class="terminal-host"></div>`;
  workspace.element.append(element);
  const terminal = new Terminal({
    cursorBlink: true, cursorStyle: 'bar', fontSize, lineHeight: 1.15,
    fontFamily: '"SFMono-Regular", Menlo, Monaco, "Liberation Mono", monospace',
    scrollback: 10000, allowProposedApi: false,
    theme: currentTheme.xterm,
  });
  const fit = new FitAddon();
  const search = new SearchAddon();
  terminal.loadAddon(fit);
  terminal.loadAddon(search);
  terminal.open(element.querySelector<HTMLElement>('.terminal-host')!);
  const paneKey = splitOptions?.paneKey && !terminalOrder.includes(splitOptions.paneKey)
    ? splitOptions.paneKey
    : crypto.randomUUID();
  const pane: Pane = { key: paneKey, tabName: splitOptions?.tabName?.trim() || nextDefaultTerminalName(), rehome: owner => { workspace = owner; }, terminal, fit, search, element, observer: new ResizeObserver(() => {
    if (!pane.disposed && !pane.parked && !workspace.element.hidden && !workspace.element.classList.contains('layout-preview')) { fit.fit(); if (activePane() === pane) updateChrome(); }
  }), status: desktop ? 'starting' : 'preview', title: 'shell', cwd, agentState: 'active', agentTracker: createAgentTracker(), disposed: false, parked: false, ready: Promise.resolve() };
  const targetKey = splitOptions?.targetKey && workspace.panes.some(item => item.key === splitOptions.targetKey)
    ? splitOptions.targetKey
    : (workspace.activePane || workspace.panes[workspace.panes.length - 1]?.key);
  const edge = splitOptions?.edge ?? 'right';
  const before = edge === 'left' || edge === 'top';
  if (targetKey && terminalOrder.includes(targetKey)) {
    terminalOrder.splice(terminalOrder.indexOf(targetKey) + (before ? 0 : 1), 0, pane.key);
  } else if (typeof splitOptions?.orderIndex === 'number' && splitOptions.orderIndex >= 0) {
    terminalOrder.splice(Math.min(splitOptions.orderIndex, terminalOrder.length), 0, pane.key);
  } else {
    terminalOrder.push(pane.key);
  }
  workspace.panes.push(pane);
  workspace.layout = workspace.layout
    ? splitLayoutAt(workspace.layout, targetKey, pane.key, edge)
    : { type: 'pane', paneKey: pane.key };
  syncWorkspacePaneOrder(workspace);
  workspace.activePane = pane.key;
  workspace.element.dataset.count = String(workspace.panes.length);
  syncWorkspaceGroupState(workspace);
  renderWorkspaceLayout(workspace);
  pane.observer.observe(element.querySelector('.terminal-host')!);
  element.addEventListener('pointerdown', () => {
    if (pane.parked) return;
    acknowledgePaneAgent(pane);
    workspace.activePane = pane.key;
    updateChrome();
  });
  element.addEventListener('focusin', () => {
    if (pane.parked) return;
    acknowledgePaneAgent(pane);
    if (workspace.activePane !== pane.key) { workspace.activePane = pane.key; updateChrome(); }
  });
  element.querySelector<HTMLButtonElement>('[data-enter-pane]')!.onclick = () => { workspace.activePane = pane.key; updateChrome(); terminal.focus(); };
  const paneHeader = element.querySelector<HTMLElement>('.pane-header')!;
  paneHeader.oncontextmenu = event => openTabContextMenu(event, pane);
  installTerminalDrag(paneHeader, pane, { ignoreSelector: '.pane-actions' });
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
    const agentChanged = pane.agentTracker.onTitleChange(pane.title, pane.foregroundProcess, isPaneFocused(pane));
    const snapshotChanged = syncPaneAgentSnapshot(pane);
    if (pane.parked) syncParkedEntry(pane);
    else if (agentChanged || snapshotChanged) renderSidebar();
  });
  terminal.parser.registerOscHandler(7, data => {
    try {
      const url = new URL(data);
      if (url.protocol === 'file:') {
        pane.sawOsc7 = true;
        pane.lastOsc7At = Date.now();
        pane.cwd = decodeURIComponent(url.pathname);
        element.querySelector('.pane-path')!.textContent = shortPath(pane.cwd);
        if (pane.parked) syncParkedEntry(pane);
        else updateChrome();
      }
    } catch { /* Ignore malformed shell metadata. */ }
    return true;
  });
  // Exact agent lifecycle signals from opt-in agent hooks (see README: Exact agent status).
  terminal.parser.registerOscHandler(AGENT_HOOK_OSC, data => {
    const parsed = parseAgentHookPayload(data);
    if (parsed && pane.agentTracker.onHookSignal(parsed.signal, parsed.agent) && syncPaneAgentSnapshot(pane)) {
      if (pane.parked) syncParkedEntry(pane);
      else renderSidebar();
    }
    return true;
  });
  terminal.onResize(({ rows, cols }) => {
    if (pane.info && pane.status === 'running' && !pane.parked) {
      void invoke('resize_session', { id: pane.info.id, rows, cols }).catch(error => toast(String(error)));
    }
  });
  let writes = Promise.resolve();
  terminal.onData(data => {
    if (pane.parked) return;
    if (pane.agentTracker.onUserInput(data) && syncPaneAgentSnapshot(pane)) {
      renderSidebar();
    }
    if (data.includes('\r') || data.includes('\n')) schedulePaneStateRefresh(pane, 250);
    writes = writes.then(async () => {
      await pane.ready;
      if (!pane.info || pane.disposed || pane.parked || pane.status !== 'running') return;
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
    if (!event.isComposing && !event.altKey && event.shiftKey && hasPrimaryModifier(event) && key === 't') return false;
    if (event.metaKey && ['t', 'd', 'w', 'f', 'p', 'k', 'b', ',', 'r', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(key)) return false;
    return true;
  });
  fit.fit();
  element.querySelector('.pane-path')!.textContent = shortPath(cwd);
  const restoredTranscript = splitOptions?.transcript ? formatRecoveredTranscript(splitOptions.transcript, desktop) : '';
  if (desktop) {
    if (restoredTranscript) terminal.write(restoredTranscript);
    const onEvent = new Channel<TerminalEvent>();
    onEvent.onmessage = event => {
      if (pane.disposed) return;
      if (event.type === 'output') {
        const chunk = new Uint8Array(event.data);
        terminal.write(chunk);
        if (!pane.parked) {
          if (pane.agentTracker.onTerminalOutput(chunk, isPaneFocused(pane)) && syncPaneAgentSnapshot(pane)) {
            renderSidebar();
          }
          schedulePaneStateRefresh(pane, 500);
        }
      }
      if (event.type === 'exit') {
        pane.status = 'ended';
        pane.foregroundProcess = undefined;
        pane.agentTracker.onSessionEnded();
        syncPaneAgentSnapshot(pane);
        if (pane.parked) {
          pane.onParkedExit?.();
        } else {
          terminal.write(`\r\n\x1b[90m[Session ended${event.data === null ? '' : ` · exit ${event.data}`} — ⌘ T opens a new shell]\x1b[0m\r\n`);
          updateChrome();
        }
      }
      if (event.type === 'error') {
        pane.status = 'error';
        pane.foregroundProcess = undefined;
        pane.agentTracker.onSessionEnded();
        syncPaneAgentSnapshot(pane);
        if (pane.parked) {
          pane.onParkedExit?.();
        } else {
          toast(event.data);
          updateChrome();
        }
      }
    };
    const startSession = (dir: string) => invoke<SessionInfo>('create_session', { rows: terminal.rows, cols: terminal.cols, cwd: dir, onEvent });
    const fallbackCwd = splitOptions?.fallbackCwd;
    pane.ready = startSession(cwd).catch(error => {
      // A restored folder may have been removed since the last launch.
      if (!fallbackCwd || fallbackCwd === cwd || !String(error).startsWith('Folder does not exist')) throw error;
      terminal.writeln('\x1b[90mSaved folder no longer exists · opened your home folder instead.\x1b[0m');
      return startSession(fallbackCwd);
    }).then(async info => {
      if (pane.disposed) { await invoke('close_session', { id: info.id }); return; }
      pane.info = info;
      pane.cwd = info.cwd;
      pane.lastKernelCwd = info.cwd;
      if (pane.status === 'starting') pane.status = 'running';
      pane.title = info.shell.split('/').pop() || 'shell';
      element.querySelector('.shell-name')!.textContent = pane.title;
      element.querySelector('.pane-path')!.textContent = shortPath(info.cwd);
      if (pane.parked) {
        syncParkedEntry(pane);
        return;
      }
      fit.fit();
      if (pane.status === 'running') await invoke('resize_session', { id: info.id, rows: terminal.rows, cols: terminal.cols });
      updateChrome();
    }).catch(error => {
      if (pane.disposed) return;
      pane.status = 'error';
      if (pane.parked) {
        pane.onParkedExit?.();
        return;
      }
      terminal.writeln('Could not start your shell.');
      // Render backend errors as plain text, never as terminal control sequences.
      terminal.writeln(String(error).replace(/[\x00-\x1f\x7f-\x9f]/g, ' '));
      terminal.writeln('\r\nCreate a workspace with a valid starting folder to try again.');
      updateChrome();
    });
  } else if (restoredTranscript) {
    terminal.write(restoredTranscript);
  } else {
    terminal.writeln('\x1b[90mBrowser preview · open the desktop app to use your shell.\x1b[0m');
    terminal.writeln('\r\nnpm run desktop');
  }
  updateChrome();
  requestAnimationFrame(() => {
    workspace.panes.forEach(item => item.fit.fit());
    terminal.focus();
  });
}

function attachLivePane(
  workspace: Workspace,
  pane: Pane,
  options?: { targetKey?: string; edge?: SplitEdge; orderIndex?: number; viewportY?: number; wasAtBottom?: boolean },
) {
  pane.parked = false;
  pane.onParkedExit = undefined;
  pane.rehome(workspace);
  pane.terminal.options.fontSize = fontSize;
  pane.terminal.options.theme = currentTheme.xterm;
  const targetKey = options?.targetKey && workspace.panes.some(item => item.key === options.targetKey)
    ? options.targetKey
    : (workspace.activePane || workspace.panes[workspace.panes.length - 1]?.key);
  const edge = options?.edge ?? 'right';
  const before = edge === 'left' || edge === 'top';
  if (targetKey && terminalOrder.includes(targetKey)) {
    terminalOrder.splice(terminalOrder.indexOf(targetKey) + (before ? 0 : 1), 0, pane.key);
  } else if (typeof options?.orderIndex === 'number' && options.orderIndex >= 0) {
    terminalOrder.splice(Math.min(options.orderIndex, terminalOrder.length), 0, pane.key);
  } else {
    terminalOrder.push(pane.key);
  }
  workspace.panes.push(pane);
  workspace.layout = workspace.layout
    ? splitLayoutAt(workspace.layout, targetKey, pane.key, edge)
    : { type: 'pane', paneKey: pane.key };
  syncWorkspacePaneOrder(workspace);
  workspace.activePane = pane.key;
  workspace.element.dataset.count = String(workspace.panes.length);
  syncWorkspaceGroupState(workspace);
  renderWorkspaceLayout(workspace);
  updateChrome();
  requestAnimationFrame(() => {
    if (pane.disposed || pane.parked) return;
    workspace.panes.forEach(item => {
      item.fit.fit();
    });
    if (pane.terminal.buffer.active.type === 'normal') {
      if (options?.wasAtBottom !== false) pane.terminal.scrollToBottom();
      else if (typeof options?.viewportY === 'number') pane.terminal.scrollToLine(options.viewportY);
    }
    workspace.panes.forEach(item => {
      item.terminal.refresh(0, item.terminal.rows - 1);
    });
    if (pane.info && pane.status === 'running') {
      void invoke('resize_session', { id: pane.info.id, rows: pane.terminal.rows, cols: pane.terminal.cols }).catch(() => {});
      void refreshPaneState(pane);
    }
    pane.terminal.focus();
  });
}

function isLastOpenPane(workspace: Workspace, pane: Pane): boolean {
  return workspaces.length === 1 && workspaces[0] === workspace && workspace.panes.length === 1 && workspace.panes[0] === pane;
}

async function quitApp() {
  activeWorkspace = '';
  saveSessionNow();
  $('#search-bar').hidden = true;
  if (desktop) {
    const parked = recentlyClosed.splice(0, recentlyClosed.length);
    recentMenuVersion++;
    await Promise.all(parked.map(entry => (entry.livePane ? updateArchivedSnapshot(entry, entry.livePane) : Promise.resolve())));
    for (const entry of parked) {
      if (entry.livePane) detachAndDisposePane(entry.livePane);
    }
    updateChrome();
    try {
      await invoke('quit_app');
    } catch (error) {
      toast(`Could not quit Atelier: ${String(error)}`);
    }
    return;
  }
  updateChrome();
  window.close();
  toast('All terminals closed. In the desktop app this quits Atelier; press ⌘ T to open a new terminal.');
}

function requestClose(workspace: Workspace, pane: Pane) {
  if (pane.status === 'running' || pane.status === 'starting') {
    const closingLast = isLastOpenPane(workspace, pane);
    const dialog = $<HTMLDialogElement>('#close-dialog');
    dialog.querySelector('h1')!.textContent = closingLast ? 'Close this terminal and quit Atelier?' : 'Close this terminal?';
    dialog.querySelector('p')!.textContent = closingLast
      ? 'Closing the last open terminal quits Atelier and ends all running sessions.'
      : `This hides the terminal and keeps its running session recoverable via Recently closed (${formatShiftShortcut('T')}) until you clear it or quit Atelier. Its name, folder, and output are also saved to Archived.`;
    const confirmButton = $<HTMLButtonElement>('#confirm-close');
    confirmButton.textContent = closingLast ? 'Close & quit' : 'Close terminal';
    confirmButton.onclick = () => {
      dialog.querySelector('button')?.focus();
      dialog.close();
      void closePane(workspace, pane);
    };
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[data-dismiss]')!.focus();
  } else void closePane(workspace, pane);
}

function archivedFromClosed(entry: ClosedTerminal): ArchivedTerminal {
  return {
    id: entry.id,
    tabName: entry.tabName,
    cwd: entry.cwd,
    agent: entry.agent,
    foregroundProcess: entry.foregroundProcess,
    closedAt: entry.closedAt,
  };
}
// Refresh an archived snapshot with the latest scrollback, unless the user removed it meanwhile.
function updateArchivedSnapshot(entry: ClosedTerminal, pane: Pane): Promise<void> {
  if (!archive.has(entry.id) || pane.disposed) return Promise.resolve();
  return archive.put(
    { ...archivedFromClosed(entry), cwd: pane.cwd || entry.cwd, closedAt: archive.get(entry.id)?.closedAt ?? entry.closedAt },
    serializeTerminalTranscript(pane.terminal),
  );
}

function recordClosedTerminal(workspace: Workspace, pane: Pane, transcript: string, livePane?: Pane): ClosedTerminal {
  const wasSplit = workspace.panes.length > 1;
  let siblingKey: string | undefined;
  let splitEdge: SplitEdge | undefined;
  if (wasSplit) {
    const parent = findParentSplit(workspace.layout, pane.key);
    if (parent) {
      const isFirst = parent.first.type === 'pane' && parent.first.paneKey === pane.key;
      splitEdge = parent.direction === 'row'
        ? (isFirst ? 'left' : 'right')
        : (isFirst ? 'top' : 'bottom');
      const other = isFirst ? parent.second : parent.first;
      const otherKeys = layoutPaneOrder(other);
      siblingKey = isFirst ? otherKeys[0] : otherKeys[otherKeys.length - 1];
    }
  }
  const orderIndex = Math.max(0, terminalOrder.indexOf(pane.key));
  const entry: ClosedTerminal = {
    id: crypto.randomUUID(),
    tabName: pane.tabName,
    workspaceName: workspace.name,
    cwd: pane.cwd,
    title: pane.title,
    foregroundProcess: pane.foregroundProcess,
    agent: pane.agent,
    closedAt: Date.now(),
    workspaceKey: workspace.key,
    wasSplit,
    siblingKey,
    splitEdge,
    groupName: workspace.groupName,
    groupColor: workspace.groupColor,
    orderIndex,
    transcript,
    livePane,
  };
  recentlyClosed.unshift(entry);
  if (recentlyClosed.length > MAX_CLOSED_TERMINALS) {
    const evicted = recentlyClosed.splice(MAX_CLOSED_TERMINALS);
    for (const old of evicted) {
      if (old.livePane) {
        void updateArchivedSnapshot(old, old.livePane);
        void terminateAndDisposePane(old.livePane);
      }
    }
  }
  recentMenuVersion++;
  return entry;
}

function recoverClosedTerminal(id?: string): boolean {
  const index = id ? recentlyClosed.findIndex(item => item.id === id) : 0;
  if (index < 0 || index >= recentlyClosed.length) {
    toast('No recently closed terminals to recover.');
    return false;
  }
  const [entry] = recentlyClosed.splice(index, 1);
  recentMenuVersion++;
  void archive.remove(entry.id);
  const existingSplit = entry.wasSplit
    ? workspaces.find(item => item.key === entry.workspaceKey && item.panes.length < 4)
    : undefined;
  const livePane = entry.livePane && !entry.livePane.disposed ? entry.livePane : undefined;
  const recoveredName = uniqueRecoveredTerminalName(livePane ? livePane.tabName : entry.tabName);
  if (livePane) {
    livePane.tabName = recoveredName;
    if (existingSplit) {
      if (existingSplit.panes.length === 1) {
        if (!existingSplit.groupName && entry.groupName) existingSplit.groupName = entry.groupName;
        if (!existingSplit.groupColor && entry.groupColor) existingSplit.groupColor = entry.groupColor;
      }
      const targetKey = entry.siblingKey && existingSplit.panes.some(item => item.key === entry.siblingKey)
        ? entry.siblingKey
        : existingSplit.activePane;
      if (existingSplit.key !== activeWorkspace) {
        activeWorkspace = existingSplit.key;
        $('#search-bar').hidden = true;
        for (const workspace of workspaces) workspace.element.hidden = workspace.key !== existingSplit.key;
      }
      attachLivePane(existingSplit, livePane, {
        targetKey,
        edge: entry.splitEdge ?? 'right',
        viewportY: entry.viewportY,
        wasAtBottom: entry.wasAtBottom,
      });
    } else {
      const element = document.createElement('div');
      element.className = 'workspace-panes';
      const reuseKey = !workspaces.some(item => item.key === entry.workspaceKey)
        ? entry.workspaceKey
        : crypto.randomUUID();
      const workspace: Workspace = {
        key: reuseKey,
        name: recoveredName,
        cwd: livePane.cwd,
        panes: [],
        activePane: '',
        element,
        layout: null,
      };
      workspaces.push(workspace);
      $('#stage').append(element);
      activeWorkspace = workspace.key;
      $('#search-bar').hidden = true;
      for (const item of workspaces) item.element.hidden = item.key !== workspace.key;
      attachLivePane(workspace, livePane, {
        orderIndex: entry.orderIndex,
        viewportY: entry.viewportY,
        wasAtBottom: entry.wasAtBottom,
      });
    }
    const detail = livePane.foregroundProcess
      ? `${livePane.foregroundProcess} · ${shortPath(livePane.cwd)}`
      : shortPath(livePane.cwd);
    toast(`Restored ${livePane.tabName} (${detail}).`);
    return true;
  }

  if (existingSplit) {
    if (existingSplit.panes.length === 1) {
      if (!existingSplit.groupName && entry.groupName) existingSplit.groupName = entry.groupName;
      if (!existingSplit.groupColor && entry.groupColor) existingSplit.groupColor = entry.groupColor;
    }
    const targetKey = entry.siblingKey && existingSplit.panes.some(item => item.key === entry.siblingKey)
      ? entry.siblingKey
      : existingSplit.activePane;
    const switching = existingSplit.key !== activeWorkspace;
    if (switching) {
      activeWorkspace = existingSplit.key;
      $('#search-bar').hidden = true;
      for (const workspace of workspaces) workspace.element.hidden = workspace.key !== existingSplit.key;
    }
    addPane(existingSplit, entry.cwd, {
      targetKey,
      edge: entry.splitEdge ?? 'right',
      tabName: recoveredName,
      transcript: entry.transcript,
    });
  } else {
    createWorkspace(recoveredName, entry.cwd, {
      workspaceKey: entry.workspaceKey,
      tabName: recoveredName,
      orderIndex: entry.orderIndex,
      transcript: entry.transcript,
    });
  }
  toast(`Recovered ${recoveredName} (${shortPath(entry.cwd)}).`);
  return true;
}

async function clearRecentlyClosed() {
  if (!recentlyClosed.length) return;
  const entries = recentlyClosed.splice(0, recentlyClosed.length);
  recentMenuVersion++;
  updateChrome();
  let endedLiveCount = 0;
  for (const entry of entries) {
    if (entry.livePane) {
      if (desktop && (entry.livePane.status === 'running' || entry.livePane.status === 'starting')) {
        endedLiveCount++;
      }
      await terminateAndDisposePane(entry.livePane);
    }
  }
  toast(endedLiveCount > 0
    ? `Cleared recently closed and ended ${endedLiveCount} live ${endedLiveCount === 1 ? 'session' : 'sessions'}.`
    : 'Cleared recently closed terminals.');
}

async function closePane(workspace: Workspace, pane: Pane) {
  if (pane.disposed || pane.parked || closingPanes.has(pane)) return;
  closingPanes.add(pane);
  try {
    const closingLastDesktopPane = desktop && isLastOpenPane(workspace, pane);
    if (!closingLastDesktopPane && desktop && pane.info && pane.status === 'running') {
      await refreshPaneState(pane);
      if (pane.disposed || pane.parked) return;
    }
    const closingLastNow = desktop && isLastOpenPane(workspace, pane);
    const keepLive = closingLastNow
      ? false
      : (desktop
        ? (pane.status === 'running' || pane.status === 'starting')
        : (pane.status === 'preview'));
    if (closingLastNow) {
      await archive.put({
        id: crypto.randomUUID(),
        tabName: pane.tabName,
        cwd: pane.cwd,
        agent: pane.agent,
        foregroundProcess: pane.foregroundProcess,
        closedAt: Date.now(),
      }, serializeTerminalTranscript(pane.terminal));
      if (pane.info) {
        try { await invoke('close_session', { id: pane.info.id }); }
        catch { /* Session may have already exited. */ }
      }
      detachAndDisposePane(pane);
    } else if (keepLive) {
      clearTimeout(pane.stateTimer);
      pane.stateTimer = undefined;
      const activeBuffer = pane.terminal.buffer.active;
      const viewportY = activeBuffer.viewportY;
      const wasAtBottom = viewportY >= activeBuffer.baseY;
      pane.parked = true;
      pane.search.clearDecorations();
      if (workspace.activePane === pane.key) $('#search-bar').hidden = true;
      $('#closed-stage').append(pane.element);
      const entry = recordClosedTerminal(workspace, pane, '', pane);
      entry.viewportY = viewportY;
      entry.wasAtBottom = wasAtBottom;
      void archive.put(archivedFromClosed(entry), serializeTerminalTranscript(pane.terminal));
      pane.onParkedExit = () => {
        if (pane.disposed) return;
        void updateArchivedSnapshot(entry, pane);
        entry.transcript = serializeTerminalTranscript(pane.terminal);
        entry.cwd = pane.cwd;
        entry.title = pane.title;
        entry.foregroundProcess = undefined;
        entry.agent = undefined;
        entry.livePane = undefined;
        detachAndDisposePane(pane);
        recentMenuVersion++;
        updateChrome();
      };
    } else {
      const transcript = serializeTerminalTranscript(pane.terminal);
      if (pane.info) {
        try { await invoke('close_session', { id: pane.info.id }); }
        catch { /* Session may have already exited. */ }
      }
      const entry = recordClosedTerminal(workspace, pane, transcript);
      void archive.put(archivedFromClosed(entry), transcript);
      detachAndDisposePane(pane);
    }
    const orderIndex = terminalOrder.indexOf(pane.key);
    if (orderIndex >= 0) terminalOrder.splice(orderIndex, 1);
    workspace.panes = workspace.panes.filter(item => item !== pane);
    workspace.layout = removeFromLayout(workspace.layout, pane.key);
    syncWorkspacePaneOrder(workspace);
    workspace.activePane = workspace.panes[0]?.key ?? '';
    workspace.element.dataset.count = String(workspace.panes.length);
    syncWorkspaceGroupState(workspace);
    renderWorkspaceLayout(workspace);
    if (!workspace.panes.length) {
      workspace.element.remove();
      workspaces.splice(workspaces.indexOf(workspace), 1);
      if (!workspaces.length) await quitApp();
      else selectWorkspace(workspaces[0].key);
    } else {
      updateChrome();
      requestAnimationFrame(() => {
        workspace.panes.forEach(item => item.fit.fit());
        focusTerminal();
      });
    }
  } finally {
    closingPanes.delete(pane);
  }
}

async function restoreArchivedTerminal(id: string) {
  // A still-parked session resumes live instead of from its snapshot.
  if (recentlyClosed.some(entry => entry.id === id)) {
    recoverClosedTerminal(id);
    return;
  }
  const entry = archive.get(id);
  if (!entry) return;
  let transcript = '';
  try {
    transcript = await archive.transcript(id);
  } catch (error) {
    toast(`Could not read archived output: ${String(error)}`);
  }
  if (!archive.has(id)) return;
  const name = uniqueRecoveredTerminalName(entry.tabName);
  createWorkspace(name, entry.cwd, { tabName: name, transcript: transcript || undefined, fallbackCwd: '~' });
  void archive.remove(id);
  toast(`Restored ${name} from the archive (${shortPath(entry.cwd)}).`);
}

function archiveRelativeDate(closedAt: number): string {
  const diff = Math.max(0, Date.now() - closedAt) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86_400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 7 * 86_400) return `${Math.floor(diff / 86_400)} d ago`;
  return new Date(closedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: diff > 300 * 86_400 ? 'numeric' : undefined });
}

function archiveItems(): PaletteItem[] {
  return archive.list().map(entry => {
    const parked = recentlyClosed.find(item => item.id === entry.id);
    const live = Boolean(desktop && parked?.livePane && !parked.livePane.disposed);
    const parts: string[] = [];
    if (entry.agent) parts.push(AGENT_META[entry.agent].shortLabel);
    else if (entry.foregroundProcess) parts.push(entry.foregroundProcess);
    parts.push(shortPath(entry.cwd));
    return {
      id: `archive:${entry.id}`,
      category: 'Archived',
      title: entry.tabName,
      subtitle: parts.join(' · '),
      badge: live ? `Live · ${archiveRelativeDate(entry.closedAt)}` : archiveRelativeDate(entry.closedAt),
      icon: paneIconName(entry),
      keywords: [entry.cwd, entry.foregroundProcess ?? '', ...(entry.agent ? AGENT_META[entry.agent].keywords : [])],
      action: () => { void restoreArchivedTerminal(entry.id); },
      remove: () => { void archive.remove(entry.id); },
      removeLabel: 'Remove from archive',
    };
  });
}

function updateArchivedButton() {
  const count = archive.list().length;
  $('#archived-count').textContent = String(count);
  const button = $<HTMLButtonElement>('#archived-button');
  button.setAttribute('aria-label', `Archived terminals (${count})`);
  button.title = count ? `Archived terminals (${count})` : 'No archived terminals yet';
  const clear = document.querySelector<HTMLButtonElement>('#archive-clear');
  if (clear) {
    clear.disabled = count === 0;
    if (!count) resetArchiveClear();
  }
}

let archiveClearTimer: ReturnType<typeof setTimeout> | undefined;
function resetArchiveClear() {
  clearTimeout(archiveClearTimer);
  const clear = $<HTMLButtonElement>('#archive-clear');
  clear.classList.remove('is-confirming');
  clear.textContent = 'Clear archive';
}

function setFieldError(input: HTMLInputElement, errorEl: HTMLElement, message?: string, baseDescribedBy?: string) {
  if (message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', baseDescribedBy ? `${errorEl.id} ${baseDescribedBy}` : errorEl.id);
  } else {
    errorEl.textContent = '';
    errorEl.hidden = true;
    input.removeAttribute('aria-invalid');
    if (baseDescribedBy) input.setAttribute('aria-describedby', baseDescribedBy);
    else input.removeAttribute('aria-describedby');
  }
}

function openWorkspaceDialog() {
  const pane = activePane();
  const initialFolder = pane?.cwd || '~';
  const nameInput = $<HTMLInputElement>('#workspace-name');
  nameInput.value = '';
  setFieldError(nameInput, $('#workspace-name-error'));
  const folderInput = $<HTMLInputElement>('#workspace-folder');
  folderInput.value = initialFolder;
  $<HTMLDialogElement>('#workspace-dialog').showModal();
  nameInput.focus();
  if (pane && desktop && pane.status === 'running') {
    void refreshPaneState(pane).then(() => {
      if ($<HTMLDialogElement>('#workspace-dialog').open && folderInput.value === initialFolder && pane.cwd !== initialFolder) {
        folderInput.value = pane.cwd;
      }
    });
  }
}
function openSettings(target?: 'font-size' | 'app-zoom' | 'theme-color' | 'agent-indicators' | 'restore-session' | 'shortcuts') {
  const dialog = $<HTMLDialogElement>('#settings-dialog');
  dialog.querySelectorAll('.setting-target').forEach(element => element.classList.remove('setting-target'));
  setThemePaletteOpen(target === 'theme-color');
  if (!dialog.open) dialog.showModal();
  if (target === 'font-size' || target === 'app-zoom') {
    const input = $<HTMLInputElement>(`#${target}`);
    dialog.querySelector<HTMLElement>(`label[for="${target}"]`)?.classList.add('setting-target');
    input.focus();
    input.scrollIntoView({ block: 'nearest' });
  } else if (target === 'theme-color') {
    $('#theme-color-heading').classList.add('setting-target');
    const trigger = $<HTMLButtonElement>('#theme-color-trigger');
    trigger.focus();
    $('#theme-color-setting').scrollIntoView({ block: 'nearest' });
  } else if (target === 'agent-indicators') {
    $('#agent-indicators-heading').classList.add('setting-target');
    const toggle = $<HTMLInputElement>('#agent-indicators');
    toggle.focus();
    $('#agent-indicators-setting').scrollIntoView({ block: 'nearest' });
  } else if (target === 'restore-session') {
    $('#restore-session-heading').classList.add('setting-target');
    $<HTMLInputElement>('#restore-session').focus();
    $('#restore-session-setting').scrollIntoView({ block: 'nearest' });
  } else if (target === 'shortcuts') {
    const shortcuts = $('#settings-shortcuts');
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
    const groupColor = isSplit ? splitColorDisplay(owner.groupColor) : undefined;
    const agentMeta = agentIndicatorsEnabled && pane.agent ? AGENT_META[pane.agent] : undefined;
    const agentState = paneAgentState(pane);
    const subtitleParts: string[] = [];
    if (isSplit) subtitleParts.push(`${splitGroupDisplayName(owner)} (${owner.panes.length})`);
    if (agentMeta && agentState) subtitleParts.push(`${agentMeta.label} · ${AGENT_STATE_LABELS[agentState]}`);
    else if (pane.foregroundProcess) subtitleParts.push(pane.foregroundProcess);
    else if (pane.title && pane.title !== 'shell') subtitleParts.push(pane.title);
    subtitleParts.push(shortPath(pane.cwd));
    items.push({
      id: `terminal:${pane.key}`,
      category: 'Terminals',
      title: pane.tabName,
      subtitle: subtitleParts.join(' · '),
      badge: isActive ? 'Active' : undefined,
      shortcut: index < 9 ? `⌘ ${index + 1}` : undefined,
      accentColor: groupColor?.accent,
      agentState,
      icon: paneIconName(pane),
      keywords: [
        'terminal', 'switch', 'tab', 'pane', 'open',
        owner?.name ?? '', owner?.groupName ?? '', groupColor?.label ?? '', pane.title, pane.foregroundProcess ?? '', pane.cwd,
        ...(agentMeta ? agentMeta.keywords : []),
        ...(agentState ? [agentState, AGENT_STATE_LABELS[agentState]] : []),
      ],
      action: () => selectTerminal(pane.key, true),
    });
  }

  for (const [index, entry] of recentlyClosed.entries()) {
    const groupColor = entry.wasSplit ? splitColorDisplay(entry.groupColor) : undefined;
    const isLive = Boolean(entry.livePane && !entry.livePane.disposed && (entry.livePane.status === 'running' || entry.livePane.status === 'starting'));
    const subtitleParts: string[] = [];
    if (entry.wasSplit && entry.groupName?.trim()) subtitleParts.push(entry.groupName.trim());
    if (entry.foregroundProcess) subtitleParts.push(entry.foregroundProcess);
    else if (entry.title && entry.title !== 'shell') subtitleParts.push(entry.title);
    subtitleParts.push(shortPath(entry.cwd));
    items.push({
      id: `recent:${entry.id}`,
      category: 'Recently closed',
      title: entry.tabName,
      subtitle: subtitleParts.join(' · '),
      badge: index === 0 ? (isLive && desktop ? 'Live · Last closed' : 'Last closed') : (isLive && desktop ? 'Live' : undefined),
      accentColor: groupColor?.accent,
      icon: 'restore',
      keywords: [
        'recover', 'reopen', 'restore', 'undo', 'closed', 'deleted', 'recent', 'terminal', isLive ? 'live' : 'ended',
        entry.workspaceName, entry.groupName ?? '', entry.title, entry.foregroundProcess ?? '', entry.cwd,
      ],
      action: () => { recoverClosedTerminal(entry.id); },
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
      action: () => { void createWorkspaceFromActive(); },
    },
    {
      id: 'action:recover-terminal',
      category: 'Actions',
      title: 'Recover closed terminal',
      subtitle: recentlyClosed.length
        ? `Reopen ${recentlyClosed[0].tabName} · ${closedEntryMeta(recentlyClosed[0])}`
        : 'No recently closed terminals in this session',
      shortcut: formatShiftShortcut('T'),
      icon: 'restore',
      keywords: ['recover', 'reopen', 'restore', 'undo', 'closed', 'deleted', 'recent', 'terminal', 'tab', 'history'],
      action: () => { recoverClosedTerminal(); },
    },
    ...(recentlyClosed.length
      ? [{
          id: 'action:clear-recent',
          category: 'Actions' as const,
          title: 'Clear recently closed terminals',
          subtitle: 'Clear recovery list and end any parked live sessions',
          icon: 'close' as const,
          keywords: ['clear', 'end', 'kill', 'stop', 'closed', 'recent', 'live', 'parked', 'sessions'],
          action: () => { void clearRecentlyClosed(); focusTerminal(); },
        }]
      : []),
    {
      id: 'action:open-archive',
      category: 'Actions',
      title: 'Archived terminals…',
      subtitle: archive.list().length ? `${archive.list().length} saved · restore with output history` : 'No archived terminals yet',
      icon: 'archive',
      keywords: ['archive', 'archived', 'history', 'closed', 'old', 'restore', 'saved', 'past', 'terminal'],
      action: () => openArchive(),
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
    ...(currentPane
      ? [{
          id: 'action:rename-terminal',
          category: 'Actions' as const,
          title: 'Rename terminal…',
          subtitle: `Rename ${currentPane.tabName}`,
          icon: 'edit' as const,
          keywords: ['rename', 'name', 'title', 'label', 'edit', 'terminal', 'tab', currentPane.tabName],
          action: () => openRenameTerminalDialog(currentPane),
        }]
      : []),
    {
      id: 'action:split-terminal',
      category: 'Actions',
      title: 'Split terminal right',
      subtitle: currentWorkspace && currentWorkspace.panes.length >= 4
        ? 'Maximum of 4 terminals in this split view'
        : 'Open a new terminal to the side of the active tab',
      shortcut: '⌘ D',
      icon: 'splitRight',
      keywords: ['create', 'new', 'terminal', 'split', 'pane', 'side by side', 'right', 'horizontal', 'column'],
      action: () => split('right'),
    },
    {
      id: 'action:split-terminal-below',
      category: 'Actions',
      title: 'Split terminal below',
      subtitle: currentWorkspace && currentWorkspace.panes.length >= 4
        ? 'Maximum of 4 terminals in this split view'
        : 'Open a new terminal under the active tab',
      shortcut: '⌘ ⇧ D',
      icon: 'splitDown',
      keywords: ['create', 'new', 'terminal', 'split', 'pane', 'below', 'under', 'down', 'bottom', 'vertical', 'stacked', 'row'],
      action: () => split('bottom'),
    },
  );

  if (currentWorkspace && currentWorkspace.panes.length > 1 && currentPane) {
    const branch = activeSplitBranch(currentWorkspace, currentPane.key);
    if (branch) {
      const toStacked = branch.direction === 'row';
      items.push({
        id: 'action:toggle-split-direction',
        category: 'Actions',
        title: toStacked ? 'Stack split vertically' : 'Place split side by side',
        subtitle: toStacked ? 'Place the split terminal under the other' : 'Place the split terminals side by side',
        icon: toStacked ? 'splitDown' : 'splitRight',
        keywords: ['split', 'layout', 'direction', 'orientation', 'flip', 'toggle', 'under', 'below', 'stacked', 'vertical', 'side', 'horizontal'],
        action: () => toggleSplitDirection(currentWorkspace, currentPane.key),
      });
    }
    items.push(
      {
        id: 'action:edit-split-group',
        category: 'Actions',
        title: 'Edit split group…',
        subtitle: `Rename, recolor, or change layout of ${splitGroupDisplayName(currentWorkspace)}`,
        accentColor: splitColorDisplay(currentWorkspace.groupColor).accent,
        icon: 'split',
        keywords: ['rename', 'color', 'colour', 'palette', 'layout', 'stacked', 'under', 'side', 'split', 'group', 'label', 'edit', 'tint', 'tag', 'appearance'],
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
      subtitle: `${fontSize} px · Settings`,
      icon: 'settings',
      keywords: ['settings', 'preferences', 'font', 'text', 'size', 'typography', 'terminal'],
      action: () => openSettings('font-size'),
    },
    {
      id: 'setting:app-zoom',
      category: 'Settings',
      title: 'App zoom',
      subtitle: `${Math.round(appZoom * 100)}% · Settings`,
      icon: 'settings',
      keywords: ['settings', 'preferences', 'zoom', 'scale', 'interface', 'ui'],
      action: () => openSettings('app-zoom'),
    },
    {
      id: 'setting:theme-color',
      category: 'Settings',
      title: 'Main color',
      subtitle: `${themeColor === DEFAULT_MAIN_COLOR ? 'Default (#000000)' : themeColor.toUpperCase()} · Settings`,
      accentColor: themeColor === DEFAULT_MAIN_COLOR ? undefined : themeColor,
      icon: 'settings',
      keywords: ['settings', 'preferences', 'theme', 'color', 'colour', 'palette', 'background', 'tone', 'main', 'appearance', 'dark', 'light'],
      action: () => openSettings('theme-color'),
    },
    {
      id: 'setting:agent-indicators',
      category: 'Settings',
      title: 'Agent status',
      subtitle: `${agentIndicatorsEnabled ? 'Enabled' : 'Disabled'} · agy (Gemini), Claude, Codex · Settings`,
      icon: 'agentAgy',
      keywords: ['settings', 'preferences', 'agent', 'status', 'icon', 'thinking', 'spinner', 'agy', 'gemini', 'claude', 'codex', 'green', 'yellow', 'confirmation', 'permission'],
      action: () => openSettings('agent-indicators'),
    },
    {
      id: 'setting:toggle-agent-indicators',
      category: 'Settings',
      title: agentIndicatorsEnabled ? 'Disable agent status' : 'Enable agent status',
      subtitle: 'Toggle agy (Gemini), Claude, and Codex icons and activity indicators',
      icon: 'agentAgy',
      keywords: ['settings', 'preferences', 'toggle', 'agent', 'status', 'icon', 'thinking', 'agy', 'gemini', 'claude', 'codex'],
      action: () => {
        setAgentIndicatorsEnabled(!agentIndicatorsEnabled);
        toast(agentIndicatorsEnabled ? 'Agent status indicators enabled.' : 'Agent status indicators disabled.');
        focusTerminal();
      },
    },
    {
      id: 'setting:toggle-restore-session',
      category: 'Settings',
      title: restoreSessionEnabled ? 'Disable restoring terminals on launch' : 'Enable restoring terminals on launch',
      subtitle: `${restoreSessionEnabled ? 'Enabled' : 'Disabled'} · Reopen terminals, splits, names, and folders next time`,
      icon: 'restore',
      keywords: ['settings', 'preferences', 'restore', 'session', 'layout', 'launch', 'startup', 'reopen', 'remember', 'persist', 'save'],
      action: () => {
        setRestoreSessionEnabled(!restoreSessionEnabled);
        toast(restoreSessionEnabled ? 'Terminals will be restored on next launch.' : 'Terminals will not be restored on launch.');
        focusTerminal();
      },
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
      id: 'setting:settings',
      category: 'Settings',
      title: 'Settings',
      subtitle: 'All settings and keyboard shortcuts',
      shortcut: '⌘ ,',
      icon: 'settings',
      keywords: ['settings', 'preferences', 'options', 'config', 'configuration'],
      action: () => openSettings(),
    },
    {
      id: 'setting:shortcuts',
      category: 'Settings',
      title: 'Keyboard shortcuts',
      subtitle: 'View shortcuts in Settings',
      icon: 'settings',
      keywords: ['settings', 'preferences', 'shortcuts', 'hotkeys', 'keybindings', 'help'],
      action: () => openSettings('shortcuts'),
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
    {
      id: 'setting:reset-theme-color',
      category: 'Settings',
      title: 'Reset main color',
      subtitle: 'Restore #000000 default',
      icon: 'settings',
      keywords: ['settings', 'preferences', 'reset', 'default', 'theme', 'color', 'colour', 'black', 'appearance'],
      action: () => {
        setThemeColor(DEFAULT_MAIN_COLOR);
        toast('Main color reset to default.');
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
const archivePalette = createCommandPalette({
  dialog: $<HTMLDialogElement>('#archive-dialog'),
  input: $<HTMLInputElement>('#archive-input'),
  list: $('#archive-list'),
  status: $('#archive-status'),
  closeButton: $<HTMLButtonElement>('#archive-close'),
  getItems: archiveItems,
  renderIcon: icon,
  fallbackFocus: focusTerminal,
  idPrefix: 'archive-option',
  groupLabels: false,
  emptyText: query => (query ? 'No matching archived terminals.' : 'No archived terminals yet. Closed terminals appear here.'),
});
function openArchive() {
  const openMenu = anyPopupMenuOpen();
  if (openMenu) closeMenuPopover(openMenu);
  if (document.querySelector('dialog[open]')) return;
  resetArchiveClear();
  archivePalette.open();
}
$('#archived-button').addEventListener('click', openArchive);
$('#archive-dialog').addEventListener('close', resetArchiveClear);
// Clearing is permanent, so it takes a second press to confirm.
$('#archive-clear').addEventListener('click', () => {
  const clear = $<HTMLButtonElement>('#archive-clear');
  if (!archive.list().length) return;
  if (!clear.classList.contains('is-confirming')) {
    clear.classList.add('is-confirming');
    clear.textContent = `Confirm: delete ${archive.list().length}`;
    clearTimeout(archiveClearTimer);
    archiveClearTimer = setTimeout(resetArchiveClear, 4000);
    return;
  }
  resetArchiveClear();
  void archive.clear();
  $<HTMLInputElement>('#archive-input').focus();
});
function openSearch() {
  if (!activePane()) return;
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
async function split(edge: SplitEdge = 'right', targetPane?: Pane) {
  const target = targetPane ?? activePane();
  const workspace = target ? workspaces.find(item => item.panes.includes(target)) : current();
  if (!workspace) return;
  if (workspace.panes.length >= 4) {
    toast('A split view supports up to four terminals.');
    focusTerminal();
    return;
  }
  if (target) await refreshPaneState(target);
  if (!workspaces.includes(workspace) || workspace.panes.length >= 4) return;
  const switching = workspace.key !== activeWorkspace;
  addPane(workspace, target?.cwd || workspace.cwd, { targetKey: target?.key, edge });
  if (switching) selectWorkspace(workspace.key, true);
}

// Popup menus: Split options toolbar menu and right-click Tab context menu.

const splitMenuTrigger = $<HTMLButtonElement>('#split-menu-button');
const splitMenuPopover = $<HTMLElement>('#split-menu');
const recentMenuTrigger = $<HTMLButtonElement>('#recent-menu-button');
const recentMenuPopover = $<HTMLElement>('#recent-menu');
const tabMenuAnchor = $<HTMLElement>('#tab-menu-anchor');
const tabContextMenu = $<HTMLElement>('#tab-context-menu');
const popupMenus = [splitMenuPopover, recentMenuPopover, tabContextMenu];
const menuTriggers = new Map<HTMLElement, HTMLButtonElement>([
  [splitMenuPopover, splitMenuTrigger],
  [recentMenuPopover, recentMenuTrigger],
]);
const enterOnOpen = new WeakSet<HTMLElement>();
let pointerTrigger: HTMLElement | null = null;
let tabContextTarget: { pane: Pane; owner: Workspace; returnFocus: HTMLElement | null } | undefined;

const anyPopupMenuOpen = () => findOpenMenu(popupMenus);

installMenuKeyboard(popupMenus, menuTriggers);

for (const [menu, trigger] of menuTriggers) {
  trigger.addEventListener('pointerdown', () => { pointerTrigger = trigger; });
  trigger.addEventListener('click', () => {
    if (pointerTrigger !== trigger) enterOnOpen.add(menu);
    pointerTrigger = null;
  });
  trigger.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.key === 'ArrowDown') {
      if (isMenuOpen(menu)) {
        event.preventDefault();
        event.stopPropagation();
        menuItems(menu)[0]?.focus({ preventScroll: true });
      } else if (!document.body.classList.contains('app-navigation')) {
        event.preventDefault();
        event.stopPropagation();
        enterOnOpen.add(menu);
        trigger.click();
      }
    }
  });
  menu.addEventListener('toggle', () => {
    const open = isMenuOpen(menu);
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      if (menu === splitMenuPopover) updateSplitMenuState();
      else if (menu === recentMenuPopover) {
        updateRecentMenuState();
        for (const entry of recentlyClosed) {
          if (entry.livePane && !entry.livePane.disposed && entry.livePane.status === 'running') {
            void refreshPaneState(entry.livePane);
          }
        }
      }
      positionMenuFallback(menu, trigger, true, desktop ? 1 : appliedAppZoom);
      if (enterOnOpen.has(menu)) {
        enterOnOpen.delete(menu);
        menuItems(menu)[0]?.focus({ preventScroll: true });
      } else {
        trigger.focus({ preventScroll: true });
      }
    } else {
      enterOnOpen.delete(menu);
    }
  });
}

function openTabContextMenu(event: MouseEvent, pane: Pane) {
  event.preventDefault();
  event.stopPropagation();
  if (document.querySelector('dialog[open]')) return;
  const owner = workspaces.find(item => item.panes.includes(pane));
  if (!owner) return;
  const scale = desktop ? 1 : appliedAppZoom;
  tabMenuAnchor.style.left = `${event.clientX / scale}px`;
  tabMenuAnchor.style.top = `${event.clientY / scale}px`;
  const canSplit = owner.panes.length < 4;
  const isSplit = owner.panes.length > 1;
  const branch = activeSplitBranch(owner, pane.key);
  $('#tab-menu-split-right').toggleAttribute('disabled', !canSplit);
  $('#tab-menu-split-below').toggleAttribute('disabled', !canSplit);
  $('#tab-menu-split-sep').hidden = !isSplit;
  const flipBtn = $<HTMLButtonElement>('#tab-menu-flip');
  flipBtn.hidden = !branch;
  if (branch) {
    const toStacked = branch.direction === 'row';
    flipBtn.innerHTML = `${icon(toStacked ? 'splitDown' : 'splitRight')}<span class="menu-item-label">${toStacked ? 'Stack vertically' : 'Place side by side'}</span>`;
  }
  $('#tab-menu-edit-group').hidden = !isSplit;
  $('#tab-menu-unsplit').hidden = !isSplit;
  $('#tab-menu-recover').hidden = recentlyClosed.length === 0;
  tabContextTarget = {
    pane,
    owner,
    returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
  };
  if (isMenuOpen(tabContextMenu)) closeMenuPopover(tabContextMenu);
  openMenuPopover(tabContextMenu, tabMenuAnchor);
}

tabContextMenu.addEventListener('toggle', () => {
  const open = isMenuOpen(tabContextMenu);
  if (open) {
    positionMenuFallback(tabContextMenu, tabMenuAnchor, false, desktop ? 1 : appliedAppZoom);
    if (enterOnOpen.has(tabContextMenu)) {
      enterOnOpen.delete(tabContextMenu);
      menuItems(tabContextMenu)[0]?.focus({ preventScroll: true });
    } else {
      tabContextMenu.querySelector<HTMLElement>('[focusgroup~="menu"]')?.focus({ preventScroll: true });
    }
  } else {
    enterOnOpen.delete(tabContextMenu);
    const target = tabContextTarget;
    tabContextTarget = undefined;
    if (target && !document.querySelector('dialog[open]') && (!document.activeElement || document.activeElement === document.body || tabContextMenu.contains(document.activeElement))) {
      if (target.returnFocus?.closest('.terminal-host')) focusTerminal();
      else if (target.returnFocus?.isConnected) target.returnFocus.focus();
      else focusTerminal();
    }
  }
});

installMenuDismissal(popupMenus, menuTriggers);

splitMenuPopover.addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-menu-action]') : null;
  if (!button || button.disabled) return;
  const action = button.dataset.menuAction;
  closeMenuPopover(splitMenuPopover);
  if (action === 'split-right') split('right');
  else if (action === 'split-below') split('bottom');
  else if (action === 'split-flip') {
    const workspace = current();
    if (workspace) toggleSplitDirection(workspace, activePane()?.key);
  }
});

recentMenuPopover.addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
  if (!button || button.disabled) return;
  const recoverId = button.dataset.recoverId;
  const action = button.dataset.recoverAction;
  closeMenuPopover(recentMenuPopover);
  if (recoverId) {
    recoverClosedTerminal(recoverId);
  } else if (action === 'clear') {
    void clearRecentlyClosed();
    focusTerminal();
  }
});

tabContextMenu.addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-tab-action]') : null;
  if (!button || button.disabled || !tabContextTarget) return;
  const { pane, owner } = tabContextTarget;
  const action = button.dataset.tabAction;
  tabContextTarget = undefined;
  closeMenuPopover(tabContextMenu);
  if (action === 'rename') openRenameTerminalDialog(pane);
  else if (action === 'split-right') split('right', pane);
  else if (action === 'split-below') split('bottom', pane);
  else if (action === 'flip') {
    if (owner.key !== activeWorkspace) selectWorkspace(owner.key, false);
    toggleSplitDirection(owner, pane.key);
  } else if (action === 'edit-group') {
    openSplitGroupDialog(owner);
  } else if (action === 'unsplit') {
    unsplitTerminal(pane);
  } else if (action === 'recover') {
    recoverClosedTerminal();
  } else if (action === 'close') {
    requestClose(owner, pane);
  }
});

$('#add-workspace').onclick = openWorkspaceDialog;
$('#toggle-sidebar').onclick = () => setSidebarHidden(!sidebarHidden);
$('#new-workspace').onclick = openWorkspaceDialog;
$('#new-tab').onclick = () => { void createWorkspaceFromActive(); };
$('#split').onclick = () => { void split('right'); };
$('#command-palette').onclick = () => {
  if (!document.querySelector('dialog[open]')) commandPalette.open();
};
$('#settings').onclick = () => openSettings();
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
const workspaceNameInput = $<HTMLInputElement>('#workspace-name');
const workspaceNameError = $('#workspace-name-error');
workspaceNameInput.addEventListener('input', () => {
  if (!workspaceNameError.hidden) setFieldError(workspaceNameInput, workspaceNameError);
});
workspaceNameInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
});
$('#workspace-form').onsubmit = event => {
  event.preventDefault();
  const name = workspaceNameInput.value.trim();
  if (!name) {
    setFieldError(workspaceNameInput, workspaceNameError, 'Enter a terminal name.');
    workspaceNameInput.focus();
    return;
  }
  const existing = findTerminalByName(name);
  if (existing) {
    setFieldError(workspaceNameInput, workspaceNameError, `A terminal named “${existing.tabName}” already exists.`);
    workspaceNameInput.focus();
    workspaceNameInput.select();
    return;
  }
  setFieldError(workspaceNameInput, workspaceNameError);
  const cwd = $<HTMLInputElement>('#workspace-folder').value.trim() || '~';
  $<HTMLDialogElement>('#workspace-dialog').close();
  createWorkspace(name, cwd);
};

const renameTerminalDialog = $<HTMLDialogElement>('#rename-terminal-dialog');
const renameTerminalInput = $<HTMLInputElement>('#rename-terminal-name');
const renameTerminalError = $('#rename-terminal-error');
let renamingPane: Pane | undefined;

function openRenameTerminalDialog(pane: Pane) {
  if (pane.disposed || pane.parked || document.querySelector('dialog[open]')) return;
  renamingPane = pane;
  renameTerminalInput.value = pane.tabName;
  setFieldError(renameTerminalInput, renameTerminalError, undefined, 'rename-terminal-hint');
  renameTerminalDialog.showModal();
  renameTerminalInput.focus();
  renameTerminalInput.select();
}
renameTerminalInput.addEventListener('input', () => {
  if (!renameTerminalError.hidden) setFieldError(renameTerminalInput, renameTerminalError, undefined, 'rename-terminal-hint');
});
renameTerminalInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
});
$('#rename-terminal-form').onsubmit = event => {
  event.preventDefault();
  const pane = renamingPane;
  if (!pane || pane.disposed || pane.parked) {
    renameTerminalDialog.close();
    return;
  }
  const name = renameTerminalInput.value.trim();
  if (!name) {
    setFieldError(renameTerminalInput, renameTerminalError, 'Enter a terminal name.', 'rename-terminal-hint');
    renameTerminalInput.focus();
    return;
  }
  const existing = findTerminalByName(name, pane.key);
  if (existing) {
    setFieldError(renameTerminalInput, renameTerminalError, `A terminal named “${existing.tabName}” already exists.`, 'rename-terminal-hint');
    renameTerminalInput.focus();
    renameTerminalInput.select();
    return;
  }
  pane.tabName = name;
  const owner = workspaces.find(item => item.panes.includes(pane));
  if (owner && owner.panes.length === 1) owner.name = name;
  setFieldError(renameTerminalInput, renameTerminalError, undefined, 'rename-terminal-hint');
  updateChrome();
  renameTerminalDialog.close();
};
renameTerminalDialog.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (active?.closest('.dialog-actions') && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    event.stopPropagation();
    const buttons = Array.from(renameTerminalDialog.querySelectorAll<HTMLButtonElement>('.dialog-actions button:not(:disabled)'));
    const index = buttons.findIndex(button => button === active);
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    buttons[(index + delta + buttons.length) % buttons.length]?.focus();
  }
});
const splitGroupDialog = $<HTMLDialogElement>('#split-group-dialog');
const splitGroupColors = $('#split-group-colors');
const splitGroupLayout = $('#split-group-layout');
const splitGroupCustomToggle = $<HTMLButtonElement>('#split-group-custom-toggle');
const splitGroupCustomDot = $('#split-group-custom-dot');
const splitGroupCustomHex = $('#split-group-custom-hex');
const splitGroupColorPaletteHost = $('#split-group-color-palette');
let editingGroupWorkspace: Workspace | undefined;
let selectedGroupColor: SplitColorValue = 'default';
let lastCustomGroupColor = DEFAULT_CUSTOM_SPLIT_COLOR;
let selectedGroupDirection: SplitDirection = 'row';
let splitGroupOpenedFromNav = false;

const splitGroupColorPalette = createColorPalette({
  container: splitGroupColorPaletteHost,
  idPrefix: 'split-palette',
  label: 'Custom split group color palette',
  initialColor: DEFAULT_CUSTOM_SPLIT_COLOR,
  onChange: hex => {
    lastCustomGroupColor = hex;
    selectSplitGroupColor(hex, false, { syncPicker: false });
  },
});

function setSplitCustomPaletteOpen(open: boolean) {
  splitGroupColorPaletteHost.hidden = !open;
  splitGroupCustomToggle.setAttribute('aria-expanded', String(open));
}

function selectSplitGroupColor(color: SplitColorValue, moveFocus = false, options?: { syncPicker?: boolean }) {
  selectedGroupColor = color;
  const info = splitColorDisplay(color);
  const customActive = isCustomSplitColor(color);
  $('#split-group-color-value').textContent = info.label;
  const swatches = Array.from(splitGroupColors.querySelectorAll<HTMLButtonElement>('.color-swatch'));
  for (const [index, button] of swatches.entries()) {
    const checked = !customActive && button.dataset.color === color;
    button.setAttribute('aria-checked', String(checked));
    button.tabIndex = checked || (customActive && index === 0) ? 0 : -1;
    if (checked && moveFocus) button.focus();
  }
  splitGroupCustomToggle.dataset.active = String(customActive);
  if (customActive && info.accent) {
    delete splitGroupCustomDot.dataset.customSpectrum;
    splitGroupCustomDot.style.setProperty('--swatch-color', info.accent);
    splitGroupCustomDot.style.setProperty('--swatch-fg', contrastingTextColor(info.accent));
    splitGroupCustomHex.textContent = info.accent.toUpperCase();
    lastCustomGroupColor = info.accent;
    if (options?.syncPicker !== false) {
      splitGroupColorPalette.setColor(info.accent, { silent: true });
    }
  } else {
    splitGroupCustomDot.dataset.customSpectrum = '';
    splitGroupCustomDot.style.removeProperty('--swatch-color');
    splitGroupCustomDot.style.removeProperty('--swatch-fg');
    splitGroupCustomHex.textContent = '';
  }
}

function selectSplitGroupDirection(direction: SplitDirection, moveFocus = false) {
  selectedGroupDirection = direction;
  $('#split-group-layout-value').textContent = direction === 'row' ? 'Side by side' : 'Stacked';
  for (const button of splitGroupLayout.querySelectorAll<HTMLButtonElement>('.layout-choice')) {
    const checked = button.dataset.direction === direction;
    button.setAttribute('aria-checked', String(checked));
    button.tabIndex = checked ? 0 : -1;
    if (checked && moveFocus) button.focus();
  }
}
for (const button of splitGroupLayout.querySelectorAll<HTMLButtonElement>('.layout-choice')) {
  button.onclick = () => selectSplitGroupDirection(button.dataset.direction as SplitDirection, true);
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
  if (option.accent) {
    dot.style.setProperty('--swatch-color', option.accent);
    dot.style.setProperty('--swatch-fg', contrastingTextColor(option.accent));
  } else {
    dot.dataset.default = '';
  }
  dot.innerHTML = icon('check');
  swatch.append(dot);
  swatch.onclick = () => {
    setSplitCustomPaletteOpen(false);
    selectSplitGroupColor(option.id, true);
  };
  splitGroupColors.append(swatch);
}
splitGroupCustomToggle.onclick = () => {
  const opening = splitGroupColorPaletteHost.hidden;
  if (opening && !isCustomSplitColor(selectedGroupColor)) {
    const seed = splitColorDisplay(selectedGroupColor).accent ?? lastCustomGroupColor;
    splitGroupColorPalette.setColor(seed, { silent: true });
    selectSplitGroupColor(seed, false, { syncPicker: false });
  }
  setSplitCustomPaletteOpen(opening);
  splitGroupCustomToggle.focus();
  if (opening) splitGroupColorPaletteHost.scrollIntoView({ block: 'nearest' });
};
function openSplitGroupDialog(workspace: Workspace) {
  if (workspace.panes.length < 2 || document.querySelector('dialog[open]')) return;
  editingGroupWorkspace = workspace;
  splitGroupOpenedFromNav = document.body.classList.contains('app-navigation')
    && document.activeElement instanceof HTMLElement
    && document.activeElement.dataset.groupKey === workspace.key;
  const nameInput = $<HTMLInputElement>('#split-group-name');
  nameInput.value = workspace.groupName ?? '';
  setSplitCustomPaletteOpen(false);
  selectSplitGroupColor(workspace.groupColor ?? 'default');
  const rootDirection: SplitDirection = workspace.layout?.type === 'split' ? workspace.layout.direction : 'row';
  selectSplitGroupDirection(rootDirection);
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
    if (workspace.layout?.type === 'split' && workspace.layout.direction !== selectedGroupDirection) {
      workspace.layout.direction = selectedGroupDirection;
      renderWorkspaceLayout(workspace);
      requestAnimationFrame(() => workspace.panes.forEach(pane => pane.fit.fit()));
    }
    syncWorkspaceGroupState(workspace);
    updateChrome();
  }
  splitGroupDialog.close();
};
splitGroupDialog.addEventListener('close', () => {
  setSplitCustomPaletteOpen(false);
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
  const inCustomPalette = !!active && splitGroupColorPaletteHost.contains(active);
  const inLayout = !!active?.classList.contains('layout-choice');
  const inActions = !!active?.closest('.dialog-actions');
  if (event.key === 'Escape' && !splitGroupColorPaletteHost.hidden && inCustomPalette) {
    event.preventDefault();
    event.stopPropagation();
    setSplitCustomPaletteOpen(false);
    splitGroupCustomToggle.focus();
    return;
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    event.stopPropagation();
    const activeSwatch = splitGroupColors.querySelector<HTMLButtonElement>('.color-swatch[aria-checked="true"]')
      ?? splitGroupColors.querySelector<HTMLButtonElement>('.color-swatch');
    const activeLayout = splitGroupLayout.querySelector<HTMLButtonElement>('.layout-choice[aria-checked="true"]')
      ?? splitGroupLayout.querySelector<HTMLButtonElement>('.layout-choice');
    const paletteControls = splitGroupColorPaletteHost.hidden
      ? []
      : Array.from(splitGroupColorPaletteHost.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input:not(:disabled), button:not(:disabled)'));
    const controls = [
      $<HTMLInputElement>('#split-group-name'),
      activeSwatch,
      splitGroupCustomToggle,
      ...paletteControls,
      activeLayout,
      ...Array.from(splitGroupDialog.querySelectorAll<HTMLButtonElement>('.dialog-actions button:not(:disabled)')),
    ].filter((el): el is HTMLInputElement | HTMLButtonElement => !!el && el.getClientRects().length > 0);
    const index = controls.findIndex(control => control === active || (control === activeSwatch && inColors) || (control === activeLayout && inLayout));
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    const next = controls[index < 0 ? 0 : (index + direction + controls.length) % controls.length];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (inColors && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    event.stopPropagation();
    const currentId = isPresetSplitColor(selectedGroupColor) ? selectedGroupColor : active?.dataset.color;
    const index = Math.max(0, SPLIT_COLORS.findIndex(option => option.id === currentId));
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    const next = SPLIT_COLORS[(index + delta + SPLIT_COLORS.length) % SPLIT_COLORS.length];
    setSplitCustomPaletteOpen(false);
    selectSplitGroupColor(next.id, true);
    return;
  }
  if (inLayout && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    event.stopPropagation();
    selectSplitGroupDirection(selectedGroupDirection === 'row' ? 'column' : 'row', true);
    return;
  }
  if ((inColors || inLayout) && event.key === 'Enter') {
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
  const outside = (event: PointerEvent, dialog: HTMLDialogElement) => {
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  for (const dialog of [splitGroupDialog, renameTerminalDialog]) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => { pressedOutside = outside(event, dialog); });
    dialog.addEventListener('pointerup', event => {
      if (pressedOutside && outside(event, dialog)) dialog.close();
      pressedOutside = false;
    });
  }
}

const settingsDialog = $<HTMLDialogElement>('#settings-dialog');
const themeColorTrigger = $<HTMLButtonElement>('#theme-color-trigger');
const themeColorReset = $<HTMLButtonElement>('#theme-color-reset');
const themeColorDot = $('#theme-color-dot');
const themeColorHex = $('#theme-color-hex');
const themeColorValue = $('#theme-color-value');
const themeColorPaletteHost = $('#theme-color-palette');

function setThemePaletteOpen(open: boolean) {
  themeColorPaletteHost.hidden = !open;
  themeColorTrigger.setAttribute('aria-expanded', String(open));
}

const themeColorPalette = createColorPalette({
  container: themeColorPaletteHost,
  idPrefix: 'theme-palette',
  label: 'Main terminal color palette',
  initialColor: themeColor,
  showDerivedPreview: true,
  onChange: hex => setThemeColor(hex, { syncPicker: false }),
});

function syncThemeColorControls() {
  const isDefault = themeColor === DEFAULT_MAIN_COLOR;
  themeColorValue.textContent = isDefault ? 'Default' : themeColor.toUpperCase();
  themeColorHex.textContent = themeColor.toUpperCase();
  themeColorDot.style.setProperty('--swatch-color', themeColor);
  themeColorDot.style.setProperty('--swatch-fg', contrastingTextColor(themeColor));
  themeColorTrigger.dataset.active = String(!isDefault);
  themeColorReset.disabled = isDefault;
  themeColorPalette.setDerivedSwatches(currentTheme.previewSwatches);
}

function setThemeColor(hex: string, options?: { syncPicker?: boolean }) {
  const normalized = normalizeHex(hex) ?? DEFAULT_MAIN_COLOR;
  themeColor = normalized;
  currentTheme = deriveTerminalTheme(themeColor);
  applyTerminalThemeToRoot(currentTheme);
  localStorage.setItem(THEME_COLOR_KEY, themeColor);
  for (const workspace of workspaces) {
    syncWorkspaceGroupState(workspace);
    for (const pane of workspace.panes) {
      pane.terminal.options.theme = currentTheme.xterm;
    }
  }
  for (const entry of recentlyClosed) {
    if (entry.livePane && !entry.livePane.disposed) {
      entry.livePane.terminal.options.theme = currentTheme.xterm;
    }
  }
  renderSidebar();
  syncThemeColorControls();
  if (options?.syncPicker !== false) {
    themeColorPalette.setColor(themeColor, { silent: true });
  }
}

syncThemeColorControls();

themeColorTrigger.onclick = () => {
  const opening = themeColorPaletteHost.hidden;
  setThemePaletteOpen(opening);
  themeColorTrigger.focus();
  if (opening) themeColorPaletteHost.scrollIntoView({ block: 'nearest' });
};
themeColorReset.onclick = () => {
  setThemeColor(DEFAULT_MAIN_COLOR);
  themeColorTrigger.focus();
};

const agentIndicatorsToggle = $<HTMLInputElement>('#agent-indicators');
const supportsNativeSwitch = 'switch' in HTMLInputElement.prototype;
if (!supportsNativeSwitch) {
  agentIndicatorsToggle.classList.add('switch-fallback');
  agentIndicatorsToggle.setAttribute('role', 'switch');
}
function syncAgentIndicatorsToggle() {
  agentIndicatorsToggle.checked = agentIndicatorsEnabled;
  if (!supportsNativeSwitch) {
    agentIndicatorsToggle.setAttribute('aria-checked', String(agentIndicatorsEnabled));
  }
}
function setAgentIndicatorsEnabled(enabled: boolean) {
  agentIndicatorsEnabled = enabled;
  localStorage.setItem(AGENT_INDICATORS_KEY, String(enabled));
  syncAgentIndicatorsToggle();
  recentMenuVersion++;
  for (const workspace of workspaces) {
    for (const pane of workspace.panes) {
      syncPaneAgentHeader(pane);
    }
  }
  updateChrome();
  if (enabled && desktop) {
    for (const workspace of workspaces) {
      for (const pane of workspace.panes) {
        if (pane.status === 'running' && !pane.disposed && !pane.parked) {
          void refreshPaneState(pane);
        }
      }
    }
  }
}
syncAgentIndicatorsToggle();
agentIndicatorsToggle.addEventListener('change', () => {
  setAgentIndicatorsEnabled(agentIndicatorsToggle.checked);
});

const restoreSessionToggle = $<HTMLInputElement>('#restore-session');
if (!supportsNativeSwitch) {
  restoreSessionToggle.classList.add('switch-fallback');
  restoreSessionToggle.setAttribute('role', 'switch');
}
function syncRestoreSessionToggle() {
  restoreSessionToggle.checked = restoreSessionEnabled;
  if (!supportsNativeSwitch) restoreSessionToggle.setAttribute('aria-checked', String(restoreSessionEnabled));
}
function setRestoreSessionEnabled(enabled: boolean) {
  restoreSessionEnabled = enabled;
  localStorage.setItem(RESTORE_SESSION_KEY, String(enabled));
  syncRestoreSessionToggle();
  if (enabled) saveSessionNow();
  else {
    // Turning restore off forgets the saved layout immediately.
    clearTimeout(sessionSaveTimer);
    localStorage.removeItem(SAVED_SESSION_KEY);
    lastSavedSession = '';
  }
}
syncRestoreSessionToggle();
restoreSessionToggle.addEventListener('change', () => {
  setRestoreSessionEnabled(restoreSessionToggle.checked);
});

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-dismiss]')) button.onclick = () => {
  const dialog = button.closest('dialog')!;
  dialog.close();
  if (dialog !== splitGroupDialog) focusTerminal();
};
for (const selector of ['#settings-dialog', '#workspace-dialog', '#rename-terminal-dialog', '#close-dialog']) {
  const dialog = $<HTMLDialogElement>(selector);
  dialog.addEventListener('close', () => {
    if (dialog === settingsDialog) setThemePaletteOpen(false);
    if (dialog === renameTerminalDialog) {
      renamingPane = undefined;
      setFieldError(renameTerminalInput, renameTerminalError, undefined, 'rename-terminal-hint');
    }
    if (dialog.id === 'workspace-dialog') {
      setFieldError(workspaceNameInput, workspaceNameError);
    }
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
settingsDialog.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (event.key === 'Escape' && !themeColorPaletteHost.hidden && active && themeColorPaletteHost.contains(active)) {
    event.preventDefault();
    event.stopPropagation();
    setThemePaletteOpen(false);
    themeColorTrigger.focus();
    return;
  }
  if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && (active === themeColorTrigger || active === themeColorReset) && !themeColorReset.disabled) {
    event.preventDefault();
    event.stopPropagation();
    (active === themeColorTrigger ? themeColorReset : themeColorTrigger).focus();
    return;
  }
  const settingSwitch = active === agentIndicatorsToggle
    ? { enabled: agentIndicatorsEnabled, set: setAgentIndicatorsEnabled }
    : active === restoreSessionToggle
      ? { enabled: restoreSessionEnabled, set: setRestoreSessionEnabled }
      : undefined;
  if (settingSwitch) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      const next = event.key === 'ArrowRight';
      if (settingSwitch.enabled !== next) settingSwitch.set(next);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) settingSwitch.set(!settingSwitch.enabled);
    }
  }
});
for (const selector of ['#settings-dialog', '#workspace-dialog', '#rename-terminal-dialog']) $(selector).addEventListener('keydown', event => {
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
  for (const entry of recentlyClosed) {
    if (entry.livePane && !entry.livePane.disposed) {
      entry.livePane.terminal.options.fontSize = fontSize;
    }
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
  )).filter(button => !button.disabled && !button.closest('.popup-menu, #closed-stage') && button.getClientRects().length > 0);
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
  if (!target || target.closest('.terminal-host, dialog, .popup-menu') || isEditable(target)) return;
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
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || document.querySelector('dialog[open]') || anyPopupMenuOpen()) return;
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
  const openMenu = anyPopupMenuOpen();
  if (openMenu) closeMenuPopover(openMenu);
  if (commandPalette.isOpen()) commandPalette.close();
  else if (!document.querySelector('dialog[open]')) commandPalette.open();
}, { capture: true });
// Capture recover closed terminal before browser tab recovery handles Cmd+Shift+T / Ctrl+Shift+T.
document.addEventListener('keydown', event => {
  if (event.isComposing || event.altKey || !event.shiftKey || !hasPrimaryModifier(event)) return;
  if (event.key.toLowerCase() !== 't') return;
  if (document.querySelector('dialog[open]')) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return;
  const openMenu = anyPopupMenuOpen();
  if (openMenu) closeMenuPopover(openMenu);
  recoverClosedTerminal();
}, { capture: true });
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') || anyPopupMenuOpen()) return;
  if (event.key === 'Escape' && !$('#search-bar').hidden) { $('#search-close').click(); return; }
  const key = event.key.toLowerCase();
  if (!event.isComposing && !event.altKey && !event.shiftKey && hasPrimaryModifier(event) && key === 'f') {
    event.preventDefault();
    openSearch();
    return;
  }
  if (!event.metaKey) return;
  if (key === 'd' && event.shiftKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    split('bottom');
    return;
  }
  if (event.shiftKey || event.ctrlKey || event.altKey) return;
  const handlers: Record<string, () => void> = {
    t: () => { void createWorkspaceFromActive(); }, d: () => { void split('right'); },
    w: () => { const workspace = current(); const pane = activePane(); if (workspace && pane) requestClose(workspace, pane); },
    f: openSearch, k: () => activePane()?.terminal.clear(), ',': () => openSettings(),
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

function sessionSnapshot(): SavedSession {
  return {
    version: 1,
    activeWorkspace,
    terminalOrder: [...terminalOrder],
    workspaces: workspaces
      .filter(workspace => workspace.layout && workspace.panes.length)
      .map(workspace => ({
        key: workspace.key,
        activePane: workspace.activePane,
        layout: workspace.layout!,
        panes: workspace.panes.map(pane => ({ key: pane.key, tabName: pane.tabName, cwd: pane.cwd || workspace.cwd || '~' })),
        groupName: workspace.groupName,
        groupColor: workspace.groupColor,
      })),
  };
}
function saveSessionNow() {
  clearTimeout(sessionSaveTimer);
  if (!restoreSessionEnabled || restoringSession) return;
  const snapshot = sessionSnapshot();
  // Closing every terminal starts the next launch fresh.
  if (!snapshot.workspaces.length) {
    localStorage.removeItem(SAVED_SESSION_KEY);
    lastSavedSession = '';
    return;
  }
  const json = JSON.stringify(snapshot);
  if (json === lastSavedSession) return;
  try {
    localStorage.setItem(SAVED_SESSION_KEY, json);
    lastSavedSession = json;
  } catch { /* Storage full or unavailable: skip silently; the app keeps working. */ }
}
function scheduleSessionSave() {
  if (!restoreSessionEnabled || restoringSession) return;
  clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(saveSessionNow, 800);
}
window.addEventListener('pagehide', saveSessionNow);

// Recreates saved workspaces with fresh shells in their last folders; returns false if nothing usable was saved.
function restoreSavedSession(): boolean {
  const saved = parseSavedSession(localStorage.getItem(SAVED_SESSION_KEY));
  if (!saved) return false;
  restoringSession = true;
  try {
    for (const item of saved.workspaces) {
      const [first, ...rest] = item.panes;
      createWorkspace(first.tabName, first.cwd, { workspaceKey: item.key, paneKey: first.key, tabName: first.tabName, fallbackCwd: '~' });
      const workspace = workspaces[workspaces.length - 1];
      for (const pane of rest) addPane(workspace, pane.cwd, { edge: 'right', paneKey: pane.key, tabName: pane.tabName, fallbackCwd: '~' });
      const keys = new Set(workspace.panes.map(pane => pane.key));
      if (workspace.panes.length === item.panes.length && item.panes.every(pane => keys.has(pane.key))) {
        workspace.layout = item.layout;
        syncWorkspacePaneOrder(workspace);
        renderWorkspaceLayout(workspace);
      }
      if (workspace.panes.length > 1) {
        workspace.groupName = item.groupName;
        workspace.groupColor = isPresetSplitColor(item.groupColor) || isCustomSplitColor(item.groupColor) ? item.groupColor : undefined;
      }
      syncWorkspaceGroupState(workspace);
      if (keys.has(item.activePane)) workspace.activePane = item.activePane;
    }
    const known = saved.terminalOrder.filter(key => terminalOrder.includes(key));
    const remaining = terminalOrder.filter(key => !known.includes(key));
    terminalOrder.splice(0, terminalOrder.length, ...known, ...remaining);
    normalizeTerminalOrder();
  } finally {
    restoringSession = false;
  }
  const target = workspaces.find(workspace => workspace.key === saved.activeWorkspace) ?? workspaces[0];
  if (!target) return false;
  selectWorkspace(target.key);
  return true;
}

setSidebarHidden(sidebarHidden);
updateArchivedButton();
void archive.load();
void createAgentBar($('#agent-bar'), $('#agent-usage-card')).load();
if (!(restoreSessionEnabled && restoreSavedSession())) createWorkspace(undefined, '~');
if (appZoom !== 1) setAppZoom(appZoom);

// Lightweight 1s agent activity tick (handles thinking -> responded transitions)
// and 2s desktop process inspection when agent indicators are enabled.
let agentPollTick = 0;
setInterval(() => {
  if (!agentIndicatorsEnabled) return;
  agentPollTick++;
  let visualChanged = false;
  const shouldPollProcesses = desktop && agentPollTick % 2 === 0;
  for (const workspace of workspaces) {
    for (const pane of workspace.panes) {
      if (pane.disposed || pane.parked) continue;
      if (pane.agentTracker.tick(isPaneFocused(pane)) && syncPaneAgentSnapshot(pane)) {
        visualChanged = true;
      }
      if (shouldPollProcesses && pane.info && pane.status === 'running') {
        const sinceRefresh = Date.now() - (pane.lastStateRefreshAt ?? 0);
        const minGap = pane.agent ? 1500 : 2500;
        if (sinceRefresh >= minGap) {
          void refreshPaneState(pane);
        }
      }
    }
  }
  if (visualChanged) renderSidebar();
}, 1000);
