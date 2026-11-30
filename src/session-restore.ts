// Optional layout restore: remembers workspaces, splits, names, colors, and folders between launches.
// Only structure is stored, never terminal output, scrollback, commands, or environment.
import type { SplitNode } from './layout';

export const RESTORE_SESSION_KEY = 'atelier.restoreSession';
export const SAVED_SESSION_KEY = 'atelier.savedSession.v1';

const MAX_WORKSPACES = 64;
const MAX_PANES_PER_WORKSPACE = 4;
const MAX_TEXT = 4096;

export type SavedPane = { key: string; tabName: string; cwd: string };
export type SavedWorkspace = {
  key: string;
  activePane: string;
  layout: SplitNode;
  panes: SavedPane[];
  groupName?: string;
  groupColor?: string;
};
export type SavedSession = {
  version: 1;
  activeWorkspace: string;
  terminalOrder: string[];
  workspaces: SavedWorkspace[];
};

const isText = (value: unknown, max = MAX_TEXT): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;

function layoutKeys(node: SplitNode): string[] {
  return node.type === 'pane' ? [node.paneKey] : [...layoutKeys(node.first), ...layoutKeys(node.second)];
}

function parseLayout(value: unknown, depth = 0): SplitNode | undefined {
  if (!value || typeof value !== 'object' || depth > MAX_PANES_PER_WORKSPACE) return undefined;
  const node = value as Record<string, unknown>;
  if (node.type === 'pane') return isText(node.paneKey, 64) ? { type: 'pane', paneKey: node.paneKey } : undefined;
  if (node.type !== 'split' || (node.direction !== 'row' && node.direction !== 'column')) return undefined;
  const ratio = typeof node.ratio === 'number' && Number.isFinite(node.ratio) ? Math.min(0.9, Math.max(0.1, node.ratio)) : 0.5;
  const first = parseLayout(node.first, depth + 1);
  const second = parseLayout(node.second, depth + 1);
  if (!first || !second) return undefined;
  return { type: 'split', direction: node.direction, ratio, first, second };
}

function parseWorkspace(value: unknown): SavedWorkspace | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  if (!isText(raw.key, 64) || !Array.isArray(raw.panes)) return undefined;
  const panes: SavedPane[] = [];
  for (const item of raw.panes.slice(0, MAX_PANES_PER_WORKSPACE)) {
    const pane = item as Record<string, unknown> | null;
    if (!pane || !isText(pane.key, 64) || !isText(pane.tabName, 40) || !isText(pane.cwd)) return undefined;
    panes.push({ key: pane.key, tabName: pane.tabName, cwd: pane.cwd });
  }
  if (!panes.length) return undefined;
  const keys = panes.map(pane => pane.key);
  let layout = parseLayout(raw.layout);
  // The tree must reference exactly the saved panes; otherwise fall back to a single pane.
  const treeKeys = layout ? layoutKeys(layout) : [];
  if (!layout || treeKeys.length !== keys.length || new Set(treeKeys).size !== keys.length || !treeKeys.every(key => keys.includes(key))) {
    panes.splice(1);
    layout = { type: 'pane', paneKey: panes[0].key };
  }
  const activePane = isText(raw.activePane, 64) && panes.some(pane => pane.key === raw.activePane) ? raw.activePane : panes[0].key;
  return {
    key: raw.key,
    activePane,
    layout,
    panes,
    groupName: isText(raw.groupName, 40) ? raw.groupName : undefined,
    groupColor: isText(raw.groupColor, 32) ? raw.groupColor : undefined,
  };
}

export function parseSavedSession(json: string | null): SavedSession | undefined {
  if (!json) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== 'object') return undefined;
  const data = raw as Record<string, unknown>;
  if (data.version !== 1 || !Array.isArray(data.workspaces)) return undefined;
  const workspaces: SavedWorkspace[] = [];
  const seenKeys = new Set<string>();
  for (const item of data.workspaces.slice(0, MAX_WORKSPACES)) {
    const workspace = parseWorkspace(item);
    if (!workspace || seenKeys.has(workspace.key) || workspace.panes.some(pane => seenKeys.has(pane.key))) continue;
    seenKeys.add(workspace.key);
    workspace.panes.forEach(pane => seenKeys.add(pane.key));
    workspaces.push(workspace);
  }
  if (!workspaces.length) return undefined;
  const terminalOrder = Array.isArray(data.terminalOrder) ? data.terminalOrder.filter((key): key is string => isText(key, 64)) : [];
  const activeWorkspace = isText(data.activeWorkspace, 64) && workspaces.some(item => item.key === data.activeWorkspace)
    ? data.activeWorkspace
    : workspaces[0].key;
  return { version: 1, activeWorkspace, terminalOrder, workspaces };
}

export function readRestoreEnabled(): boolean {
  return localStorage.getItem(RESTORE_SESSION_KEY) === 'true';
}
