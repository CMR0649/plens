import type { CSSProperties } from "react";
import { Button, Tooltip, TooltipTrigger } from "react-aria-components";
import { useProjectStore } from "../state/projectStore";
import type { Track } from "../types";
import "./TrackPanel.css";

const PREVIEW_BARS = 8;
const NOTE_HEIGHT = "7%";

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

function MiniMidiPreview({ track, ppq }: { track: Track; ppq: number }) {
  const totalTicks = ppq * 4 * PREVIEW_BARS;
  const notes = track.notes.filter((note) => note.startTick < totalTicks);
  const pitches = notes.map((note) => note.midi);
  const lowPitch = Math.min(60, ...pitches);
  const highPitch = Math.max(72, ...pitches);
  const pitchSpan = Math.max(highPitch - lowPitch, 12);

  return (
    <div className="track-clip track-clip--midi" aria-hidden="true">
      {notes.map((note) => {
        const left = (note.startTick / totalTicks) * 100;
        const width = (note.durationTick / totalTicks) * 100;
        const top = 8 + ((highPitch - note.midi) / pitchSpan) * 76;
        const opacity = 0.55 + (note.velocity / 127) * 0.45;

        return (
          <span
            key={note.id}
            className="track-note"
            style={{
              left: `${left}%`,
              width: `max(${width}%, 5px)`,
              top: `${top}%`,
              height: NOTE_HEIGHT,
              opacity,
            }}
          />
        );
      })}
    </div>
  );
}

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
  const laneStyle = { "--track-color": track.color } as CSSProperties;

  return (
    <article className="track-row">
      <div className="track-row__header">
        <span
          className="track-row__color"
          style={{ backgroundColor: track.color }}
          aria-hidden="true"
        />
        <div className="track-row__info">
          <span className="track-row__name">{track.name}</span>
          <span className="track-row__kind">
            {track.kind === "midi" ? "MIDI" : "音频"}
          </span>
        </div>
        <div className="track-row__toggles">
          <TooltipTrigger delay={400}>
            <Button className="track-toggle" aria-label={`静音 ${track.name}`}>
              M
            </Button>
            <Tooltip className="app-tooltip" placement="bottom">
              静音（阶段 2 实现）
            </Tooltip>
          </TooltipTrigger>
          <TooltipTrigger delay={400}>
            <Button className="track-toggle" aria-label={`独奏 ${track.name}`}>
              S
            </Button>
            <Tooltip className="app-tooltip" placement="bottom">
              独奏（阶段 2 实现）
            </Tooltip>
          </TooltipTrigger>
        </div>
      </div>

      <div className="track-row__lane" style={laneStyle}>
        {track.kind === "midi" ? (
          <MiniMidiPreview track={track} ppq={ppq} />
        ) : (
          <AudioPreview />
        )}
      </div>
    </article>
  );
}

export function TrackPanel() {
  const project = useProjectStore((state) => state.project);
  const tracks = project.tracks;

  return (
    <section className="track-panel" aria-label="音轨">
      <div className="track-panel__top">
        <div className="track-panel__corner">
          <span className="panel-header__title">音轨</span>
          <span className="track-panel__count">{tracks.length}</span>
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
        {tracks.map((track) => (
          <TrackRow key={track.id} track={track} ppq={project.ppq} />
        ))}
      </div>
    </section>
  );
}
