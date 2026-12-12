import type { Note, Project, Track, Viewport } from "../types";
import { MIN_NOTE_WIDTH, PITCH_COUNT } from "./constants";
import {
  BLACK_KEY_CENTER_W,
  WHITE_UNIT,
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
  hoverPitch: number | null;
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

  const width = Math.max(MIN_NOTE_WIDTH, rect.width);
  ctx.globalAlpha = preview ? 0.72 : 1;
  ctx.fillStyle = selected ? palette.accent : color;
  ctx.fillRect(rect.x, rect.y, width, rect.height);
  ctx.globalAlpha = 1;

  ctx.fillStyle = palette.noteEdge;
  ctx.fillRect(rect.x, rect.y, width, 1);
  ctx.fillRect(rect.x, rect.y + rect.height - 1, width, 1);

  if (selected) {
    ctx.strokeStyle = palette.text;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, width - 1, rect.height - 1);
  } else if (preview) {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, width - 1, rect.height - 1);
    ctx.setLineDash([]);
  }

  if (width >= 22 && rect.height >= 13) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, width, rect.height);
    ctx.clip();
    ctx.fillStyle = palette.noteText;
    ctx.font = `10px ${palette.monoFont}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(pitchName(note.midi), rect.x + 3, rect.y + 1);
    ctx.restore();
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

  drawLines(barTicks, palette.borderStrong, 2, 2000);
}

function drawRows(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  geometry: CanvasGeometry,
  palette: CanvasPalette,
): void {
  const rowHeight = viewport.rowHeight;
  const firstPitch = clamp(
    yToPitch(geometry.gridTop, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );
  const lastPitch = clamp(
    yToPitch(geometry.gridTop + geometry.gridHeight, viewport, geometry),
    0,
    PITCH_COUNT - 1,
  );
  // 每个半音行与键盘行 1:1 对齐，黑白音行交替填色（明暗复现 2+3 节奏）。
  for (let pitch = firstPitch; pitch >= lastPitch; pitch -= 1) {
    const y = pitchToY(pitch, viewport, geometry);

    if (
      y + rowHeight < geometry.gridTop ||
      y > geometry.gridTop + geometry.gridHeight
    ) {
      continue;
    }

    fillRect(
      ctx,
      geometry.gridLeft,
      y,
      geometry.gridWidth,
      rowHeight + 1,
      isBlackKey(pitch) ? palette.bgDeep : palette.bg,
    );
  }
}

function drawGhostNotes(
  ctx: CanvasRenderingContext2D,
  options: DrawPianoRollOptions,
  geometry: CanvasGeometry,
): void {
  const { project, activeTrack, viewport, ghostNotesVisible, palette } = options;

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

    const color =
      track.color === "var(--track-blue)"
        ? palette.noteFill
        : resolveCssColor(track.color);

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
} {
  const hiddenIds = new Set<string>();
  let extraNotes: Note[] = [];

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
  }

  return { extraNotes, hiddenIds };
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
  const color =
    activeTrack.color === "var(--track-blue)"
      ? palette.noteFill
      : resolveCssColor(activeTrack.color);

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

const BLACK_KEYS: Array<[number, number]> = Object.entries(BLACK_KEY_CENTER_W).map(
  ([pc, centerW]) => [Number(pc), centerW],
);

/**
 * 竖直钢琴键盘（真钢琴骑缝式）。
 *
 * 双层几何共用八度锚点 anchor = B|C 缝 = C 行底边：
 * - 行层：12 条等高半音行，行 i（0=C）底边 = anchor − i·h。
 * - 键盘层：白键是连续表面，仅由 7 条等距缝分隔，缝节距 W = 12h/7；
 *   黑键不占独立行，而是骑在缝上（宽 0.49 列宽、贴左、直角、高 0.5W）。
 */
function drawKeyboard(
  ctx: CanvasRenderingContext2D,
  options: DrawPianoRollOptions,
  geometry: CanvasGeometry,
): void {
  const { viewport, palette, gesture } = options;
  const h = Math.max(1, viewport.rowHeight);
  const W = WHITE_UNIT * h;
  const kbW = geometry.gridLeft;
  const blackW = Math.max(1, Math.round(kbW * 0.49));
  const top = geometry.gridTop;
  const bottom = geometry.gridTop + geometry.gridHeight;
  const height = geometry.gridHeight;

  // 可见八度（八度纵向范围 = [anchor − 12h, anchor]）
  const octaves: Array<{ c: number; anchor: number }> = [];
  for (let c = 0; c <= 120; c += 12) {
    const anchor = pitchToY(c, viewport, geometry) + h;
    if (anchor < top - W || anchor - 12 * h > bottom + W) {
      continue;
    }
    octaves.push({ c, anchor });
  }

  // 1) 白键连续白底（整列贯通，不按行分块）
  ctx.fillStyle = palette.keyWhite;
  ctx.fillRect(0, top, kbW, height);

  // 2) 白键缝（先画；黑键随后遮住其左段）
  for (const { anchor } of octaves) {
    for (let k = 0; k <= 7; k += 1) {
      const y = anchor - k * W;
      if (y < top - 2 || y > bottom + 2) {
        continue;
      }
      const strong = k === 0 || k === 7; // B|C、E|F 等八度分界略加重
      const lw = strong ? 2 : Math.max(1, Math.round(h * 0.07));
      ctx.fillStyle = palette.keySeam;
      ctx.fillRect(0, Math.round(y - lw / 2), kbW, lw);
    }
  }

  // 3) 黑键（骑缝，直角，贴左）
  for (const { anchor } of octaves) {
    for (const [, centerW] of BLACK_KEYS) {
      const centerY = anchor - centerW * W;
      const bh = 0.5 * W;
      const yTop = centerY - bh / 2;
      if (yTop + bh < top - 2 || yTop > bottom + 2) {
        continue;
      }
      ctx.fillStyle = palette.keyBlack;
      ctx.fillRect(0, yTop, blackW, bh);
    }
  }

  // 交互高亮（hover / 试听 / 绘制预览）：整行半透明覆盖
  const overlay = (pitch: number, color: string, alpha: number) => {
    const y = pitchToY(pitch, viewport, geometry);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(0, y, kbW, h);
    ctx.restore();
  };
  if (!gesture && options.hoverPitch !== null) {
    // 白键→浅灰、黑键→深灰（整行一起变深）
    overlay(options.hoverPitch, palette.keyHoverWhite, 0.55);
  } else if (gesture?.kind === "keyboard") {
    overlay(gesture.pitch, palette.accent, 0.4);
  } else if (gesture?.kind === "draw") {
    overlay(gesture.note.midi, palette.noteFill, 0.4);
  }

  // 4) 边框：左缘渐变 / 右缘阴影（缝右端渐暗）/ 键盘网格分隔线
  const leftGrad = ctx.createLinearGradient(0, 0, 5, 0);
  leftGrad.addColorStop(0, palette.keyLeftStart);
  leftGrad.addColorStop(1, palette.keyLeftEnd);
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, top, 5, height);

  const rightGrad = ctx.createLinearGradient(kbW - 3, 0, kbW, 0);
  rightGrad.addColorStop(0, palette.keyRightStart);
  rightGrad.addColorStop(1, palette.keyRightEnd);
  ctx.fillStyle = rightGrad;
  ctx.fillRect(kbW - 3, top, 3, height);

  ctx.fillStyle = palette.keyDivider;
  ctx.fillRect(kbW - 1, top, 2, height);

  // 5) C 标签（仅每个 C，位于白区、不压黑键）
  ctx.fillStyle = palette.keyLabel;
  ctx.font = `${Math.max(9, Math.round(h * 0.5))}px ${palette.sansFont}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const { c, anchor } of octaves) {
    const labelTop = anchor - h;
    if (labelTop < top - h || labelTop > bottom) {
      continue;
    }
    ctx.fillText(`C${c / 12 - 1}`, kbW * 0.72, labelTop + 1);
  }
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
  const geometry = getGeometry(width, height, viewport.rowHeight);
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

  if (options.spectrum) {
    drawSpectrum(
      ctx,
      options.spectrum,
      viewport,
      geometry,
      project.ppq,
      project.tempoMap,
    );
  }

  drawGridLines(
    ctx,
    project,
    viewport,
    geometry,
    snapTicks,
    palette,
  );

  drawGhostNotes(ctx, options, geometry);
  drawActiveNotes(ctx, options, geometry);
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
      palette.playhead,
    );
  }

  ctx.restore();

  drawKeyboard(ctx, options, geometry);
}
