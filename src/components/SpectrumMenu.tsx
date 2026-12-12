import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, EyeOff, Link2, SlidersHorizontal, Trash2, Unlink } from "lucide-react";
import type { Track } from "../types";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { useSpectrumSettings } from "../spectrum/settingsStore";
import { useSpectrumData } from "../spectrum/dataStore";
import { TRACK_COLORS } from "./trackColors";
import "./TrackContextMenu.css";
import "./SpectrumMenu.css";

interface SpectrumMenuProps {
  audio: Track;
  midiTracks: Track[];
  x: number;
  y: number;
  onClose: () => void;
}

export function SpectrumMenu({
  audio,
  midiTracks,
  x,
  y,
  onClose,
}: SpectrumMenuProps) {
  const activeAudioTrackId = useSpectrumSettings(
    (state) => state.activeAudioTrackId,
  );
  const setActiveAudioTrackId = useSpectrumSettings(
    (state) => state.setActiveAudioTrackId,
  );
  const bindAudioTrack = useProjectStore((state) => state.bindAudioTrack);
  const setTrackColor = useProjectStore((state) => state.setTrackColor);
  const deleteTrack = useProjectStore((state) => state.deleteTrack);
  const toggleInspector = useUiStore((state) => state.toggleInspector);
  const isActive = activeAudioTrackId === audio.id;
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const boundTrackId = audio.boundTrackId;

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".spectrum-menu")) {
        onClose();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const left = Math.max(8, Math.min(x, window.innerWidth - 244));
  const top = Math.max(8, Math.min(y, window.innerHeight - 260));

  const ensureFor = (target: string) => {
    const project = useProjectStore.getState().project;
    const fresh = project.tracks.find((track) => track.id === audio.id);
    if (!fresh?.audio) {
      return;
    }

    if (!fresh.boundTrackId) {
      bindAudioTrack(audio.id, target);
    }
    setActiveAudioTrackId(audio.id);
    useUiStore.getState().setSelectedTrack(target);
    void useSpectrumData.getState().ensureSpectrum(fresh.audio.hash);
  };

  const toggleVisible = () => {
    if (isActive) {
      setActiveAudioTrackId(null);
      onClose();
      return;
    }

    if (!audio.audio) {
      return;
    }

    const target =
      midiTracks.find((track) => track.id === selectedTrackId)?.id ??
      midiTracks[0]?.id;
    if (!target) {
      useUiStore
        .getState()
        .setErrorMessage("没有可绑定的 MIDI 轨，无法显示频谱");
      onClose();
      return;
    }

    ensureFor(target);
    onClose();
  };

  const bindTo = (target: string | null) => {
    bindAudioTrack(audio.id, target);

    if (isActive) {
      if (!target) {
        setActiveAudioTrackId(null);
      } else {
        useUiStore.getState().setSelectedTrack(target);
        if (audio.audio) {
          void useSpectrumData.getState().ensureSpectrum(audio.audio.hash);
        }
      }
    }

    onClose();
  };

  const removeTrack = () => {
    const project = useProjectStore.getState().project;
    const remaining = project.tracks.filter((entry) => entry.id !== audio.id);
    if (useSpectrumSettings.getState().activeAudioTrackId === audio.id) {
      setActiveAudioTrackId(null);
    }
    deleteTrack(audio.id);
    if (useUiStore.getState().selectedTrackId === audio.id) {
      useUiStore.getState().setSelectedTrack(remaining[0]?.id ?? "");
    }
    onClose();
  };

  return createPortal(
    <div
      className="spectrum-menu"
      style={{ left, top }}
      role="menu"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="spectrum-menu__title">{audio.name}</div>

      <button
        className="spectrum-menu__item"
        role="menuitem"
        onClick={() => {
          toggleInspector(true);
          onClose();
        }}
      >
        <SlidersHorizontal size={14} strokeWidth={1.8} />
        轨道属性
      </button>

      <div className="spectrum-menu__label">轨道颜色</div>
      <div className="track-color-grid">
        {TRACK_COLORS.map((color) => (
          <button
            key={color.value}
            className={
              audio.color === color.value
                ? "track-color-swatch track-color-swatch--active"
                : "track-color-swatch"
            }
            style={{ background: color.value }}
            aria-label={color.label}
            title={color.label}
            onClick={() => {
              setTrackColor(audio.id, color.value);
              onClose();
            }}
          />
        ))}
      </div>

      <button
        className="spectrum-menu__item"
        role="menuitem"
        onClick={toggleVisible}
      >
        {isActive ? (
          <EyeOff size={14} strokeWidth={1.8} />
        ) : (
          <Eye size={14} strokeWidth={1.8} />
        )}
        {isActive ? "隐藏频谱" : "显示频谱"}
      </button>

      <div className="spectrum-menu__separator" />
      <div className="spectrum-menu__label">绑定到音符轨</div>

      <button
        className={
          boundTrackId === undefined
            ? "spectrum-menu__item spectrum-menu__item--checked"
            : "spectrum-menu__item"
        }
        role="menuitemradio"
        aria-checked={boundTrackId === undefined}
        onClick={() => bindTo(null)}
      >
        <Unlink size={14} strokeWidth={1.8} />
        不绑定
        {boundTrackId === undefined ? (
          <Check className="spectrum-menu__check" size={13} />
        ) : null}
      </button>

      {midiTracks.map((track) => (
        <button
          key={track.id}
          className={
            boundTrackId === track.id
              ? "spectrum-menu__item spectrum-menu__item--checked"
              : "spectrum-menu__item"
          }
          role="menuitemradio"
          aria-checked={boundTrackId === track.id}
          onClick={() => bindTo(track.id)}
        >
          <Link2 size={14} strokeWidth={1.8} />
          <span className="spectrum-menu__track-name">{track.name}</span>
          {boundTrackId === track.id ? (
            <Check className="spectrum-menu__check" size={13} />
          ) : null}
        </button>
      ))}

      {midiTracks.length === 0 ? (
        <div className="spectrum-menu__empty">没有 MIDI 轨</div>
      ) : null}

      <div className="spectrum-menu__separator" />
      <button
        className="spectrum-menu__item spectrum-menu__item--danger"
        role="menuitem"
        onClick={removeTrack}
      >
        <Trash2 size={14} strokeWidth={1.8} />
        删除音轨
      </button>
    </div>,
    document.body,
  );
}
