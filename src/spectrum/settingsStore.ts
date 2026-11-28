import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { SpectrumColormap, SpectrumLayer } from "./types";

interface SpectrumSettingsState {
  colormap: SpectrumColormap;
  opacity: number;
  layer: SpectrumLayer;
  activeAudioTrackId: string | null;
  setColormap: (colormap: SpectrumColormap) => void;
  setOpacity: (opacity: number) => void;
  setLayer: (layer: SpectrumLayer) => void;
  setActiveAudioTrackId: (trackId: string | null) => void;
}

export const useSpectrumSettings = create<SpectrumSettingsState>()(
  persist(
    (set) => ({
      colormap: "inferno",
      opacity: 0.68,
      layer: "belowNotes",
      activeAudioTrackId: null,
      setColormap: (colormap) => set({ colormap }),
      setOpacity: (opacity) =>
        set({ opacity: Math.min(1, Math.max(0, opacity)) }),
      setLayer: (layer) => set({ layer }),
      setActiveAudioTrackId: (activeAudioTrackId) =>
        set({ activeAudioTrackId }),
    }),
    {
      name: "pitchlens.spectrum-settings.v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        colormap: state.colormap,
        opacity: state.opacity,
        layer: state.layer,
        activeAudioTrackId: state.activeAudioTrackId,
      }),
    },
  ),
);
