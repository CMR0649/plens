export interface Note {
  id: string;
  midi: number;
  startTick: number;
  durationTick: number;
  velocity: number;
}

export type TrackKind = "midi" | "audio";

export interface WaveformPeak {
  min: number;
  max: number;
}

export interface AudioAssetInfo {
  hash: string;
  name: string;
  format: string;
  sampleRate: number;
  channels: number;
  frames: number;
  durationSeconds: number;
  peaks: WaveformPeak[];
}

export interface Track {
  id: string;
  name: string;
  /** CSS 颜色字符串，通常引用主题 token。 */
  color: string;
  kind: TrackKind;
  notes: Note[];
  audio?: AudioAssetInfo;
  gain: number;
  pan: number;
  mute: boolean;
  solo: boolean;
}

export interface TimeSignature {
  numerator: number;
  denominator: number;
}

export interface Project {
  ppq: number;
  bpm: number;
  timeSignature: TimeSignature;
  tracks: Track[];
}
