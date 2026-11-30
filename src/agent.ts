export type AgentKind = 'agy' | 'claude' | 'codex';
export type AgentActivityState = 'active' | 'thinking' | 'responded' | 'aside';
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
  aside: 'Left aside',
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
  if (state === 'responded' || state === 'aside') {
    return '<span class="agent-status-dot" aria-hidden="true"></span>';
  }
  return '';
}

const THINKING_SILENCE_MS = 2400;
const COMPLETION_DEBOUNCE_MS = 350;
const RESPONDED_FRESH_MS = 120_000;
const VIEWED_GRACE_MS = 1500;
const UNFOCUSED_ACTIVE_ASIDE_MS = 45_000;
const FOCUSED_ACTIVE_ASIDE_MS = 180_000;
const CANCEL_WINDOW_MS = 2200;
const MISSING_PROCESS_GRACE = 2;
const CPU_KEEPALIVE_THRESHOLD_NS = 100_000_000; // 100ms CPU delta
const CPU_START_THRESHOLD_NS = 200_000_000; // 200ms CPU delta

const OSC_PATTERN = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const DCS_PATTERN = /\x1b[P_^][^\x1b]*\x1b\\/g;
const CSI_PATTERN = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ESC2_PATTERN = /\x1b[@-Z\\-_]/g;
const CTRL_PATTERN = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

const BRAILLE_SPINNER_RE = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏◐◓◑◒⣾⣽⣻⢿⡿⣟⣯⣷]/;
const TITLE_SPINNER_RE = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏◐◓◑◒⣾⣽⣻⢿⡿⣟⣯⣷⠁⠂⠄⡀⢀⠠⠐⠈✦]/;
const TITLE_WORKING_WORD_RE = /\b(?:thinking|working|generating|streaming|running)\b/i;
const OUTPUT_THINKING_RE =
  /\b(?:thinking|working|generating|searching|reading|editing|running|planning|analyzing)\b[^\n]{0,40}(?:\.{3}|…|\(\d+s|\besc\s+to\s+interrupt\b)|\besc\s+to\s+(?:interrupt|cancel)\b|\bctrl\+c\s+to\s+cancel\b/i;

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
  onSessionEnded: () => boolean;
  tick: (isFocused: boolean, now?: number) => boolean;
  snapshot: () => AgentSnapshot;
};

export function createAgentTracker(): AgentTracker {
  const decoder = new TextDecoder('utf-8', { fatal: false });

  let processAgent: AgentKind | undefined;
  let titleAgent: AgentKind | undefined;
  let missingProcessCount = 0;
  let state: AgentActivityState = 'active';
  let detectedAt = 0;

  let lastCpuNs: number | undefined;
  let lastKeystrokeAt = 0;
  let lastNonSubmitKeystrokeAt = 0;
  let lastSubmitAt = 0;
  let lastCancelAt = 0;

  let lastThinkingSignalAt = 0;
  let thinkingStartedAt = 0;
  let completionSignalAt = 0;
  let titleWasWorking = false;

  let respondedAt = 0;
  let seenRespondedAt = 0;
  let lastActivityAt = 0;
  let unfocusedSince = 0;

  let autonomousChunkCount = 0;
  let lastAutonomousChunkAt = 0;

  function activeAgent(): AgentKind | undefined {
    return processAgent ?? titleAgent;
  }

  function resetActivityState(now: number, isFocused: boolean) {
    state = 'active';
    detectedAt = now;
    lastCpuNs = undefined;
    lastThinkingSignalAt = 0;
    thinkingStartedAt = 0;
    completionSignalAt = 0;
    titleWasWorking = false;
    respondedAt = 0;
    seenRespondedAt = 0;
    lastActivityAt = now;
    unfocusedSince = isFocused ? 0 : now;
    autonomousChunkCount = 0;
    lastAutonomousChunkAt = 0;
  }

  function clearAgent(): boolean {
    const had = activeAgent() !== undefined || state !== 'active';
    processAgent = undefined;
    titleAgent = undefined;
    missingProcessCount = 0;
    state = 'active';
    detectedAt = 0;
    lastCpuNs = undefined;
    lastThinkingSignalAt = 0;
    thinkingStartedAt = 0;
    completionSignalAt = 0;
    titleWasWorking = false;
    respondedAt = 0;
    seenRespondedAt = 0;
    lastActivityAt = 0;
    unfocusedSince = 0;
    autonomousChunkCount = 0;
    lastAutonomousChunkAt = 0;
    return had;
  }

  function enterThinking(now: number): boolean {
    const changed = state !== 'thinking';
    if (changed) {
      state = 'thinking';
      thinkingStartedAt = now;
      respondedAt = 0;
      seenRespondedAt = 0;
    }
    lastThinkingSignalAt = now;
    lastActivityAt = now;
    completionSignalAt = 0;
    return changed;
  }

  function enterResponded(now: number, isFocused: boolean): boolean {
    const changed = state !== 'responded';
    state = 'responded';
    respondedAt = now;
    seenRespondedAt = isFocused ? now : 0;
    lastActivityAt = now;
    completionSignalAt = 0;
    autonomousChunkCount = 0;
    return changed;
  }

  function enterAside(now: number): boolean {
    const changed = state !== 'aside';
    state = 'aside';
    seenRespondedAt = 0;
    completionSignalAt = 0;
    lastActivityAt = now;
    return changed;
  }

  function onProcessState(
    agent: AgentKind | undefined,
    cpuNs: number | undefined,
    foregroundProcess: string | undefined,
    isFocused: boolean,
    now = Date.now(),
  ): boolean {
    const prevAgent = activeAgent();
    const prevState = state;

    if (agent) {
      missingProcessCount = 0;
      if (processAgent !== agent) {
        processAgent = agent;
        titleAgent = undefined;
        resetActivityState(now, isFocused);
      }
      if (cpuNs !== undefined) {
        if (lastCpuNs !== undefined && cpuNs > lastCpuNs) {
          const delta = cpuNs - lastCpuNs;
          if (state === 'thinking' && delta >= CPU_KEEPALIVE_THRESHOLD_NS) {
            lastThinkingSignalAt = now;
            completionSignalAt = 0;
          } else if (
            state !== 'thinking' &&
            lastSubmitAt > detectedAt &&
            now - lastSubmitAt < 20_000 &&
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
    isFocused: boolean,
    now = Date.now(),
  ): boolean {
    const prevAgent = activeAgent();
    const prevState = state;

    if (!processAgent && foregroundProcess) {
      const fallback = detectAgentFromTitle(title);
      if (fallback && titleAgent !== fallback) {
        titleAgent = fallback;
        resetActivityState(now, isFocused);
      }
    }

    if (!activeAgent()) {
      return prevAgent !== activeAgent() || prevState !== state;
    }

    if (title.includes('✋')) {
      titleWasWorking = false;
      enterAside(now);
      return prevAgent !== activeAgent() || prevState !== state;
    }

    if (TITLE_SPINNER_RE.test(title) || TITLE_WORKING_WORD_RE.test(title)) {
      titleWasWorking = true;
      enterThinking(now);
      return prevAgent !== activeAgent() || prevState !== state;
    }

    if (titleWasWorking && (title.includes('◇') || title.includes('✳') || !TITLE_SPINNER_RE.test(title))) {
      titleWasWorking = false;
      if (state === 'thinking') {
        completionSignalAt = now;
      }
    }

    return prevAgent !== activeAgent() || prevState !== state;
  }

  function onTerminalOutput(bytes: Uint8Array, isFocused: boolean, now = Date.now()): boolean {
    if (!activeAgent()) return false;
    const raw = decoder.decode(bytes, { stream: true });
    if (!raw) return false;

    const prevState = state;
    const completionCtrl = hasCompletionControlSequence(raw);
    const sample = raw.length > 4096 ? raw.slice(-4096) : raw;
    const visible = stripAnsi(sample).trim();

    if (completionCtrl && state === 'thinking') {
      completionSignalAt = now;
      return prevState !== state;
    }

    if (!visible) return false;

    const hasSpinner = BRAILLE_SPINNER_RE.test(visible) || OUTPUT_THINKING_RE.test(visible);
    const recentlyTyped = lastNonSubmitKeystrokeAt > 0 && now - lastNonSubmitKeystrokeAt < 340;
    const recentlySubmitted = lastSubmitAt > detectedAt && now - lastSubmitAt < 30_000;
    const bootGrace = detectedAt > 0 && now - detectedAt < 1800 && !recentlySubmitted;

    if (hasSpinner) {
      enterThinking(now);
      return prevState !== state;
    }

    // Ignore immediate character echo while the user is actively typing a prompt.
    if (recentlyTyped && visible.length < 28) {
      return false;
    }

    // Ignore initial startup banner unless user explicitly submitted a prompt to the agent.
    if (bootGrace) {
      return false;
    }

    if (state === 'thinking') {
      lastThinkingSignalAt = now;
      lastActivityAt = now;
      completionSignalAt = 0;
      return false;
    }

    // Autonomous multi-chunk output (or substantial single burst after Enter) indicates active generation.
    if (lastAutonomousChunkAt === 0 || now - lastAutonomousChunkAt > 2000) {
      autonomousChunkCount = 1;
    } else if (now - lastAutonomousChunkAt >= 90) {
      autonomousChunkCount++;
    }
    lastAutonomousChunkAt = now;

    if (recentlySubmitted && (visible.length >= 24 || autonomousChunkCount >= 2)) {
      enterThinking(now);
    } else if (
      (lastKeystrokeAt === 0 || now - lastKeystrokeAt > 550) &&
      (visible.length >= 64 || autonomousChunkCount >= 3)
    ) {
      enterThinking(now);
    } else if (completionCtrl && recentlySubmitted) {
      enterResponded(now, isFocused);
    }

    return prevState !== state;
  }

  function onUserInput(data: string, now = Date.now()): boolean {
    if (isProtocolNoise(data)) return false;

    const prevState = state;
    const isSubmit = data.includes('\r') || data.includes('\n');
    const isCancel = data === '\x03' || data === '\x1b';

    lastKeystrokeAt = now;
    lastActivityAt = now;
    unfocusedSince = 0;

    if (isCancel && state === 'thinking') {
      lastCancelAt = now;
      return false;
    }

    if (isSubmit) {
      lastSubmitAt = now;
      autonomousChunkCount = 0;
      lastAutonomousChunkAt = 0;
      if (state === 'responded' || state === 'aside') {
        state = 'active';
        seenRespondedAt = 0;
        respondedAt = 0;
      }
      return prevState !== state;
    }

    lastNonSubmitKeystrokeAt = now;
    if ((state === 'responded' || state === 'aside') && !isCancel) {
      state = 'active';
      seenRespondedAt = 0;
      respondedAt = 0;
    }
    return prevState !== state;
  }

  function onFocusChange(focused: boolean, now = Date.now()): boolean {
    if (!activeAgent()) return false;
    const prevState = state;
    if (focused) {
      unfocusedSince = 0;
      if (state === 'responded' && seenRespondedAt === 0) {
        seenRespondedAt = now;
      }
    } else {
      unfocusedSince = now;
      if (state === 'responded' && seenRespondedAt > 0 && now - seenRespondedAt >= VIEWED_GRACE_MS) {
        enterAside(now);
      } else {
        seenRespondedAt = 0;
      }
    }
    return prevState !== state;
  }

  function onSessionEnded(): boolean {
    return clearAgent();
  }

  function tick(isFocused: boolean, now = Date.now()): boolean {
    if (!activeAgent()) return false;
    const prevState = state;

    if (state === 'thinking') {
      const silentFor = now - Math.max(lastThinkingSignalAt, thinkingStartedAt);
      const completedViaSignal =
        completionSignalAt > 0 && now - completionSignalAt >= COMPLETION_DEBOUNCE_MS;
      if (completedViaSignal || silentFor >= THINKING_SILENCE_MS) {
        const wasCancelled =
          lastCancelAt > 0 &&
          lastCancelAt >= thinkingStartedAt &&
          now - lastCancelAt <= CANCEL_WINDOW_MS + THINKING_SILENCE_MS;
        if (wasCancelled) {
          state = 'active';
          lastActivityAt = now;
          completionSignalAt = 0;
        } else {
          enterResponded(now, isFocused);
        }
      }
    } else if (state === 'responded') {
      if (isFocused && seenRespondedAt === 0) {
        seenRespondedAt = now;
      }
      if (respondedAt > 0 && now - respondedAt >= RESPONDED_FRESH_MS) {
        enterAside(now);
      }
    } else if (state === 'active') {
      if (!isFocused) {
        if (unfocusedSince === 0) unfocusedSince = now;
        if (now - unfocusedSince >= UNFOCUSED_ACTIVE_ASIDE_MS) {
          enterAside(now);
        }
      } else {
        unfocusedSince = 0;
        const idleSince = Math.max(lastActivityAt, detectedAt);
        if (idleSince > 0 && now - idleSince >= FOCUSED_ACTIVE_ASIDE_MS) {
          enterAside(now);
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
    onSessionEnded,
    tick,
    snapshot,
  };
}
