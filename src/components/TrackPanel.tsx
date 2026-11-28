import { useEffect, useRef, type CSSProperties } from "react";
import { Button } from "react-aria-components";
import { Upload } from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import type { Note, Track } from "../types";
import { resolveCssColor } from "../editor/theme";
import { openAudioFilesDialog } from "../audio/importAudio";
import type { WaveformPeak } from "../types";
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

function AudioWaveformPreview({
  peaks,
  color,
}: {
  peaks: WaveformPeak[];
  color: string;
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

      if (peaks.length === 0) {
        return;
      }

      const resolved = resolveCssColor(color);
      const center = height / 2;
      context.strokeStyle = resolved;
      context.globalAlpha = 0.8;
      context.lineWidth = 1;

      for (let index = 0; index < peaks.length; index += 1) {
        const x = (index / Math.max(1, peaks.length - 1)) * width;
        const peak = peaks[index];
        const top = center + peak.max * center * 0.9;
        const bottom = center + peak.min * center * 0.9;
        context.beginPath();
        context.moveTo(x, Math.min(top, bottom));
        context.lineTo(x, Math.max(top, bottom));
        context.stroke();
      }

      context.globalAlpha = 1;
    };

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();

    return () => observer.disconnect();
  }, [peaks, color]);

  return <canvas ref={canvasRef} className="track-waveform" />;
}

function TrackRow({ track, ppq }: { track: Track; ppq: number }) {
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const toggleMute = useProjectStore((state) => state.toggleTrackMute);
  const toggleSolo = useProjectStore((state) => state.toggleTrackSolo);
  const setTrackGain = useProjectStore((state) => state.setTrackGain);
  const setTrackPan = useProjectStore((state) => state.setTrackPan);
  const isActive = selectedTrackId === track.id;
  const laneStyle = { "--track-color": track.color } as CSSProperties;

  return (
    <article className={isActive ? "track-row track-row--active" : "track-row"}>
      <div className="track-row__header">
        <div className="track-row__top">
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
                {track.kind === "midi" ? "MIDI" : "音频 · 原速"}
              </span>
            </span>
          </Button>

          <div className="track-row__toggles">
            <Button
              className={
                track.mute
                  ? "track-toggle track-toggle--active"
                  : "track-toggle"
              }
              aria-label={`静音 ${track.name}`}
              aria-pressed={track.mute}
              onPress={() => toggleMute(track.id)}
            >
              M
            </Button>
            <Button
              className={
                track.solo
                  ? "track-toggle track-toggle--active"
                  : "track-toggle"
              }
              aria-label={`独奏 ${track.name}`}
              aria-pressed={track.solo}
              onPress={() => toggleSolo(track.id)}
            >
              S
            </Button>
          </div>
        </div>

        <div className="track-row__mix">
          <label className="track-mix">
            <span>V</span>
            <input
              className="track-slider"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={track.gain}
              aria-label={`音量 ${track.name}`}
              onChange={(event) =>
                setTrackGain(track.id, Number(event.currentTarget.value))
              }
            />
          </label>
          <label className="track-mix">
            <span>P</span>
            <input
              className="track-slider"
              type="range"
              min={-1}
              max={1}
              step={0.01}
              value={track.pan}
              aria-label={`声像 ${track.name}`}
              onChange={(event) =>
                setTrackPan(track.id, Number(event.currentTarget.value))
              }
            />
          </label>
        </div>
      </div>

      <div className="track-row__lane" style={laneStyle}>
        {track.kind === "midi" ? (
          <div className="track-clip track-clip--midi">
            <MiniMidiPreview notes={track.notes} color={track.color} ppq={ppq} />
          </div>
        ) : track.audio ? (
          <div className="track-clip track-clip--audio">
            <AudioWaveformPreview
              peaks={track.audio.peaks}
              color={track.color}
            />
          </div>
        ) : null}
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
          <Button
            className="track-import-button"
            aria-label="导入音频"
            onPress={() => {
              void openAudioFilesDialog();
            }}
          >
            <Upload size={14} strokeWidth={1.8} />
          </Button>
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
