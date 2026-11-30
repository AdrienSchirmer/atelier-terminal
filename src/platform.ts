import { isTauri } from '@tauri-apps/api/core';

export const desktop = isTauri();
export const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
export const formatShortcut = (key: string) => (isMac ? `⌘ ${key}` : `Ctrl+${key}`);
export const formatShiftShortcut = (key: string) => (isMac ? `⌘ ⇧ ${key}` : `Ctrl+Shift+${key}`);
export const hasPrimaryModifier = (event: KeyboardEvent) =>
  isMac ? (event.metaKey && !event.ctrlKey) : (event.ctrlKey && !event.metaKey);
