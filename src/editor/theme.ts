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
}

function readToken(styles: CSSStyleDeclaration, name: string): string {
  return styles.getPropertyValue(name).trim();
}

export function readCanvasPalette(): CanvasPalette {
  const styles = getComputedStyle(document.documentElement);

  return {
    bg: readToken(styles, "--color-bg"),
    bgDeep: readToken(styles, "--color-bg-deep"),
    panel: readToken(styles, "--color-panel"),
    panel2: readToken(styles, "--color-panel-2"),
    panel3: readToken(styles, "--color-panel-3"),
    border: readToken(styles, "--color-border"),
    borderStrong: readToken(styles, "--color-border-strong"),
    text: readToken(styles, "--color-text"),
    textDim: readToken(styles, "--color-text-dim"),
    accent: readToken(styles, "--color-accent"),
    accentDim: readToken(styles, "--color-accent-dim"),
    accentSoft: readToken(styles, "--color-accent-soft"),
    accentSoftStrong: readToken(styles, "--color-accent-soft-strong"),
    danger: readToken(styles, "--color-danger"),
    grid: readToken(styles, "--color-grid"),
    gridStrong: readToken(styles, "--color-grid-strong"),
    highlight: readToken(styles, "--color-highlight"),
    scrim: readToken(styles, "--color-scrim"),
    monoFont: readToken(styles, "--font-mono"),
  };
}

const resolvedColors = new Map<string, string>();

export function resolveCssColor(value: string): string {
  const cached = resolvedColors.get(value);

  if (cached) {
    return cached;
  }

  const match = /^var\((--[^)]+)\)$/.exec(value.trim());
  const color = match
    ? getComputedStyle(document.documentElement)
        .getPropertyValue(match[1])
        .trim()
    : value;

  resolvedColors.set(value, color);
  return color;
}
