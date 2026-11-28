import { Inspector } from "../components/Inspector";
import { PianoRoll } from "../components/PianoRoll";
import { StatusBar } from "../components/StatusBar";
import { TrackPanel } from "../components/TrackPanel";
import { TransportBar } from "../components/TransportBar";
import "./app.css";

export function App() {
  return (
    <div className="app-shell">
      <TransportBar />
      <main className="app-workspace">
        <TrackPanel />
        <PianoRoll />
        <Inspector />
      </main>
      <StatusBar />
    </div>
  );
}
