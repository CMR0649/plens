export interface Note {
  id: string;
  midi: number;
  startTick: number;
  durationTick: number;
  velocity: number;
}

export type TrackKind = "midi" | "audio";

export interface Track {
  id: string;
  name: string;
  /** CSS 颜色字符串，通常引用主题 token。 */
  color: string;
  kind: TrackKind;
  notes: Note[];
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
