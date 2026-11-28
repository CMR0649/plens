import type { SpectrumColormap, SpectrumRenderInput } from "./types";
import type { CanvasGeometry } from "../editor/geometry";
import { pitchToY, tickToX } from "../editor/geometry";
import { secondsToTick, tickToSeconds } from "../editor/time";
import type { TempoEvent, Viewport } from "../types";

type RgbStop = [number, number, number];

const INFERNO_STOPS: RgbStop[] = [
  [0, 0, 4],
  [22, 11, 57],
  [66, 10, 104],
  [106, 23, 110],
  [147, 38, 103],
  [188, 55, 84],
  [221, 81, 58],
  [243, 120, 25],
  [252, 165, 10],
  [246, 215, 70],
  [252, 255, 164],
];

const CYAN_STOPS: RgbStop[] = [
  [3, 10, 18],
  [5, 30, 42],
  [8, 58, 73],
  [13, 105, 122],
  [28, 160, 174],
  [80, 214, 220],
  [200, 255, 255],
];

const LUT_CACHE = new Map<SpectrumColormap, Uint8ClampedArray>();

function buildLut(stops: RgbStop[]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 4);

  for (let index = 0; index < 256; index += 1) {
    const position = (index / 255) * (stops.length - 1);
    const lower = Math.floor(position);
    const upper = Math.min(stops.length - 1, lower + 1);
    const mix = position - lower;
    const a = stops[lower];
    const b = stops[upper];
    const offset = index * 4;
    lut[offset] = a[0] + (b[0] - a[0]) * mix;
    lut[offset + 1] = a[1] + (b[1] - a[1]) * mix;
    lut[offset + 2] = a[2] + (b[2] - a[2]) * mix;
    lut[offset + 3] = 255;
  }

  return lut;
}

function lutFor(colormap: SpectrumColormap): Uint8ClampedArray {
  const cached = LUT_CACHE.get(colormap);
  if (cached) {
    return cached;
  }

  const lut = buildLut(colormap === "inferno" ? INFERNO_STOPS : CYAN_STOPS);
  LUT_CACHE.set(colormap, lut);
  return lut;
}

class SpectrumRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private imageData: ImageData | null = null;

  private ensureImage(
    columns: number,
    bins: number,
  ): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D; imageData: ImageData } | null {
    if (columns <= 0 || bins <= 0) {
      return null;
    }

    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.context = this.canvas.getContext("2d");
    }

    if (!this.canvas || !this.context) {
      return null;
    }

    if (this.canvas.width !== columns || this.canvas.height !== bins) {
      this.canvas.width = columns;
      this.canvas.height = bins;
      this.imageData = this.context.createImageData(columns, bins);
    }

    if (!this.imageData) {
      this.imageData = this.context.createImageData(columns, bins);
    }

    return {
      canvas: this.canvas,
      context: this.context,
      imageData: this.imageData,
    };
  }

  render(
    ctx: CanvasRenderingContext2D,
    spectrum: SpectrumRenderInput,
    viewport: Viewport,
    geometry: CanvasGeometry,
    ppq: number,
    tempoMap: TempoEvent[],
  ): void {
    const { entry, colormap, opacity } = spectrum;
    if (opacity <= 0 || geometry.gridWidth <= 0) {
      return;
    }

    const { meta } = entry;
    if (meta.frames <= 0 || meta.bins <= 0) {
      return;
    }

    const visibleStart = Math.max(0, viewport.scrollX);
    const visibleEnd =
      visibleStart + geometry.gridWidth / viewport.pixelsPerTick;
    const audioStartSeconds = tickToSeconds(
      spectrum.offsetTick,
      ppq,
      tempoMap,
    );
    const audioEndSeconds = audioStartSeconds + meta.durationSeconds;
    const visibleStartSeconds = tickToSeconds(visibleStart, ppq, tempoMap);
    const visibleEndSeconds = tickToSeconds(visibleEnd, ppq, tempoMap);

    if (
      audioEndSeconds <= visibleStartSeconds ||
      audioStartSeconds >= visibleEndSeconds
    ) {
      return;
    }

    const startSeconds = Math.max(visibleStartSeconds, audioStartSeconds);
    const endSeconds = Math.min(visibleEndSeconds, audioEndSeconds);
    const framesPerSecond = meta.sampleRate / meta.hop;
    const startFrame = Math.max(
      0,
      Math.floor((startSeconds - audioStartSeconds) * framesPerSecond),
    );
    const endFrame = Math.min(
      meta.frames,
      Math.ceil((endSeconds - audioStartSeconds) * framesPerSecond),
    );

    if (endFrame <= startFrame) {
      return;
    }

    let level = 0;
    while (
      level + 1 < entry.factors.length &&
      (endFrame - startFrame) / entry.factors[level + 1] >
        geometry.gridWidth * 1.25
    ) {
      level += 1;
    }

    const factor = entry.factors[level];
    const data = entry.levels[level];
    const levelFrames = Math.ceil(meta.frames / factor);
    const levelStart = Math.floor(startFrame / factor);
    const levelEnd = Math.min(
      levelFrames,
      Math.ceil(endFrame / factor),
    );
    const columns = levelEnd - levelStart;

    if (columns <= 0) {
      return;
    }

    const frameSeconds = meta.hop / meta.sampleRate;
    const frameTick = (frame: number) =>
      secondsToTick(
        audioStartSeconds + frame * frameSeconds,
        ppq,
        tempoMap,
      );
    const x = tickToX(
      frameTick(levelStart * factor),
      viewport,
      geometry,
    );
    const endX = tickToX(
      frameTick(levelEnd * factor),
      viewport,
      geometry,
    );
    const width = endX - x;
    if (width <= 0) {
      return;
    }

    const surface = this.ensureImage(columns, meta.bins);
    if (!surface) {
      return;
    }

    const lut = lutFor(colormap);
    const pixels = surface.imageData.data;
    const bins = meta.bins;

    for (let column = 0; column < columns; column += 1) {
      const frame = levelStart + column;
      if (frame >= levelFrames) {
        continue;
      }

      const base = frame * bins;
      for (let bin = 0; bin < bins; bin += 1) {
        const value = data[base + bin];
        const pixelY = bins - 1 - bin;
        const pixelIndex = (pixelY * columns + column) * 4;
        const lutIndex = value * 4;
        pixels[pixelIndex] = lut[lutIndex];
        pixels[pixelIndex + 1] = lut[lutIndex + 1];
        pixels[pixelIndex + 2] = lut[lutIndex + 2];
        pixels[pixelIndex + 3] = 255;
      }
    }

    surface.context.putImageData(surface.imageData, 0, 0);

    const rowCount = meta.midiMax - meta.midiMin + 1;
    const binsPerRow = meta.binsPerSemitone;
    const gridBottom = geometry.gridTop + geometry.gridHeight;
    const yTop = pitchToY(meta.midiMax, viewport, geometry);
    const totalHeight = rowCount * viewport.rowHeight;
    const singleTempo = tempoMap.length <= 1;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.imageSmoothingEnabled = false;

    if (singleTempo) {
      for (let row = 0; row < rowCount; row += 1) {
        const y = yTop + row * viewport.rowHeight;
        if (y + viewport.rowHeight < geometry.gridTop || y > gridBottom) {
          continue;
        }

        const sourceY = row * binsPerRow;
        if (sourceY + binsPerRow > bins) {
          break;
        }

        ctx.drawImage(
          surface.canvas,
          0,
          sourceY,
          columns,
          binsPerRow,
          x,
          y,
          width,
          viewport.rowHeight,
        );
      }
    } else {
      const boundaries = [startSeconds, endSeconds];
      for (const event of tempoMap) {
        const eventSeconds =
          tickToSeconds(event.tick, ppq, tempoMap) - audioStartSeconds;
        if (eventSeconds > startSeconds && eventSeconds < endSeconds) {
          boundaries.push(eventSeconds);
        }
      }
      boundaries.sort((a, b) => a - b);
      const unique: number[] = [];

      for (const boundary of boundaries) {
        if (
          unique.length === 0 ||
          boundary - unique[unique.length - 1] > 1e-6
        ) {
          unique.push(boundary);
        }
      }

      for (let index = 0; index < unique.length - 1; index += 1) {
        const segmentStart = unique[index];
        const segmentEnd = unique[index + 1];
        const segmentStartFrame = Math.floor(
          (segmentStart - audioStartSeconds) * framesPerSecond,
        );
        const segmentEndFrame = Math.ceil(
          (segmentEnd - audioStartSeconds) * framesPerSecond,
        );
        const columnStart = Math.max(
          levelStart,
          Math.floor(segmentStartFrame / factor),
        );
        const columnEnd = Math.min(
          levelEnd,
          Math.ceil(segmentEndFrame / factor),
        );
        if (columnEnd <= columnStart) {
          continue;
        }

        const columnX = tickToX(
          secondsToTick(audioStartSeconds + segmentStart, ppq, tempoMap),
          viewport,
          geometry,
        );
        const columnEndX = tickToX(
          secondsToTick(audioStartSeconds + segmentEnd, ppq, tempoMap),
          viewport,
          geometry,
        );
        const columnWidth = columnEndX - columnX;
        if (columnWidth <= 0) {
          continue;
        }

        ctx.drawImage(
          surface.canvas,
          columnStart - levelStart,
          0,
          columnEnd - columnStart,
          bins,
          columnX,
          yTop,
          columnWidth,
          totalHeight,
        );
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.restore();
  }
}

const renderer = new SpectrumRenderer();

export function drawSpectrum(
  ctx: CanvasRenderingContext2D,
  spectrum: SpectrumRenderInput,
  viewport: Viewport,
  geometry: CanvasGeometry,
  ppq: number,
  tempoMap: TempoEvent[],
): void {
  renderer.render(ctx, spectrum, viewport, geometry, ppq, tempoMap);
}
