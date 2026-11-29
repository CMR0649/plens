import { create } from "zustand";
import type { TimeDisplayMode, Viewport } from "../types";
import { type SnapId } from "../editor/snap";
import { INITIAL_TOP_PITCH, PITCH_COUNT } from "../editor/constants";

export interface ImportStatus {
  label: string;
  stage: "hash" | "decode" | "transfer";
  percent: number | null;
}

const INITIAL_ROW_HEIGHT = 20;

const INITIAL_VIEWPORT: Viewport = {
  scrollX: 0,
  scrollY: (PITCH_COUNT - 1 - INITIAL_TOP_PITCH) * INITIAL_ROW_HEIGHT,
  rowHeight: INITIAL_ROW_HEIGHT,
  pixelsPerTick: 0.175,
};

interface UiState {
  statusMessage: string;
  errorMessage: string | null;
  selectedTrackId: string;
  selectedNoteIds: string[];
  snap: SnapId;
  rollSnap: SnapId;
  activeTool: "select" | "pencil" | "scissors";
  ghostNotesVisible: boolean;
  autoScrollMode: "off" | "fixed" | "page";
  pauseBehavior: "none" | "startAndView" | "startOnly";
  timeDisplayMode: TimeDisplayMode;
  metronomeEnabled: boolean;
  metronomeVolume: number;
  playheadTick: number;
  isPlaying: boolean;
  loopEnabled: boolean;
  loopStartTick: number;
  loopEndTick: number;
  importStatus: ImportStatus | null;
  tempoMenu: { tick: number; x: number; y: number } | null;
  trackAreaRatio: number;
  inspectorOpen: boolean;
  settingsOpen: boolean;
  aboutOpen: boolean;
  pianoRollCollapsed: boolean;
  viewport: Viewport;
  setSelectedTrack: (trackId: string) => void;
  setSelection: (ids: string[]) => void;
  addToSelection: (ids: string[]) => void;
  clearSelection: () => void;
  pruneSelection: (validIds: Iterable<string>) => void;
  setSnap: (snap: SnapId) => void;
  setRollSnap: (snap: SnapId) => void;
  setActiveTool: (tool: "select" | "pencil" | "scissors") => void;
  toggleGhostNotes: () => void;
  setAutoScrollMode: (mode: "off" | "fixed" | "page") => void;
  toggleAutoScroll: () => void;
  setPauseBehavior: (behavior: "none" | "startAndView" | "startOnly") => void;
  setTrackAreaRatio: (ratio: number) => void;
  toggleInspector: (open?: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  autoScrollBoundary: number;
  setAutoScrollBoundary: (value: number) => void;
  setAboutOpen: (open: boolean) => void;
  toggleTimeDisplayMode: () => void;
  toggleMetronome: () => void;
  setMetronomeVolume: (volume: number) => void;
  setPlayheadTick: (tick: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setLoopRegion: (startTick: number, endTick: number) => void;
  setLoopEnabled: (enabled: boolean) => void;
  setImportStatus: (status: ImportStatus | null) => void;
  openTempoMenu: (tick: number, x: number, y: number) => void;
  closeTempoMenu: () => void;
  setStatusMessage: (message: string) => void;
  setErrorMessage: (message: string | null) => void;
  setPianoRollCollapsed: (collapsed: boolean) => void;
  setViewport: (viewport: Viewport) => void;
  resetViewport: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  statusMessage: "就绪",
  errorMessage: null,
  selectedTrackId: "track-1",
  selectedNoteIds: [],
  snap: "1/4",
  rollSnap: "1/8",
  activeTool: "select",
  ghostNotesVisible: true,
  autoScrollMode: "page",
  pauseBehavior: "none",
  timeDisplayMode: "bars",
  metronomeEnabled: false,
  metronomeVolume: 0.6,
  playheadTick: 0,
  isPlaying: false,
  loopEnabled: false,
  loopStartTick: 0,
  loopEndTick: 0,
  importStatus: null,
  tempoMenu: null,
  trackAreaRatio: 0.37,
  inspectorOpen: false,
  settingsOpen: false,
  autoScrollBoundary: 0.8,
  aboutOpen: false,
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
  setRollSnap: (rollSnap) => set({ rollSnap }),
  setActiveTool: (activeTool) => set({ activeTool }),
  toggleGhostNotes: () =>
    set((state) => ({ ghostNotesVisible: !state.ghostNotesVisible })),
  setAutoScrollMode: (autoScrollMode) => set({ autoScrollMode }),
  toggleAutoScroll: () =>
    set((state) => ({
      autoScrollMode: state.autoScrollMode === "off" ? "page" : "off",
    })),
  setPauseBehavior: (pauseBehavior) => set({ pauseBehavior }),
  toggleTimeDisplayMode: () =>
    set((state) => ({
      timeDisplayMode: state.timeDisplayMode === "bars" ? "time" : "bars",
    })),
  toggleMetronome: () =>
    set((state) => ({ metronomeEnabled: !state.metronomeEnabled })),
  setMetronomeVolume: (volume) =>
    set({ metronomeVolume: Math.min(1, Math.max(0, volume)) }),
  setPlayheadTick: (tick) => set({ playheadTick: Math.max(0, tick) }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setLoopRegion: (startTick, endTick) =>
    set({
      loopStartTick: Math.max(0, Math.min(startTick, endTick)),
      loopEndTick: Math.max(0, Math.max(startTick, endTick)),
    }),
  setLoopEnabled: (loopEnabled) => set({ loopEnabled }),
  setImportStatus: (importStatus) => set({ importStatus }),
  setTrackAreaRatio: (trackAreaRatio) =>
    set({ trackAreaRatio: Math.min(0.88, Math.max(0.12, trackAreaRatio)) }),
  toggleInspector: (open) =>
    set((state) => ({
      inspectorOpen: open === undefined ? !state.inspectorOpen : open,
    })),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setAutoScrollBoundary: (autoScrollBoundary) =>
    set({ autoScrollBoundary: Math.min(1, Math.max(0.4, autoScrollBoundary)) }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  openTempoMenu: (tick, x, y) => set({ tempoMenu: { tick, x, y } }),
  closeTempoMenu: () => set({ tempoMenu: null }),
  setStatusMessage: (statusMessage) => set({ statusMessage }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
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
