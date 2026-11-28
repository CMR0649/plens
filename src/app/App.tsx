import { useEffect } from "react";
import { Inspector } from "../components/Inspector";
import { PianoRoll } from "../components/PianoRoll";
import { StatusBar } from "../components/StatusBar";
import { TempoMenu } from "../components/TempoMenu";
import { TrackPanel } from "../components/TrackPanel";
import { TransportBar } from "../components/TransportBar";
import { useUiStore } from "../state/uiStore";
import { useKeyboardShortcuts } from "../editor/useKeyboardShortcuts";
import { setupAudioDrop } from "../audio/importAudio";
import "./app.css";

export function App() {
  useKeyboardShortcuts();
  const pianoRollCollapsed = useUiStore((state) => state.pianoRollCollapsed);

  useEffect(() => setupAudioDrop(), []);

  return (
    <div className="app-shell">
      <TransportBar />
      <main className="app-workspace">
        <div
          className="app-stage"
          data-piano-roll-collapsed={String(pianoRollCollapsed)}
        >
          <TrackPanel />
          <PianoRoll />
        </div>
        <Inspector />
      </main>
      <StatusBar />
      <TempoMenu />
    </div>
  );
}
