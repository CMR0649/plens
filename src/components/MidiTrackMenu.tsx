import { useEffect } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, Trash2 } from "lucide-react";
import type { Track } from "../types";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { TRACK_COLORS } from "./trackColors";
import "./TrackContextMenu.css";

export function MidiTrackMenu({
  track,
  x,
  y,
  onClose,
}: {
  track: Track;
  x: number;
  y: number;
  onClose: () => void;
}) {
  const setTrackColor = useProjectStore((state) => state.setTrackColor);
  const toggleInspector = useUiStore((state) => state.toggleInspector);
  const deleteTrack = useProjectStore((state) => state.deleteTrack);

  const removeTrack = () => {
    const project = useProjectStore.getState().project;
    const remaining = project.tracks.filter((entry) => entry.id !== track.id);
    deleteTrack(track.id);
    if (useUiStore.getState().selectedTrackId === track.id) {
      useUiStore.getState().setSelectedTrack(remaining[0]?.id ?? "");
    }
    onClose();
  };

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".track-context-menu")) {
        onClose();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const left = Math.max(8, Math.min(x, window.innerWidth - 264));
  const top = Math.max(8, Math.min(y, window.innerHeight - 210));

  return createPortal(
    <div className="track-context-menu" style={{ left, top }} role="menu">
      <div className="track-context-menu__title">{track.name}</div>
      <button
        className="track-context-menu__item"
        onClick={() => {
          toggleInspector(true);
          onClose();
        }}
      >
        <SlidersHorizontal size={13} />
        轨道属性
      </button>
      <div className="track-context-menu__label">轨道颜色</div>
      <div className="track-color-grid">
        {TRACK_COLORS.map((color) => (
          <button
            key={color.value}
            className={
              track.color === color.value
                ? "track-color-swatch track-color-swatch--active"
                : "track-color-swatch"
            }
            style={{ background: color.value }}
            aria-label={color.label}
            title={color.label}
            onClick={() => {
              setTrackColor(track.id, color.value);
              onClose();
            }}
          />
        ))}
      </div>
      <button
        className="track-context-menu__item track-menu-danger"
        onClick={removeTrack}
      >
        <Trash2 size={13} strokeWidth={1.8} />
        删除音轨
      </button>
    </div>,
    document.body,
  );
}
