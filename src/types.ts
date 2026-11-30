import type { Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import type { SearchAddon } from '@xterm/addon-search';
import type { AgentActivityState, AgentKind, AgentTracker } from './agent';
import type { PresetSplitColorId } from './color';
import type { SplitEdge, SplitNode } from './layout';

export type SessionInfo = { id: number; shell: string; cwd: string };
export type SessionState = {
  cwd: string | null;
  foregroundProcess: string | null;
  agent: AgentKind | null;
  agentCpuNs: number | null;
};
export type TerminalEvent = { type: 'output'; data: number[] } | { type: 'exit'; data: number | null } | { type: 'error'; data: string };
export type Pane = {
  key: string; tabName: string; rehome: (owner: Workspace) => void; terminal: Terminal; fit: FitAddon; search: SearchAddon;
  element: HTMLElement; observer: ResizeObserver; info?: SessionInfo;
  status: 'starting' | 'running' | 'ended' | 'error' | 'preview';
  title: string; cwd: string; foregroundProcess?: string;
  agent?: AgentKind; agentState: AgentActivityState; agentTracker: AgentTracker;
  renderedAgentSig?: string;
  sawOsc7?: boolean; lastOsc7At?: number; lastKernelCwd?: string;
  stateTimer?: ReturnType<typeof setTimeout>; lastStateRefreshAt?: number;
  disposed: boolean; parked: boolean; ready: Promise<void>;
  onParkedExit?: () => void;
};
export type SplitColorValue = PresetSplitColorId | string;
export type Workspace = {
  key: string; name: string; cwd: string; panes: Pane[]; activePane: string; element: HTMLElement;
  layout: SplitNode | null;
  groupName?: string; groupColor?: SplitColorValue;
};
export type ClosedTerminal = {
  id: string;
  tabName: string;
  workspaceName: string;
  cwd: string;
  title: string;
  foregroundProcess?: string;
  agent?: AgentKind;
  closedAt: number;
  workspaceKey: string;
  wasSplit: boolean;
  siblingKey?: string;
  splitEdge?: SplitEdge;
  groupName?: string;
  groupColor?: SplitColorValue;
  orderIndex: number;
  transcript: string;
  // Live PTY + xterm kept mounted in #closed-stage so recovery resumes the exact running state.
  livePane?: Pane;
  viewportY?: number;
  wasAtBottom?: boolean;
};
