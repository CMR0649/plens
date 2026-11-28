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
import { inputState } from "./inputState";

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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && !isEditableTarget(event.target)) {
        inputState.spacePressed = true;
        event.preventDefault();
        return;
      }

      if (isEditableTarget(event.target)) {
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

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        inputState.spacePressed = false;
      }
    };

    const onBlur = () => {
      inputState.spacePressed = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}
