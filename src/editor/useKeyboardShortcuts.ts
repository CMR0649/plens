import { useEffect } from "react";
import { useUiStore } from "../state/uiStore";
import {
  copySelection,
  cutSelection,
  deleteSelection,
  pasteClipboard,
  quantizeSelection,
  redoProject,
  selectAll,
  undoProject,
} from "./commands";
import { audioEngine } from "../audio/engine";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    let lastAltAt = 0;

    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        if (event.repeat) {
          return;
        }
        if (useUiStore.getState().isPlaying) {
          audioEngine.pause();
        } else {
          audioEngine.play();
        }
        return;
      }

      if (
        event.key === "Alt" ||
        event.code === "AltLeft" ||
        event.code === "AltRight"
      ) {
        if (event.repeat) {
          return;
        }
        const now = performance.now();
        if (now - lastAltAt < 650) {
          event.preventDefault();
          lastAltAt = 0;
          audioEngine.seek(audioEngine.getLastStartTick());
        } else {
          lastAltAt = now;
        }
        return;
      }

      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (ctrl && key === "a") {
        event.preventDefault();
        selectAll();
        return;
      }

      if (ctrl && key === "c") {
        event.preventDefault();
        copySelection();
        return;
      }

      if (ctrl && key === "x") {
        event.preventDefault();
        cutSelection();
        return;
      }

      if (ctrl && key === "v") {
        event.preventDefault();
        pasteClipboard();
        return;
      }

      if (ctrl && key === "q") {
        event.preventDefault();
        quantizeSelection();
        return;
      }

      if (ctrl && key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          redoProject();
        } else {
          undoProject();
        }
        return;
      }

      if (ctrl && key === "y") {
        event.preventDefault();
        redoProject();
        return;
      }

      if (key === "delete" || key === "backspace") {
        event.preventDefault();
        deleteSelection();
        return;
      }

      if (key === "home") {
        event.preventDefault();
        useUiStore.getState().resetViewport();
      }
    };

    const onBlur = () => {
      lastAltAt = 0;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}
