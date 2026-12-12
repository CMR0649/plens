import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2, X } from "lucide-react";
import { useUiStore } from "../state/uiStore";
import { useProjectStore } from "../state/projectStore";
import { dbToGain, formatDb, formatPan, gainToDb } from "../audio/levels";
import { Inspector } from "./Inspector";
import { MixSlider } from "./MixSlider";
import { TRACK_COLORS } from "./trackColors";
import "./TrackInspector.css";

/** 轨道属性：以右键菜单样式的浮层呈现（与轨道右键菜单一致）。 */
export function TrackInspector() {
  const open = useUiStore((state) => state.inspectorOpen);
  const setOpen = useUiStore((state) => state.toggleInspector);
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const project = useProjectStore((state) => state.project);
  const track = project.tracks.find((entry) => entry.id === selectedTrackId);
  const setGain = useProjectStore((state) => state.setTrackGain);
  const setPan = useProjectStore((state) => state.setTrackPan);
  const setColor = useProjectStore((state) => state.setTrackColor);
  const toggleMute = useProjectStore((state) => state.toggleTrackMute);
  const toggleSolo = useProjectStore((state) => state.toggleTrackSolo);
  const deleteTrack = useProjectStore((state) => state.deleteTrack);

  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    const row = document.querySelector(
      ".track-row--selected",
    ) as HTMLElement | null;
    const rect = row?.getBoundingClientRect();
    const box = ref.current?.getBoundingClientRect();
    const width = box?.width ?? 268;
    const height = box?.height ?? 380;
    let left = rect ? rect.right + 8 : window.innerWidth - width - 16;
    let top = rect ? rect.top : 96;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
    setPos({ left, top });
  }, [open, selectedTrackId, track?.id]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".track-context-menu")) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  if (!open || !track) {
    return null;
  }

  const removeTrack = () => {
    const remaining = project.tracks.filter((entry) => entry.id !== track.id);
    deleteTrack(track.id);
    if (selectedTrackId === track.id) {
      setSelectedTrack(remaining[0]?.id ?? "");
    }
    setOpen(false);
  };

  return createPortal(
    <div
      ref={ref}
      className="track-context-menu track-info-menu"
      style={{ left: pos.left, top: pos.top }}
      role="dialog"
      aria-label="轨道属性"
    >
      <div className="track-info-menu__head">
        <span className="track-info-menu__title">{track.name}</span>
        <span className="track-info-menu__type">
          {track.kind === "midi" ? "MIDI 轨" : "音频轨"}
        </span>
        <button
          className="track-info-menu__close"
          aria-label="关闭轨道属性"
          onClick={() => setOpen(false)}
        >
          <X size={13} strokeWidth={1.8} />
        </button>
      </div>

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
            onClick={() => setColor(track.id, color.value)}
          />
        ))}
      </div>

      <div className="track-info-menu__mix">
        <div className="track-properties__row">
          <span>音量</span>
          <MixSlider
            min={-24}
            max={6}
            step={0.1}
            value={Math.max(-24, Math.min(6, gainToDb(track.gain)))}
            ariaLabel="轨道音量"
            onChange={(db) => setGain(track.id, dbToGain(db))}
          />
          <span className="track-properties__value">{formatDb(track.gain)}</span>
        </div>
        <div className="track-properties__row">
          <span>声像</span>
          <MixSlider
            min={-1}
            max={1}
            step={0.01}
            value={track.pan}
            filled={false}
            ariaLabel="轨道声像"
            onChange={(pan) => setPan(track.id, pan)}
          />
          <span className="track-properties__value">{formatPan(track.pan)}</span>
        </div>
        <div className="track-properties__toggles">
          <button
            className={
              track.mute ? "property-toggle property-toggle--on" : "property-toggle"
            }
            onClick={() => toggleMute(track.id)}
          >
            Mute
          </button>
          <button
            className={
              track.solo ? "property-toggle property-toggle--on" : "property-toggle"
            }
            onClick={() => toggleSolo(track.id)}
          >
            Solo
          </button>
        </div>
      </div>

      <button
        className="track-context-menu__item track-info-menu__danger"
        onClick={removeTrack}
      >
        <Trash2 size={13} strokeWidth={1.8} />
        删除音轨
      </button>

      <div className="track-info-menu__inspector">
        <Inspector />
      </div>
    </div>,
    document.body,
  );
}
