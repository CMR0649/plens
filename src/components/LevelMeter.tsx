import { useEffect, useRef } from "react";
import { useMeterStore } from "../audio/meterStore";
import "./LevelMeter.css";

interface LevelMeterProps {
  trackId?: string;
  height?: number;
}

function css(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

function yFor(db: number, top: number, bottom: number): number {
  const normalized = Math.min(1, Math.max(0, (db + 60) / 60));
  return bottom - normalized * (bottom - top);
}

export function LevelMeter({ trackId, height = 110 }: LevelMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const level = useMeterStore((state) =>
    trackId ? state.tracks[trackId] : state.master,
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = 12;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const slot = css("--meter-slot");
    const green = css("--meter-green");
    const yellow = css("--meter-yellow");
    const red = css("--meter-red");
    const ledOn = css("--meter-led-green");
    const ledRed = css("--meter-red");
    const ledOff = css("--meter-led-off");

    ctx.fillStyle = slot;
    ctx.fillRect(0, 0, width, height);

    const top = 8;
    const bottom = height - 2;
    const bars = [1, 9];

    for (const x of bars) {
      ctx.fillStyle = slot;
      ctx.fillRect(x, top, 3, bottom - top);
    }

    const leftY = yFor(level?.left ?? -60, top, bottom);
    const rightY = yFor(level?.right ?? -60, top, bottom);
    const greenBottom = yFor(-10, top, bottom);
    const yellowBottom = yFor(-3, top, bottom);

    for (let index = 0; index < bars.length; index += 1) {
      const x = bars[index];
      const y = index === 0 ? leftY : rightY;
      if (y >= bottom) continue;
      ctx.fillStyle = green;
      ctx.fillRect(x, Math.max(greenBottom, y), 3, bottom - Math.max(greenBottom, y));
      if (y < greenBottom) {
        ctx.fillStyle = yellow;
        ctx.fillRect(x, Math.max(yellowBottom, y), 3, greenBottom - Math.max(yellowBottom, y));
      }
      if (y < yellowBottom) {
        ctx.fillStyle = red;
        ctx.fillRect(x, y, 3, yellowBottom - y);
      }
    }

    const leftLevel = level?.left ?? -60;
    const rightLevel = level?.right ?? -60;
    const silent = leftLevel <= -60 && rightLevel <= -60;
    const ledRedOn = leftLevel > -3 || rightLevel > -3;
    const ledGreenOn = leftLevel > -60 || rightLevel > -60;
    ctx.fillStyle = silent ? slot : ledRedOn ? ledRed : ledGreenOn ? ledOn : ledOff;
    ctx.fillRect(1, 1, 3, 4);
    ctx.fillRect(9, 1, 3, 4);
  }, [level, height]);

  return (
    <canvas
      ref={canvasRef}
      className="level-meter"
      style={{ height }}
      aria-hidden="true"
    />
  );
}
