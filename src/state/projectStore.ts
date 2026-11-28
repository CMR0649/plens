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
      notes: [],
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
      notes: [],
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
 * 阶段 1 只暴露只读形状，不提供任何编辑 action；阶段 2 再补充选中、
 * 音符增删改与走带位置等操作。
 */
export const useProjectStore = create<ProjectState>(() => ({
  project: DEFAULT_PROJECT,
}));
