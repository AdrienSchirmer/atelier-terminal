// Sidebar row of installed coding-agent CLIs with a usage card on hover or keyboard focus.
// Usage comes only from files the CLIs already write locally (see src-tauri/src/agents.rs).
import { invoke } from '@tauri-apps/api/core';
import { renderAgentIcon } from './agent';
import { desktop } from './platform';

type InstalledAgent = { id: string; path: string };
type UsageWindow = {
  label: string;
  usedPercent?: number | null;
  windowMinutes?: number | null;
  resetsAt?: number | null;
  tokens?: number | null;
  replies?: number | null;
};
type AgentUsage = {
  id: string;
  signedIn?: boolean | null;
  plan?: string | null;
  windows: UsageWindow[];
  updatedAt?: number | null;
  limitsUpdatedAt?: number | null;
  source?: string | null;
};

// Official LobeHub Icons (@lobehub/icons-static-svg) monochrome 24x24 marks.
const MONO_PATHS: Record<string, string> = {
  agy: 'M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z',
  qwen: 'M19.713 2.825h-5.907c0-.251-.066-.503-.196-.728L12.819.728A1.46 1.46 0 0 0 11.559 0h-1.58c-.52 0-1 .275-1.26.728l-2.42 4.19a1.45 1.45 0 0 0 0 1.453l.791 1.37c.26.448.74.727 1.26.727h11.36c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-.79-1.37a1.46 1.46 0 0 0-1.26-.728zM.195 9.905l2.951 5.115a1.46 1.46 0 0 0-.531.531l-.791 1.37a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h4.84c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451L5.086 7.083a1.46 1.46 0 0 0-1.26-.728h-1.58c-.52 0-1 .276-1.26.728l-.79 1.37a1.45 1.45 0 0 0 0 1.452m15.888 13.367 2.951-5.115c.217.125.469.196.728.196h1.582c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-2.42-4.191a1.46 1.46 0 0 0-1.259-.728h-1.582c-.52 0-1 .276-1.259.728l-5.678 9.838a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h1.582c.52 0 1-.275 1.26-.728z',
  opencode: 'M16 6H8v12h8V6zm4 16H4V2h16v20z',
  kimi: 'M21.846 0a1.923 1.923 0 110 3.846H20.15a.226.226 0 01-.227-.226V1.923C19.923.861 20.784 0 21.846 0zM11.065 11.199l7.257-7.2c.137-.136.06-.41-.116-.41H14.3a.164.164 0 00-.117.051l-7.82 7.756c-.122.12-.302.013-.302-.179V3.82c0-.127-.083-.23-.185-.23H3.186c-.103 0-.186.103-.186.23V19.77c0 .128.083.23.186.23h2.69c.103 0 .186-.102.186-.23v-3.25c0-.069.025-.135.069-.178l2.424-2.406a.158.158 0 01.205-.023l6.484 4.772a7.677 7.677 0 003.453 1.283c.108.012.2-.095.2-.23v-3.06c0-.117-.07-.212-.164-.227a5.028 5.028 0 01-2.027-.807l-5.613-4.064c-.117-.078-.132-.279-.028-.381z',
  cursor: 'M22.106 5.68L12.5.135a.998.998 0 00-.998 0L1.893 5.68a.84.84 0 00-.419.726v11.186c0 .3.16.577.42.727l9.607 5.547a.999.999 0 00.998 0l9.608-5.547a.84.84 0 00.42-.727V6.407a.84.84 0 00-.42-.726zm-.603 1.176L12.228 22.92c-.063.108-.228.064-.228-.061V12.34a.59.59 0 00-.295-.51l-9.11-5.26c-.107-.062-.063-.228.062-.228h18.55c.264 0 .428.286.296.514z',
};

const LABELS: Record<string, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
  agy: 'Antigravity (agy)',
  qwen: 'Qwen Code',
  opencode: 'opencode',
  kimi: 'Kimi CLI',
  cursor: 'Cursor Agent',
};

const USAGE_TTL_MS = 60_000;

function agentIcon(id: string): string {
  if (id === 'claude') return renderAgentIcon('agentClaude');
  if (id === 'codex') return renderAgentIcon('agentCodex');
  if (id === 'gemini') return renderAgentIcon('agentAgy');
  const path = MONO_PATHS[id];
  return path
    ? `<svg class="agent-brand-icon" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="${path}"/></svg>`
    : '';
}

function compactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  return String(value);
}

function relativeTime(seconds: number): string {
  const diff = Math.max(0, Math.round(Date.now() / 1000 - seconds));
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86_400) return `${Math.floor(diff / 3600)} h ago`;
  return `${Math.floor(diff / 86_400)} d ago`;
}

function resetTime(seconds: number): string {
  const date = new Date(seconds * 1000);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export type AgentBar = { load: () => Promise<void> };

const ORDER_KEY = 'atelier.agentOrder';
// Press and hold this long (without moving) to pick up an icon for reordering.
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 6;

function savedOrder(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

// Saved order first; agents not in it yet keep their detection order after them.
function applySavedOrder(agents: InstalledAgent[]): InstalledAgent[] {
  const order = savedOrder();
  const rank = (id: string) => {
    const index = order.indexOf(id);
    return index === -1 ? order.length : index;
  };
  return agents.map((agent, index) => ({ agent, index }))
    .sort((a, b) => rank(a.agent.id) - rank(b.agent.id) || a.index - b.index)
    .map(entry => entry.agent);
}

export function createAgentBar(bar: HTMLElement, card: HTMLElement): AgentBar {
  const usageCache = new Map<string, { at: number; usage?: AgentUsage; error?: string }>();
  const inflight = new Map<string, Promise<void>>();
  let hovered: string | null = null;
  let focused: string | null = null;
  let shown: string | null = null;
  let dragging: HTMLButtonElement | null = null;
  let suppressClick = false;

  function chips(): HTMLButtonElement[] {
    return [...bar.querySelectorAll<HTMLButtonElement>('[data-agent-id]')];
  }

  function persistOrder() {
    const visible = chips().map(chip => chip.dataset.agentId!);
    // Keep agents that are not installed right now in their saved relative position at the end.
    const rest = savedOrder().filter(id => !visible.includes(id));
    localStorage.setItem(ORDER_KEY, JSON.stringify([...visible, ...rest]));
  }

  function refreshCardAnchor() {
    shown = null;
    sync();
  }

  function renderCard(id: string) {
    const entry = usageCache.get(id);
    const usage = entry?.usage;
    card.replaceChildren();
    const header = el('div', 'agent-card-header');
    const iconWrap = el('span', 'agent-card-icon');
    iconWrap.innerHTML = agentIcon(id);
    header.append(iconWrap, el('span', 'agent-card-name', LABELS[id] ?? id));
    const statusParts: string[] = [];
    if (usage?.plan) statusParts.push(usage.plan.charAt(0).toUpperCase() + usage.plan.slice(1));
    if (usage?.signedIn === true) statusParts.push('Signed in');
    else if (usage?.signedIn === false) statusParts.push('Not signed in');
    if (statusParts.length) header.append(el('span', 'agent-card-status', statusParts.join(' · ')));
    card.append(header);

    if (!entry) {
      card.append(el('p', 'agent-card-note', 'Reading local usage…'));
      return;
    }
    if (entry.error) {
      card.append(el('p', 'agent-card-note', entry.error));
      return;
    }
    const now = Date.now() / 1000;
    for (const window of usage?.windows ?? []) {
      const row = el('div', 'agent-card-window');
      row.append(el('span', 'agent-card-window-label', window.label));
      if (typeof window.usedPercent === 'number') {
        const expired = typeof window.resetsAt === 'number' && window.resetsAt <= now;
        const used = Math.round(window.usedPercent);
        const meter = el('span', 'agent-card-meter');
        meter.setAttribute('role', 'meter');
        meter.setAttribute('aria-valuemin', '0');
        meter.setAttribute('aria-valuemax', '100');
        meter.setAttribute('aria-valuenow', String(expired ? 0 : used));
        meter.setAttribute('aria-label', `${window.label} usage`);
        const fill = el('span', 'agent-card-meter-fill');
        fill.style.width = `${expired ? 0 : Math.min(100, Math.max(0, window.usedPercent))}%`;
        if (!expired && used >= 90) fill.classList.add('is-high');
        meter.append(fill);
        row.append(meter, el('span', 'agent-card-window-value', expired ? '—' : `${used}% used`));
        const detail = expired
          ? `Window reset ${resetTime(window.resetsAt!)} · no newer data yet`
          : `${100 - used}% left${typeof window.resetsAt === 'number' ? ` · resets ${resetTime(window.resetsAt)}` : ''}`;
        row.append(el('span', 'agent-card-window-detail', detail));
      } else if (typeof window.tokens === 'number') {
        const replies = typeof window.replies === 'number' ? ` · ${window.replies} ${window.replies === 1 ? 'reply' : 'replies'}` : '';
        row.append(el('span', 'agent-card-window-value wide', `${compactNumber(window.tokens)} tokens${replies}`));
      }
      card.append(row);
    }
    let note: string;
    if (id === 'codex' && !usage?.windows.length) note = 'No rate-limit data in recent Codex sessions yet.';
    else if (id === 'claude') {
      note = typeof usage?.limitsUpdatedAt === 'number'
        ? 'Plan limits are from Claude Code’s last usage check; /usage refreshes them. Tokens exclude cache reads.'
        : 'No cached plan limits yet; /usage in Claude Code records them. Tokens exclude cache reads.';
    } else if (id === 'agy') note = 'Remaining plan allowance isn’t stored locally. Tokens exclude cache reads.';
    else if (!usage?.windows.length) note = 'Usage isn’t reported locally by this CLI.';
    else note = '';
    if (note) card.append(el('p', 'agent-card-note', note));
    if (usage?.source) {
      const limits = typeof usage.limitsUpdatedAt === 'number' ? `Limits checked ${relativeTime(usage.limitsUpdatedAt)} · ` : '';
      const updated = typeof usage.updatedAt === 'number' ? `Last activity ${relativeTime(usage.updatedAt)} · ` : '';
      card.append(el('p', 'agent-card-source', `${limits}${updated}${usage.source}`));
    }
  }

  function fetchUsage(id: string, force = false): Promise<void> {
    const cached = usageCache.get(id);
    if (!force && cached && Date.now() - cached.at < USAGE_TTL_MS) return Promise.resolve();
    const pending = inflight.get(id);
    if (pending) return pending;
    const request = invoke<AgentUsage>('agent_usage', { id })
      .then(usage => { usageCache.set(id, { at: Date.now(), usage }); })
      .catch(error => { usageCache.set(id, { at: Date.now(), error: `Could not read usage: ${String(error)}` }); })
      .finally(() => {
        inflight.delete(id);
        if (shown === id) renderCard(id);
      });
    inflight.set(id, request);
    return request;
  }

  function sync() {
    const keyboard = document.body.classList.contains('app-navigation');
    const id = dragging ? null : hovered ?? (keyboard ? focused : null);
    if (!id) {
      shown = null;
      card.hidden = true;
      return;
    }
    if (shown !== id) {
      shown = id;
      renderCard(id);
      bar.querySelectorAll<HTMLButtonElement>('[data-agent-id]').forEach(button => {
        if (button.dataset.agentId === id) card.style.setProperty('--agent-card-anchor', `${button.offsetLeft + button.offsetWidth / 2}px`);
      });
    }
    card.hidden = false;
    void fetchUsage(id);
  }

  // Option+Arrow moves the focused icon one place. Focus stays on it: its neighbour is moved
  // instead, because moving a focused node in the DOM blurs it.
  function moveWithKeyboard(button: HTMLButtonElement, event: KeyboardEvent) {
    if (event.isComposing || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const earlier = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    const later = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    if (!earlier && !later) return;
    event.preventDefault();
    event.stopPropagation();
    if (earlier && button.previousElementSibling) bar.insertBefore(button.previousElementSibling, button.nextSibling);
    else if (later && button.nextElementSibling) bar.insertBefore(button.nextElementSibling, button);
    else return;
    persistOrder();
    refreshCardAnchor();
  }

  function startPress(button: HTMLButtonElement, down: PointerEvent) {
    if (down.button !== 0 || down.ctrlKey || down.metaKey || down.altKey || down.shiftKey || dragging) return;
    const originalOrder = chips();
    const startX = down.clientX;
    const startY = down.clientY;
    let lifted = false;
    const timer = window.setTimeout(() => {
      lifted = true;
      dragging = button;
      button.classList.add('is-dragging');
      document.body.classList.add('agent-reordering');
      sync();
    }, LONG_PRESS_MS);

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      if (!lifted) {
        if (Math.hypot(event.clientX - startX, event.clientY - startY) > LONG_PRESS_SLOP_PX) finish(false);
        return;
      }
      event.preventDefault();
      reorderToward(button, event.clientX, event.clientY);
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId === down.pointerId) finish(true);
    };
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === down.pointerId) finish(true);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !lifted) return;
      event.preventDefault();
      event.stopPropagation();
      bar.append(...originalOrder);
      finish(false);
    };
    const finish = (commit: boolean) => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('keydown', onKey, true);
      if (!lifted) return;
      // pointerup on the same icon is followed by a click; swallow it once.
      suppressClick = true;
      window.setTimeout(() => { suppressClick = false; }, 0);
      button.classList.remove('is-dragging');
      document.body.classList.remove('agent-reordering');
      dragging = null;
      if (commit) persistOrder();
      refreshCardAnchor();
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('keydown', onKey, true);
  }

  // Place the dragged icon before or after the icon nearest the pointer, along the row
  // (or the column when the sidebar is collapsed).
  function reorderToward(dragged: HTMLButtonElement, x: number, y: number) {
    const vertical = getComputedStyle(bar).flexDirection.startsWith('column');
    let nearest: { chip: HTMLButtonElement; rect: DOMRect; distance: number } | null = null;
    for (const chip of chips()) {
      if (chip === dragged) continue;
      const rect = chip.getBoundingClientRect();
      const distance = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
      if (!nearest || distance < nearest.distance) nearest = { chip, rect, distance };
    }
    if (!nearest) return;
    const { chip, rect } = nearest;
    const before = vertical ? y < rect.top + rect.height / 2 : x < rect.left + rect.width / 2;
    const reference = before ? chip : chip.nextElementSibling;
    if (reference === dragged || (before ? chip.previousElementSibling : chip.nextElementSibling) === dragged) return;
    bar.insertBefore(dragged, reference);
  }

  function render(detected: InstalledAgent[]) {
    const agents = applySavedOrder(detected);
    bar.replaceChildren();
    bar.hidden = agents.length === 0;
    for (const agent of agents) {
      const label = LABELS[agent.id] ?? agent.id;
      const button = el('button', 'agent-chip');
      button.type = 'button';
      button.dataset.agentId = agent.id;
      button.setAttribute('aria-label', `${label} usage`);
      button.setAttribute('aria-describedby', card.id);
      button.innerHTML = agentIcon(agent.id);
      button.addEventListener('pointerenter', () => { hovered = agent.id; sync(); });
      button.addEventListener('pointerleave', () => { if (hovered === agent.id) hovered = null; sync(); });
      button.addEventListener('focus', () => { focused = agent.id; sync(); });
      button.addEventListener('blur', () => { if (focused === agent.id) focused = null; sync(); });
      button.addEventListener('pointerdown', event => startPress(button, event));
      button.addEventListener('keydown', event => moveWithKeyboard(button, event));
      // Enter or click re-reads the local usage files immediately.
      button.addEventListener('click', event => {
        if (suppressClick) {
          // The click that ends a drag must not also refresh usage.
          suppressClick = false;
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        focused = agent.id;
        usageCache.delete(agent.id);
        shown = null;
        sync();
        void fetchUsage(agent.id, true);
      });
      bar.append(button);
    }
  }

  // Keyboard navigation toggles this class after focus moves; keep the card in step.
  new MutationObserver(() => sync()).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  return {
    async load() {
      if (!desktop) {
        render([]);
        return;
      }
      try {
        render(await invoke<InstalledAgent[]>('detect_agents'));
      } catch {
        render([]);
      }
    },
  };
}
