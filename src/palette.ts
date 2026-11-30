import { renderAgentStatusIndicator, type AgentActivityState } from './agent';

export type PaletteCategory = 'Terminals' | 'Recently closed' | 'Actions' | 'Settings' | 'Archived';

export type PaletteItem = {
  id: string;
  category: PaletteCategory;
  title: string;
  subtitle?: string;
  badge?: string;
  shortcut?: string;
  accentColor?: string;
  agentState?: AgentActivityState;
  icon: string;
  keywords?: string[];
  action: () => void;
  // Optional secondary action (remove button, or ⌘ Delete while the search field is empty).
  remove?: () => void;
  removeLabel?: string;
};

export type CommandPaletteOptions = {
  dialog: HTMLDialogElement;
  input: HTMLInputElement;
  list: HTMLElement;
  status: HTMLElement;
  closeButton: HTMLButtonElement;
  getItems: () => PaletteItem[];
  renderIcon: (name: string) => string;
  fallbackFocus: () => void;
  idPrefix?: string;
  emptyText?: (query: string) => string;
  groupLabels?: boolean;
};

export type CommandPaletteController = {
  open: () => void;
  close: () => void;
  toggle: () => void;
  isOpen: () => boolean;
  // Re-read items while open, keeping the highlighted position.
  refresh: () => void;
};

const CATEGORY_ORDER: PaletteCategory[] = ['Terminals', 'Recently closed', 'Actions', 'Settings', 'Archived'];

function subsequenceScore(text: string, query: string): number {
  let ti = 0;
  let first = -1;
  let last = -1;
  let boundaryHits = 0;
  for (let qi = 0; qi < query.length; qi++) {
    const ch = query[qi];
    const found = text.indexOf(ch, ti);
    if (found < 0) return 0;
    if (first < 0) first = found;
    if (found === 0 || /[\s/_.-]/.test(text[found - 1])) boundaryHits++;
    last = found;
    ti = found + 1;
  }
  const span = last - first + 1;
  const tightness = Math.max(0, 60 - (span - query.length) * 4);
  return 100 + tightness + boundaryHits * 15;
}

function scoreItem(item: PaletteItem, query: string): number {
  if (!query) return 1;
  const title = item.title.toLowerCase();
  const subtitle = (item.subtitle ?? '').toLowerCase();
  const keywords = (item.keywords ?? []).join(' ').toLowerCase();
  const category = item.category.toLowerCase();

  if (title === query) return 1000;
  if (title.startsWith(query)) return 850;

  const words = title.split(/[\s/_.-]+/).filter(Boolean);
  if (words.some(word => word.startsWith(query))) return 720;
  if (title.includes(query)) return 580;

  const tokens = query.split(/\s+/).filter(Boolean);
  const haystack = `${title} ${subtitle} ${keywords} ${category}`;
  if (tokens.length > 1 && tokens.every(token => haystack.includes(token))) {
    let score = 320;
    for (const token of tokens) {
      if (words.some(word => word.startsWith(token))) score += 60;
      else if (title.includes(token)) score += 35;
      else if (subtitle.includes(token)) score += 15;
      else score += 10;
    }
    return score;
  }

  const fuzzy = subsequenceScore(title, query);
  if (fuzzy > 0) return fuzzy;
  if (subtitle.includes(query)) return 140;
  if (keywords.includes(query)) return 120;
  if (category.includes(query)) return 90;
  return 0;
}

export function createCommandPalette(options: CommandPaletteOptions): CommandPaletteController {
  const { dialog, input, list, status, closeButton, getItems, renderIcon, fallbackFocus } = options;
  const idPrefix = options.idPrefix ?? 'palette-option';
  const groupLabels = options.groupLabels ?? true;
  const emptyText = options.emptyText ?? (() => 'No matching terminals, actions, or settings.');

  let allItems: PaletteItem[] = [];
  let filtered: PaletteItem[] = [];
  let activeIndex = 0;
  let pointerArmed = false;
  let executedAction = false;
  let returnFocus: HTMLElement | null = null;
  let returnToTerminal = false;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;

  function announceStatus(message: string) {
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      status.textContent = message;
    }, 150);
  }

  function updateActiveOption(scrollIntoView = true) {
    const optionNodes = list.querySelectorAll<HTMLElement>('[role="option"]');
    optionNodes.forEach((node, index) => {
      const selected = index === activeIndex;
      node.classList.toggle('is-active', selected);
      node.setAttribute('aria-selected', String(selected));
      if (selected && scrollIntoView) node.scrollIntoView({ block: 'nearest' });
    });
    if (filtered.length > 0 && activeIndex >= 0 && activeIndex < filtered.length) {
      input.setAttribute('aria-activedescendant', `${idPrefix}-${activeIndex}`);
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function buildOptionElement(item: PaletteItem, index: number, showCategory: boolean): HTMLElement {
    const row = document.createElement('div');
    row.className = `palette-item${index === activeIndex ? ' is-active' : ''}`;
    row.id = `${idPrefix}-${index}`;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(index === activeIndex));
    row.dataset.paletteIndex = String(index);

    const iconWrap = document.createElement('span');
    iconWrap.className = 'palette-item-icon';
    if (item.agentState) iconWrap.dataset.agentState = item.agentState;
    iconWrap.innerHTML = renderIcon(item.icon);

    const copy = document.createElement('span');
    copy.className = 'palette-item-copy';

    if (item.accentColor) {
      const swatch = document.createElement('span');
      swatch.className = 'palette-item-swatch';
      swatch.setAttribute('aria-hidden', 'true');
      swatch.style.setProperty('--swatch-color', item.accentColor);
      copy.append(swatch);
    }

    const titleEl = document.createElement('span');
    titleEl.className = 'palette-item-title';
    titleEl.textContent = item.title;
    copy.append(titleEl);

    const metaParts: string[] = [];
    if (showCategory) metaParts.push(item.category.replace(/s$/, ''));
    if (item.subtitle) metaParts.push(item.subtitle);
    if (metaParts.length > 0) {
      const metaEl = document.createElement('span');
      metaEl.className = 'palette-item-meta';
      metaEl.textContent = metaParts.join(' · ');
      copy.append(metaEl);
    }

    row.append(iconWrap, copy);

    if (item.agentState && item.agentState !== 'active') {
      const indicator = document.createElement('span');
      indicator.className = 'agent-status palette-agent-status';
      indicator.dataset.agentState = item.agentState;
      indicator.setAttribute('aria-hidden', 'true');
      indicator.innerHTML = renderAgentStatusIndicator(item.agentState);
      row.append(indicator);
    }

    if (item.badge) {
      const badge = document.createElement('span');
      badge.className = 'palette-item-badge';
      badge.textContent = item.badge;
      row.append(badge);
    }

    if (item.shortcut) {
      const kbd = document.createElement('kbd');
      kbd.className = 'palette-item-shortcut';
      kbd.textContent = item.shortcut;
      row.append(kbd);
    }

    if (item.remove) {
      const remove = document.createElement('span');
      remove.className = 'palette-item-remove';
      remove.setAttribute('aria-hidden', 'true');
      remove.title = item.removeLabel ?? 'Remove';
      remove.innerHTML = renderIcon('close');
      remove.addEventListener('click', event => {
        event.stopPropagation();
        activeIndex = index;
        removeSelected();
      });
      row.append(remove);
    }

    row.addEventListener('pointerdown', event => {
      if (event.button === 0) event.preventDefault();
    });
    row.addEventListener('pointermove', () => {
      if (!pointerArmed) return;
      if (activeIndex !== index) {
        activeIndex = index;
        updateActiveOption(false);
      }
    });
    row.addEventListener('click', () => {
      activeIndex = index;
      activateSelected();
    });

    return row;
  }

  function render(keepIndex = false) {
    const previousIndex = activeIndex;
    const query = input.value.trim().toLowerCase();
    if (!query) {
      const ordered: PaletteItem[] = [];
      for (const category of CATEGORY_ORDER) {
        for (const item of allItems) {
          if (item.category === category) ordered.push(item);
        }
      }
      filtered = ordered;
    } else {
      filtered = allItems
        .map((item, order) => ({ item, order, score: scoreItem(item, query) }))
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .map(entry => entry.item);
    }

    activeIndex = filtered.length > 0 ? (keepIndex ? Math.min(Math.max(previousIndex, 0), filtered.length - 1) : 0) : -1;
    const previousScroll = list.scrollTop;
    list.replaceChildren();

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'palette-empty';
      empty.textContent = emptyText(query);
      list.append(empty);
      input.removeAttribute('aria-activedescendant');
      announceStatus('No matching results');
      return;
    }

    if (!query) {
      let optionIndex = 0;
      for (const category of CATEGORY_ORDER) {
        const items = filtered.filter(item => item.category === category);
        if (items.length === 0) continue;
        const group = document.createElement('div');
        group.className = 'palette-group';
        group.setAttribute('role', 'group');
        const labelId = `palette-group-${category.toLowerCase().replace(/\s+/g, '-')}`;
        group.setAttribute('aria-labelledby', labelId);

        if (groupLabels) {
          const label = document.createElement('div');
          label.className = 'palette-group-label';
          label.id = labelId;
          label.textContent = category;
          group.append(label);
        } else {
          group.setAttribute('aria-label', category);
          group.removeAttribute('aria-labelledby');
        }

        for (const item of items) {
          group.append(buildOptionElement(item, optionIndex++, false));
        }
        list.append(group);
      }
    } else {
      filtered.forEach((item, index) => {
        list.append(buildOptionElement(item, index, true));
      });
    }

    list.scrollTop = keepIndex ? previousScroll : 0;
    updateActiveOption(keepIndex);
    announceStatus(`${filtered.length} ${filtered.length === 1 ? 'result' : 'results'}`);
  }

  function removeSelected() {
    const selected = filtered[activeIndex];
    if (!selected?.remove) return;
    selected.remove();
    refresh();
  }

  function refresh() {
    if (!dialog.open) return;
    allItems = getItems();
    render(true);
  }

  function activateSelected() {
    const selected = filtered[activeIndex];
    if (!selected) return;
    executedAction = true;
    dialog.close();
    selected.action();
  }

  function open() {
    if (dialog.open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    returnToTerminal = !!returnFocus?.closest('.terminal-host');
    executedAction = false;
    pointerArmed = false;
    allItems = getItems();
    input.value = '';
    input.setAttribute('aria-expanded', 'true');
    dialog.showModal();
    render();
    input.focus();
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  function toggle() {
    if (dialog.open) close();
    else open();
  }

  list.addEventListener('pointermove', () => { pointerArmed = true; }, { passive: true });
  input.addEventListener('input', () => render());
  input.addEventListener('keydown', event => {
    if ((event.key === 'Backspace' || event.key === 'Delete') && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey
      && !event.isComposing && input.value === '' && filtered[activeIndex]?.remove) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) removeSelected();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      if (filtered.length === 0) return;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      activeIndex = (activeIndex + delta + filtered.length) % filtered.length;
      updateActiveOption(true);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      // Guard IME confirmation on both modern browsers and Safari/WebKit (bug 165004).
      if (event.isComposing || event.keyCode === 229 || event.repeat) return;
      activateSelected();
    }
  });

  closeButton.addEventListener('click', () => close());

  dialog.addEventListener('close', () => {
    clearTimeout(statusTimer);
    status.textContent = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    const wasExecuted = executedAction;
    const previous = returnFocus;
    const wasInTerminal = returnToTerminal;
    executedAction = false;
    returnFocus = null;
    returnToTerminal = false;
    if (wasExecuted) return;
    if (wasInTerminal) {
      fallbackFocus();
    } else if (previous && previous.isConnected && previous.getClientRects().length > 0) {
      previous.focus();
    } else {
      fallbackFocus();
    }
  });

  // Fallback for browsers (including Safari/WebKit) without native <dialog closedby="any">.
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => {
      pressedOutside = outside(event);
    });
    dialog.addEventListener('pointerup', event => {
      if (pressedOutside && outside(event)) dialog.close();
      pressedOutside = false;
    });
  }

  return {
    open,
    close,
    toggle,
    isOpen: () => dialog.open,
    refresh,
  };
}
