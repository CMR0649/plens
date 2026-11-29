import { useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components";
import {
  AudioWaveform,
  Minus,
  Music2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import type { Project, Track } from "../types";
import type { WaveformPeak } from "../types";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { audioEngine } from "../audio/engine";
import { dbToGain, formatDb, formatPan, gainToDb } from "../audio/levels";
import { resolveCssColor } from "../editor/theme";
import { secondsToTick, tempoAtTick, ticksPerBar, ticksPerBeat } from "../editor/time";
import { snapTicksFor } from "../editor/snap";
import { LevelMeter } from "./LevelMeter";
import { SpectrumMenu } from "./SpectrumMenu";
import { MidiTrackMenu } from "./MidiTrackMenu";
import { TimeRuler } from "./TimeRuler";
import { MixSlider } from "./MixSlider";
import { TrackAddMenu } from "./TrackAddMenu";
import { TimelineScrollbar } from "./TimelineScrollbar";
import "./TrackPanel.css";

const TRACK_HEIGHT = 110;

function paintTimelineBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: Project,
  ppx: number,
  scrollX: number,
  barColor: string,
  beatColor: string,
): void {
  const barTicks = ticksPerBar(project.ppq, project.timeSignature);
  const beatTicks = ticksPerBeat(project.ppq, project.timeSignature);
  const start = Math.max(0, scrollX);
  const end = scrollX + width / ppx;
  ctx.fillStyle = "transparent";
  ctx.clearRect(0, 0, width, height);
  for (let beat = Math.floor(start / beatTicks) * beatTicks; beat <= end; beat += beatTicks) {
    const x = (beat - scrollX) * ppx;
    if (x >= 0 && x <= width) {
      ctx.fillStyle = beatColor;
      ctx.fillRect(Math.round(x), 0, 1, height);
    }
  }
  for (let bar = Math.floor(start / barTicks) * barTicks; bar <= end; bar += barTicks) {
    const x = (bar - scrollX) * ppx;
    if (x >= 0 && x <= width) {
      ctx.fillStyle = barColor;
      ctx.fillRect(Math.round(x), 0, 2, height);
    }
  }
}

function MetaTimeline() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const project = useProjectStore.getState().project;
      const ui = useUiStore.getState();
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const styles = getComputedStyle(document.documentElement);
      paintTimelineBackground(
        ctx,
        width,
        height,
        project,
        ui.viewport.pixelsPerTick,
        ui.viewport.scrollX,
        styles.getPropertyValue("--grid-bar-line-track").trim(),
        styles.getPropertyValue("--grid-beat-line").trim(),
      );

      const tempoTop = 32 + 2;
      const tempoBottom = 32 + 36 - 2;
      const yFor = (bpm: number) =>
        tempoBottom -
        ((Math.min(300, Math.max(20, bpm)) - 20) / 280) * (tempoBottom - tempoTop);
      const ppx = ui.viewport.pixelsPerTick;
      const scrollX = ui.viewport.scrollX;
      const events = project.tempoMap;
      ctx.fillStyle = styles.getPropertyValue("--display-text").trim();
      for (let index = 0; index < events.length; index += 1) {
        const event = events[index];
        const next = events[index + 1];
        const x1 = (event.tick - scrollX) * ppx;
        const x2 = next ? (next.tick - scrollX) * ppx : width;
        const y = yFor(event.bpm);
        if (x2 >= 0 && x1 <= width) {
          ctx.fillRect(Math.max(0, x1), y, Math.min(width, x2) - Math.max(0, x1), 2);
        }
      }
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    const u1 = useProjectStore.subscribe(schedule);
    const u2 = useUiStore.subscribe(schedule);
    draw();
    return () => {
      observer.disconnect();
      u1();
      u2();
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={ref} className="track-meta__timeline" />;
}

function TrackLane({ track }: { track: Track }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    offset: number;
    delta: number;
    minDelta: number;
    maxDelta: number;
    width: number;
    totalTicks: number;
  } | null>(null);
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;

    const draw = () => {
      frame = 0;
      const project = useProjectStore.getState().project;
      const ui = useUiStore.getState();
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const styles = getComputedStyle(document.documentElement);
      const bar = styles.getPropertyValue("--grid-bar-line-track").trim();
      const beat = styles.getPropertyValue("--grid-beat-line").trim();
      ctx.clearRect(0, 0, width, height);
      paintTimelineBackground(
        ctx,
        width,
        height,
        project,
        ui.viewport.pixelsPerTick,
        ui.viewport.scrollX,
        bar,
        beat,
      );

      const ppx = ui.viewport.pixelsPerTick;
      const scrollX = ui.viewport.scrollX;
      const xOf = (tick: number) => (tick - scrollX) * ppx;
      let start = 0;
      let end = 0;

      if (track.kind === "midi") {
        if (track.notes.length === 0) return;
        start = Math.min(...track.notes.map((note) => note.startTick));
        end = Math.max(...track.notes.map((note) => note.startTick + note.durationTick));
      } else if (track.audio) {
        start = track.offsetTick ?? 0;
        end = start + secondsToTick(track.audio.durationSeconds, project.ppq, project.tempoMap);
      } else {
        return;
      }

      const previewDelta = drag.current?.delta ?? 0;
      start += previewDelta;
      end += previewDelta;
      const x = xOf(start);
      const clipWidth = Math.max(2, (end - start) * ppx);
      if (x + clipWidth < 0 || x > width) return;
      const clipTop = 18;
      const clipHeight = height - 34;
      const isDefaultColor = track.color === "var(--track-blue)";
      const color = isDefaultColor
        ? styles.getPropertyValue("--clip-fill").trim()
        : resolveCssColor(track.color);
      const border = isDefaultColor
        ? styles.getPropertyValue("--clip-border").trim()
        : resolveCssColor(track.color);
      const contour = isDefaultColor
        ? styles.getPropertyValue("--clip-contour").trim()
        : styles.getPropertyValue("--clip-contour").trim();

      ctx.globalAlpha = isDefaultColor ? 1 : 0.8;
      ctx.fillStyle = color;
      ctx.fillRect(x, clipTop, clipWidth, clipHeight);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, clipTop + 0.5, clipWidth - 1, clipHeight - 1);

      const barTicks = ticksPerBar(project.ppq, project.timeSignature);
      const label =
        track.kind === "midi"
          ? `${Math.floor(start / barTicks) + 1}-${Math.ceil(end / barTicks)}`
          : (track.audio?.name ?? track.name);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, clipTop, clipWidth, clipHeight);
      ctx.clip();
      ctx.fillStyle = styles.getPropertyValue("--text-primary").trim();
      ctx.font = `11px ${styles.getPropertyValue("--font-sans").trim()}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(label, x + 4, clipTop + 4);
      ctx.restore();

      if (track.kind === "midi") {
        ctx.strokeStyle = contour;
        ctx.beginPath();
        const pitches = track.notes.map((note) => note.midi);
        const low = Math.min(...pitches);
        const high = Math.max(...pitches);
        const span = Math.max(5, high - low);
        for (const note of track.notes) {
          const nx = xOf(note.startTick);
          const ny = clipTop + 6 + ((high - note.midi) / span) * (clipHeight - 12);
          ctx.moveTo(nx, ny);
          ctx.lineTo(nx + Math.max(1, note.durationTick * ppx), ny);
        }
        ctx.stroke();
      } else if (track.audio) {
        const peaks = track.audio.peaks;
        if (peaks.length > 1) {
          const middle = clipTop + clipHeight / 2;
          const amplitude = clipHeight * 0.42;
          const columns = Math.max(2, Math.floor(clipWidth));
          const envelope: Array<{ top: number; bottom: number }> = [];

          for (let column = 0; column < columns; column += 1) {
            const from = Math.floor((column / columns) * peaks.length);
            const to = Math.max(
              from + 1,
              Math.floor(((column + 1) / columns) * peaks.length),
            );
            let min = 0;
            let max = 0;
            for (let index = from; index < Math.min(peaks.length, to); index += 1) {
              const peak: WaveformPeak = peaks[index];
              min = Math.min(min, peak.min);
              max = Math.max(max, peak.max);
            }
            envelope.push({
              top: middle - max * amplitude,
              bottom: middle - min * amplitude,
            });
          }

          ctx.save();
          ctx.beginPath();
          envelope.forEach((point, column) => {
            const px = x + (column / Math.max(1, columns - 1)) * clipWidth;
            if (column === 0) ctx.moveTo(px, point.top);
            else ctx.lineTo(px, point.top);
          });
          for (let column = envelope.length - 1; column >= 0; column -= 1) {
            const px = x + (column / Math.max(1, columns - 1)) * clipWidth;
            ctx.lineTo(px, envelope[column].bottom);
          }
          ctx.closePath();
          ctx.fillStyle = contour;
          ctx.globalAlpha = 0.78;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.restore();
        }
      }
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    redraw.current = schedule;
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    const u1 = useProjectStore.subscribe(schedule);
    const u2 = useUiStore.subscribe(schedule);
    draw();
    return () => {
      observer.disconnect();
      u1();
      u2();
      cancelAnimationFrame(frame);
    };
  }, [track]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, rect };
  };

  const down = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || track.kind !== "audio" || !track.audio) return;
    const { x, rect } = point(event);
    const ui = useUiStore.getState();
    const project = useProjectStore.getState().project;
    const start = track.offsetTick ?? 0;
    const end = start + secondsToTick(track.audio.durationSeconds, project.ppq, project.tempoMap);
    const clipX = (start - ui.viewport.scrollX) * ui.viewport.pixelsPerTick;
    const clipW = Math.max(2, (end - start) * ui.viewport.pixelsPerTick);
    if (x < clipX || x > clipX + clipW) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const bound = track.boundTrackId
      ? project.tracks.find((item) => item.id === track.boundTrackId)
      : undefined;
    const minNote = bound && bound.notes.length > 0
      ? Math.min(...bound.notes.map((note) => note.startTick))
      : 0;
    const totalTicks = ticksPerBar(project.ppq, project.timeSignature) * 8;
    drag.current = {
      pointerId: event.pointerId,
      startX: x,
      offset: start,
      delta: 0,
      minDelta: Math.max(-start, bound && bound.notes.length > 0 ? -minNote : 0),
      maxDelta: Math.max(0, totalTicks - 1 - start),
      width: rect.width,
      totalTicks,
    };
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const { x } = point(event);
    const raw = ((x - current.startX) / current.width) * current.totalTicks;
    const snap = snapTicksFor(useUiStore.getState().snap, useProjectStore.getState().project.ppq);
    const snapped = snap ? Math.round(raw / snap) * snap : Math.round(raw);
    current.delta = Math.max(current.minDelta, Math.min(current.maxDelta, snapped));
    redraw.current();
  };

  const up = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    redraw.current();
    if (current.delta !== 0) {
      useProjectStore.getState().moveAudioTrack(track.id, current.delta);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <canvas
      ref={ref}
      className="track-lane-canvas"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      aria-label={`${track.name} 时间线`}
    />
  );
}

function TrackRow({
  track,
  index,
  onMenu,
}: {
  track: Track;
  index: number;
  onMenu: (track: Track, x: number, y: number) => void;
}) {
  const selected = useUiStore((state) => state.selectedTrackId === track.id);
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const toggleInspector = useUiStore((state) => state.toggleInspector);
  const toggleMute = useProjectStore((state) => state.toggleTrackMute);
  const toggleSolo = useProjectStore((state) => state.toggleTrackSolo);
  const setGain = useProjectStore((state) => state.setTrackGain);
  const setPan = useProjectStore((state) => state.setTrackPan);

  const clearLoopOnDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (
      target.closest(
        "input, label, .track-mix, .track-buttons, .level-meter",
      )
    ) {
      return;
    }
    if (!useUiStore.getState().loopEnabled) {
      return;
    }
    audioEngine.setLoopEnabled(false);
    useUiStore.getState().setStatusMessage("已取消循环区间");
  };

  return (
    <div
      className={selected ? "track-row track-row--selected" : "track-row"}
      onDoubleClick={clearLoopOnDoubleClick}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(track, event.clientX, event.clientY);
      }}
    >
      <div className="track-row__header">
        <div className="track-number">
          <span>{index + 1}</span>
          <span className="track-number__type" aria-label={track.kind === "midi" ? "MIDI 轨" : "音频轨"}>
            {track.kind === "midi" ? (
              <Music2 size={11} strokeWidth={1.8} />
            ) : (
              <AudioWaveform size={11} strokeWidth={1.8} />
            )}
          </span>
        </div>
        <div className="track-head-main">
          <div className="track-head-top">
            <button
              className="track-name"
              onClick={() => setSelectedTrack(track.id)}
            >
              {track.name}
            </button>
            <div className="track-buttons">
              <button
                className={track.mute ? "emsr emsr--mute" : "emsr"}
                onClick={() => toggleMute(track.id)}
                aria-label="静音"
                aria-pressed={track.mute}
              >
                M
              </button>
              <button
                className={track.solo ? "emsr emsr--solo" : "emsr"}
                onClick={() => toggleSolo(track.id)}
                aria-label="独奏"
                aria-pressed={track.solo}
              >
                S
              </button>
              <button
                className="track-props"
                aria-label="轨道属性"
                onClick={() => toggleInspector(true)}
              >
                <SlidersHorizontal size={12} strokeWidth={1.8} />
              </button>
            </div>
          </div>
          <div className="track-mix-row">
            <label className="track-mix">
              <span>VOL</span>
              <MixSlider
                min={-24}
                max={6}
                step={0.1}
                value={Math.max(-24, Math.min(6, gainToDb(track.gain)))}
                ariaLabel={`音量 ${track.name}`}
                onChange={(db) => setGain(track.id, dbToGain(db))}
              />
              <span
                className="track-mix__value"
                title="双击归零"
                onDoubleClick={() => setGain(track.id, 1)}
              >
                {formatDb(track.gain)}
              </span>
            </label>
            <label className="track-mix">
              <span>PAN</span>
              <MixSlider
                min={-1}
                max={1}
                step={0.01}
                value={track.pan}
                filled={false}
                ariaLabel={`声像 ${track.name}`}
                onChange={(pan) => setPan(track.id, pan)}
              />
              <button
                className="pan-center"
                onClick={() => setPan(track.id, 0)}
                aria-label="声像居中"
              >
                {formatPan(track.pan)}
              </button>
            </label>
          </div>
        </div>
        <LevelMeter trackId={track.id} height={TRACK_HEIGHT} />
      </div>
      <div className="track-row__timeline">
        <TrackLane track={track} />
      </div>
    </div>
  );
}

export function TrackPanel() {
  const project = useProjectStore((state) => state.project);
  const playheadTick = useUiStore((state) => state.playheadTick);
  const viewport = useUiStore((state) => state.viewport);
  const setViewport = useUiStore((state) => state.setViewport);
  const panelRef = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState<{ track: Track; x: number; y: number } | null>(null);
  const [addMenu, setAddMenu] = useState<{ x: number; y: number } | null>(null);
  const midiTracks = project.tracks.filter((track) => track.kind === "midi");

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
        return;
      }
      event.preventDefault();
      const ui = useUiStore.getState();
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * 0.0015);
        const next = Math.min(
          4,
          Math.max(0.002, ui.viewport.pixelsPerTick * factor),
        );
        ui.setViewport({ ...ui.viewport, pixelsPerTick: next });
      } else {
        const delta = (event.deltaY || event.deltaX) / ui.viewport.pixelsPerTick;
        ui.setViewport({
          ...ui.viewport,
          scrollX: Math.max(0, ui.viewport.scrollX + delta),
        });
      }
    };
    panel.addEventListener("wheel", onWheel, { passive: false });
    return () => panel.removeEventListener("wheel", onWheel);
  }, []);

  const zoom = (factor: number) => {
    const next = Math.min(
      4,
      Math.max(0.002, viewport.pixelsPerTick * factor),
    );
    setViewport({ ...viewport, pixelsPerTick: next });
  };

  return (
    <section className="track-panel" ref={panelRef}>
      <div className="track-panel__top">
        <div className="track-panel__corner">
          <span>音轨</span>
          <div className="track-panel__corner-actions">
            <div className="track-zoom">
              <button
                className="track-zoom__button"
                aria-label="水平缩小"
                onClick={() => zoom(0.8)}
              >
                <Minus size={11} />
              </button>
              <button
                className="track-zoom__button"
                aria-label="水平重置"
                onClick={() =>
                  setViewport({ ...viewport, pixelsPerTick: 0.175, scrollX: 0 })
                }
              >
                <RotateCcw size={10} />
              </button>
              <button
                className="track-zoom__button"
                aria-label="水平放大"
                onClick={() => zoom(1.25)}
              >
                <Plus size={11} />
              </button>
            </div>
            <Button
              className="track-add"
              aria-label="添加音轨"
              onPress={() => {
                const rect = document
                  .querySelector(".track-add")
                  ?.getBoundingClientRect();
                setAddMenu({
                  x: rect?.right ?? 8,
                  y: rect?.bottom ?? 8,
                });
              }}
            >
              <Plus size={13} strokeWidth={2} />
            </Button>
          </div>
        </div>
        <TimeRuler height={28} barWidth={2} />
      </div>

      <div className="track-panel__meta">
        <div className="track-meta__labels">
          <div className="track-meta__row">
            <span>TIMESIG</span>
            <span className="track-meta__display">
              {project.timeSignature.numerator}/{project.timeSignature.denominator}
            </span>
          </div>
          <div className="track-meta__row">
            <span>TEMPO</span>
            <span className="track-meta__display">
              {tempoAtTick(project.tempoMap, playheadTick).toFixed(2)}
            </span>
          </div>
          <div className="track-meta__row track-meta__row--main">
            <span>MAIN</span>
            <LevelMeter height={36} />
          </div>
        </div>
        <MetaTimeline />
      </div>

      <div className="track-panel__rows">
        {project.tracks.map((track, index) => (
          <TrackRow
            key={track.id}
            track={track}
            index={index}
            onMenu={(target, x, y) => setMenu({ track: target, x, y })}
          />
        ))}
      </div>
      <div className="track-panel__hscroll">
        <div className="track-panel__hscroll-spacer" />
        <TimelineScrollbar />
      </div>

      {addMenu ? (
        <TrackAddMenu
          x={addMenu.x}
          y={addMenu.y}
          onClose={() => setAddMenu(null)}
        />
      ) : null}

      {menu ? (
        menu.track.kind === "audio" ? (
          <SpectrumMenu
            audio={menu.track}
            midiTracks={midiTracks}
            x={menu.x}
            y={menu.y}
            onClose={() => setMenu(null)}
          />
        ) : (
          <MidiTrackMenu
            track={menu.track}
            x={menu.x}
            y={menu.y}
            onClose={() => setMenu(null)}
          />
        )
      ) : null}
    </section>
  );
}
