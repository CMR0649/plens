import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "react-aria-components";
import { SlidersHorizontal } from "lucide-react";
import { useSpectrumSettings } from "../spectrum/settingsStore";
import type { SpectrumColormap, SpectrumLayer } from "../spectrum/types";
import "./SpectrumSettings.css";

const COLORMAPS: { id: SpectrumColormap; label: string }[] = [
  { id: "inferno", label: "Inferno" },
  { id: "cyan", label: "Cyan" },
];

const LAYERS: { id: SpectrumLayer; label: string }[] = [
  { id: "belowNotes", label: "音符下" },
  { id: "aboveNotes", label: "音符上" },
];

export function SpectrumSettings() {
  const colormap = useSpectrumSettings((state) => state.colormap);
  const opacity = useSpectrumSettings((state) => state.opacity);
  const layer = useSpectrumSettings((state) => state.layer);
  const setColormap = useSpectrumSettings((state) => state.setColormap);
  const setOpacity = useSpectrumSettings((state) => state.setOpacity);
  const setLayer = useSpectrumSettings((state) => state.setLayer);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onPointerDown = (event: PointerEvent) => {
      if (!triggerRef.current?.contains(event.target as Node)) {
        const panel = document.querySelector(".spectrum-settings-panel");
        if (!panel?.contains(event.target as Node)) {
          setOpen(false);
        }
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const close = () => setOpen(false);

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <div className="spectrum-settings-trigger" ref={triggerRef}>
      <Button
        className={
          open ? "tool-button tool-button--active" : "tool-button"
        }
        aria-label="频谱设置"
        aria-expanded={open}
        onPress={() => {
          const rect = triggerRef.current?.getBoundingClientRect();
          setPosition({
            top: (rect?.bottom ?? 0) + 6,
            left: Math.max(8, (rect?.right ?? 0) - 236),
          });
          setOpen((value) => !value);
        }}
      >
        <SlidersHorizontal size={15} strokeWidth={1.8} />
      </Button>

      {open
        ? createPortal(
            <div
              className="spectrum-settings-panel"
              style={{ top: position.top, left: position.left }}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <div className="spectrum-settings-row">
                <span className="spectrum-settings-label">颜色</span>
                <div className="spectrum-settings-options">
                  {COLORMAPS.map((option) => (
                    <Button
                      key={option.id}
                      className={
                        colormap === option.id
                          ? "spectrum-option spectrum-option--active"
                          : "spectrum-option"
                      }
                      aria-pressed={colormap === option.id}
                      onPress={() => setColormap(option.id)}
                    >
                      <span
                        className={`spectrum-swatch spectrum-swatch--${option.id}`}
                        aria-hidden="true"
                      />
                      {option.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="spectrum-settings-row">
                <span className="spectrum-settings-label">透明度</span>
                <div className="spectrum-opacity">
                  <input
                    className="track-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(opacity * 100)}
                    aria-label="频谱透明度"
                    onChange={(event) =>
                      setOpacity(Number(event.currentTarget.value) / 100)
                    }
                  />
                  <span className="spectrum-opacity__value">
                    {Math.round(opacity * 100)}%
                  </span>
                </div>
              </div>

              <div className="spectrum-settings-row">
                <span className="spectrum-settings-label">层级</span>
                <div className="spectrum-settings-options">
                  {LAYERS.map((option) => (
                    <Button
                      key={option.id}
                      className={
                        layer === option.id
                          ? "spectrum-option spectrum-option--active"
                          : "spectrum-option"
                      }
                      aria-pressed={layer === option.id}
                      onPress={() => setLayer(option.id)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
