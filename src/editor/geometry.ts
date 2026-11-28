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
  RULER_HEIGHT,
  VELOCITY_LANE_HEIGHT,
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

export function getGeometry(width: number, height: number): CanvasGeometry {
  const gridLeft = KEYBOARD_WIDTH;
  const gridTop = RULER_HEIGHT;
  const velocityHeight = Math.min(VELOCITY_LANE_HEIGHT, Math.max(52, height * 0.2));

  return {
    width,
    height,
    gridLeft,
    gridTop,
    gridWidth: Math.max(0, width - gridLeft),
    gridHeight: Math.max(0, height - gridTop - velocityHeight),
    velocityTop: Math.max(gridTop, height - velocityHeight),
    velocityHeight: Math.max(0, Math.min(velocityHeight, height - gridTop)),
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
