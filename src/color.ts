import type { ITheme } from '@xterm/xterm';

export type Rgb = { r: number; g: number; b: number };
export type Hsv = { h: number; s: number; v: number };
export type Hsl = { h: number; s: number; l: number };

export type PresetSplitColorId = 'default' | 'red' | 'amber' | 'green' | 'cyan' | 'blue' | 'purple' | 'rose';
export type SplitColorOption = { id: PresetSplitColorId; label: string; accent?: string };

export const DEFAULT_MAIN_COLOR = '#000000';
export const DEFAULT_CUSTOM_SPLIT_COLOR = '#7daed4';

export const SPLIT_COLORS: SplitColorOption[] = [
  { id: 'default', label: 'Default' },
  { id: 'red', label: 'Red', accent: '#e69494' },
  { id: 'amber', label: 'Amber', accent: '#dbbd87' },
  { id: 'green', label: 'Green', accent: '#a6c7a0' },
  { id: 'cyan', label: 'Cyan', accent: '#91c5c9' },
  { id: 'blue', label: 'Blue', accent: '#8db5dc' },
  { id: 'purple', label: 'Purple', accent: '#bba8d6' },
  { id: 'rose', label: 'Rose', accent: '#dfa0be' },
];

export type SplitGroupPalette = {
  accent: string;
  border: string;
  borderStrong: string;
  bg: string;
  text: string;
};

export type TerminalThemeTokens = {
  main: string;
  isLight: boolean;
  colorScheme: 'dark' | 'light';
  cssVars: Record<string, string>;
  previewSwatches: [string, string, string, string, string];
  xterm: ITheme;
};

const PRESET_SPLIT_PALETTES_DARK: Record<Exclude<PresetSplitColorId, 'default'>, SplitGroupPalette> = {
  red: { accent: '#e69494', border: '#6c3e3e', borderStrong: '#9e5c5c', bg: '#170d0d', text: '#d9a0a0' },
  amber: { accent: '#dbbd87', border: '#695736', borderStrong: '#9c814f', bg: '#16120b', text: '#d3bd94' },
  green: { accent: '#a6c7a0', border: '#466442', borderStrong: '#6a9464', bg: '#0d140c', text: '#adc6a8' },
  cyan: { accent: '#91c5c9', border: '#3d6366', borderStrong: '#5c9498', bg: '#0c1415', text: '#9cc3c7' },
  blue: { accent: '#8db5dc', border: '#3e5b78', borderStrong: '#5e88b0', bg: '#0c1218', text: '#9cb9d6' },
  purple: { accent: '#bba8d6', border: '#594b70', borderStrong: '#8570a6', bg: '#120f17', text: '#bfb0d4' },
  rose: { accent: '#dfa0be', border: '#6b4055', borderStrong: '#9e607e', bg: '#170e12', text: '#d6a4bc' },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): Rgb {
  const normalized = normalizeHex(hex) ?? DEFAULT_MAIN_COLOR;
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (channel: number) => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : (delta / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hn < 60) [rn, gn, bn] = [c, x, 0];
  else if (hn < 120) [rn, gn, bn] = [x, c, 0];
  else if (hn < 180) [rn, gn, bn] = [0, c, x];
  else if (hn < 240) [rn, gn, bn] = [0, x, c];
  else if (hn < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

export function hexToHsv(hex: string): Hsv {
  return rgbToHsv(hexToRgb(hex));
}

export function hsvToHex(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv));
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta > 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0) h += 360;
  return { h, s: s * 100, l: l * 100 };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hn < 60) [rn, gn, bn] = [c, x, 0];
  else if (hn < 120) [rn, gn, bn] = [x, c, 0];
  else if (hn < 180) [rn, gn, bn] = [0, c, x];
  else if (hn < 240) [rn, gn, bn] = [0, x, c];
  else if (hn < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

export function hslToHex(hsl: Hsl): string {
  return rgbToHex(hslToRgb(hsl));
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const t = clamp(weightB, 0, 1);
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r} ${g} ${b} / ${clamp(alpha, 0, 1)})`;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linear = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function ensureContrast(fgHex: string, bgHex: string, minRatio: number, towardHex: string): string {
  if (contrastRatio(fgHex, bgHex) >= minRatio) return fgHex;
  for (let step = 1; step <= 24; step++) {
    const candidate = mixHex(fgHex, towardHex, step / 24);
    if (contrastRatio(candidate, bgHex) >= minRatio) return candidate;
  }
  return towardHex;
}

export function contrastingTextColor(bgHex: string): string {
  return relativeLuminance(bgHex) >= 0.17913 ? '#0a0a0a' : '#f5f5f5';
}

export function isPresetSplitColor(value?: string): value is PresetSplitColorId {
  return !!value && SPLIT_COLORS.some(option => option.id === value);
}

export function isCustomSplitColor(value?: string): boolean {
  return !!value && !isPresetSplitColor(value) && normalizeHex(value) !== null;
}

export function splitColorDisplay(value?: string): { label: string; accent?: string; isCustom: boolean } {
  if (!value || value === 'default') return { label: 'Default', isCustom: false };
  const preset = SPLIT_COLORS.find(option => option.id === value);
  if (preset) return { label: preset.label, accent: preset.accent, isCustom: false };
  const hex = normalizeHex(value);
  if (hex) return { label: `Custom (${hex.toUpperCase()})`, accent: hex, isCustom: true };
  return { label: 'Default', isCustom: false };
}

export function deriveSplitGroupPalette(color: string, theme: TerminalThemeTokens): SplitGroupPalette | null {
  if (!color || color === 'default') return null;

  if (theme.main === DEFAULT_MAIN_COLOR && isPresetSplitColor(color) && color !== 'default') {
    return PRESET_SPLIT_PALETTES_DARK[color];
  }

  const preset = SPLIT_COLORS.find(option => option.id === color);
  const baseAccent = preset?.accent ?? normalizeHex(color);
  if (!baseAccent) return null;

  const sidebarBase = theme.cssVars['--sidebar'];
  const lineBase = theme.cssVars['--line'];
  const textExtreme = theme.isLight ? '#000000' : '#ffffff';

  const accent = theme.isLight
    ? ensureContrast(baseAccent, sidebarBase, 3.0, '#111111')
    : baseAccent;

  const bg = mixHex(sidebarBase, baseAccent, theme.isLight ? 0.13 : 0.14);
  const border = mixHex(lineBase, baseAccent, theme.isLight ? 0.48 : 0.44);
  const borderStrong = mixHex(lineBase, baseAccent, theme.isLight ? 0.72 : 0.68);
  const rawText = mixHex(theme.cssVars['--text'], baseAccent, theme.isLight ? 0.42 : 0.55);
  const text = ensureContrast(rawText, bg, 4.5, textExtreme);

  return { accent, border, borderStrong, bg, text };
}

const DEFAULT_XTERM_DARK: ITheme = {
  background: '#000000',
  foreground: '#c4c4c4',
  cursor: '#d4d4d4',
  selectionBackground: '#303030',
  black: '#262626',
  red: '#e69494',
  green: '#a6c7a0',
  yellow: '#dbbd87',
  blue: '#8db5dc',
  magenta: '#bba8d6',
  cyan: '#91c5c9',
  white: '#c4c4c4',
  brightBlack: '#808080',
  brightRed: '#f3b0aa',
  brightGreen: '#bedcb3',
  brightYellow: '#ebd1a1',
  brightBlue: '#afd0ef',
  brightMagenta: '#d4c3ea',
  brightCyan: '#b4dedf',
  brightWhite: '#eeeeee',
};

const DEFAULT_CSS_VARS: Record<string, string> = {
  '--surface': '#000000',
  '--pane-header': '#050505',
  '--sidebar': '#080808',
  '--panel': '#0c0c0c',
  '--group-default-bg': '#0d0d0d',
  '--raised': '#141414',
  '--surface-hover': '#161616',
  '--selected': '#171717',
  '--selected-preview': 'rgb(23 23 23 / 0.96)',
  '--selected-strong': '#1a1a1a',
  '--selected-checked': '#1f1f1f',
  '--line': '#202020',
  '--active-item': '#222222',
  '--nav-focus-bg': '#242424',
  '--line-group': '#262626',
  '--line-tab': '#282828',
  '--line-control': '#2b2b2b',
  '--line-strong': '#333333',
  '--line-active': '#444444',
  '--line-hover': '#555555',
  '--text-faint': '#666666',
  '--text-subtle': '#777777',
  '--muted': '#888888',
  '--text-secondary': '#999999',
  '--text-meta-active': '#a0a0a0',
  '--text': '#bdbdbd',
  '--text-shell': '#cccccc',
  '--accent': '#d4d4d4',
  '--text-strong': '#dddddd',
  '--text-bright': '#eeeeee',
  '--text-max': '#ffffff',
  '--on-accent': '#111111',
  '--hover-tint': 'rgb(255 255 255 / 0.035)',
  '--drag-tint': 'rgb(255 255 255 / 0.08)',
  '--resize-tint': 'rgb(255 255 255 / 0.145)',
  '--detach-tint': 'rgb(255 255 255 / 0.07)',
  '--backdrop': 'rgb(0 0 0 / 0.6)',
  '--shadow-color': 'rgb(0 0 0 / 0.53)',
  '--shadow-soft': 'rgb(0 0 0 / 0.35)',
  '--agent-thinking': '#d4d4d4',
  '--agent-responded': '#4fd17c',
  '--agent-waiting': '#e8c547',
};

export function deriveTerminalTheme(inputHex: string): TerminalThemeTokens {
  const main = normalizeHex(inputHex) ?? DEFAULT_MAIN_COLOR;
  if (main === DEFAULT_MAIN_COLOR) {
    return {
      main,
      isLight: false,
      colorScheme: 'dark',
      cssVars: { ...DEFAULT_CSS_VARS },
      previewSwatches: ['#000000', '#080808', '#141414', '#333333', '#d4d4d4'],
      xterm: { ...DEFAULT_XTERM_DARK },
    };
  }

  const lum = relativeLuminance(main);
  const isLight = lum >= 0.17913;
  const hsl = rgbToHsl(hexToRgb(main));

  // Keep derived surfaces and text subtly rooted in the chosen hue without clipping into neon.
  const surfaceChroma = hsl.s < 2 ? 0 : clamp(hsl.s * 0.65, 4, 48);
  const textChroma = hsl.s < 2 ? 0 : clamp(hsl.s * 0.28, 0, 22);

  const lightTarget = hslToHex({ h: hsl.h, s: surfaceChroma, l: 92 });
  const darkTarget = hslToHex({ h: hsl.h, s: surfaceChroma, l: 8 });
  const textTarget = isLight
    ? hslToHex({ h: hsl.h, s: textChroma, l: 8 })
    : hslToHex({ h: hsl.h, s: textChroma, l: 95 });
  const textExtreme = isLight ? '#000000' : '#ffffff';

  // For true dark (lum < 0.09) step surfaces lighter; for true light (lum >= 0.45) step darker.
  // Near the mid-luminance crossover, gently step surfaces away from the text pole so text
  // contrast remains comfortably readable across sidebar, dialogs, and raised controls.
  let surfacePole: string;
  let borderPole: string;
  let stepScale = 1;
  if (!isLight) {
    if (lum < 0.09) {
      surfacePole = lightTarget;
      borderPole = lightTarget;
    } else {
      surfacePole = darkTarget;
      borderPole = lightTarget;
      stepScale = 0.85;
    }
  } else {
    if (lum >= 0.45) {
      surfacePole = darkTarget;
      borderPole = darkTarget;
    } else {
      surfacePole = lightTarget;
      borderPole = darkTarget;
      stepScale = 0.85;
    }
  }

  const stepSurface = (amount: number) => mixHex(main, surfacePole, amount * stepScale);
  const stepBorder = (amount: number) => mixHex(main, borderPole, amount);

  const surface = main;
  const paneHeader = stepSurface(0.024);
  const sidebar = stepSurface(0.042);
  const panel = stepSurface(0.062);
  const groupDefaultBg = stepSurface(0.068);
  const raised = stepSurface(0.096);
  const surfaceHover = stepSurface(0.108);
  const selected = stepSurface(0.118);
  const selectedStrong = stepSurface(0.136);
  const selectedChecked = stepSurface(0.16);
  const activeItem = stepSurface(0.175);
  const navFocusBg = stepSurface(0.192);

  const line = stepBorder(0.155);
  const lineGroup = stepBorder(0.185);
  const lineTab = stepBorder(0.2);
  const lineControl = stepBorder(0.22);
  const lineStrong = stepBorder(0.265);
  const lineActive = stepBorder(0.35);
  const lineHover = stepBorder(0.43);

  const rawTextFaint = mixHex(main, textTarget, 0.44);
  const rawTextSubtle = mixHex(main, textTarget, 0.5);
  const rawMuted = mixHex(main, textTarget, 0.58);
  const rawTextSecondary = mixHex(main, textTarget, 0.65);
  const rawTextMetaActive = mixHex(main, textTarget, 0.69);
  const rawText = mixHex(main, textTarget, 0.78);
  const rawTextShell = mixHex(main, textTarget, 0.84);
  const rawAccent = mixHex(main, textTarget, 0.88);
  const rawTextStrong = mixHex(main, textTarget, 0.91);
  const rawTextBright = mixHex(main, textTarget, 0.96);

  const worstBg = contrastRatio(textExtreme, panel) < contrastRatio(textExtreme, surface) ? panel : surface;
  const textFaint = ensureContrast(rawTextFaint, panel, 3.0, textExtreme);
  const textSubtle = ensureContrast(rawTextSubtle, panel, 3.6, textExtreme);
  const muted = ensureContrast(rawMuted, worstBg, 4.5, textExtreme);
  const textSecondary = ensureContrast(rawTextSecondary, worstBg, 4.8, textExtreme);
  const textMetaActive = ensureContrast(rawTextMetaActive, activeItem, 4.5, textExtreme);
  const text = ensureContrast(rawText, worstBg, 6.5, textExtreme);
  const textShell = ensureContrast(rawTextShell, paneHeader, 7.0, textExtreme);
  const accent = ensureContrast(rawAccent, worstBg, 6.5, textExtreme);
  const textStrong = ensureContrast(rawTextStrong, worstBg, 7.5, textExtreme);
  const textBright = ensureContrast(rawTextBright, worstBg, 8.5, textExtreme);
  const textMax = textExtreme;
  const onAccent = contrastRatio('#0d0d0d', accent) >= contrastRatio('#ffffff', accent)
    ? mixHex('#0d0d0d', surface, isLight ? 0 : 0.35)
    : mixHex('#ffffff', surface, isLight ? 0.35 : 0);
  const safeOnAccent = ensureContrast(onAccent, accent, 4.5, contrastRatio('#000000', accent) >= contrastRatio('#ffffff', accent) ? '#000000' : '#ffffff');

  const overlayBase = isLight ? '#000000' : '#ffffff';
  const agentResponded = ensureContrast(isLight ? '#1d8a46' : '#4fd17c', sidebar, 3.2, textExtreme);
  const agentWaiting = ensureContrast(isLight ? '#9a7a00' : '#e8c547', sidebar, 3.2, textExtreme);
  const cssVars: Record<string, string> = {
    '--surface': surface,
    '--pane-header': paneHeader,
    '--sidebar': sidebar,
    '--panel': panel,
    '--group-default-bg': groupDefaultBg,
    '--raised': raised,
    '--surface-hover': surfaceHover,
    '--selected': selected,
    '--selected-preview': hexToRgba(selected, 0.96),
    '--selected-strong': selectedStrong,
    '--selected-checked': selectedChecked,
    '--line': line,
    '--active-item': activeItem,
    '--nav-focus-bg': navFocusBg,
    '--line-group': lineGroup,
    '--line-tab': lineTab,
    '--line-control': lineControl,
    '--line-strong': lineStrong,
    '--line-active': lineActive,
    '--line-hover': lineHover,
    '--text-faint': textFaint,
    '--text-subtle': textSubtle,
    '--muted': muted,
    '--text-secondary': textSecondary,
    '--text-meta-active': textMetaActive,
    '--text': text,
    '--text-shell': textShell,
    '--accent': accent,
    '--text-strong': textStrong,
    '--text-bright': textBright,
    '--text-max': textMax,
    '--on-accent': safeOnAccent,
    '--hover-tint': hexToRgba(overlayBase, isLight ? 0.05 : 0.045),
    '--drag-tint': hexToRgba(overlayBase, isLight ? 0.1 : 0.09),
    '--resize-tint': hexToRgba(overlayBase, isLight ? 0.18 : 0.16),
    '--detach-tint': hexToRgba(overlayBase, isLight ? 0.08 : 0.075),
    '--backdrop': isLight ? 'rgb(0 0 0 / 0.36)' : 'rgb(0 0 0 / 0.6)',
    '--shadow-color': isLight ? 'rgb(0 0 0 / 0.22)' : 'rgb(0 0 0 / 0.53)',
    '--shadow-soft': isLight ? 'rgb(0 0 0 / 0.16)' : 'rgb(0 0 0 / 0.35)',
    '--agent-thinking': accent,
    '--agent-responded': agentResponded,
    '--agent-waiting': agentWaiting,
  };

  const terminalForeground = ensureContrast(mixHex(main, textTarget, 0.82), surface, 7.0, textExtreme);
  const terminalSelection = mixHex(surface, borderPole, 0.24);
  const xterm: ITheme = isLight
    ? {
        background: surface,
        foreground: terminalForeground,
        cursor: accent,
        cursorAccent: surface,
        selectionBackground: terminalSelection,
        black: textStrong,
        red: '#b43c3c',
        green: '#2d6e41',
        yellow: '#8a6012',
        blue: '#275c96',
        magenta: '#6e4399',
        cyan: '#1e6e74',
        white: lineStrong,
        brightBlack: muted,
        brightRed: '#cf4c4c',
        brightGreen: '#3b8653',
        brightYellow: '#a17319',
        brightBlue: '#3572b5',
        brightMagenta: '#8656b8',
        brightCyan: '#28878f',
        brightWhite: surface,
      }
    : {
        ...DEFAULT_XTERM_DARK,
        background: surface,
        foreground: terminalForeground,
        cursor: accent,
        cursorAccent: surface,
        selectionBackground: terminalSelection,
        black: lineGroup,
        white: terminalForeground,
        brightBlack: muted,
        brightWhite: textBright,
      };

  return {
    main,
    isLight,
    colorScheme: isLight ? 'light' : 'dark',
    cssVars,
    previewSwatches: [surface, sidebar, raised, lineStrong, accent],
    xterm,
  };
}

export function applyTerminalThemeToRoot(theme: TerminalThemeTokens) {
  const root = document.documentElement;
  root.style.colorScheme = theme.colorScheme;
  for (const [name, value] of Object.entries(theme.cssVars)) {
    root.style.setProperty(name, value);
  }
}
