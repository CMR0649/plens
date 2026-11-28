import { create } from "zustand";

interface UiState {
  statusMessage: string;
  errorMessage: string | null;
  zoomPercent: number;
}

/**
 * 界面状态骨架。
 *
 * 阶段 1 仅定义状态槽位，不提供 action；阶段 2 再接入缩放、提示与错误流。
 */
export const useUiStore = create<UiState>(() => ({
  statusMessage: "就绪",
  errorMessage: null,
  zoomPercent: 100,
}));
