export type AgentKind = 'agy' | 'claude' | 'codex';
export type AgentActivityState = 'active' | 'thinking' | 'responded' | 'waiting';
export type AgentIconKey = 'agentAgy' | 'agentClaude' | 'agentCodex';

export type AgentMeta = {
  id: AgentKind;
  label: string;
  shortLabel: string;
  iconKey: AgentIconKey;
  keywords: string[];
};

export const AGENT_META: Record<AgentKind, AgentMeta> = {
  agy: {
    id: 'agy',
    label: 'agy (Gemini)',
    shortLabel: 'Gemini',
    iconKey: 'agentAgy',
    keywords: ['agy', 'gemini', 'antigravity', 'google', 'agent'],
  },
  claude: {
    id: 'claude',
    label: 'Claude',
    shortLabel: 'Claude',
    iconKey: 'agentClaude',
    keywords: ['claude', 'claude-code', 'anthropic', 'agent'],
  },
  codex: {
    id: 'codex',
    label: 'Codex',
    shortLabel: 'Codex',
    iconKey: 'agentCodex',
    keywords: ['codex', 'openai', 'agent'],
  },
};

export const AGENT_STATE_LABELS: Record<AgentActivityState, string> = {
  active: 'Ready',
  thinking: 'Thinking',
  responded: 'Just responded',
  waiting: 'Needs confirmation',
};

// Official LobeHub Icons (@lobehub/icons-static-svg) 24x24 brand SVGs.
const GEMINI_PATH =
  'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z';

const CLAUDE_PATH =
  'M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z';

const OPENAI_PATH =
  'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z';

let nextAgentIconUid = 0;

export function isAgentIconKey(name: string): name is AgentIconKey {
  return name === 'agentAgy' || name === 'agentClaude' || name === 'agentCodex';
}

export function renderAgentIcon(key: AgentIconKey): string {
  if (key === 'agentAgy') {
    const uid = ++nextAgentIconUid;
    return (
      `<svg class="agent-brand-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">` +
      `<path d="${GEMINI_PATH}" fill="#3186FF"/>` +
      `<path d="${GEMINI_PATH}" fill="url(#lobe-gemini-0-${uid})"/>` +
      `<path d="${GEMINI_PATH}" fill="url(#lobe-gemini-1-${uid})"/>` +
      `<path d="${GEMINI_PATH}" fill="url(#lobe-gemini-2-${uid})"/>` +
      `<defs>` +
      `<linearGradient gradientUnits="userSpaceOnUse" id="lobe-gemini-0-${uid}" x1="7" x2="11" y1="15.5" y2="12"><stop stop-color="#08B962"/><stop offset="1" stop-color="#08B962" stop-opacity="0"/></linearGradient>` +
      `<linearGradient gradientUnits="userSpaceOnUse" id="lobe-gemini-1-${uid}" x1="8" x2="11.5" y1="5.5" y2="11"><stop stop-color="#F94543"/><stop offset="1" stop-color="#F94543" stop-opacity="0"/></linearGradient>` +
      `<linearGradient gradientUnits="userSpaceOnUse" id="lobe-gemini-2-${uid}" x1="3.5" x2="17.5" y1="13.5" y2="12"><stop stop-color="#FABC12"/><stop offset=".46" stop-color="#FABC12" stop-opacity="0"/></linearGradient>` +
      `</defs></svg>`
    );
  }
  if (key === 'agentClaude') {
    return `<svg class="agent-brand-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${CLAUDE_PATH}" fill="#D97757" fill-rule="nonzero"/></svg>`;
  }
  return `<svg class="agent-brand-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${OPENAI_PATH}" fill="var(--text-max)" fill-rule="evenodd"/></svg>`;
}

export const SPINNER_CYCLE_MS = 850;

export function renderAgentSpinner(): string {
  // Synchronize newly mounted spinners to the current phase so DOM updates never stutter.
  const offset = Math.round(performance.now() % SPINNER_CYCLE_MS);
  return `<svg class="agent-spinner" style="animation-delay:-${offset}ms" width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle class="agent-spinner-track" cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="2.5"/><path class="agent-spinner-arc" d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
}

export function renderAgentStatusIndicator(state: AgentActivityState): string {
  if (state === 'thinking') {
    return renderAgentSpinner();
  }
  if (state === 'responded' || state === 'waiting') {
    return '<span class="agent-status-dot" aria-hidden="true"></span>';
  }
  return '';
}

const THINKING_SILENCE_MS = 2400;
// Longer fallback while the agent's title shows a spinner, in case the title stops updating.
const TITLE_THINKING_SILENCE_MS = 8000;
const COMPLETION_DEBOUNCE_MS = 350;
const HOOKED_THINKING_SILENCE_MS = 20_000;
const CANCEL_WINDOW_MS = 2200;
const MISSING_PROCESS_GRACE = 2;
const CPU_KEEPALIVE_THRESHOLD_NS = 100_000_000; // 100ms CPU delta
const CPU_START_THRESHOLD_NS = 200_000_000; // 200ms CPU delta
// Output arriving this soon after a keystroke is treated as the agent redrawing its prompt box.
const TYPING_ECHO_MS = 400;
// Window after Enter in which agent output or CPU use may start the thinking state.
const SUBMIT_WINDOW_MS = 20_000;

const OSC_PATTERN = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const DCS_PATTERN = /\x1b[P_^][^\x1b]*\x1b\\/g;
const CSI_PATTERN = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ESC2_PATTERN = /\x1b[@-Z\\-_]/g;
const CTRL_PATTERN = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

const BRAILLE_SPINNER_RE = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏⣾⣽⣻⢿⡿⣟⣯⣷]/;
// Claude Code prefixes its title with a braille spinner while working (✳ when idle);
// Gemini/agy uses ✦ while working (◇ when ready, ✋ when it needs action).
const TITLE_WORKING_PREFIX_RE = /^\s*[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏◐◓◑◒⣾⣽⣻⢿⡿⣟⣯⣷⠁⠂⠄⡀⢀⠠⠐⠈✦]/;
// The interrupt hints Claude Code, Codex and Gemini print only while a turn is running.
const OUTPUT_WORKING_RE = /\besc\s+to\s+(?:interrupt|cancel)\b|\bctrl\+c\s+to\s+(?:cancel|interrupt)\b/i;
// Permission/approval prompts from Claude Code, Codex and Gemini that block until the user answers.
const CONFIRM_PROMPT_RE =
  /\bdo\s+you\s+want\s+to\s+(?:proceed|make\s+this\s+edit|create|allow|run|overwrite|delete|fetch)\b|\bwould\s+you\s+like\s+to\s+(?:run|make|apply|allow)\b|\byes,\s+proceed\b|\byes,\s+(?:and\s+)?don'?t\s+ask\s+again\b|\ballow\s+(?:execution|once|command)\b|\bapply\s+this\s+change\?|\bwaiting\s+for\s+(?:user\s+)?(?:confirmation|approval)\b/i;
// Keys that move within a confirmation menu without answering it.
const MENU_NAV_RE = /^(?:\x1b\[[ABCD]|\x1bO[ABCD]|\t|\x1b\[Z)+$/;

function stripAnsi(raw: string): string {
  return raw
    .replace(OSC_PATTERN, '')
    .replace(DCS_PATTERN, '')
    .replace(CSI_PATTERN, '')
    .replace(ESC2_PATTERN, '')
    .replace(CTRL_PATTERN, '');
}

function hasCompletionControlSequence(raw: string): boolean {
  if (/\x1b\](?:9|777);/.test(raw)) return true;
  // Detect standalone BEL outside OSC terminators.
  const withoutOsc = raw.replace(OSC_PATTERN, '');
  return withoutOsc.includes('\x07');
}

function isProtocolNoise(data: string): boolean {
  if (!data) return true;
  if (/^(?:\x1b\[[IO])+$/.test(data)) return true;
  if (/^(?:\x1b\[<\d+;\d+;\d+[mM])+$/.test(data)) return true;
  if (/^\x1b\[M[\s\S]{3}$/.test(data)) return true;
  if (/^\x1b\[[?>=]?[\d;]*[cRn]$/.test(data)) return true;
  if (/^\x1b\](?:10|11|12);/.test(data)) return true;
  return false;
}

function detectAgentFromTitle(title: string): AgentKind | undefined {
  const trimmed = title.trim();
  if (!trimmed) return undefined;
  if (/\bclaude\s+code\b/i.test(trimmed) || /^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏✳⠐⠂⠈⠁⠉]\s+claude\b/i.test(trimmed)) {
    return 'claude';
  }
  if (/\bgemini\s+cli\b/i.test(trimmed) || /^[◇✦✋]\s+.*gemini/i.test(trimmed)) {
    return 'agy';
  }
  if (/\bopenai\s+codex\b/i.test(trimmed)) {
    return 'codex';
  }
  return undefined;
}

// Exact lifecycle signals an agent's own hooks send through the Atelier OSC sequence.
export type AgentHookSignal = 'idle' | 'thinking' | 'waiting' | 'done' | 'end';
export const AGENT_HOOK_OSC = 6973;
const HOOK_SIGNALS: readonly AgentHookSignal[] = ['idle', 'thinking', 'waiting', 'done', 'end'];

// Payload format: `agent;<signal>[;<claude|codex|agy>]`.
export function parseAgentHookPayload(data: string): { signal: AgentHookSignal; agent?: AgentKind } | undefined {
  const [kind, signal, agent] = data.trim().split(';');
  if (kind !== 'agent' || !HOOK_SIGNALS.includes(signal as AgentHookSignal)) return undefined;
  const known = agent === 'claude' || agent === 'codex' || agent === 'agy' ? agent : undefined;
  return { signal: signal as AgentHookSignal, agent: known };
}

export type AgentSnapshot = {
  agent?: AgentKind;
  state: AgentActivityState;
};

export type AgentTracker = {
  onProcessState: (
    agent: AgentKind | undefined,
    cpuNs: number | undefined,
    foregroundProcess: string | undefined,
    isFocused: boolean,
    now?: number,
  ) => boolean;
  onTitleChange: (title: string, foregroundProcess: string | undefined, isFocused: boolean, now?: number) => boolean;
  onTerminalOutput: (bytes: Uint8Array, isFocused: boolean, now?: number) => boolean;
  onUserInput: (data: string, now?: number) => boolean;
  onFocusChange: (focused: boolean, now?: number) => boolean;
  onEngage: (now?: number) => boolean;
  onSessionEnded: () => boolean;
  onHookSignal: (signal: AgentHookSignal, agent: AgentKind | undefined, now?: number) => boolean;
  tick: (isFocused: boolean, now?: number) => boolean;
  snapshot: () => AgentSnapshot;
};

export function createAgentTracker(): AgentTracker {
  const decoder = new TextDecoder('utf-8', { fatal: false });

  let processAgent: AgentKind | undefined;
  let titleAgent: AgentKind | undefined;
  let hookAgent: AgentKind | undefined;
  // Once an agent's hooks report turn starts, they are authoritative and output heuristics stand down.
  let hooked = false;
  let missingProcessCount = 0;
  let state: AgentActivityState = 'active';
  let detectedAt = 0;

  let lastCpuNs: number | undefined;
  let lastNonSubmitKeystrokeAt = 0;
  let lastSubmitAt = 0;
  let lastCancelAt = 0;

  let lastThinkingSignalAt = 0;
  let thinkingStartedAt = 0;
  let completionSignalAt = 0;
  let titleWasWorking = false;

  let lastActivityAt = 0;

  function activeAgent(): AgentKind | undefined {
    return processAgent ?? titleAgent ?? hookAgent;
  }

  function resetActivityState(now: number) {
    state = 'active';
    detectedAt = now;
    lastCpuNs = undefined;
    lastThinkingSignalAt = 0;
    thinkingStartedAt = 0;
    completionSignalAt = 0;
    titleWasWorking = false;
    lastActivityAt = now;
    hooked = false;
  }

  function clearAgent(): boolean {
    const had = activeAgent() !== undefined || state !== 'active';
    processAgent = undefined;
    titleAgent = undefined;
    hookAgent = undefined;
    missingProcessCount = 0;
    resetActivityState(0);
    return had;
  }

  function enterThinking(now: number) {
    if (state !== 'thinking') {
      state = 'thinking';
      thinkingStartedAt = now;
    }
    lastThinkingSignalAt = now;
    lastActivityAt = now;
    completionSignalAt = 0;
  }

  // Green stays until the user engages with the pane (focuses, clicks or types in it).
  function enterResponded(now: number) {
    state = 'responded';
    lastActivityAt = now;
    completionSignalAt = 0;
  }

  // Yellow stays until the user answers the prompt; focusing the pane alone does not clear it.
  function enterWaiting(now: number) {
    state = 'waiting';
    titleWasWorking = false;
    completionSignalAt = 0;
    lastActivityAt = now;
  }

  function acknowledge(now: number): boolean {
    if (state !== 'responded') return false;
    state = 'active';
    lastActivityAt = now;
    return true;
  }

  function onProcessState(
    agent: AgentKind | undefined,
    cpuNs: number | undefined,
    foregroundProcess: string | undefined,
    _isFocused: boolean,
    now = Date.now(),
  ): boolean {
    const prevAgent = activeAgent();
    const prevState = state;

    if (agent) {
      missingProcessCount = 0;
      if (processAgent !== agent) {
        const wasHooked = hooked && hookAgent === agent;
        processAgent = agent;
        titleAgent = undefined;
        // Hooks often report before the first process poll; keep their state for the same agent.
        if (!wasHooked) resetActivityState(now);
      }
      if (cpuNs !== undefined && !hooked) {
        if (lastCpuNs !== undefined && cpuNs > lastCpuNs) {
          const delta = cpuNs - lastCpuNs;
          if (state === 'thinking' && delta >= CPU_KEEPALIVE_THRESHOLD_NS) {
            lastThinkingSignalAt = now;
            completionSignalAt = 0;
          } else if (
            state !== 'thinking' &&
            lastSubmitAt > detectedAt &&
            now - lastSubmitAt < SUBMIT_WINDOW_MS &&
            delta >= CPU_START_THRESHOLD_NS
          ) {
            enterThinking(now);
          }
        }
        lastCpuNs = cpuNs;
      }
    } else {
      lastCpuNs = undefined;
      if (!foregroundProcess) {
        titleAgent = undefined;
        // Back at the shell prompt: a hook-only agent has exited.
        if (hookAgent && !processAgent) clearAgent();
      }
      if (processAgent) {
        missingProcessCount++;
        if (missingProcessCount >= MISSING_PROCESS_GRACE) {
          processAgent = undefined;
          missingProcessCount = 0;
          if (!titleAgent) {
            clearAgent();
          }
        }
      }
    }

    return prevAgent !== activeAgent() || prevState !== state;
  }

  function onTitleChange(
    title: string,
    foregroundProcess: string | undefined,
    _isFocused: boolean,
    now = Date.now(),
  ): boolean {
    const prevAgent = activeAgent();
    const prevState = state;

    if (!processAgent && foregroundProcess) {
      const fallback = detectAgentFromTitle(title);
      if (fallback && titleAgent !== fallback) {
        titleAgent = fallback;
        resetActivityState(now);
      }
    }

    if (!activeAgent() || hooked) {
      return prevAgent !== activeAgent() || prevState !== state;
    }

    if (title.includes('✋')) {
      enterWaiting(now);
    } else if (state === 'waiting') {
      // Only the user's answer leaves the confirmation state.
    } else if (TITLE_WORKING_PREFIX_RE.test(title)) {
      titleWasWorking = true;
      enterThinking(now);
    } else if (titleWasWorking) {
      // The title spinner stopped: the agent finished its turn.
      titleWasWorking = false;
      if (state === 'thinking') completionSignalAt = now;
    }

    return prevAgent !== activeAgent() || prevState !== state;
  }

  function onTerminalOutput(bytes: Uint8Array, _isFocused: boolean, now = Date.now()): boolean {
    if (!activeAgent()) return false;
    const raw = decoder.decode(bytes, { stream: true });
    if (!raw) return false;

    const prevState = state;
    const sample = raw.length > 4096 ? raw.slice(-4096) : raw;

    if (hooked) {
      // Agents redraw their working timer continuously; output only keeps the silence fallback fresh.
      if (state === 'thinking' && stripAnsi(sample).trim()) lastThinkingSignalAt = now;
      return false;
    }

    if (state === 'waiting') return false;

    const recentlySubmitted = lastSubmitAt > detectedAt && now - lastSubmitAt < SUBMIT_WINDOW_MS;
    // Approval prompts only appear mid-turn; requiring that avoids matching old text on full redraws.
    if ((state === 'thinking' || recentlySubmitted) && CONFIRM_PROMPT_RE.test(stripAnsi(sample))) {
      enterWaiting(now);
      return prevState !== state;
    }

    if (state === 'thinking') {
      if (hasCompletionControlSequence(raw)) {
        completionSignalAt = now;
      } else if (stripAnsi(sample).trim()) {
        lastThinkingSignalAt = now;
        lastActivityAt = now;
        completionSignalAt = 0;
      }
      return prevState !== state;
    }

    // While the user is typing, the agent redraws its prompt box on every key: never a sign of work.
    if (lastNonSubmitKeystrokeAt > 0 && now - lastNonSubmitKeystrokeAt < TYPING_ECHO_MS) {
      return false;
    }

    const visible = stripAnsi(sample);
    if (!visible.trim()) return false;

    // A working hint, or a spinner frame shortly after the user sent a prompt.
    if (OUTPUT_WORKING_RE.test(visible) || (recentlySubmitted && BRAILLE_SPINNER_RE.test(visible))) {
      enterThinking(now);
    }

    return prevState !== state;
  }

  function onUserInput(data: string, now = Date.now()): boolean {
    if (isProtocolNoise(data)) return false;

    const isSubmit = data.includes('\r') || data.includes('\n');
    const isCancel = data === '\x03' || data === '\x1b';

    lastActivityAt = now;

    if (state === 'waiting') {
      if (MENU_NAV_RE.test(data)) return false;
      // Any answer (Enter, a menu number, y/n, Esc) resolves the prompt; the agent then resumes or stops.
      state = 'active';
      if (isSubmit) lastSubmitAt = now;
      else lastNonSubmitKeystrokeAt = now;
      return true;
    }

    if (isCancel && state === 'thinking') {
      lastCancelAt = now;
      return false;
    }

    if (isSubmit) {
      lastSubmitAt = now;
    } else {
      lastNonSubmitKeystrokeAt = now;
    }
    return acknowledge(now);
  }

  function onFocusChange(focused: boolean, now = Date.now()): boolean {
    if (!activeAgent() || !focused) return false;
    return acknowledge(now);
  }

  function onEngage(now = Date.now()): boolean {
    if (!activeAgent()) return false;
    return acknowledge(now);
  }

  function onSessionEnded(): boolean {
    return clearAgent();
  }

  function onHookSignal(signal: AgentHookSignal, agent: AgentKind | undefined, now = Date.now()): boolean {
    const prevAgent = activeAgent();
    const prevState = state;
    if (signal === 'end') {
      if (!processAgent) clearAgent();
      else {
        resetActivityState(now);
        hookAgent = undefined;
      }
      return prevAgent !== activeAgent() || prevState !== state;
    }
    if (agent && !processAgent && !titleAgent && hookAgent !== agent) {
      hookAgent = agent;
      resetActivityState(now);
    }
    if (!activeAgent()) return false;
    // Only agents that report turn starts take over; partial hooks (e.g. done-only) refine heuristics.
    if (signal === 'thinking') hooked = true;
    titleWasWorking = false;
    if (signal === 'thinking') enterThinking(now);
    else if (signal === 'waiting') enterWaiting(now);
    else if (signal === 'done') enterResponded(now);
    else if (state !== 'responded') state = 'active';
    return prevAgent !== activeAgent() || prevState !== state;
  }

  function tick(_isFocused: boolean, now = Date.now()): boolean {
    if (!activeAgent()) return false;
    const prevState = state;

    if (state === 'thinking' && hooked) {
      // Interrupting a turn does not run Stop hooks; a recent Esc/Ctrl+C or prolonged silence ends it.
      const silentFor = now - Math.max(lastThinkingSignalAt, thinkingStartedAt);
      const interrupted = lastCancelAt >= thinkingStartedAt && now - lastCancelAt >= CANCEL_WINDOW_MS;
      if (interrupted || silentFor >= HOOKED_THINKING_SILENCE_MS) {
        state = 'active';
        lastActivityAt = now;
      }
    } else if (state === 'thinking') {
      const silentFor = now - Math.max(lastThinkingSignalAt, thinkingStartedAt);
      const completedViaSignal =
        completionSignalAt > 0 && now - completionSignalAt >= COMPLETION_DEBOUNCE_MS;
      // Title spinner frames keep the turn alive; silence is only a fallback.
      const silenceLimit = titleWasWorking ? TITLE_THINKING_SILENCE_MS : THINKING_SILENCE_MS;
      if (completedViaSignal || silentFor >= silenceLimit) {
        const wasCancelled =
          lastCancelAt > 0 &&
          lastCancelAt >= thinkingStartedAt &&
          now - lastCancelAt <= CANCEL_WINDOW_MS + THINKING_SILENCE_MS;
        titleWasWorking = false;
        if (wasCancelled) {
          state = 'active';
          lastActivityAt = now;
          completionSignalAt = 0;
        } else {
          enterResponded(now);
        }
      }
    }

    return prevState !== state;
  }

  function snapshot(): AgentSnapshot {
    return { agent: activeAgent(), state };
  }

  return {
    onProcessState,
    onTitleChange,
    onTerminalOutput,
    onUserInput,
    onFocusChange,
    onEngage,
    onSessionEnded,
    onHookSignal,
    tick,
    snapshot,
  };
}
