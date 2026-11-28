import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "react-aria-components";
import { Link2, Upload } from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import type { Note, Track } from "../types";
import { resolveCssColor } from "../editor/theme";
import { openAudioFilesDialog } from "../audio/importAudio";
import { secondsToTick, ticksPerBar } from "../editor/time";
import { snapTicksFor } from "../editor/snap";
import { SpectrumMenu } from "./SpectrumMenu";
import { useSpectrumSettings } from "../spectrum/settingsStore";
import { useSpectrumData } from "../spectrum/dataStore";
import type { TempoEvent, TimeSignature, WaveformPeak } from "../types";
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

function AudioClip({
  track,
  ppq,
  tempoMap,
  signature,
}: {
  track: Track;
  ppq: number;
  tempoMap: TempoEvent[];
  signature: TimeSignature;
}) {
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const [previewDelta, setPreviewDelta] = useState(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    laneWidth: number;
    totalTicks: number;
    offset: number;
    minDelta: number;
    maxDelta: number;
    delta: number;
  } | null>(null);
  const totalTicks = Math.max(1, ticksPerBar(ppq, signature) * PREVIEW_BARS);
  const durationTicks = track.audio
    ? secondsToTick(track.audio.durationSeconds, ppq, tempoMap)
    : 0;
  const offset = track.offsetTick ?? 0;
  const leftPercent = ((offset + previewDelta) / totalTicks) * 100;
  const widthPercent = Math.max(1.5, (durationTicks / totalTicks) * 100);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !track.audio) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setSelectedTrack(track.id);

    const lane = event.currentTarget.parentElement;
    if (!lane) {
      return;
    }

    const laneWidth = lane.getBoundingClientRect().width;
    if (laneWidth <= 0) {
      return;
    }

    const project = useProjectStore.getState().project;
    const fresh = project.tracks.find((entry) => entry.id === track.id);
    const bound = fresh?.boundTrackId
      ? project.tracks.find((entry) => entry.id === fresh.boundTrackId)
      : undefined;
    const minNoteStart =
      bound && bound.notes.length > 0
        ? Math.min(...bound.notes.map((note) => note.startTick))
        : 0;
    const minDelta = Math.max(
      -(fresh?.offsetTick ?? 0),
      bound && bound.notes.length > 0 ? -minNoteStart : 0,
    );
    const maxDelta = Math.max(
      0,
      totalTicks - 1 - (fresh?.offsetTick ?? 0),
    );

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      laneWidth,
      totalTicks,
      offset: fresh?.offsetTick ?? 0,
      minDelta,
      maxDelta,
      delta: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    const rawDelta =
      ((event.clientX - drag.startX) / drag.laneWidth) * drag.totalTicks;
    const snap = snapTicksFor(useUiStore.getState().snap, ppq);
    const snapped = snap
      ? Math.round(rawDelta / snap) * snap
      : Math.round(rawDelta);
    const delta = Math.max(
      drag.minDelta,
      Math.min(drag.maxDelta, snapped),
    );
    drag.delta = delta;
    setPreviewDelta(delta);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    if (drag.delta !== 0) {
      useProjectStore.getState().moveAudioTrack(track.id, drag.delta);
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setPreviewDelta(0);
  };

  if (!track.audio) {
    return null;
  }

  return (
    <div
      className="track-clip track-clip--audio track-clip--draggable"
      style={{
        left: `${leftPercent}%`,
        width: `${widthPercent}%`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      aria-label={`音频 ${track.name}`}
    >
      <AudioWaveformPreview
        peaks={track.audio.peaks}
        color={track.color}
      />
    </div>
  );
}

function TrackRow({
  track,
  ppq,
  tempoMap,
  signature,
  onAudioContextMenu,
}: {
  track: Track;
  ppq: number;
  tempoMap: TempoEvent[];
  signature: TimeSignature;
  onAudioContextMenu: (track: Track, x: number, y: number) => void;
}) {
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const toggleMute = useProjectStore((state) => state.toggleTrackMute);
  const toggleSolo = useProjectStore((state) => state.toggleTrackSolo);
  const setTrackGain = useProjectStore((state) => state.setTrackGain);
  const setTrackPan = useProjectStore((state) => state.setTrackPan);
  const isActive = selectedTrackId === track.id;
  const laneStyle = { "--track-color": track.color } as CSSProperties;

  return (
    <article
      className={isActive ? "track-row track-row--active" : "track-row"}
      onContextMenu={(event) => {
        if (track.kind === "audio") {
          event.preventDefault();
          onAudioContextMenu(track, event.clientX, event.clientY);
        }
      }}
    >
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
                {track.kind === "audio" && track.boundTrackId ? (
                  <Link2
                    className="track-row__bound"
                    size={10}
                    strokeWidth={1.8}
                    aria-label="已绑定音符轨"
                  />
                ) : null}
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
          <AudioClip
            track={track}
            ppq={ppq}
            tempoMap={tempoMap}
            signature={signature}
          />
        ) : null}
      </div>
    </article>
  );
}

export function TrackPanel() {
  const project = useProjectStore((state) => state.project);
  const [menu, setMenu] = useState<{
    trackId: string;
    x: number;
    y: number;
  } | null>(null);
  const midiTracks = project.tracks.filter((track) => track.kind === "midi");
  const menuAudio = menu
    ? project.tracks.find(
        (track) => track.id === menu.trackId && track.kind === "audio",
      )
    : undefined;
  const activeAudioTrackId = useSpectrumSettings(
    (state) => state.activeAudioTrackId,
  );

  useEffect(() => {
    const audio = project.tracks.find(
      (track) =>
        track.id === activeAudioTrackId &&
        track.kind === "audio" &&
        track.audio,
    );
    if (audio?.audio) {
      void useSpectrumData.getState().ensureSpectrum(audio.audio.hash);
    }
  }, [activeAudioTrackId, project.tracks]);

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
          <TrackRow
            key={track.id}
            track={track}
            ppq={project.ppq}
            tempoMap={project.tempoMap}
            signature={project.timeSignature}
            onAudioContextMenu={(audioTrack, x, y) =>
              setMenu({ trackId: audioTrack.id, x, y })
            }
          />
        ))}
      </div>

      {menu && menuAudio ? (
        <SpectrumMenu
          audio={menuAudio}
          midiTracks={midiTracks}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </section>
  );
}
