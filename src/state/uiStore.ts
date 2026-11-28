import { create } from "zustand";
import type { TimeDisplayMode, Viewport } from "../types";
import { DEFAULT_SNAP, type SnapId } from "../editor/snap";
import { INITIAL_TOP_PITCH, PITCH_COUNT } from "../editor/constants";

const INITIAL_ROW_HEIGHT = 14;

const INITIAL_VIEWPORT: Viewport = {
  scrollX: 0,
  scrollY: (PITCH_COUNT - 1 - INITIAL_TOP_PITCH) * INITIAL_ROW_HEIGHT,
  rowHeight: INITIAL_ROW_HEIGHT,
  pixelsPerTick: 0.12,
};

interface UiState {
  statusMessage: string;
  errorMessage: string | null;
  selectedTrackId: string;
  selectedNoteIds: string[];
  snap: SnapId;
  ghostNotesVisible: boolean;
  timeDisplayMode: TimeDisplayMode;
  metronomeEnabled: boolean;
  metronomeVolume: number;
  playheadTick: number;
  pianoRollCollapsed: boolean;
  viewport: Viewport;
  setSelectedTrack: (trackId: string) => void;
  setSelection: (ids: string[]) => void;
  addToSelection: (ids: string[]) => void;
  clearSelection: () => void;
  pruneSelection: (validIds: Iterable<string>) => void;
  setSnap: (snap: SnapId) => void;
  toggleGhostNotes: () => void;
  toggleTimeDisplayMode: () => void;
  toggleMetronome: () => void;
  setMetronomeVolume: (volume: number) => void;
  setPlayheadTick: (tick: number) => void;
  setPianoRollCollapsed: (collapsed: boolean) => void;
  setViewport: (viewport: Viewport) => void;
  resetViewport: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  statusMessage: "就绪",
  errorMessage: null,
  selectedTrackId: "track-1",
  selectedNoteIds: [],
  snap: DEFAULT_SNAP,
  ghostNotesVisible: true,
  timeDisplayMode: "bars",
  metronomeEnabled: false,
  metronomeVolume: 0.6,
  playheadTick: 0,
  pianoRollCollapsed: false,
  viewport: INITIAL_VIEWPORT,
  setSelectedTrack: (selectedTrackId) =>
    set({ selectedTrackId, selectedNoteIds: [] }),
  setSelection: (ids) => set({ selectedNoteIds: [...new Set(ids)] }),
  addToSelection: (ids) =>
    set((state) => ({
      selectedNoteIds: [...new Set([...state.selectedNoteIds, ...ids])],
    })),
  clearSelection: () => set({ selectedNoteIds: [] }),
  pruneSelection: (validIds) =>
    set((state) => {
      const valid = new Set(validIds);
      return {
        selectedNoteIds: state.selectedNoteIds.filter((id) => valid.has(id)),
      };
    }),
  setSnap: (snap) => set({ snap }),
  toggleGhostNotes: () =>
    set((state) => ({ ghostNotesVisible: !state.ghostNotesVisible })),
  toggleTimeDisplayMode: () =>
    set((state) => ({
      timeDisplayMode: state.timeDisplayMode === "bars" ? "time" : "bars",
    })),
  toggleMetronome: () =>
    set((state) => ({ metronomeEnabled: !state.metronomeEnabled })),
  setMetronomeVolume: (volume) =>
    set({ metronomeVolume: Math.min(1, Math.max(0, volume)) }),
  setPlayheadTick: (tick) => set({ playheadTick: Math.max(0, tick) }),
  setPianoRollCollapsed: (pianoRollCollapsed) => set({ pianoRollCollapsed }),
  setViewport: (viewport) => set({ viewport }),
  resetViewport: () =>
    set((state) => ({
      viewport: {
        ...state.viewport,
        scrollX: 0,
        scrollY:
          (PITCH_COUNT - 1 - INITIAL_TOP_PITCH) * state.viewport.rowHeight,
      },
    })),
}));
