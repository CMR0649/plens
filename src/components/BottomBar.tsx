import { useEffect, useRef, useState } from "react";
import { Minus, MoveVertical, Plus } from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { useSpectrumData } from "../spectrum/dataStore";
import { secondsToTick } from "../editor/time";
import "./BottomBar.css";

function projectEndTick(): number {
  const project = useProjectStore.getState().project;
  let end = 0;
  for (const track of project.tracks) {
    if (track.kind === "midi") {
      for (const note of track.notes) {
        end = Math.max(end, note.startTick + note.durationTick);
      }
    } else if (track.audio) {
      const start = track.offsetTick ?? 0;
      end = Math.max(
        end,
        start + secondsToTick(track.audio.durationSeconds, project.ppq, project.tempoMap),
      );
    }
  }
  return Math.max(end, 1);
}

export function BottomBar() {
  const viewport = useUiStore((state) => state.viewport);
  const setViewport = useUiStore((state) => state.setViewport);
  const statusMessage = useUiStore((state) => state.statusMessage);
  const errorMessage = useUiStore((state) => state.errorMessage);
  const importStatus = useUiStore((state) => state.importStatus);
  const spectrumStatus = useSpectrumData((state) => state.status);
  const [endTick, setEndTick] = useState(1);
  const [scrollWidth, setScrollWidth] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => setEndTick(projectEndTick());
    const unsub = useProjectStore.subscribe(update);
    update();
    return unsub;
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setScrollWidth(element.clientWidth));
    observer.observe(element);
    setScrollWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  const visibleTicks = Math.max(
    1,
    (window.innerWidth - 78) / viewport.pixelsPerTick,
  );
  const maxScroll = Math.max(0, endTick - visibleTicks);
  const thumbRatio = Math.min(1, visibleTicks / endTick);
  const thumbWidth = Math.max(40, scrollWidth * thumbRatio);
  const thumbLeft =
    maxScroll <= 0
      ? 0
      : (viewport.scrollX / maxScroll) * (scrollWidth - thumbWidth);

  const scrollTo = (clientX: number) => {
    const rect = scrollRef.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setViewport({ ...viewport, scrollX: ratio * maxScroll });
  };

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startScroll = viewport.scrollX;
    const move = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientX - startX;
      const range = Math.max(1, scrollWidth - thumbWidth);
      setViewport({
        ...viewport,
        scrollX: Math.max(
          0,
          Math.min(maxScroll, startScroll + (delta / range) * maxScroll),
        ),
      });
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      if (target.hasPointerCapture(event.pointerId)) {
        target.releasePointerCapture(event.pointerId);
      }
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  };

  const zoomHorizontal = (factor: number) => {
    const next = Math.min(4, Math.max(0.002, viewport.pixelsPerTick * factor));
    setViewport({
      ...viewport,
      pixelsPerTick: next,
      scrollX: Math.max(0, viewport.scrollX),
    });
  };
  const zoomVertical = (delta: number) => {
    setViewport({
      ...viewport,
      rowHeight: Math.min(48, Math.max(8, viewport.rowHeight + delta)),
    });
  };

  const progress = importStatus?.percent ?? spectrumStatus?.percent ?? null;
  const statusLabel = errorMessage
    ? errorMessage
    : importStatus
      ? `${importStatus.label} ${progress === null ? "" : `${Math.round(progress * 100)}%`}`
      : spectrumStatus
        ? `频谱 ${progress === null ? "" : `${Math.round(progress * 100)}%`}`
        : statusMessage;

  return (
    <footer className="bottom-bar">
      <div className="bottom-status" title={statusLabel}>
        <span className="bottom-status__dot" />
        <span className={errorMessage ? "bottom-status__text bottom-status__text--error" : "bottom-status__text"}>
          {statusLabel}
        </span>
        <div className="bottom-status__progress">
          <div
            className="bottom-status__progress-fill"
            style={{
              width:
                progress === null
                  ? "0%"
                  : `${Math.min(1, Math.max(0, progress)) * 100}%`,
            }}
          />
        </div>
      </div>

      <div className="bottom-scroll">
        <button
          className="bottom-scroll__arrow"
          aria-label="向左滚动"
          onClick={() => setViewport({ ...viewport, scrollX: Math.max(0, viewport.scrollX - visibleTicks * 0.25) })}
        >
          ‹
        </button>
        <div
          className="bottom-scroll__trough"
          ref={scrollRef}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) scrollTo(event.clientX);
          }}
        >
          <div
            className="bottom-scroll__thumb"
            style={{ width: thumbWidth, transform: `translateX(${thumbLeft}px)` }}
            onPointerDown={startDrag}
          />
        </div>
        <button
          className="bottom-scroll__arrow"
          aria-label="向右滚动"
          onClick={() => setViewport({ ...viewport, scrollX: Math.min(maxScroll, viewport.scrollX + visibleTicks * 0.25) })}
        >
          ›
        </button>
      </div>

      <div className="bottom-zoom">
        <button className="bottom-zoom__button" aria-label="水平缩小" onClick={() => zoomHorizontal(0.8)}>
          <Minus size={13} />
        </button>
        <button className="bottom-zoom__button" aria-label="水平重置" onClick={() => setViewport({ ...viewport, pixelsPerTick: 0.175, scrollX: 0 })}>
          <span className="bottom-zoom__reset" />
        </button>
        <button className="bottom-zoom__button" aria-label="水平放大" onClick={() => zoomHorizontal(1.25)}>
          <Plus size={13} />
        </button>
        <button className="bottom-zoom__button" aria-label="垂直放大" onClick={() => zoomVertical(2)}>
          <MoveVertical size={13} />
        </button>
      </div>
    </footer>
  );
}
