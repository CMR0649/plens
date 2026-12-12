import { memo, useEffect, useRef } from "react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import {
  previewPitch,
  startPreviewPitch,
  stopPreviewPitch,
  updatePreviewPitch,
} from "../audio/previewSynth";
import { audioEngine } from "../audio/engine";
import { useSpectrumSettings } from "../spectrum/settingsStore";
import { useSpectrumData } from "../spectrum/dataStore";
import type { SpectrumRenderInput } from "../spectrum/types";
import { PITCH_COUNT } from "../editor/constants";
import {
  clamp,
  clampViewport,
  getGeometry,
  noteRect,
  xToTick,
  yToPitch,
  zoomPixelsPerTick,
} from "../editor/geometry";
import type { Gesture } from "../editor/gestures";
import {
  snapTick,
  snapTicksFor,
  type SnapId,
} from "../editor/snap";
import { createNoteId } from "../editor/ids";
import { drawPianoRoll } from "../editor/draw";
import { readCanvasPalette } from "../editor/theme";
import type { Note, Project, Track, Viewport } from "../types";

interface NoteHit {
  note: Note;
  rightEdge: boolean;
}

function pointInRect(
  x: number,
  y: number,
  rect: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

function rectsIntersect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function movedNote(
  note: Note,
  deltaTick: number,
  deltaPitch: number,
): Note {
  return {
    ...note,
    startTick: Math.max(0, note.startTick + deltaTick),
    midi: clamp(note.midi + deltaPitch, 0, PITCH_COUNT - 1),
  };
}

function getTrack(
  project: Project,
  selectedTrackId: string,
): Track | undefined {
  return project.tracks.find((track) => track.id === selectedTrackId);
}

function noteHitAt(
  x: number,
  y: number,
  track: Track | undefined,
  viewport: Viewport,
  geometry: ReturnType<typeof getGeometry>,
): NoteHit | null {
  if (!track || track.kind !== "midi") {
    return null;
  }

  for (let index = track.notes.length - 1; index >= 0; index -= 1) {
    const note = track.notes[index];
    const rect = noteRect(note, viewport, geometry);

    if (pointInRect(x, y, rect)) {
      return {
        note,
        rightEdge: x >= rect.x + rect.width - 6 && rect.width > 10,
      };
    }
  }

  return null;
}

export const PianoRollCanvas = memo(function PianoRollCanvas() {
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

    const palette = readCanvasPalette();
    let cssWidth = 0;
    let cssHeight = 0;
    let dpr = 1;
    let gesture: Gesture = null;
    let rafId: number | null = null;
    let activePointer: number | null = null;
    let hoverPitch: number | null = null;

    const geometry = () =>
      getGeometry(
        cssWidth,
        cssHeight,
        useUiStore.getState().viewport.rowHeight,
      );

    const activeTrack = (): Track | undefined => {
      const ui = useUiStore.getState();
      return getTrack(
        useProjectStore.getState().project,
        ui.selectedTrackId,
      );
    };

    const currentSnapTicks = (snap?: SnapId): number | null => {
      const ui = useUiStore.getState();
      return snapTicksFor(
        snap ?? ui.rollSnap,
        useProjectStore.getState().project.ppq,
      );
    };

    const render = () => {
      if (cssWidth <= 0 || cssHeight <= 0) {
        return;
      }

      const project = useProjectStore.getState().project;
      const ui = useUiStore.getState();
      const track = getTrack(project, ui.selectedTrackId);
      const settings = useSpectrumSettings.getState();
      const activeAudio = project.tracks.find(
        (entry) =>
          entry.id === settings.activeAudioTrackId && entry.kind === "audio",
      );
      const entry =
        activeAudio?.audio && activeAudio.boundTrackId === track?.id
          ? useSpectrumData.getState().entries[activeAudio.audio.hash]
          : undefined;
      const spectrum: SpectrumRenderInput | null =
        entry && activeAudio
          ? {
              entry,
              opacity: settings.opacity,
              offsetTick: activeAudio.offsetTick ?? 0,
            }
          : null;

      drawPianoRoll({
        ctx: context,
        width: cssWidth,
        height: cssHeight,
        dpr,
        project,
        activeTrack: track,
        selectedNoteIds: ui.selectedNoteIds,
        viewport: ui.viewport,
        ghostNotesVisible: ui.ghostNotesVisible,
        playheadTick: ui.playheadTick,
        snapTicks: snapTicksFor(ui.rollSnap, project.ppq),
        loopEnabled: ui.loopEnabled,
        loopStartTick: ui.loopStartTick,
        loopEndTick: ui.loopEndTick,
        palette,
        gesture,
        hoverPitch,
        spectrum,
      });
    };

    const scheduleDraw = () => {
      if (rafId !== null) {
        return;
      }

      rafId = requestAnimationFrame(() => {
        rafId = null;
        render();
      });
    };

    const clampCurrentViewport = (): void => {
      const ui = useUiStore.getState();
      const next = clampViewport(ui.viewport, geometry());

      if (
        next.scrollX !== ui.viewport.scrollX ||
        next.scrollY !== ui.viewport.scrollY ||
        next.rowHeight !== ui.viewport.rowHeight ||
        next.pixelsPerTick !== ui.viewport.pixelsPerTick
      ) {
        ui.setViewport(next);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = rect.width;
      const nextHeight = rect.height;
      const nextDpr = window.devicePixelRatio || 1;

      if (
        nextWidth === cssWidth &&
        nextHeight === cssHeight &&
        nextDpr === dpr
      ) {
        return;
      }

      cssWidth = nextWidth;
      cssHeight = nextHeight;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(cssWidth * dpr));
      canvas.height = Math.max(1, Math.round(cssHeight * dpr));
      clampCurrentViewport();
      scheduleDraw();
    };

    const getPoint = (event: PointerEvent | WheelEvent | MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    };

    const updateHover = (y: number) => {
      const geom = geometry();
      // 悬停高亮覆盖钢琴键与卷帘区域：鼠标落在某个音高行时，
      // 左侧对应琴键（含黑键及其右侧白键区域）都会变深。
      const next =
        !gesture && y >= geom.gridTop
          ? clamp(yToPitch(y, useUiStore.getState().viewport, geom), 0, PITCH_COUNT - 1)
          : null;
      if (next !== hoverPitch) {
        hoverPitch = next;
        scheduleDraw();
      }
    };

    const updateCursor = (x: number, y: number) => {
      if (gesture?.kind === "pan") {
        canvas.style.cursor = "grabbing";
        return;
      }

      const geom = geometry();
      const ui = useUiStore.getState();

      if (x < geom.gridLeft && y >= geom.gridTop) {
        canvas.style.cursor = "pointer";
        return;
      }

      const hit = noteHitAt(x, y, activeTrack(), ui.viewport, geom);
      if (ui.activeTool === "scissors") {
        canvas.style.cursor = hit ? "pointer" : "default";
      } else if (hit) {
        canvas.style.cursor = hit.rightEdge ? "col-resize" : "move";
      } else {
        canvas.style.cursor = ui.activeTool === "pencil" ? "crosshair" : "default";
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (gesture) {
        return;
      }

      const { x, y } = getPoint(event);
      const ui = useUiStore.getState();
      const project = useProjectStore.getState().project;
      const track = getTrack(project, ui.selectedTrackId);
      const geom = geometry();

      if (event.button !== 0 && event.button !== 1) {
        return;
      }

      event.preventDefault();

      if (event.button === 1) {
        gesture = {
          kind: "pan",
          startX: x,
          startY: y,
          scrollX: ui.viewport.scrollX,
          scrollY: ui.viewport.scrollY,
        };
        activePointer = event.pointerId;
        canvas.setPointerCapture(event.pointerId);
        updateCursor(x, y);
        return;
      }

      if (x < geom.gridLeft && y >= geom.gridTop) {
        const pitch = clamp(yToPitch(y, ui.viewport, geom), 0, 127);
        previewPitch(pitch, 100, 180);
        gesture = { kind: "keyboard", pitch };
        activePointer = event.pointerId;
        canvas.setPointerCapture(event.pointerId);
        updateCursor(x, y);
        return;
      }

      if (!track || track.kind !== "midi") {
        return;
      }

      const hit = noteHitAt(x, y, track, ui.viewport, geom);

      if (hit && ui.activeTool === "scissors") {
        const rawTick = Math.round(xToTick(x, ui.viewport, geom));
        const snap = currentSnapTicks();
        const splitTick = Math.max(
          hit.note.startTick + 1,
          Math.min(
            hit.note.startTick + hit.note.durationTick - 1,
            event.altKey || !snap
              ? rawTick
              : Math.round(rawTick / snap) * snap,
          ),
        );
        const firstDuration = splitTick - hit.note.startTick;
        const secondDuration = hit.note.durationTick - firstDuration;
        if (secondDuration >= 1) {
          useProjectStore.getState().updateNotes(track.id, [
            { id: hit.note.id, patch: { durationTick: firstDuration } },
          ]);
          useProjectStore.getState().addNotes(track.id, [{
            ...hit.note,
            id: createNoteId(),
            startTick: splitTick,
            durationTick: secondDuration,
          }]);
        }
        return;
      }

      if (hit) {
        const selected = new Set(ui.selectedNoteIds);
        const additive = event.shiftKey || event.ctrlKey || event.metaKey;

        if (additive) {
          selected.add(hit.note.id);
        } else if (!selected.has(hit.note.id)) {
          selected.clear();
          selected.add(hit.note.id);
        }

        ui.setSelection([...selected]);

        if (hit.rightEdge) {
          gesture = {
            kind: "resize",
            original: hit.note,
            durationTick: hit.note.durationTick,
            startX: x,
            startY: y,
            moved: false,
          };
        } else {
          const originals = track.notes.filter((note) =>
            selected.has(note.id),
          );
          gesture = {
            kind: "note",
            mode: event.ctrlKey || event.metaKey ? "copy" : "move",
            originals,
            primaryId: hit.note.id,
            startX: x,
            startY: y,
            startTick: xToTick(x, ui.viewport, geom),
            startPitch: yToPitch(y, ui.viewport, geom),
            deltaTick: 0,
            deltaPitch: 0,
            moved: false,
          };
        }

        activePointer = event.pointerId;
        canvas.setPointerCapture(event.pointerId);
        updateCursor(x, y);
        return;
      }

      if (ui.activeTool === "select") {
        gesture = {
          kind: "marquee",
          startX: x,
          startY: y,
          currentX: x,
          currentY: y,
        };
        activePointer = event.pointerId;
        canvas.setPointerCapture(event.pointerId);
        scheduleDraw();
        return;
      }

      const rawTick = xToTick(x, ui.viewport, geom);
      const snap = currentSnapTicks();
      const startTick = Math.max(
        0,
        snapTick(rawTick, snap, !event.altKey),
      );
      const pitch = clamp(yToPitch(y, ui.viewport, geom), 0, 127);

      ui.clearSelection();
      gesture = {
        kind: "draw",
        note: {
          id: createNoteId(),
          midi: pitch,
          startTick,
          durationTick: snap ?? 1,
          velocity: 100,
        },
      };
      startPreviewPitch(pitch, 100);
      activePointer = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      scheduleDraw();
    };

    const onPointerMove = (event: PointerEvent) => {
      const { x, y } = getPoint(event);
      const ui = useUiStore.getState();
      const geom = geometry();

      if (!gesture) {
        updateCursor(x, y);
        updateHover(y);
        return;
      }

      if (gesture.kind === "pan") {
        const next = clampViewport(
          {
            ...ui.viewport,
            scrollX:
              gesture.scrollX -
              (x - gesture.startX) / ui.viewport.pixelsPerTick,
            scrollY: gesture.scrollY - (y - gesture.startY),
          },
          geom,
        );
        ui.setViewport(next);
        return;
      }

      if (gesture.kind === "keyboard") {
        const pitch = clamp(yToPitch(y, ui.viewport, geom), 0, 127);

        if (pitch !== gesture.pitch) {
          gesture.pitch = pitch;
          previewPitch(pitch, 100, 180);
          scheduleDraw();
        }
        return;
      }

      if (gesture.kind === "draw") {
        const snap = currentSnapTicks();
        const rawEnd = xToTick(x, ui.viewport, geom);
        const minimumEnd = gesture.note.startTick + (snap ?? 1);
        const endTick = Math.max(
          minimumEnd,
          event.altKey || !snap
            ? Math.round(rawEnd)
            : Math.round(rawEnd / snap) * snap,
        );
        gesture.note.durationTick = Math.max(
          1,
          endTick - gesture.note.startTick,
        );
        const pitch = clamp(yToPitch(y, ui.viewport, geom), 0, PITCH_COUNT - 1);
        if (gesture.note.midi !== pitch) {
          gesture.note.midi = pitch;
          updatePreviewPitch(pitch);
        }
        scheduleDraw();
        return;
      }

      if (gesture.kind === "note") {
        const drag = gesture;

        if (
          !drag.moved &&
          Math.hypot(x - drag.startX, y - drag.startY) < 3
        ) {
          return;
        }

        const snap = currentSnapTicks();
        const primary =
          drag.originals.find((note) => note.id === drag.primaryId) ??
          drag.originals[0];

        if (!primary) {
          return;
        }

        const rawDelta = xToTick(x, ui.viewport, geom) - drag.startTick;
        const unsnappedStart = primary.startTick + rawDelta;
        const snappedStart =
          event.altKey || !snap
            ? Math.round(unsnappedStart)
            : Math.round(unsnappedStart / snap) * snap;
        const minStart = Math.min(
          ...drag.originals.map((note) => note.startTick),
        );
        const minMidi = Math.min(
          ...drag.originals.map((note) => note.midi),
        );
        const maxMidi = Math.max(
          ...drag.originals.map((note) => note.midi),
        );
        const deltaPitch = clamp(
          yToPitch(y, ui.viewport, geom) - drag.startPitch,
          -minMidi,
          127 - maxMidi,
        );
        const nextDeltaTick = Math.max(
          -minStart,
          snappedStart - primary.startTick,
        );

        if (deltaPitch !== drag.deltaPitch) {
          previewPitch(
            clamp(primary.midi + deltaPitch, 0, 127),
            primary.velocity,
            150,
          );
        }

        drag.moved = true;
        drag.deltaTick = nextDeltaTick;
        drag.deltaPitch = deltaPitch;
        scheduleDraw();
        return;
      }

      if (gesture.kind === "resize") {
        if (
          !gesture.moved &&
          Math.hypot(x - gesture.startX, y - gesture.startY) < 3
        ) {
          return;
        }

        const snap = currentSnapTicks();
        const rawEnd = xToTick(x, ui.viewport, geom);
        const endTick =
          event.altKey || !snap
            ? Math.round(rawEnd)
            : Math.round(rawEnd / snap) * snap;
        gesture.durationTick = Math.max(
          snap ?? 1,
          endTick - gesture.original.startTick,
        );
        gesture.moved = true;
        scheduleDraw();
        return;
      }

      if (gesture.kind === "marquee") {
        gesture.currentX = x;
        gesture.currentY = y;
        scheduleDraw();
        return;
      }

      if (gesture.kind === "loop") {
        const rawTick = xToTick(x, ui.viewport, geom);
        const tick = Math.max(
          0,
          snapTick(rawTick, currentSnapTicks(), true),
        );

        if (!gesture.moved && Math.abs(x - gesture.startX) >= 3) {
          gesture.moved = true;
        }

        gesture.currentTick = tick;
        scheduleDraw();
      }
    };

    const clearGesture = () => {
      stopPreviewPitch();
      if (
        activePointer !== null &&
        canvas.hasPointerCapture(activePointer)
      ) {
        canvas.releasePointerCapture(activePointer);
      }

      activePointer = null;
      gesture = null;
    };

    const commitGesture = () => {
      if (!gesture) {
        return;
      }

      const ui = useUiStore.getState();
      const project = useProjectStore.getState().project;
      const track = getTrack(project, ui.selectedTrackId);
      const geom = geometry();
      const current = gesture;

      if (current.kind === "loop") {
        if (current.moved && current.currentTick !== current.startTick) {
          audioEngine.setLoopRegion(current.startTick, current.currentTick);
        } else {
          audioEngine.seek(current.startTick);
        }

        clearGesture();
        scheduleDraw();
        return;
      }

      if (!track || track.kind !== "midi") {
        clearGesture();
        scheduleDraw();
        return;
      }

      if (current.kind === "draw") {
        useProjectStore.getState().addNotes(track.id, [current.note]);
        ui.setSelection([current.note.id]);
      } else if (current.kind === "note" && current.moved) {
        if (current.mode === "copy") {
          const copies = current.originals.map((note) => ({
            ...movedNote(note, current.deltaTick, current.deltaPitch),
            id: createNoteId(),
          }));
          useProjectStore.getState().addNotes(track.id, copies);
          ui.setSelection(copies.map((note) => note.id));
        } else {
          const updates = current.originals.map((note) => {
            const next = movedNote(
              note,
              current.deltaTick,
              current.deltaPitch,
            );
            return {
              id: note.id,
              patch: {
                startTick: next.startTick,
                midi: next.midi,
              },
            };
          });
          useProjectStore.getState().updateNotes(track.id, updates);
        }

        const primary =
          current.originals.find(
            (note) => note.id === current.primaryId,
          ) ?? current.originals[0];

        if (primary) {
          previewPitch(
            clamp(primary.midi + current.deltaPitch, 0, 127),
            primary.velocity,
            170,
          );
        }
      } else if (current.kind === "resize" && current.moved) {
        useProjectStore.getState().updateNotes(track.id, [
          {
            id: current.original.id,
            patch: { durationTick: current.durationTick },
          },
        ]);
      } else if (current.kind === "marquee") {
        const rect = {
          x: Math.min(current.startX, current.currentX),
          y: Math.min(current.startY, current.currentY),
          width: Math.abs(current.currentX - current.startX),
          height: Math.abs(current.currentY - current.startY),
        };
        const hits = track.notes
          .filter((note) =>
            rectsIntersect(
              noteRect(note, ui.viewport, geom),
              rect,
            ),
          )
          .map((note) => note.id);
        ui.addToSelection(hits);
      }

      clearGesture();
      scheduleDraw();
    };

    const onPointerUp = () => {
      commitGesture();
    };

    const onPointerCancel = () => {
      clearGesture();
      scheduleDraw();
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { x, y } = getPoint(event);
      const ui = useUiStore.getState();
      const geom = geometry();

      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * 0.0015);
        const anchorX = Math.max(geom.gridLeft, x);
        const next = zoomPixelsPerTick(
          ui.viewport,
          ui.viewport.pixelsPerTick * factor,
          anchorX,
          geom,
        );
        ui.setViewport(clampViewport(next, geom));
      } else if (event.shiftKey) {
        ui.setViewport(
          clampViewport(
            {
              ...ui.viewport,
              scrollX:
                ui.viewport.scrollX +
                (event.deltaY || event.deltaX) / ui.viewport.pixelsPerTick,
            },
            geom,
          ),
        );
      } else {
        ui.setViewport(
          clampViewport(
            {
              ...ui.viewport,
              scrollY: ui.viewport.scrollY + event.deltaY,
            },
            geom,
          ),
        );
      }
      updateCursor(x, y);
    };

    const onPointerLeave = () => {
      if (hoverPitch !== null) {
        hoverPitch = null;
        scheduleDraw();
      }
    };

    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      const { x, y } = getPoint(event);
      const ui = useUiStore.getState();
      const project = useProjectStore.getState().project;
      const track = getTrack(project, ui.selectedTrackId);
      const geom = geometry();

      const hit = noteHitAt(x, y, track, ui.viewport, geom);

      if (!hit || !track) {
        return;
      }

      const selected = new Set(ui.selectedNoteIds);
      const ids = selected.has(hit.note.id)
        ? [...selected]
        : [hit.note.id];
      const removed = new Set(ids);
      useProjectStore.getState().deleteNotes(track.id, ids);
      ui.pruneSelection(
        track.notes
          .filter((note) => !removed.has(note.id))
          .map((note) => note.id),
      );
      scheduleDraw();
    };

    const unsubProject = useProjectStore.subscribe(scheduleDraw);
    const unsubUi = useUiStore.subscribe(scheduleDraw);
    const unsubSpectrumSettings = useSpectrumSettings.subscribe(scheduleDraw);
    const unsubSpectrumData = useSpectrumData.subscribe(scheduleDraw);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    resize();

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("blur", onPointerCancel);

    return () => {
      unsubProject();
      unsubUi();
      unsubSpectrumSettings();
      unsubSpectrumData();
      observer.disconnect();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      stopPreviewPitch();
      canvas.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("blur", onPointerCancel);
    };
  }, []);

  return <canvas ref={canvasRef} className="piano-roll-canvas" />;
});
