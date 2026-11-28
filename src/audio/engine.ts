export type PlaybackState = "stopped" | "playing" | "paused";

/** 播放引擎接口占位；阶段 2 接入音频后实现。 */
export interface PlaybackEngine {
  readonly state: PlaybackState;
  play(): void;
  pause(): void;
  stop(): void;
}
