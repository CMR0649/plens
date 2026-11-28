import type { Note, Project, Track, Viewport } from "../types";
import { MIN_NOTE_WIDTH, PITCH_COUNT } from "./constants";
import {
  clamp,
  getGeometry,
  isBlackKey,
  noteRect,
  pitchName,
  pitchToY,
  tickToX,
  yToPitch,
  type CanvasGeometry,
} from "./geometry";
import type { Gesture } from "./gestures";
import { ticksPerBar, ticksPerBeat } from "./time";
import { resolveCssColor, type CanvasPalette } from "./theme";
import { drawSpectrum } from "../spectrum/render";
import type { SpectrumRenderInput } from "../spectrum/types";

interface DrawPianoRollOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  project: Project;
  activeTrack: Track | undefined;
  selectedNoteIds: string[];
  viewport: Viewport;
  ghostNotesVisible: boolean;
  playheadTick: number;
  snapTicks: number | null;
  loopEnabled: boolean;
  loopStartTick: number;
  loopEndTick: number;
  palette: CanvasPalette;
  gesture: Gesture;
  spectrum: SpectrumRenderInput | null;
}

function fillRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

function drawNoteBlock(
  ctx: CanvasRenderingContext2D,
  note: Note,
  viewport: Viewport,
  geometry: CanvasGeometry,
  color: string,
  selected: boolean,
  palette: CanvasPalette,
  preview = false,
): void {
  const rect = noteRect(note, viewport, geometry);

  if (
    rect.x + rect.width < geometry.gridLeft ||
    rect.x > geometry.gridLeft + geometry.gridWidth
  ) {
    return;
  }

  ctx.fillStyle = color;
  ctx.globalAlpha = preview ? 0.9 : 1;
  ctx.fillRect(rect.x, rect.y, Math.max(MIN_NOTE_WIDTH, rect.width), rect.height);
  ctx.globalAlpha = 1;

  if (selected || preview) {
    ctx.strokeStyle = selected ? palette.text : palette.accent;
    ctx.lineWidth = selected ? 1.4 : 1;
    if (preview) {
      ctx.setLineDash([3, 2]);
    }
    ctx.strokeRect(
      rect.x + 0.5,
      rect.y + 0.5,
      Math.max(MIN_NOTE_WIDTH, rect.width) - 1,
      rect.height - 1,
    );
    ctx.setLineDash([]);
  }
}

function drawGridLines(
  ctx: CanvasRenderingContext2D,
  project: Project,
  viewport: Viewport,
  geometry: CanvasGeometry,
  snapTicks: number | null,
  palette: CanvasPalette,
): void {
  const startTick = Math.max(0, viewport.scrollX);
  const endTick = startTick + geometry.gridWidth / viewport.pixelsPerTick;
  const beatTicks = ticksPerBeat(project.ppq, project.timeSignature);
  const barTicks = ticksPerBar(project.ppq, project.timeSignature);

  const drawLines = (
    step: number,
    color: string,
    width: number,
    maxLines: number,
  ) => {
    if (step <= 0) {
      return;
    }

    const first = Math.floor(startTick / step) * step;
    let count = 0;

    for (let tick = first; tick <= endTick && count < maxLines; tick += step) {
      const x = tickToX(tick, viewport, geometry);

      if (x >= geometry.gridLeft - 1 && x <= geometry.gridLeft + geometry.gridWidth) {
        ctx.fillStyle = color;
        ctx.fillRect(x, geometry.gridTop, width, geometry.gridHeight);
      }

      count += 1;
    }
  };

  if (snapTicks && snapTicks * viewport.pixelsPerTick >= 4) {
    drawLines(snapTicks, palette.grid, 1, 4000);
  }

  if (beatTicks * viewport.pixelsPerTick >= 3) {
    drawLines(beatTicks, palette.gridStrong, 1, 2000);
  }

  drawLines(barTicks, palette.borderStrong, 1.5, 2000);
}

function drawRows(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  geometry: CanvasGeometry,
  palette: CanvasPalette,
): void {
  const firstPitch = clamp(
    yToPitch(geometry.gridTop, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );
  const lastPitch = clamp(
    yToPitch(geometry.gridTop + geometry.gridHeight - 1, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );
  for (let pitch = firstPitch; pitch >= lastPitch; pitch -= 1) {
    const y = pitchToY(pitch, viewport, geometry);

    if (
      y + viewport.rowHeight < geometry.gridTop ||
      y > geometry.gridTop + geometry.gridHeight
    ) {
      continue;
    }

    fillRect(
      ctx,
      geometry.gridLeft,
      y,
      geometry.gridWidth,
      viewport.rowHeight,
      isBlackKey(pitch) ? palette.bgDeep : palette.bg,
    );

    const isC = pitch % 12 === 0;
    fillRect(
      ctx,
      geometry.gridLeft,
      y + viewport.rowHeight - 1,
      geometry.gridWidth,
      1,
      isC ? palette.gridStrong : palette.grid,
    );
  }
}

function drawGhostNotes(
  ctx: CanvasRenderingContext2D,
  options: DrawPianoRollOptions,
  geometry: CanvasGeometry,
): void {
  const { project, activeTrack, viewport, ghostNotesVisible } = options;

  if (!ghostNotesVisible) {
    return;
  }

  const startPitch = clamp(
    yToPitch(geometry.gridTop, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );
  const endPitch = clamp(
    yToPitch(geometry.gridTop + geometry.gridHeight - 1, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );

  for (const track of project.tracks) {
    if (track.id === activeTrack?.id || track.kind !== "midi") {
      continue;
    }

    const color = resolveCssColor(track.color);

    for (const note of track.notes) {
      if (note.midi < endPitch || note.midi > startPitch) {
        continue;
      }

      const rect = noteRect(note, viewport, geometry);

      if (
        rect.x + rect.width < geometry.gridLeft ||
        rect.x > geometry.gridLeft + geometry.gridWidth
      ) {
        continue;
      }

      ctx.globalAlpha = 0.22;
      fillRect(ctx, rect.x, rect.y, rect.width, rect.height, color);
      ctx.globalAlpha = 1;
    }
  }
}

function applyNoteDrag(note: Note, deltaTick: number, deltaPitch: number): Note {
  return {
    ...note,
    startTick: Math.max(0, note.startTick + deltaTick),
    midi: clamp(note.midi + deltaPitch, 0, 127),
  };
}

function getPreviewState(
  gesture: Gesture,
): {
  extraNotes: Note[];
  hiddenIds: Set<string>;
  velocityOverride: { id: string; velocity: number } | null;
} {
  const hiddenIds = new Set<string>();
  let extraNotes: Note[] = [];
  let velocityOverride: { id: string; velocity: number } | null = null;

  if (gesture?.kind === "note" && gesture.moved) {
    extraNotes = gesture.originals.map((note) =>
      applyNoteDrag(note, gesture.deltaTick, gesture.deltaPitch),
    );

    if (gesture.mode === "move") {
      gesture.originals.forEach((note) => hiddenIds.add(note.id));
    }
  } else if (gesture?.kind === "resize" && gesture.moved) {
    extraNotes = [{ ...gesture.original, durationTick: gesture.durationTick }];
    hiddenIds.add(gesture.original.id);
  } else if (gesture?.kind === "draw") {
    extraNotes = [gesture.note];
  } else if (gesture?.kind === "velocity") {
    velocityOverride = {
      id: gesture.noteId,
      velocity: gesture.velocity,
    };
  }

  return { extraNotes, hiddenIds, velocityOverride };
}

function drawActiveNotes(
  ctx: CanvasRenderingContext2D,
  options: DrawPianoRollOptions,
  geometry: CanvasGeometry,
): void {
  const { activeTrack, viewport, selectedNoteIds, palette, gesture } = options;

  if (!activeTrack) {
    return;
  }

  const selected = new Set(selectedNoteIds);
  const { extraNotes, hiddenIds } = getPreviewState(gesture);
  const color = resolveCssColor(activeTrack.color);

  for (const note of activeTrack.notes) {
    if (hiddenIds.has(note.id)) {
      continue;
    }

    drawNoteBlock(
      ctx,
      note,
      viewport,
      geometry,
      color,
      selected.has(note.id),
      palette,
    );
  }

  for (const note of extraNotes) {
    drawNoteBlock(
      ctx,
      note,
      viewport,
      geometry,
      color,
      selected.has(note.id),
      palette,
      true,
    );
  }
}

function drawMarquee(
  ctx: CanvasRenderingContext2D,
  gesture: Gesture,
  palette: CanvasPalette,
): void {
  if (gesture?.kind !== "marquee") {
    return;
  }

  const x = Math.min(gesture.startX, gesture.currentX);
  const y = Math.min(gesture.startY, gesture.currentY);
  const width = Math.abs(gesture.currentX - gesture.startX);
  const height = Math.abs(gesture.currentY - gesture.startY);

  ctx.fillStyle = palette.accentSoft;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
}

function drawRuler(
  ctx: CanvasRenderingContext2D,
  options: DrawPianoRollOptions,
  geometry: CanvasGeometry,
  playheadX: number | null,
): void {
  const { project, viewport, palette } = options;
  const barTicks = ticksPerBar(project.ppq, project.timeSignature);
  const beatTicks = ticksPerBeat(project.ppq, project.timeSignature);
  const startTick = Math.max(0, viewport.scrollX);
  const endTick = startTick + geometry.gridWidth / viewport.pixelsPerTick;
  const firstBar = Math.floor(startTick / barTicks);
  const lastBar = Math.ceil(endTick / barTicks);
  const barPx = barTicks * viewport.pixelsPerTick;
  const labelEvery = Math.max(1, Math.ceil(28 / Math.max(1, barPx)));

  fillRect(
    ctx,
    geometry.gridLeft,
    0,
    geometry.gridWidth,
    geometry.gridTop,
    palette.panel,
  );

  ctx.font = `10px ${palette.monoFont}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  for (let bar = firstBar; bar <= lastBar; bar += 1) {
    const x = tickToX(bar * barTicks, viewport, geometry);

    if (x < geometry.gridLeft || x > geometry.gridLeft + geometry.gridWidth) {
      continue;
    }

    fillRect(
      ctx,
      x,
      0,
      1,
      geometry.gridTop,
      bar % 4 === 0 ? palette.border : palette.borderStrong,
    );

    if ((bar - firstBar) % labelEvery === 0) {
      ctx.fillStyle = palette.textDim;
      ctx.fillText(String(bar + 1), x + 5, geometry.gridTop / 2);
    }
  }

  const firstBeat = Math.floor(startTick / beatTicks);
  const lastBeat = Math.ceil(endTick / beatTicks);

  for (let beat = firstBeat; beat <= lastBeat; beat += 1) {
    if (beat % project.timeSignature.numerator === 0) {
      continue;
    }

    const x = tickToX(beat * beatTicks, viewport, geometry);

    if (x >= geometry.gridLeft && x <= geometry.gridLeft + geometry.gridWidth) {
      fillRect(ctx, x, geometry.gridTop - 5, 1, 5, palette.gridStrong);
    }
  }

  fillRect(
    ctx,
    geometry.gridLeft,
    geometry.gridTop - 1,
    geometry.gridWidth,
    1,
    palette.border,
  );

  fillRect(ctx, 0, 0, geometry.gridLeft, geometry.gridTop, palette.panel);

  const loopGesture = options.gesture?.kind === "loop" ? options.gesture : null;
  const loopStart = loopGesture
    ? Math.min(loopGesture.startTick, loopGesture.currentTick)
    : options.loopStartTick;
  const loopEnd = loopGesture
    ? Math.max(loopGesture.startTick, loopGesture.currentTick)
    : options.loopEndTick;
  const looping = loopGesture ? loopGesture.moved : options.loopEnabled;

  if (loopEnd > loopStart) {
    const x1 = Math.max(geometry.gridLeft, tickToX(loopStart, viewport, geometry));
    const x2 = Math.min(
      geometry.gridLeft + geometry.gridWidth,
      tickToX(loopEnd, viewport, geometry),
    );

    if (x2 > x1) {
      ctx.fillStyle = palette.accentSoft;
      ctx.fillRect(x1, 0, x2 - x1, geometry.gridTop);
      fillRect(
        ctx,
        x1,
        0,
        x2 - x1,
        2,
        looping ? palette.accent : palette.accentDim,
      );
      fillRect(ctx, x1, 0, 1, geometry.gridTop, palette.accentDim);
      fillRect(ctx, x2 - 1, 0, 1, geometry.gridTop, palette.accentDim);
    }
  }

  if (playheadX !== null) {
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(playheadX, geometry.gridTop);
    ctx.lineTo(playheadX - 4, geometry.gridTop - 6);
    ctx.lineTo(playheadX + 4, geometry.gridTop - 6);
    ctx.closePath();
    ctx.fill();
  }
}

function drawKeyboard(
  ctx: CanvasRenderingContext2D,
  options: DrawPianoRollOptions,
  geometry: CanvasGeometry,
): void {
  const { viewport, palette, gesture } = options;
  const firstPitch = clamp(
    yToPitch(geometry.gridTop, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );
  const lastPitch = clamp(
    yToPitch(geometry.gridTop + geometry.gridHeight - 1, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );

  fillRect(
    ctx,
    0,
    geometry.gridTop,
    geometry.gridLeft,
    geometry.gridHeight,
    palette.panel,
  );

  for (let pitch = firstPitch; pitch >= lastPitch; pitch -= 1) {
    const y = pitchToY(pitch, viewport, geometry);

    if (
      y + viewport.rowHeight < geometry.gridTop ||
      y > geometry.gridTop + geometry.gridHeight
    ) {
      continue;
    }

    const black = isBlackKey(pitch);
    const active =
      gesture?.kind === "keyboard" && gesture.pitch === pitch;
    fillRect(
      ctx,
      0,
      y,
      geometry.gridLeft,
      viewport.rowHeight,
      active
        ? palette.accentSoftStrong
        : black
          ? palette.bgDeep
          : palette.panel2,
    );

    fillRect(
      ctx,
      0,
      y + viewport.rowHeight - 1,
      geometry.gridLeft,
      1,
      black ? palette.grid : palette.border,
    );

    if (!black) {
      fillRect(ctx, geometry.gridLeft - 4, y, 4, viewport.rowHeight, palette.panel);
    }

    if (pitch % 12 === 0) {
      ctx.fillStyle = palette.textDim;
      ctx.font = `9px ${palette.monoFont}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(
        pitchName(pitch),
        8,
        y + viewport.rowHeight / 2,
      );
    }
  }

  fillRect(
    ctx,
    geometry.gridLeft - 1,
    geometry.gridTop,
    1,
    geometry.gridHeight,
    palette.borderStrong,
  );
}

function drawVelocityLane(
  ctx: CanvasRenderingContext2D,
  options: DrawPianoRollOptions,
  geometry: CanvasGeometry,
  playheadX: number | null,
): void {
  const {
    activeTrack,
    viewport,
    selectedNoteIds,
    palette,
    gesture,
  } = options;

  fillRect(
    ctx,
    geometry.gridLeft,
    geometry.velocityTop,
    geometry.gridWidth,
    geometry.velocityHeight,
    palette.panel,
  );
  fillRect(
    ctx,
    geometry.gridLeft,
    geometry.velocityTop,
    geometry.gridWidth,
    1,
    palette.borderStrong,
  );
  fillRect(
    ctx,
    0,
    geometry.velocityTop,
    geometry.gridLeft,
    geometry.velocityHeight,
    palette.panel,
  );

  ctx.fillStyle = palette.textDim;
  ctx.font = `9px ${palette.monoFont}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("VEL", 8, geometry.velocityTop + 14);

  if (!activeTrack) {
    return;
  }

  const selected = new Set(selectedNoteIds);
  const color = resolveCssColor(activeTrack.color);
  const maxBarHeight = Math.max(4, geometry.velocityHeight - 18);
  const baseY = geometry.velocityTop + geometry.velocityHeight - 9;
  const override =
    gesture?.kind === "velocity"
      ? { id: gesture.noteId, velocity: gesture.velocity }
      : null;

  for (const note of activeTrack.notes) {
    const x = tickToX(note.startTick, viewport, geometry);

    if (x < geometry.gridLeft || x > geometry.gridLeft + geometry.gridWidth) {
      continue;
    }

    const velocity = override?.id === note.id ? override.velocity : note.velocity;
    const height = Math.max(2, (velocity / 127) * maxBarHeight);
    ctx.globalAlpha = selected.has(note.id) ? 1 : 0.6;
    fillRect(
      ctx,
      Math.round(x),
      baseY - height,
      3,
      height,
      selected.has(note.id) ? palette.text : color,
    );
    ctx.globalAlpha = 1;
  }

  if (playheadX !== null) {
    fillRect(
      ctx,
      playheadX,
      geometry.velocityTop,
      1,
      geometry.velocityHeight,
      palette.accent,
    );
  }

  fillRect(ctx, 0, geometry.velocityTop, geometry.gridLeft, 1, palette.borderStrong);
}

export function drawPianoRoll(options: DrawPianoRollOptions): void {
  const {
    ctx,
    width,
    height,
    dpr,
    project,
    viewport,
    palette,
    gesture,
    playheadTick,
    snapTicks,
  } = options;
  const geometry = getGeometry(width, height);
  const startTick = Math.max(0, viewport.scrollX);
  const endTick = startTick + geometry.gridWidth / viewport.pixelsPerTick;
  const playheadX =
    playheadTick >= startTick && playheadTick <= endTick
      ? tickToX(playheadTick, viewport, geometry)
      : null;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  fillRect(ctx, 0, 0, width, height, palette.bg);

  ctx.save();
  ctx.beginPath();
  ctx.rect(
    geometry.gridLeft,
    geometry.gridTop,
    geometry.gridWidth,
    geometry.gridHeight,
  );
  ctx.clip();

  drawRows(ctx, viewport, geometry, palette);
  drawGridLines(
    ctx,
    project,
    viewport,
    geometry,
    snapTicks,
    palette,
  );

  if (options.spectrum?.layer === "belowNotes") {
    drawSpectrum(
      ctx,
      options.spectrum,
      viewport,
      geometry,
      project.ppq,
      project.tempoMap,
    );
  }

  drawGhostNotes(ctx, options, geometry);
  drawActiveNotes(ctx, options, geometry);

  if (options.spectrum?.layer === "aboveNotes") {
    drawSpectrum(
      ctx,
      options.spectrum,
      viewport,
      geometry,
      project.ppq,
      project.tempoMap,
    );
  }

  drawMarquee(ctx, gesture, palette);

  const loopGesture = gesture?.kind === "loop" ? gesture : null;
  const loopStart = loopGesture
    ? Math.min(loopGesture.startTick, loopGesture.currentTick)
    : options.loopStartTick;
  const loopEnd = loopGesture
    ? Math.max(loopGesture.startTick, loopGesture.currentTick)
    : options.loopEndTick;

  if (loopEnd > loopStart) {
    const x1 = tickToX(loopStart, viewport, geometry);
    const x2 = tickToX(loopEnd, viewport, geometry);
    ctx.globalAlpha = loopGesture ? 0.75 : 0.42;
    fillRect(ctx, x1, geometry.gridTop, 1, geometry.gridHeight, palette.accentDim);
    fillRect(ctx, x2, geometry.gridTop, 1, geometry.gridHeight, palette.accentDim);
    ctx.globalAlpha = 1;
  }

  if (playheadX !== null) {
    fillRect(
      ctx,
      playheadX,
      geometry.gridTop,
      1.5,
      geometry.gridHeight,
      palette.accent,
    );
  }

  ctx.restore();

  drawRuler(ctx, options, geometry, playheadX);
  drawKeyboard(ctx, options, geometry);
  drawVelocityLane(ctx, options, geometry, playheadX);
}
