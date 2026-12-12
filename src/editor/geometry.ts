import type { Viewport } from "../types";
import {
  MIN_NOTE_WIDTH,
  MIN_PIXELS_PER_TICK,
  MAX_PIXELS_PER_TICK,
  MIN_ROW_HEIGHT,
  MAX_ROW_HEIGHT,
  NOTE_VERTICAL_PADDING,
  PITCH_COUNT,
  KEYBOARD_WIDTH,
  KEYBOARD_UNIT,
} from "./constants";
import type { Note } from "../types";

export interface CanvasGeometry {
  width: number;
  height: number;
  gridLeft: number;
  gridTop: number;
  gridWidth: number;
  gridHeight: number;
  velocityTop: number;
  velocityHeight: number;
}

export interface NoteRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 按行高换算键盘列宽（≈3.9h，随纵向缩放同步）。 */
export function keyboardWidthFor(rowHeight: number): number {
  return Math.max(24, Math.round(KEYBOARD_UNIT * rowHeight));
}

export function getGeometry(
  width: number,
  height: number,
  rowHeight?: number,
): CanvasGeometry {
  const gridLeft =
    rowHeight != null ? keyboardWidthFor(rowHeight) : KEYBOARD_WIDTH;
  const gridTop = 0;

  return {
    width,
    height,
    gridLeft,
    gridTop,
    gridWidth: Math.max(0, width - gridLeft),
    gridHeight: height,
    velocityTop: height,
    velocityHeight: 0,
  };
}

export function clampViewport(
  viewport: Viewport,
  geometry: CanvasGeometry,
): Viewport {
  const rowHeight = clamp(viewport.rowHeight, MIN_ROW_HEIGHT, MAX_ROW_HEIGHT);
  const pixelsPerTick = clamp(
    viewport.pixelsPerTick,
    MIN_PIXELS_PER_TICK,
    MAX_PIXELS_PER_TICK,
  );
  const maxScrollY = Math.max(0, PITCH_COUNT * rowHeight - geometry.gridHeight);

  return {
    scrollX: Math.max(0, viewport.scrollX),
    scrollY: clamp(viewport.scrollY, 0, maxScrollY),
    rowHeight,
    pixelsPerTick,
  };
}

export function tickToX(
  tick: number,
  viewport: Viewport,
  geometry: CanvasGeometry,
): number {
  return (
    geometry.gridLeft +
    (tick - viewport.scrollX) * viewport.pixelsPerTick
  );
}

export function xToTick(
  x: number,
  viewport: Viewport,
  geometry: CanvasGeometry,
): number {
  return (
    viewport.scrollX +
    (x - geometry.gridLeft) / Math.max(viewport.pixelsPerTick, 0.000001)
  );
}

export function pitchToY(
  pitch: number,
  viewport: Viewport,
  geometry: CanvasGeometry,
): number {
  return (
    geometry.gridTop +
    (PITCH_COUNT - 1 - pitch) * viewport.rowHeight -
    viewport.scrollY
  );
}

export function yToPitch(
  y: number,
  viewport: Viewport,
  geometry: CanvasGeometry,
): number {
  return (
    PITCH_COUNT -
    1 -
    Math.floor((y - geometry.gridTop + viewport.scrollY) / viewport.rowHeight)
  );
}

export function noteRect(
  note: Note,
  viewport: Viewport,
  geometry: CanvasGeometry,
): NoteRect {
  const x = tickToX(note.startTick, viewport, geometry);
  const width = Math.max(
    MIN_NOTE_WIDTH,
    note.durationTick * viewport.pixelsPerTick,
  );
  const rowTop = pitchToY(note.midi, viewport, geometry);
  const padding = viewport.rowHeight * NOTE_VERTICAL_PADDING;

  return {
    x,
    y: rowTop + padding,
    width,
    height: Math.max(2, viewport.rowHeight - padding * 2),
  };
}

export function isBlackKey(pitch: number): boolean {
  return [1, 3, 6, 8, 10].includes(((pitch % 12) + 12) % 12);
}

/** 白键带宽 W 与行高 h 的比值：W = WHITE_UNIT * h（一个八度 7 条白键缝 = 12h）。 */
export const WHITE_UNIT = 12 / 7;

/** 黑键中心相对八度锚点（B|C 缝）的 ×W 坐标（真钢琴骑缝位置）。 */
export const BLACK_KEY_CENTER_W: Record<number, number> = {
  1: 0.875, // C#
  3: 2.125, // D#
  6: 3.875, // F#
  8: 5.0, // G#
  10: 6.125, // A#
};

/** 白键音级 → 白键缝带序号 k（0..6，带 k 位于缝 k 与缝 k+1 之间）。 */
export const WHITE_KEY_BAND: Record<number, number> = {
  0: 0, // C
  2: 1, // D
  4: 2, // E
  5: 3, // F
  7: 4, // G
  9: 5, // A
  11: 6, // B
};

export function pitchClass(pitch: number): number {
  return ((pitch % 12) + 12) % 12;
}

/** 返回该音高所在八度的 C 音 MIDI 号（八度基音）。 */
export function octaveBase(pitch: number): number {
  return pitch - pitchClass(pitch);
}

/** 该音高所在八度的锚点 y（= B|C 缝 = C 行底边）。 */
export function octaveAnchorY(
  pitch: number,
  viewport: Viewport,
  geometry: CanvasGeometry,
): number {
  return pitchToY(octaveBase(pitch), viewport, geometry) + viewport.rowHeight;
}

const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

export function pitchName(pitch: number): string {
  const name = NOTE_NAMES[((pitch % 12) + 12) % 12];
  const octave = Math.floor(pitch / 12) - 1;
  return `${name}${octave}`;
}

export function visibleTickRange(
  viewport: Viewport,
  geometry: CanvasGeometry,
): { start: number; end: number } {
  return {
    start: Math.max(0, viewport.scrollX),
    end: viewport.scrollX + geometry.gridWidth / viewport.pixelsPerTick,
  };
}

export function zoomRowHeight(
  viewport: Viewport,
  nextRowHeight: number,
  anchorY: number,
  geometry: CanvasGeometry,
): Viewport {
  const pitchAtAnchor =
    (PITCH_COUNT - 1) -
    (anchorY - geometry.gridTop + viewport.scrollY) / viewport.rowHeight;
  const clampedRowHeight = clamp(nextRowHeight, MIN_ROW_HEIGHT, MAX_ROW_HEIGHT);

  return {
    ...viewport,
    rowHeight: clampedRowHeight,
    scrollY:
      (PITCH_COUNT - 1 - pitchAtAnchor) * clampedRowHeight -
      (anchorY - geometry.gridTop),
  };
}

export function zoomPixelsPerTick(
  viewport: Viewport,
  nextPixelsPerTick: number,
  anchorX: number,
  geometry: CanvasGeometry,
): Viewport {
  const tickAtAnchor =
    viewport.scrollX +
    (anchorX - geometry.gridLeft) / viewport.pixelsPerTick;
  const clampedPixelsPerTick = clamp(
    nextPixelsPerTick,
    MIN_PIXELS_PER_TICK,
    MAX_PIXELS_PER_TICK,
  );

  return {
    ...viewport,
    pixelsPerTick: clampedPixelsPerTick,
    scrollX: Math.max(
      0,
      tickAtAnchor - (anchorX - geometry.gridLeft) / clampedPixelsPerTick,
    ),
  };
}
