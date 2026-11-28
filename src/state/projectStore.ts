import { create } from "zustand";
import type { Project } from "../types";

export const DEFAULT_PPQ = 480;
export const DEFAULT_BPM = 120;

const DEFAULT_PROJECT: Project = {
  ppq: DEFAULT_PPQ,
  bpm: DEFAULT_BPM,
  tracks: [
    {
      id: "track-1",
      name: "轨道 1",
      color: "var(--color-track-1)",
      kind: "midi",
      notes: [
        { id: "track-1-note-1", midi: 60, startTick: 0, durationTick: 480, velocity: 96 },
        { id: "track-1-note-2", midi: 64, startTick: 480, durationTick: 480, velocity: 84 },
        { id: "track-1-note-3", midi: 67, startTick: 960, durationTick: 960, velocity: 102 },
        { id: "track-1-note-4", midi: 65, startTick: 1920, durationTick: 480, velocity: 88 },
        { id: "track-1-note-5", midi: 62, startTick: 2400, durationTick: 480, velocity: 92 },
        { id: "track-1-note-6", midi: 60, startTick: 2880, durationTick: 1440, velocity: 100 },
        { id: "track-1-note-7", midi: 67, startTick: 4800, durationTick: 960, velocity: 80 },
        { id: "track-1-note-8", midi: 69, startTick: 5760, durationTick: 960, velocity: 104 },
        { id: "track-1-note-9", midi: 72, startTick: 6720, durationTick: 480, velocity: 110 },
        { id: "track-1-note-10", midi: 69, startTick: 7200, durationTick: 480, velocity: 90 },
        { id: "track-1-note-11", midi: 65, startTick: 7680, durationTick: 1440, velocity: 98 },
        { id: "track-1-note-12", midi: 64, startTick: 9600, durationTick: 1920, velocity: 86 },
        { id: "track-1-note-13", midi: 67, startTick: 11520, durationTick: 1440, velocity: 92 },
        { id: "track-1-note-14", midi: 72, startTick: 13440, durationTick: 1920, velocity: 104 },
      ],
      gain: 1,
      pan: 0,
      mute: false,
      solo: false,
    },
    {
      id: "track-2",
      name: "轨道 2",
      color: "var(--color-track-2)",
      kind: "midi",
      notes: [
        { id: "track-2-note-1", midi: 48, startTick: 0, durationTick: 1920, velocity: 88 },
        { id: "track-2-note-2", midi: 55, startTick: 2400, durationTick: 960, velocity: 76 },
        { id: "track-2-note-3", midi: 52, startTick: 3840, durationTick: 1920, velocity: 82 },
        { id: "track-2-note-4", midi: 55, startTick: 6240, durationTick: 480, velocity: 72 },
        { id: "track-2-note-5", midi: 48, startTick: 7200, durationTick: 1920, velocity: 90 },
        { id: "track-2-note-6", midi: 50, startTick: 9600, durationTick: 960, velocity: 78 },
        { id: "track-2-note-7", midi: 55, startTick: 11040, durationTick: 1920, velocity: 86 },
        { id: "track-2-note-8", midi: 52, startTick: 13440, durationTick: 1920, velocity: 80 },
      ],
      gain: 1,
      pan: 0,
      mute: false,
      solo: false,
    },
    {
      id: "track-3",
      name: "音频轨 1",
      color: "var(--color-track-3)",
      kind: "audio",
      notes: [],
      gain: 1,
      pan: 0,
      mute: false,
      solo: false,
    },
  ],
};

interface ProjectState {
  project: Project;
}

/**
 * 工程状态骨架。
 *
 * 阶段 1 只暴露只读数据；阶段 2 再补充选中、音符增删改与走带位置等操作。
 * 当前音符仅用于音轨区的 mini MIDI 预览。
 */
export const useProjectStore = create<ProjectState>(() => ({
  project: DEFAULT_PROJECT,
}));
