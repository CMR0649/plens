export type {
  AudioAssetInfo,
  Note,
  Project,
  TimeSignature,
  TempoEvent,
  Track,
  TrackKind,
  WaveformPeak,
} from "./project";

export type TimeDisplayMode = "bars" | "time";

export interface Viewport {
  /** 可见区域左端对应的 tick。 */
  scrollX: number;
  /** 可见区域顶部对应的像素偏移。 */
  scrollY: number;
  rowHeight: number;
  pixelsPerTick: number;
}
