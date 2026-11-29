import { useRef } from "react";
import "./MixSlider.css";

interface MixSliderProps {
  min: number;
  max: number;
  step?: number;
  value: number;
  filled?: boolean;
  ariaLabel: string;
  onChange: (value: number) => void;
}

export function MixSlider({
  min,
  max,
  step = 0.01,
  value,
  filled = true,
  ariaLabel,
  onChange,
}: MixSliderProps) {
  const ref = useRef<HTMLDivElement>(null);
  const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));

  const setFromClientX = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const next = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const raw = min + next * (max - min);
    onChange(Math.round(raw / step) * step);
  };

  return (
    <div
      ref={ref}
      className={filled ? "mix-slider" : "mix-slider mix-slider--pan"}
      role="slider"
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setFromClientX(event.clientX);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          setFromClientX(event.clientX);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
          event.preventDefault();
          onChange(Math.max(min, value - step * 5));
        }
        if (event.key === "ArrowRight" || event.key === "ArrowUp") {
          event.preventDefault();
          onChange(Math.min(max, value + step * 5));
        }
      }}
    >
      <div className="mix-slider__slot" />
      {filled ? (
        <div className="mix-slider__fill" style={{ width: `${ratio * 100}%` }} />
      ) : null}
      <div
        className="mix-slider__handle"
        style={{ left: `calc(${ratio * 100}% - 2px)` }}
      />
    </div>
  );
}
