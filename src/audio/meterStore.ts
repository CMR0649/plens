import { create } from "zustand";
import { audioEngine, type MeterLevel } from "./engine";

interface MeterState {
  tracks: Record<string, MeterLevel>;
  master: MeterLevel;
  manual: boolean;
}

const SILENT: MeterLevel = { left: -60, right: -60 };

export const useMeterStore = create<MeterState>(() => ({
  tracks: {},
  master: SILENT,
  manual: false,
}));

export function startMeterLoop(): () => void {
  let frame = 0;
  const update = () => {
    if (useMeterStore.getState().manual) {
      frame = requestAnimationFrame(update);
      return;
    }
    const tracks = audioEngine.getMeterLevels();
    useMeterStore.setState({
      tracks: Object.fromEntries(tracks),
      master: audioEngine.getMasterMeter(),
    });
    frame = requestAnimationFrame(update);
  };
  frame = requestAnimationFrame(update);
  return () => cancelAnimationFrame(frame);
}
