export interface SpectrumParams {
  binsPerSemitone: number;
  midiMin: number;
  midiMax: number;
  hop: number;
  dynamicRangeDb: number;
  filterScale: number;
  gamma: number;
}

export const DEFAULT_SPECTRUM_PARAMS: SpectrumParams = {
  binsPerSemitone: 3,
  midiMin: 21,
  midiMax: 108,
  hop: 512,
  dynamicRangeDb: 80,
  filterScale: 1,
  gamma: 0,
};

export interface SpectrumMeta {
  hash: string;
  analyzer: string;
  paramsFingerprint: string;
  bins: number;
  frames: number;
  hop: number;
  sampleRate: number;
  midiMin: number;
  midiMax: number;
  binsPerSemitone: number;
  peakDb: number;
  dynamicRangeDb: number;
  durationSeconds: number;
}

export interface SpectrumAnalysisResponse {
  meta: SpectrumMeta;
  cacheHit: boolean;
  elapsedMs: number;
}

export interface SpectrumProgress {
  hash: string;
  stage: "analyze" | "cache" | "transfer";
  percent: number;
}

export type SpectrumColormap = "inferno" | "cyan";
export type SpectrumLayer = "belowNotes" | "aboveNotes";

export interface SpectrumEntry {
  meta: SpectrumMeta;
  /** frame-major: frame × bins。 */
  matrix: Uint8Array;
  /** 时间维 max-pooling 金字塔；levels[0] 即 matrix。 */
  levels: Uint8Array[];
  factors: number[];
  cacheHit: boolean;
  elapsedMs: number;
}

export interface SpectrumRenderInput {
  entry: SpectrumEntry;
  colormap: SpectrumColormap;
  opacity: number;
  layer: SpectrumLayer;
  offsetTick: number;
}

export interface SpectrumLoadingStatus {
  hash: string;
  stage: "analyze" | "cache" | "transfer";
  percent: number | null;
}
