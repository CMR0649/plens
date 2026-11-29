import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
interface SpectrumSettingsState {
  opacity: number;
  activeAudioTrackId: string | null;
  setOpacity: (opacity: number) => void;
  setActiveAudioTrackId: (trackId: string | null) => void;
}

export const useSpectrumSettings = create<SpectrumSettingsState>()(
  persist(
    (set) => ({
      opacity: 0.68,
      activeAudioTrackId: null,
      setOpacity: (opacity) =>
        set({ opacity: Math.min(1, Math.max(0, opacity)) }),
      setActiveAudioTrackId: (activeAudioTrackId) =>
        set({ activeAudioTrackId }),
    }),
    {
      name: "pitchlens.spectrum-settings.v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        opacity: state.opacity,
        activeAudioTrackId: state.activeAudioTrackId,
      }),
    },
  ),
);
