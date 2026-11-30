// Shared popup-menu behavior: popover/focusgroup fallbacks for WebKit, keyboard movement, and dismissal.
export const supportsPopover = 'popover' in HTMLElement.prototype;
export const supportsCommandInvoker = 'commandForElement' in HTMLButtonElement.prototype;
export const supportsAnchorPosition = CSS.supports('position-area: block-end') && 'ToggleEvent' in window && 'source' in ToggleEvent.prototype;
export const supportsFocusgroup = 'focusGroup' in HTMLElement.prototype;

export function isMenuOpen(menu: HTMLElement): boolean {
  if (supportsPopover) return menu.matches(':popover-open');
  return menu.classList.contains(':popover-open');
}
export function openMenuPopover(menu: HTMLElement, source?: HTMLElement) {
  if (supportsPopover) {
    try {
      (menu as HTMLElement & { showPopover: (options?: { source?: HTMLElement }) => void }).showPopover(source ? { source } : undefined);
    } catch {
      (menu as HTMLElement & { showPopover: () => void }).showPopover();
    }
  } else {
    menu.classList.add(':popover-open');
    menu.dispatchEvent(new Event('toggle'));
  }
}
export function closeMenuPopover(menu: HTMLElement) {
  if (!isMenuOpen(menu)) return;
  if (supportsPopover) {
    (menu as HTMLElement & { hidePopover: () => void }).hidePopover();
  } else {
    menu.classList.remove(':popover-open');
    menu.dispatchEvent(new Event('toggle'));
  }
}
export function anyPopupMenuOpen(popupMenus: HTMLElement[]): HTMLElement | undefined {
  return popupMenus.find(isMenuOpen);
}
export function menuItems(menu: HTMLElement): HTMLButtonElement[] {
  const group = menu.querySelector<HTMLElement>('[focusgroup~="menu"]');
  if (!group) return [];
  return Array.from(group.querySelectorAll<HTMLButtonElement>('button')).filter(
    item => item.closest('[focusgroup]') === group && !item.hidden && !item.disabled && item.getAttribute('aria-disabled') !== 'true',
  );
}
// scale converts viewport pixels to the zoomed app's CSS pixels.
export function positionMenuFallback(menu: HTMLElement, anchor: HTMLElement, alignEnd: boolean, scale: number) {
  if (supportsAnchorPosition) {
    delete menu.dataset.manualPos;
    return;
  }
  menu.dataset.manualPos = '';
  const anchorRect = anchor.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 4;
  let left = alignEnd ? anchorRect.right - menuRect.width : anchorRect.left;
  let top = anchorRect.bottom + gap;
  if (top + menuRect.height > vh - 8 && anchorRect.top - menuRect.height - gap >= 8) {
    top = anchorRect.top - menuRect.height - gap;
  }
  left = Math.max(8, Math.min(left, vw - menuRect.width - 8));
  top = Math.max(8, Math.min(top, vh - menuRect.height - 8));
  menu.style.left = `${left / scale}px`;
  menu.style.top = `${top / scale}px`;
}

// Fallbacks for Invoker Commands and focusgroup, plus Home/End handling.
export function installMenuKeyboard(popupMenus: HTMLElement[], menuTriggers: Map<HTMLElement, HTMLButtonElement>) {
  // Fallback when Invoker Commands (commandfor/command) are not supported.
  if (!supportsCommandInvoker) {
    for (const [menu, trigger] of menuTriggers) {
      trigger.setAttribute('popovertarget', menu.id);
      if (!supportsPopover) {
        trigger.addEventListener('click', () => {
          if (isMenuOpen(menu)) closeMenuPopover(menu);
          else openMenuPopover(menu, trigger);
        });
      }
    }
  }

  // Fallback when native focusgroup is unsupported (Safari/WebKit, Firefox).
  if (!supportsFocusgroup) {
    for (const menu of popupMenus) {
      const group = menu.querySelector<HTMLElement>('[focusgroup~="menu"]');
      if (!group) continue;
      group.setAttribute('role', 'menu');
      group.querySelectorAll<HTMLButtonElement>('button:not([role])').forEach(item => {
        item.setAttribute('role', 'menuitem');
      });
      group.addEventListener('keydown', event => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const items = menuItems(menu);
        if (!items.length) return;
        const idx = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? items.length - 1
            : idx < 0
              ? (event.key === 'ArrowUp' ? items.length - 1 : 0)
              : (idx + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
        event.preventDefault();
        event.stopImmediatePropagation();
        items[next]?.focus({ preventScroll: true });
      }, true);
    }
  } else {
    // Home/End and initial container entry supplement native focusgroup.
    for (const menu of popupMenus) {
      const group = menu.querySelector<HTMLElement>('[focusgroup~="menu"]');
      group?.addEventListener('keydown', event => {
        if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && document.activeElement !== group) return;
        const items = menuItems(menu);
        if (!items.length) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const target = (event.key === 'End' || event.key === 'ArrowUp') ? items[items.length - 1] : items[0];
        target?.focus({ preventScroll: true });
      }, true);
    }
  }
}

// Hover focus, Escape/Tab closing, and closing when focus leaves an open menu.
export function installMenuDismissal(popupMenus: HTMLElement[], menuTriggers: Map<HTMLElement, HTMLButtonElement>) {
  for (const menu of popupMenus) {
    menu.addEventListener('pointermove', event => {
      const item = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
      if (!item || item.disabled || item.hidden) return;
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      if (!hit || !item.contains(hit)) return;
      if (document.activeElement !== item) item.focus({ preventScroll: true });
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenuPopover(menu);
        menuTriggers.get(menu)?.focus({ preventScroll: true });
        return;
      }
      if (event.key === 'Tab') {
        closeMenuPopover(menu);
      }
    });
  }

  document.addEventListener('focusin', event => {
    const openMenu = anyPopupMenuOpen(popupMenus);
    if (!openMenu) return;
    const target = event.target instanceof Node ? event.target : null;
    const trigger = menuTriggers.get(openMenu);
    if (target && (openMenu.contains(target) || trigger?.contains(target))) return;
    closeMenuPopover(openMenu);
  });
}
