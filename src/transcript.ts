import type { IBufferCell, IBufferLine, Terminal } from '@xterm/xterm';

const MAX_SNAPSHOT_LINES = 5000;
const MAX_SNAPSHOT_CHARS = 1_500_000;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f-\x9f]/g;

export const RECOVERY_NOTICE_TEXT = '[Recovered history · new shell]';

type ColorMode = 'default' | 'palette' | 'rgb';

type CellStyle = {
  fgMode: ColorMode;
  fgColor: number;
  bgMode: ColorMode;
  bgColor: number;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  blink: boolean;
  inverse: boolean;
  invisible: boolean;
  strikethrough: boolean;
  overline: boolean;
};

function defaultStyle(): CellStyle {
  return {
    fgMode: 'default',
    fgColor: 0,
    bgMode: 'default',
    bgColor: 0,
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    blink: false,
    inverse: false,
    invisible: false,
    strikethrough: false,
    overline: false,
  };
}

function isDefaultStyle(style: CellStyle): boolean {
  return (
    style.fgMode === 'default' &&
    style.bgMode === 'default' &&
    !style.bold &&
    !style.dim &&
    !style.italic &&
    !style.underline &&
    !style.blink &&
    !style.inverse &&
    !style.invisible &&
    !style.strikethrough &&
    !style.overline
  );
}

function readCellStyle(cell: IBufferCell): CellStyle {
  if (cell.isAttributeDefault()) return defaultStyle();
  const fgMode: ColorMode = cell.isFgRGB() ? 'rgb' : cell.isFgPalette() ? 'palette' : 'default';
  const bgMode: ColorMode = cell.isBgRGB() ? 'rgb' : cell.isBgPalette() ? 'palette' : 'default';
  return {
    fgMode,
    fgColor: fgMode === 'default' ? 0 : cell.getFgColor(),
    bgMode,
    bgColor: bgMode === 'default' ? 0 : cell.getBgColor(),
    bold: cell.isBold() !== 0,
    dim: cell.isDim() !== 0,
    italic: cell.isItalic() !== 0,
    underline: cell.isUnderline() !== 0,
    blink: cell.isBlink() !== 0,
    inverse: cell.isInverse() !== 0,
    invisible: cell.isInvisible() !== 0,
    strikethrough: cell.isStrikethrough() !== 0,
    overline: cell.isOverline() !== 0,
  };
}

function colorCode(mode: ColorMode, color: number, isBackground: boolean): string {
  if (mode === 'default') return isBackground ? '49' : '39';
  if (mode === 'palette') {
    if (color >= 0 && color <= 7) return String((isBackground ? 40 : 30) + color);
    if (color >= 8 && color <= 15) return String((isBackground ? 100 : 90) + (color - 8));
    return `${isBackground ? 48 : 38};5;${color}`;
  }
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return `${isBackground ? 48 : 38};2;${r};${g};${b}`;
}

function styleTransitionSgr(prev: CellStyle, next: CellStyle): string {
  if (isDefaultStyle(next)) {
    return isDefaultStyle(prev) ? '' : '\x1b[0m';
  }
  const codes: string[] = [];

  if ((prev.bold && !next.bold) || (prev.dim && !next.dim)) {
    codes.push('22');
    if (next.bold) codes.push('1');
    if (next.dim) codes.push('2');
  } else {
    if (!prev.bold && next.bold) codes.push('1');
    if (!prev.dim && next.dim) codes.push('2');
  }

  if (prev.italic !== next.italic) codes.push(next.italic ? '3' : '23');
  if (prev.underline !== next.underline) codes.push(next.underline ? '4' : '24');
  if (prev.blink !== next.blink) codes.push(next.blink ? '5' : '25');
  if (prev.inverse !== next.inverse) codes.push(next.inverse ? '7' : '27');
  if (prev.invisible !== next.invisible) codes.push(next.invisible ? '8' : '28');
  if (prev.strikethrough !== next.strikethrough) codes.push(next.strikethrough ? '9' : '29');
  if (prev.overline !== next.overline) codes.push(next.overline ? '53' : '55');

  if (prev.fgMode !== next.fgMode || prev.fgColor !== next.fgColor) {
    codes.push(colorCode(next.fgMode, next.fgColor, false));
  }
  if (prev.bgMode !== next.bgMode || prev.bgColor !== next.bgColor) {
    codes.push(colorCode(next.bgMode, next.bgColor, true));
  }

  return codes.length ? `\x1b[${codes.join(';')}m` : '';
}

function lastVisibleCol(line: IBufferLine, limit: number, cell: IBufferCell): number {
  for (let x = limit - 1; x >= 0; x--) {
    const c = line.getCell(x, cell);
    if (!c) continue;
    if (c.getWidth() === 0) continue;
    const chars = c.getChars();
    if (
      (chars !== '' && chars !== ' ') ||
      !c.isBgDefault() ||
      c.isInverse() !== 0 ||
      c.isUnderline() !== 0 ||
      c.isStrikethrough() !== 0 ||
      c.isOverline() !== 0
    ) {
      return x;
    }
  }
  return -1;
}

/**
 * Serializes the normal xterm buffer (scrollback + visible lines) into safe
 * ANSI text (SGR styles + printable characters only), preserving wrapped
 * logical lines so recovered panes reflow cleanly at any width.
 */
export function serializeTerminalTranscript(terminal: Terminal): string {
  const buffer = terminal.buffer.normal;
  if (buffer.length === 0) return '';

  const maxCols = Math.max(1, terminal.cols);
  const cell = buffer.getNullCell();
  const peekCell = buffer.getNullCell();

  let lastNonEmptyLine = -1;
  for (let y = buffer.length - 1; y >= 0; y--) {
    const line = buffer.getLine(y);
    if (!line) continue;
    if (lastVisibleCol(line, Math.min(line.length, maxCols), cell) >= 0) {
      lastNonEmptyLine = y;
      break;
    }
  }
  if (lastNonEmptyLine < 0) return '';

  let startLine = Math.max(0, lastNonEmptyLine - MAX_SNAPSHOT_LINES + 1);
  if (startLine > 0) {
    while (startLine <= lastNonEmptyLine && buffer.getLine(startLine)?.isWrapped) {
      startLine++;
    }
    if (startLine > lastNonEmptyLine) {
      startLine = Math.max(0, lastNonEmptyLine - MAX_SNAPSHOT_LINES + 1);
    }
  }

  const logicalLines: string[] = [];
  let activeStyle = defaultStyle();
  let currentLine = '';

  for (let y = startLine; y <= lastNonEmptyLine; y++) {
    const line = buffer.getLine(y);
    if (!line) continue;
    const nextLine = y < lastNonEmptyLine ? buffer.getLine(y + 1) : undefined;
    const nextIsWrapped = Boolean(nextLine?.isWrapped);
    const limit = Math.min(line.length, maxCols);
    const endCol = nextIsWrapped ? limit - 1 : lastVisibleCol(line, limit, cell);

    for (let x = 0; x <= endCol; x++) {
      const c = line.getCell(x, cell);
      if (!c) continue;
      const width = c.getWidth();
      if (width === 0) continue;

      const rawChars = c.getChars();
      // Skip xterm's empty auto-wrap pad cell right before a wrapped wide character.
      if (
        nextIsWrapped &&
        x === limit - 1 &&
        rawChars === '' &&
        c.isAttributeDefault() &&
        nextLine?.getCell(0, peekCell)?.getWidth() === 2
      ) {
        continue;
      }

      const nextStyle = readCellStyle(c);
      const sgr = styleTransitionSgr(activeStyle, nextStyle);
      if (sgr) {
        currentLine += sgr;
        activeStyle = nextStyle;
      }

      if (rawChars === '') {
        currentLine += ' ';
      } else {
        const safe = rawChars.replace(CONTROL_CHARS_RE, '');
        currentLine += safe || ' ';
      }
    }

    if (!nextIsWrapped) {
      if (!isDefaultStyle(activeStyle)) {
        currentLine += '\x1b[0m';
        activeStyle = defaultStyle();
      }
      logicalLines.push(currentLine);
      currentLine = '';
    }
  }

  if (currentLine) {
    if (!isDefaultStyle(activeStyle)) currentLine += '\x1b[0m';
    logicalLines.push(currentLine);
  }

  // Keep the most recent complete logical lines within the character budget.
  let totalChars = 0;
  let keepFrom = logicalLines.length;
  for (let i = logicalLines.length - 1; i >= 0; i--) {
    const addition = logicalLines[i].length + (i < logicalLines.length - 1 ? 2 : 0);
    if (totalChars + addition > MAX_SNAPSHOT_CHARS && keepFrom < logicalLines.length) {
      break;
    }
    totalChars += addition;
    keepFrom = i;
  }

  const kept = keepFrom > 0 ? logicalLines.slice(keepFrom) : logicalLines;
  return kept.join('\r\n');
}

export function formatRecoveredTranscript(transcript: string, includeShellNotice: boolean): string {
  if (!transcript) return '';
  if (!includeShellNotice) return `${transcript}\x1b[0m\r\n`;
  // Avoid stacking identical recovery notices if a recovered terminal is closed and reopened immediately.
  const plainTail = transcript.slice(transcript.lastIndexOf('\n') + 1).replace(/\x1b\[[0-9;]*m/g, '').trim();
  if (plainTail === RECOVERY_NOTICE_TEXT) {
    return `${transcript}\x1b[0m\r\n`;
  }
  return `${transcript}\x1b[0m\r\n\x1b[90m${RECOVERY_NOTICE_TEXT}\x1b[0m\r\n`;
}
