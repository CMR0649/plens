import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useUiStore } from "../state/uiStore";
import { useProjectStore } from "../state/projectStore";
import { dbToGain, formatDb, formatPan, gainToDb } from "../audio/levels";
import { Inspector } from "./Inspector";
import { MixSlider } from "./MixSlider";
import { TRACK_COLORS } from "./trackColors";
import "./TrackInspector.css";

export function TrackInspector() {
  const open = useUiStore((state) => state.inspectorOpen);
  const toggle = useUiStore((state) => state.toggleInspector);
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const track = useProjectStore((state) =>
    state.project.tracks.find((entry) => entry.id === selectedTrackId),
  );
  const setGain = useProjectStore((state) => state.setTrackGain);
  const setPan = useProjectStore((state) => state.setTrackPan);
  const setColor = useProjectStore((state) => state.setTrackColor);
  const toggleMute = useProjectStore((state) => state.toggleTrackMute);
  const toggleSolo = useProjectStore((state) => state.toggleTrackSolo);

  if (!open) {
    return null;
  }

  return createPortal(
    <div className="inspector-overlay" role="presentation">
      <div
        className="inspector-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="轨道属性"
      >
        <div className="inspector-drawer__header">
          <span>轨道属性</span>
          <button
            className="inspector-drawer__close"
            aria-label="关闭轨道属性"
            onClick={() => toggle(false)}
          >
            <X size={14} strokeWidth={1.8} />
          </button>
        </div>
        <div className="inspector-drawer__content">
          {track ? (
            <div className="track-properties">
              <div className="track-properties__name">{track.name}</div>
              <div className="track-properties__type">
                {track.kind === "midi" ? "MIDI 轨" : "音频轨"}
              </div>
              <div className="track-properties__colors">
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
                <span className="track-properties__value">
                  {formatDb(track.gain)} dB
                </span>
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
                <span className="track-properties__value">
                  {formatPan(track.pan)}
                </span>
              </div>
              <div className="track-properties__toggles">
                <button
                  className={track.mute ? "property-toggle property-toggle--on" : "property-toggle"}
                  onClick={() => toggleMute(track.id)}
                >
                  Mute
                </button>
                <button
                  className={track.solo ? "property-toggle property-toggle--on" : "property-toggle"}
                  onClick={() => toggleSolo(track.id)}
                >
                  Solo
                </button>
              </div>
            </div>
          ) : null}
          <Inspector />
        </div>
      </div>
    </div>,
    document.body,
  );
}
