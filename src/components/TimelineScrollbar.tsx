import { useEffect, useRef, useState } from "react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { secondsToTick } from "../editor/time";
import "./TimelineScrollbar.css";

function projectEndTick(): number {
  const project = useProjectStore.getState().project;
  let end = 0;
  for (const track of project.tracks) {
    if (track.kind === "midi") {
      for (const note of track.notes) {
        end = Math.max(end, note.startTick + note.durationTick);
      }
    } else if (track.audio) {
      end = Math.max(
        end,
        (track.offsetTick ?? 0) +
          secondsToTick(
            track.audio.durationSeconds,
            project.ppq,
            project.tempoMap,
          ),
      );
    }
  }
  return Math.max(end, 1);
}

export function TimelineScrollbar() {
  const viewport = useUiStore((state) => state.viewport);
  const setViewport = useUiStore((state) => state.setViewport);
  const [endTick, setEndTick] = useState(1);
  const [trackWidth, setTrackWidth] = useState(1);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => setEndTick(projectEndTick());
    const unsub = useProjectStore.subscribe(update);
    update();
    return unsub;
  }, []);

  useEffect(() => {
    const element = trackRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setTrackWidth(element.clientWidth),
    );
    observer.observe(element);
    setTrackWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  const visibleTicks = Math.max(1, trackWidth / viewport.pixelsPerTick);
  const maxScroll = Math.max(0, endTick - visibleTicks);
  const thumbRatio = Math.min(1, visibleTicks / endTick);
  const thumbWidth = Math.max(32, trackWidth * thumbRatio);
  const thumbLeft =
    maxScroll <= 0
      ? 0
      : (viewport.scrollX / maxScroll) * (trackWidth - thumbWidth);

  const scrollTo = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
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
      const range = Math.max(1, trackWidth - thumbWidth);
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

  const step = visibleTicks * 0.25;

  return (
    <div className="timeline-scrollbar">
      <button
        className="timeline-scrollbar__arrow"
        aria-label="向左滚动"
        onClick={() =>
          setViewport({
            ...viewport,
            scrollX: Math.max(0, viewport.scrollX - step),
          })
        }
      >
        ‹
      </button>
      <div
        className="timeline-scrollbar__trough"
        ref={trackRef}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            scrollTo(event.clientX);
          }
        }}
      >
        <div
          className="timeline-scrollbar__thumb"
          style={{
            width: thumbWidth,
            transform: `translateX(${thumbLeft}px)`,
          }}
          onPointerDown={startDrag}
        />
      </div>
      <button
        className="timeline-scrollbar__arrow"
        aria-label="向右滚动"
        onClick={() =>
          setViewport({
            ...viewport,
            scrollX: Math.min(maxScroll, viewport.scrollX + step),
          })
        }
      >
        ›
      </button>
    </div>
  );
}
