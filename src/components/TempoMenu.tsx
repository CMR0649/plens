import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "react-aria-components";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { formatBarBeatTick, tempoAtTick } from "../editor/time";
import "./TempoMenu.css";

export function TempoMenu() {
  const menu = useUiStore((state) => state.tempoMenu);
  const close = useUiStore((state) => state.closeTempoMenu);
  const project = useProjectStore((state) => state.project);
  const addTempoEvent = useProjectStore((state) => state.addTempoEvent);
  const [bpm, setBpm] = useState("120");

  useEffect(() => {
    if (menu) {
      setBpm(String(Math.round(tempoAtTick(project.tempoMap, menu.tick))));
    }
  }, [menu, project.tempoMap]);

  useEffect(() => {
    if (!menu) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".tempo-menu")) {
        close();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [menu, close]);

  if (!menu) {
    return null;
  }

  const existing = project.tempoMap.some((event) => event.tick === menu.tick);
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - 248));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - 180));

  const submit = () => {
    const value = Number(bpm);
    if (!Number.isFinite(value)) {
      return;
    }
    addTempoEvent(menu.tick, Math.min(300, Math.max(20, Math.round(value))));
    close();
  };

  return createPortal(
    <div
      className="tempo-menu"
      style={{ left, top }}
      role="dialog"
      aria-label="Tempo 事件"
    >
      <div className="tempo-menu__title">
        {existing ? "更新 Tempo" : "添加 Tempo"}
      </div>
      <div className="tempo-menu__position">
        {formatBarBeatTick(menu.tick, project.ppq, project.timeSignature)}
      </div>
      <label className="tempo-menu__field">
        <span>BPM</span>
        <input
          type="number"
          min={20}
          max={300}
          step={1}
          value={bpm}
          autoFocus
          onChange={(event) => setBpm(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              submit();
            }
          }}
        />
      </label>
      <div className="tempo-menu__actions">
        <Button className="tempo-menu__button" onPress={close}>
          取消
        </Button>
        <Button
          className="tempo-menu__button tempo-menu__button--primary"
          onPress={submit}
        >
          {existing ? "更新" : "添加"}
        </Button>
      </div>
    </div>,
    document.body,
  );
}
