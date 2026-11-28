import { create } from "zustand";

interface UiState {
  statusMessage: string;
  errorMessage: string | null;
  zoomPercent: number;
  pianoRollCollapsed: boolean;
  setPianoRollCollapsed: (collapsed: boolean) => void;
}

/**
 * 界面状态。
 *
 * 阶段 2 的编辑操作尚未接入；当前只暴露钢琴卷帘收起这一纯界面状态。
 */
export const useUiStore = create<UiState>((set) => ({
  statusMessage: "就绪",
  errorMessage: null,
  zoomPercent: 100,
  pianoRollCollapsed: false,
  setPianoRollCollapsed: (collapsed) =>
    set({ pianoRollCollapsed: collapsed }),
}));
