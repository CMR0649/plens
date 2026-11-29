import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AudioWaveform, Music2 } from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { openAudioFilesDialog } from "../audio/importAudio";
import "./TrackContextMenu.css";

interface TrackAddMenuProps {
  x: number;
  y: number;
  onClose: () => void;
}

export function TrackAddMenu({ x, y, onClose }: TrackAddMenuProps) {
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".track-add-menu")) {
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

  const left = Math.max(8, Math.min(x, window.innerWidth - 248));
  const top = Math.max(8, Math.min(y, window.innerHeight - 150));

  return createPortal(
    <div
      className="track-context-menu track-add-menu"
      style={{ left, top }}
      role="menu"
    >
      <div className="track-context-menu__title">添加音轨</div>
      <button
        className="track-context-menu__item"
        onClick={() => {
          const id = useProjectStore.getState().addEmptyMidiTrack();
          useUiStore.getState().setSelectedTrack(id);
          useUiStore.getState().setStatusMessage("已新建音轨");
          onClose();
        }}
      >
        <Music2 size={13} strokeWidth={1.8} />
        新建音轨
      </button>
      <button
        className="track-context-menu__item"
        onClick={() => {
          onClose();
          void openAudioFilesDialog();
        }}
      >
        <AudioWaveform size={13} strokeWidth={1.8} />
        新建伴奏轨
      </button>
    </div>,
    document.body,
  );
}
