export interface CanvasPalette {
  bg: string;
  bgDeep: string;
  panel: string;
  panel2: string;
  panel3: string;
  border: string;
  borderStrong: string;
  text: string;
  textDim: string;
  accent: string;
  accentDim: string;
  accentSoft: string;
  accentSoftStrong: string;
  danger: string;
  grid: string;
  gridStrong: string;
  highlight: string;
  scrim: string;
  monoFont: string;
  keyWhite: string;
  keyBlack: string;
  keySeam: string;
  keyLeftStart: string;
  keyLeftEnd: string;
  keyRightStart: string;
  keyRightEnd: string;
  keyDivider: string;
  keySeparator: string;
  keyLabel: string;
  keyHoverWhite: string;
  keyHoverBlack: string;
  sansFont: string;
  noteText: string;
  noteFill: string;
  noteEdge: string;
  playhead: string;
}

function readToken(styles: CSSStyleDeclaration, name: string): string {
  return styles.getPropertyValue(name).trim();
}

export function readCanvasPalette(): CanvasPalette {
  const styles = getComputedStyle(document.documentElement);

  return {
    bg: readToken(styles, "--roll-row-white"),
    bgDeep: readToken(styles, "--roll-row-black"),
    panel: readToken(styles, "--key-white"),
    panel2: readToken(styles, "--key-white"),
    panel3: readToken(styles, "--btn-face"),
    border: readToken(styles, "--key-separator"),
    borderStrong: readToken(styles, "--roll-bar-line"),
    text: readToken(styles, "--note-text"),
    textDim: readToken(styles, "--key-label"),
    accent: readToken(styles, "--note-edge"),
    accentDim: readToken(styles, "--clip-border"),
    accentSoft: readToken(styles, "--marquee-fill"),
    accentSoftStrong: readToken(styles, "--marquee-fill"),
    danger: readToken(styles, "--danger"),
    grid: readToken(styles, "--roll-row-line"),
    gridStrong: readToken(styles, "--roll-bar-line"),
    highlight: readToken(styles, "--bg-track-header-alt"),
    scrim: readToken(styles, "--color-scrim"),
    monoFont: readToken(styles, "--font-mono"),
    keyWhite: readToken(styles, "--key-white"),
    keyBlack: readToken(styles, "--key-black"),
    keySeam: readToken(styles, "--key-seam"),
    keyLeftStart: readToken(styles, "--key-left-start"),
    keyLeftEnd: readToken(styles, "--key-left-end"),
    keyRightStart: readToken(styles, "--key-right-start"),
    keyRightEnd: readToken(styles, "--key-right-end"),
    keyDivider: readToken(styles, "--key-divider"),
    keySeparator: readToken(styles, "--key-separator"),
    keyLabel: readToken(styles, "--key-label"),
    keyHoverWhite: readToken(styles, "--key-hover-white"),
    keyHoverBlack: readToken(styles, "--key-hover-black"),
    sansFont: readToken(styles, "--font-sans"),
    noteText: readToken(styles, "--note-text"),
    noteFill: readToken(styles, "--note-fill"),
    noteEdge: readToken(styles, "--note-edge"),
    playhead: readToken(styles, "--playhead"),
  };
}

const resolvedColors = new Map<string, string>();

export function resolveCssColor(value: string): string {
  const cached = resolvedColors.get(value);
  if (cached) {
    return cached;
  }

  let resolved = value.trim();
  for (let depth = 0; depth < 6; depth += 1) {
    const match = /^var\((--[^)]+)\)$/.exec(resolved);
    if (!match) break;
    resolved = getComputedStyle(document.documentElement)
      .getPropertyValue(match[1])
      .trim();
  }

  resolvedColors.set(value, resolved);
  return resolved;
}
