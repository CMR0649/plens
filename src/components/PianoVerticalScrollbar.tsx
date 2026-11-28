import { useEffect, useRef, useState } from "react";
import { PITCH_COUNT } from "../editor/constants";
import { useUiStore } from "../state/uiStore";
import "./PianoVerticalScrollbar.css";

export function PianoVerticalScrollbar() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(1);
  const viewport = useUiStore((state) => state.viewport);
  const setViewport = useUiStore((state) => state.setViewport);
  const total = PITCH_COUNT * viewport.rowHeight;
  const maxScroll = Math.max(0, total - height);
  const thumbHeight = Math.max(24, Math.min(height, (height / total) * height));
  const thumbTop = maxScroll <= 0 ? 0 : (viewport.scrollY / maxScroll) * (height - thumbHeight);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.clientHeight));
    observer.observe(element);
    setHeight(element.clientHeight);
    return () => observer.disconnect();
  }, []);

  const scrollTo = (clientY: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    setViewport({ ...viewport, scrollY: ratio * maxScroll });
  };

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const startY = event.clientY;
    const startScroll = viewport.scrollY;
    const range = Math.max(1, height - thumbHeight);
    const move = (moveEvent: PointerEvent) => {
      setViewport({
        ...viewport,
        scrollY: Math.max(
          0,
          Math.min(maxScroll, startScroll + ((moveEvent.clientY - startY) / range) * maxScroll),
        ),
      });
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  };

  return (
    <div
      ref={ref}
      className="piano-vscroll"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) scrollTo(event.clientY);
      }}
    >
      <div
        className="piano-vscroll__thumb"
        style={{ height: thumbHeight, transform: `translateY(${thumbTop}px)` }}
        onPointerDown={startDrag}
      />
    </div>
  );
}
