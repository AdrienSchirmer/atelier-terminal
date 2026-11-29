import { contrastingTextColor, hexToHsv, hsvToHex, normalizeHex, type Hsv } from './color';

export type ColorPaletteOptions = {
  container: HTMLElement;
  idPrefix: string;
  label: string;
  initialColor: string;
  defaultHue?: number;
  showDerivedPreview?: boolean;
  onChange: (hex: string) => void;
};

export type ColorPaletteController = {
  setColor: (hex: string, options?: { silent?: boolean }) => void;
  getColor: () => string;
  setDerivedSwatches: (colors: string[]) => void;
  focusFirst: () => void;
};

export function createColorPalette(options: ColorPaletteOptions): ColorPaletteController {
  const { container, idPrefix, label, initialColor, defaultHue = 215, showDerivedPreview = false, onChange } = options;

  container.classList.add('color-palette');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', label);

  const hueId = `${idPrefix}-hue`;
  const satId = `${idPrefix}-sat`;
  const toneId = `${idPrefix}-tone`;
  const hexId = `${idPrefix}-hex`;

  container.innerHTML = `
    <div class="color-palette-pad" aria-hidden="true">
      <div class="color-palette-thumb"></div>
    </div>
    <div class="color-palette-sliders">
      <div class="color-palette-row">
        <label for="${hueId}">Hue</label>
        <input id="${hueId}" class="color-palette-slider slider-hue" type="range" min="0" max="360" value="0" />
        <output class="color-palette-readout" data-readout="h">0°</output>
      </div>
      <div class="color-palette-row">
        <label for="${satId}">Color</label>
        <input id="${satId}" class="color-palette-slider slider-sat" type="range" min="0" max="100" value="0" />
        <output class="color-palette-readout" data-readout="s">0%</output>
      </div>
      <div class="color-palette-row">
        <label for="${toneId}">Tone</label>
        <input id="${toneId}" class="color-palette-slider slider-tone" type="range" min="0" max="100" value="0" />
        <output class="color-palette-readout" data-readout="v">0%</output>
      </div>
    </div>
    <div class="color-palette-footer">
      <span class="color-palette-preview" aria-hidden="true"></span>
      <label for="${hexId}" class="visually-hidden">Hex color</label>
      <input id="${hexId}" class="color-palette-hex" type="text" maxlength="7" spellcheck="false" autocomplete="off" placeholder="#000000" />
      ${showDerivedPreview ? '<div class="theme-tone-strip" aria-label="Derived tones preview"><span></span><span></span><span></span><span></span><span></span></div>' : ''}
    </div>
  `;

  const pad = container.querySelector<HTMLElement>('.color-palette-pad')!;
  const thumb = container.querySelector<HTMLElement>('.color-palette-thumb')!;
  const hueInput = container.querySelector<HTMLInputElement>(`#${hueId}`)!;
  const satInput = container.querySelector<HTMLInputElement>(`#${satId}`)!;
  const toneInput = container.querySelector<HTMLInputElement>(`#${toneId}`)!;
  const hexInput = container.querySelector<HTMLInputElement>(`#${hexId}`)!;
  const hueOut = container.querySelector<HTMLOutputElement>('[data-readout="h"]')!;
  const satOut = container.querySelector<HTMLOutputElement>('[data-readout="s"]')!;
  const toneOut = container.querySelector<HTMLOutputElement>('[data-readout="v"]')!;
  const preview = container.querySelector<HTMLElement>('.color-palette-preview')!;
  const derivedChips = Array.from(container.querySelectorAll<HTMLElement>('.theme-tone-strip span'));

  let currentHex = normalizeHex(initialColor) ?? '#000000';
  let hsv: Hsv = (() => {
    const parsed = hexToHsv(currentHex);
    if (parsed.s < 1 || parsed.v < 1) return { h: defaultHue, s: parsed.s, v: parsed.v };
    return parsed;
  })();

  function syncVisuals(updateHexField = true) {
    const roundedH = Math.round(hsv.h) % 360;
    const roundedS = Math.round(hsv.s);
    const roundedV = Math.round(hsv.v);
    const satStart = hsvToHex({ h: hsv.h, s: 0, v: Math.max(hsv.v, 18) });
    const satEnd = hsvToHex({ h: hsv.h, s: 100, v: Math.max(hsv.v, 18) });
    const toneEnd = hsvToHex({ h: hsv.h, s: hsv.s, v: 100 });

    container.style.setProperty('--picker-hue', String(roundedH));
    container.style.setProperty('--picker-color', currentHex);
    container.style.setProperty('--picker-fg', contrastingTextColor(currentHex));
    container.style.setProperty('--picker-sat-start', satStart);
    container.style.setProperty('--picker-sat-end', satEnd);
    container.style.setProperty('--picker-tone-end', toneEnd);

    thumb.style.left = `${hsv.s}%`;
    thumb.style.top = `${100 - hsv.v}%`;

    hueInput.value = String(roundedH);
    satInput.value = String(roundedS);
    toneInput.value = String(roundedV);

    hueOut.textContent = `${roundedH}°`;
    satOut.textContent = `${roundedS}%`;
    toneOut.textContent = `${roundedV}%`;

    preview.style.setProperty('--swatch-color', currentHex);
    preview.style.setProperty('--swatch-fg', contrastingTextColor(currentHex));

    if (updateHexField && document.activeElement !== hexInput) {
      hexInput.value = currentHex.toUpperCase();
    }
  }

  function emitFromHsv(updateHexField = true) {
    currentHex = hsvToHex(hsv);
    syncVisuals(updateHexField);
    onChange(currentHex);
  }

  function updatePadFromPointer(event: PointerEvent) {
    const rect = pad.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    hsv = { h: hsv.h, s: x * 100, v: (1 - y) * 100 };
    emitFromHsv(true);
  }

  pad.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    try { pad.setPointerCapture(event.pointerId); } catch { /* Ignore if capture is unavailable. */ }
    updatePadFromPointer(event);
  });
  pad.addEventListener('pointermove', event => {
    if (pad.hasPointerCapture(event.pointerId)) updatePadFromPointer(event);
  });
  pad.addEventListener('pointerup', event => {
    if (pad.hasPointerCapture(event.pointerId)) {
      try { pad.releasePointerCapture(event.pointerId); } catch { /* Ignore release error. */ }
    }
  });

  hueInput.addEventListener('input', () => {
    hsv = { ...hsv, h: Number(hueInput.value) };
    emitFromHsv(true);
  });
  satInput.addEventListener('input', () => {
    hsv = { ...hsv, s: Number(satInput.value) };
    emitFromHsv(true);
  });
  toneInput.addEventListener('input', () => {
    hsv = { ...hsv, v: Number(toneInput.value) };
    emitFromHsv(true);
  });

  hexInput.addEventListener('input', () => {
    const cleaned = hexInput.value.trim().replace(/^#/, '');
    if (cleaned.length !== 6) return;
    const normalized = normalizeHex(cleaned);
    if (!normalized) return;
    currentHex = normalized;
    const parsed = hexToHsv(normalized);
    hsv = parsed.s < 1 || parsed.v < 1 ? { h: hsv.h, s: parsed.s, v: parsed.v } : parsed;
    syncVisuals(false);
    onChange(currentHex);
  });

  const commitHexField = () => {
    const normalized = normalizeHex(hexInput.value);
    if (normalized) {
      currentHex = normalized;
      const parsed = hexToHsv(normalized);
      hsv = parsed.s < 1 || parsed.v < 1 ? { h: hsv.h, s: parsed.s, v: parsed.v } : parsed;
      syncVisuals(true);
      hexInput.value = currentHex.toUpperCase();
      onChange(currentHex);
    } else {
      hexInput.value = currentHex.toUpperCase();
    }
  };

  hexInput.addEventListener('blur', commitHexField);
  hexInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      if (event.isComposing || event.keyCode === 229) return;
      commitHexField();
    }
  });

  syncVisuals(true);

  return {
    setColor(hex: string, opts?: { silent?: boolean }) {
      const normalized = normalizeHex(hex);
      if (!normalized) return;
      currentHex = normalized;
      const parsed = hexToHsv(normalized);
      hsv = parsed.s < 1 || parsed.v < 1 ? { h: hsv.h || defaultHue, s: parsed.s, v: parsed.v } : parsed;
      syncVisuals(true);
      if (!opts?.silent) onChange(currentHex);
    },
    getColor: () => currentHex,
    setDerivedSwatches(colors: string[]) {
      derivedChips.forEach((chip, index) => {
        if (colors[index]) chip.style.background = colors[index];
      });
    },
    focusFirst() {
      hueInput.focus();
    },
  };
}
