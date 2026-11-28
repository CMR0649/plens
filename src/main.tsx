import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { AppProviders } from "./app/AppProviders";
import { useProjectStore } from "./state/projectStore";
import { useUiStore } from "./state/uiStore";
import { audioEngine } from "./audio/engine";
import {
  cacheAudioBuffer,
  getAnalyser,
  getAudioContext,
} from "./audio/audioContext";
import { useSpectrumSettings } from "./spectrum/settingsStore";
import {
  buildPyramid,
  useSpectrumData,
} from "./spectrum/dataStore";
import { secondsToTick, tickToSeconds } from "./editor/time";
import { useMeterStore } from "./audio/meterStore";
import "./theme/tokens.css";
import "./app/global.css";

if (import.meta.env.DEV) {
  Object.assign(window, {
    __PITCHLENS_DEV__: {
      useProjectStore,
      useUiStore,
      audioEngine,
      cacheAudioBuffer,
      getAudioContext,
      getAnalyser,
      useMeterStore,
      useSpectrumSettings,
      useSpectrumData,
      buildPyramid,
      tickToSeconds,
      secondsToTick,
    },
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </React.StrictMode>,
);
