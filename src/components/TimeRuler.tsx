import { useEffect, useRef } from "react";
import { audioEngine } from "../audio/engine";
import { ticksPerBar, ticksPerBeat } from "../editor/time";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import "./TimeRuler.css";

interface TimeRulerProps {
  height: number;
  leftPadding?: number;
  barWidth?: number;
}

export function TimeRuler({ height, leftPadding = 0, barWidth = 1 }: TimeRulerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    let width = 0;
    let dpr = 1;
    let raf = 0;
    let pointerId: number | null = null;
    let startX = 0;
    let startTick = 0;
    let moved = false;
    let currentTick = 0;
    let mode: "seek" | "loop" = "seek";

    const tokens = () => {
      const styles = getComputedStyle(document.documentElement);
      return {
        bg: styles.getPropertyValue("--bg-ruler").trim(),
        bar: styles.getPropertyValue("--grid-bar-line-track").trim(),
        beat: styles.getPropertyValue("--grid-beat-line").trim(),
        text: styles.getPropertyValue("--text-primary").trim(),
        playhead: styles.getPropertyValue("--playhead").trim(),
        loop: styles.getPropertyValue("--marquee-fill").trim(),
        loopLine: styles.getPropertyValue("--clip-border").trim(),
        mono: styles.getPropertyValue("--font-mono").trim(),
      };
    };

    const schedule = () => {
      if (raf === 0) {
        raf = requestAnimationFrame(draw);
      }
    };

    const draw = () => {
      raf = 0;
      const project = useProjectStore.getState().project;
      const ui = useUiStore.getState();
      const palette = tokens();
      const ppx = ui.viewport.pixelsPerTick;
      const scroll = ui.viewport.scrollX;
      const xOf = (tick: number) => leftPadding + (tick - scroll) * ppx;
      const barTicks = ticksPerBar(project.ppq, project.timeSignature);
      const beatTicks = ticksPerBeat(project.ppq, project.timeSignature);
      const viewStartTick = Math.max(0, scroll);
      const endTick = scroll + width / ppx;
      const firstBar = Math.floor(viewStartTick / barTicks);
      const lastBar = Math.ceil(endTick / barTicks);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, width, height);

      for (let beat = Math.floor(viewStartTick / beatTicks) * beatTicks; beat <= endTick; beat += beatTicks) {
        const x = xOf(beat);
        if (x < 0 || x > width) continue;
        ctx.fillStyle = palette.beat;
        ctx.fillRect(Math.round(x), height - 5, 1, 5);
      }

      for (let bar = firstBar; bar <= lastBar; bar += 1) {
        const x = xOf(bar * barTicks);
        if (x < -1 || x > width) continue;
        ctx.fillStyle = palette.bar;
        ctx.fillRect(Math.round(x), 0, barWidth, height);
        ctx.fillStyle = palette.text;
        ctx.font = `11px ${palette.mono}`;
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        ctx.fillText(String(bar + 1), Math.round(x) + 2, 3);
      }

      const dragActive = pointerId !== null && moved && mode === "loop";
      const loopStart = dragActive
        ? Math.min(startTick, currentTick)
        : Math.min(ui.loopStartTick, ui.loopEndTick);
      const loopEnd = dragActive
        ? Math.max(startTick, currentTick)
        : Math.max(ui.loopStartTick, ui.loopEndTick);
      if (loopEnd > loopStart) {
        const x1 = Math.max(leftPadding, xOf(loopStart));
        const x2 = Math.min(width, xOf(loopEnd));
        if (x2 > x1) {
          ctx.fillStyle = palette.loop;
          ctx.fillRect(x1, 0, x2 - x1, height);
          ctx.fillStyle = ui.loopEnabled ? palette.loopLine : palette.beat;
          ctx.fillRect(x1, 0, 1, height);
          ctx.fillRect(x2 - 1, 0, 1, height);
        }
      }

      const playheadX = xOf(ui.playheadTick);
      if (playheadX >= leftPadding && playheadX <= width) {
        ctx.fillStyle = palette.playhead;
        ctx.beginPath();
        ctx.moveTo(playheadX, 0);
        ctx.lineTo(playheadX - 4, 6);
        ctx.lineTo(playheadX + 4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(Math.round(playheadX), 0, 1, height);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      width = Math.max(1, rect.width);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      draw();
    };

    const pointTick = (clientX: number) => {
      const rect = canvas.getBoundingClientRect();
      const ui = useUiStore.getState();
      return Math.max(
        0,
        Math.round(
          ui.viewport.scrollX +
            (clientX - rect.left - leftPadding) / ui.viewport.pixelsPerTick,
        ),
      );
    };

    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      pointerId = event.pointerId;
      startX = event.clientX;
      startTick = pointTick(event.clientX);
      currentTick = startTick;
      moved = false;
      mode = event.ctrlKey || event.metaKey ? "loop" : "seek";
      canvas.setPointerCapture(pointerId);
    };
    const move = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      currentTick = pointTick(event.clientX);
      moved = moved || Math.abs(event.clientX - startX) > 3;
      if (mode === "seek") {
        useUiStore.getState().setPlayheadTick(currentTick);
      }
      schedule();
    };
    const up = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      pointerId = null;
      if (mode === "loop" && moved && currentTick !== startTick) {
        audioEngine.setLoopRegion(startTick, currentTick);
      } else {
        audioEngine.seek(moved ? currentTick : startTick);
      }
      schedule();
    };
    const context = (event: MouseEvent) => {
      event.preventDefault();
      const tick = pointTick(event.clientX);
      useUiStore.getState().openTempoMenu(tick, event.clientX, event.clientY);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const unsubProject = useProjectStore.subscribe(schedule);
    const unsubUi = useUiStore.subscribe(schedule);
    resize();

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("contextmenu", context);
    return () => {
      observer.disconnect();
      unsubProject();
      unsubUi();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("contextmenu", context);
      cancelAnimationFrame(raf);
    };
  }, [height, leftPadding, barWidth]);

  return (
    <canvas
      ref={canvasRef}
      className="time-ruler"
      style={{ height }}
      aria-label="时间标尺"
    />
  );
}
