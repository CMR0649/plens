import { useEffect, useRef } from "react";
import { MenuBar } from "../components/MenuBar";
import { MainToolbar } from "../components/MainToolbar";
import { TrackPanel } from "../components/TrackPanel";
import { PianoRoll } from "../components/PianoRoll";
import { BottomBar } from "../components/BottomBar";
import { TrackInspector } from "../components/TrackInspector";
import { TempoMenu } from "../components/TempoMenu";
import { SettingsDialog } from "../components/SettingsDialog";
import { setupAudioDrop } from "../audio/importAudio";
import { startMeterLoop } from "../audio/meterStore";
import { useKeyboardShortcuts } from "../editor/useKeyboardShortcuts";
import { useUiStore } from "../state/uiStore";
import { keyboardWidthFor } from "../editor/geometry";
import "./app.css";

export function App() {
  useKeyboardShortcuts();
  const trackAreaRatio = useUiStore((state) => state.trackAreaRatio);
  const setTrackAreaRatio = useUiStore((state) => state.setTrackAreaRatio);
  const autoScrollMode = useUiStore((state) => state.autoScrollMode);
  const autoScrollBoundary = useUiStore((state) => state.autoScrollBoundary);
  const isPlaying = useUiStore((state) => state.isPlaying);
  const playheadTick = useUiStore((state) => state.playheadTick);
  const viewport = useUiStore((state) => state.viewport);
  const setViewport = useUiStore((state) => state.setViewport);
  const workspaceRef = useRef<HTMLElement>(null);

  useEffect(() => setupAudioDrop(), []);
  useEffect(() => {
    // 移除启动占位屏（首次挂载后）。
    document.getElementById("boot-splash")?.remove();
  }, []);
  useEffect(() => {
    // 仅在播放时运行电平表轮询，避免启动后空转 rAF + 持续的 setState 重渲染。
    if (!isPlaying) {
      return;
    }
    return startMeterLoop();
  }, [isPlaying]);
  useEffect(() => {
    if (autoScrollMode === "off" || !isPlaying) {
      return;
    }
    const visibleTicks = Math.max(
      1,
      (window.innerWidth - keyboardWidthFor(viewport.rowHeight) - 18) /
        viewport.pixelsPerTick,
    );
    const relative = playheadTick - viewport.scrollX;

    if (autoScrollMode === "fixed") {
      if (relative > visibleTicks * 0.25) {
        setViewport({
          ...viewport,
          scrollX: Math.max(0, playheadTick - visibleTicks * 0.25),
        });
      }
      return;
    }

    if (relative < 0 || relative > visibleTicks * autoScrollBoundary) {
      setViewport({
        ...viewport,
        scrollX: Math.max(0, playheadTick - visibleTicks * 0.15),
      });
    }
  }, [
    autoScrollMode,
    isPlaying,
    playheadTick,
    viewport,
    autoScrollBoundary,
    viewport.pixelsPerTick,
    viewport.scrollX,
    setViewport,
  ]);
  useEffect(() => {
    const allowTextTarget = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(target.closest("input, textarea, [contenteditable='true']"));

    const onSelectStart = (event: Event) => {
      if (!allowTextTarget(event.target)) {
        event.preventDefault();
      }
    };
    const onDragStart = (event: Event) => {
      if (!allowTextTarget(event.target)) {
        event.preventDefault();
      }
    };

    document.addEventListener("selectstart", onSelectStart);
    document.addEventListener("dragstart", onDragStart);
    return () => {
      document.removeEventListener("selectstart", onSelectStart);
      document.removeEventListener("dragstart", onDragStart);
    };
  }, []);

  const onSplitterDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const workspace = workspaceRef.current;
    if (!workspace) {
      return;
    }
    const rect = workspace.getBoundingClientRect();
    const pointerId = event.pointerId;
    const target = event.currentTarget;
    target.setPointerCapture(pointerId);

    const move = (moveEvent: PointerEvent) => {
      setTrackAreaRatio((moveEvent.clientY - rect.top) / rect.height);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  };

  return (
    <div className="app-shell">
      <MenuBar />
      <MainToolbar />
      <main className="app-workspace" ref={workspaceRef}>
        <div
          className="app-track-area"
          style={{ flexBasis: `${trackAreaRatio * 100}%` }}
        >
          <TrackPanel />
        </div>
        <div
          className="app-splitter"
          role="separator"
          aria-orientation="horizontal"
          onPointerDown={onSplitterDown}
        />
        <div className="app-piano-area">
          <PianoRoll />
        </div>
      </main>
      <BottomBar />
      <TrackInspector />
      <TempoMenu />
      <SettingsDialog />
    </div>
  );
}
