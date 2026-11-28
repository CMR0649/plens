import { useEffect, useRef, type CSSProperties } from "react";
import { Button } from "react-aria-components";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import type { Note, Track } from "../types";
import { resolveCssColor } from "../editor/theme";
import "./TrackPanel.css";

const PREVIEW_BARS = 8;

function MiniMidiPreview({
  notes,
  color,
  ppq,
}: {
  notes: Note[];
  color: string;
  ppq: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");

    if (!context) {
      return;
    }

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);

      if (notes.length === 0) {
        return;
      }

      const totalTicks = ppq * 4 * PREVIEW_BARS;
      const pitches = notes.map((note) => note.midi);
      const low = Math.min(60, ...pitches);
      const high = Math.max(72, ...pitches);
      const span = Math.max(high - low, 12);
      const resolved = resolveCssColor(color);

      context.fillStyle = resolved;
      context.globalAlpha = 0.9;

      for (const note of notes) {
        if (note.startTick >= totalTicks) {
          continue;
        }

        const x = (note.startTick / totalTicks) * width;
        const noteWidth = Math.max(2, (note.durationTick / totalTicks) * width);
        const y = ((high - note.midi) / span) * (height - 2);
        const noteHeight = Math.max(1.2, (height - 2) / span);

        context.fillRect(x, y, noteWidth, noteHeight);
      }

      context.globalAlpha = 1;
    };

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();

    return () => observer.disconnect();
  }, [notes, color, ppq]);

  return <canvas ref={canvasRef} className="track-mini" />;
}

const WAVEFORM_SAMPLES = Array.from({ length: 120 }, (_, index) => {
  const x = index / 119;
  const envelope = 0.3 + 0.7 * Math.sin(Math.PI * x);
  const sample = Math.abs(
    Math.sin(x * 57.3) * 0.5 +
      Math.sin(x * 23.1) * 0.3 +
      Math.sin(x * 101.7) * 0.2,
  );

  return 0.08 + sample * envelope * 0.92;
});

const WAVEFORM_PATH = [
  "M 0 24",
  ...WAVEFORM_SAMPLES.map(
    (sample, index) =>
      `L ${((index / (WAVEFORM_SAMPLES.length - 1)) * 1000).toFixed(1)} ${(24 - sample * 21).toFixed(1)}`,
  ),
  "L 1000 24",
  ...[...WAVEFORM_SAMPLES].reverse().map(
    (sample, index) =>
      `L ${(((WAVEFORM_SAMPLES.length - 1 - index) / (WAVEFORM_SAMPLES.length - 1)) * 1000).toFixed(1)} ${(24 + sample * 21).toFixed(1)}`,
  ),
  "Z",
].join(" ");

function AudioPreview() {
  return (
    <div className="track-clip track-clip--audio" aria-hidden="true">
      <svg
        className="track-waveform"
        viewBox="0 0 1000 48"
        preserveAspectRatio="none"
      >
        <line
          className="track-waveform__center"
          x1="0"
          y1="24"
          x2="1000"
          y2="24"
        />
        <path
          className="track-waveform__fill"
          d={WAVEFORM_PATH}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function TrackRow({ track, ppq }: { track: Track; ppq: number }) {
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const toggleMute = useProjectStore((state) => state.toggleTrackMute);
  const toggleSolo = useProjectStore((state) => state.toggleTrackSolo);
  const isActive = selectedTrackId === track.id;
  const laneStyle = { "--track-color": track.color } as CSSProperties;

  return (
    <article className={isActive ? "track-row track-row--active" : "track-row"}>
      <div className="track-row__header">
        <Button
          className="track-row__select"
          aria-label={track.name}
          aria-current={isActive ? "true" : undefined}
          onPress={() => setSelectedTrack(track.id)}
        >
          <span
            className="track-row__color"
            style={{ backgroundColor: track.color }}
            aria-hidden="true"
          />
          <span className="track-row__info">
            <span className="track-row__name">{track.name}</span>
            <span className="track-row__kind">
              {track.kind === "midi" ? "MIDI" : "音频"}
            </span>
          </span>
        </Button>

        <div className="track-row__toggles">
          <Button
            className={
              track.mute ? "track-toggle track-toggle--active" : "track-toggle"
            }
            aria-label={`静音 ${track.name}`}
            aria-pressed={track.mute}
            onPress={() => toggleMute(track.id)}
          >
            M
          </Button>
          <Button
            className={
              track.solo ? "track-toggle track-toggle--active" : "track-toggle"
            }
            aria-label={`独奏 ${track.name}`}
            aria-pressed={track.solo}
            onPress={() => toggleSolo(track.id)}
          >
            S
          </Button>
        </div>
      </div>

      <div className="track-row__lane" style={laneStyle}>
        {track.kind === "midi" ? (
          <div className="track-clip track-clip--midi">
            <MiniMidiPreview notes={track.notes} color={track.color} ppq={ppq} />
          </div>
        ) : (
          <AudioPreview />
        )}
      </div>
    </article>
  );
}

export function TrackPanel() {
  const project = useProjectStore((state) => state.project);

  return (
    <section className="track-panel" aria-label="音轨">
      <div className="track-panel__top">
        <div className="track-panel__corner">
          <span className="panel-header__title">音轨</span>
          <span className="track-panel__count">{project.tracks.length}</span>
        </div>
        <div className="track-panel__ruler" aria-hidden="true">
          {Array.from({ length: PREVIEW_BARS }, (_, index) => (
            <span key={index} className="track-panel__bar">
              {index + 1}
            </span>
          ))}
        </div>
      </div>

      <div className="track-panel__rows">
        {project.tracks.map((track) => (
          <TrackRow key={track.id} track={track} ppq={project.ppq} />
        ))}
      </div>
    </section>
  );
}
