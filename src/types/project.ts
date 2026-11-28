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
  /** 音频轨在时间轴上的起点，单位 tick；非音频轨忽略。 */
  offsetTick?: number;
  /** 音频轨绑定的 MIDI 轨；拖动音频 clip 时同步平移该轨音符。 */
  boundTrackId?: string;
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
