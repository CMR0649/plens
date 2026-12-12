import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "react-aria-components";
import { Check } from "lucide-react";
import { useStore } from "zustand";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { audioEngine } from "../audio/engine";
import {
  redoProject,
  undoProject,
} from "../editor/commands";
import { openAudioFilesDialog } from "../audio/importAudio";
import { FileMenu } from "./FileMenu";
import "./MenuBar.css";

interface MenuItem {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  action: () => void;
}

function ProjectTitle() {
  const title = useProjectStore((state) => state.project.title);
  const setTitle = useProjectStore((state) => state.setTitle);
  const [draft, setDraft] = useState(title);

  useEffect(() => setDraft(title), [title]);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) {
      return;
    }
    try {
      void getCurrentWindow()
        .setTitle(`PitchLens - ${title}`)
        .catch(() => {});
    } catch {
      // 浏览器预览没有窗口 API。
    }
  }, [title]);

  return (
    <input
      className="menubar-title"
      aria-label="工程名"
      value={draft}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={() => setTitle(draft.trim() || "未命名工程")}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
        if (event.key === "Escape") {
          setDraft(title);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function DropdownMenu({
  label,
  items,
}: {
  label: string;
  items: MenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".menubar-dropdown")) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menubar-menu" ref={ref}>
      <Button
        className="menubar-item"
        aria-expanded={open}
        onPress={() => {
          const rect = ref.current?.getBoundingClientRect();
          setPosition({
            top: (rect?.bottom ?? 0) - 1,
            left: rect?.left ?? 0,
          });
          setOpen((value) => !value);
        }}
      >
        {label}
      </Button>
      {open
        ? createPortal(
            <div
              className="menubar-dropdown"
              style={{ top: position.top, left: position.left }}
              role="menu"
            >
              {items.map((item) => (
                <button
                  key={item.label}
                  className="menubar-dropdown__item"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.action();
                  }}
                >
                  <span>{item.label}</span>
                  <span className="menubar-dropdown__trailing">
                    {item.checked ? (
                      <Check className="menubar-dropdown__check" size={13} />
                    ) : null}
                    {item.shortcut ? (
                      <span className="menubar-dropdown__shortcut">
                        {item.shortcut}
                      </span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function MenuBar() {
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const toggleInspector = useUiStore((state) => state.toggleInspector);
  const ghostNotesVisible = useUiStore((state) => state.ghostNotesVisible);
  const toggleGhostNotes = useUiStore((state) => state.toggleGhostNotes);
  const loopEnabled = useUiStore((state) => state.loopEnabled);
  const metronomeEnabled = useUiStore((state) => state.metronomeEnabled);
  const setSettingsOpen = useUiStore((state) => state.setSettingsOpen);
  const aboutOpen = useUiStore((state) => state.aboutOpen);
  const setAboutOpen = useUiStore((state) => state.setAboutOpen);
  const setErrorMessage = useUiStore((state) => state.setErrorMessage);
  const canUndo = useStore(
    useProjectStore.temporal,
    (state) => state.pastStates.length > 0,
  );
  const canRedo = useStore(
    useProjectStore.temporal,
    (state) => state.futureStates.length > 0,
  );
  const project = useProjectStore((state) => state.project);
  const selectedTrack = project.tracks.find(
    (track) => track.id === selectedTrackId,
  );

  const editItems: MenuItem[] = [
    { label: "撤销", shortcut: "Ctrl+Z", disabled: !canUndo, action: undoProject },
    {
      label: "重做",
      shortcut: "Ctrl+Shift+Z",
      disabled: !canRedo,
      action: redoProject,
    },
    { label: "全选音符", shortcut: "Ctrl+A", action: () => {
      const ui = useUiStore.getState();
      const track = project.tracks.find((entry) => entry.id === ui.selectedTrackId);
      if (track?.kind === "midi") {
        ui.setSelection(track.notes.map((note) => note.id));
      }
    } },
    { label: "删除选中音符", shortcut: "Del", action: () => {
      const ui = useUiStore.getState();
      const track = project.tracks.find((entry) => entry.id === ui.selectedTrackId);
      if (track?.kind === "midi") {
        useProjectStore.getState().deleteNotes(track.id, ui.selectedNoteIds);
        ui.clearSelection();
      }
    } },
  ];

  return (
    <header className="menubar">
      <div className="menubar__left">
        <FileMenu />
        <DropdownMenu label="编辑" items={editItems} />
        <DropdownMenu
          label="查看"
          items={[
            {
              label: ghostNotesVisible ? "隐藏其他轨音符" : "显示其他轨音符",
              action: toggleGhostNotes,
            },
            {
              label: "工程属性",
              disabled: !selectedTrack,
              action: () => toggleInspector(true),
            },
          ]}
        />
        <DropdownMenu
          label="走带"
          items={[
            { label: "播放", shortcut: "Space", action: () => audioEngine.play() },
            { label: "暂停", action: () => audioEngine.pause() },
            { label: "停止", action: () => audioEngine.stop() },
            {
              label: "循环播放",
              checked: loopEnabled,
              action: () => audioEngine.toggleLoop(),
            },
            {
              label: "节拍器",
              checked: metronomeEnabled,
              action: () => useUiStore.getState().toggleMetronome(),
            },
          ]}
        />
        <DropdownMenu
          label="音轨"
          items={[
            {
              label: "新建音轨",
              action: () => {
                const id = useProjectStore.getState().addEmptyMidiTrack();
                useUiStore.getState().setSelectedTrack(id);
                setErrorMessage(null);
              },
            },
            {
              label: "新建伴奏轨",
              action: () => {
                void openAudioFilesDialog().catch((error: unknown) => {
                  setErrorMessage(String(error));
                });
              },
            },
            {
              label: "导入音频…",
              action: () => {
                void openAudioFilesDialog().catch((error: unknown) => {
                  setErrorMessage(String(error));
                });
              },
            },
            {
              label: "轨道属性",
              disabled: !selectedTrack,
              action: () => toggleInspector(true),
            },
          ]}
        />
        <DropdownMenu
          label="设置"
          items={[
            {
              label: "设置…",
              action: () => setSettingsOpen(true),
            },
          ]}
        />
        <DropdownMenu
          label="帮助"
          items={[{ label: "关于 PitchLens", action: () => setAboutOpen(true) }]}
        />
      </div>
      <ProjectTitle />
      {aboutOpen ? (
        <AboutDialog onClose={() => setAboutOpen(false)} />
      ) : null}
    </header>
  );
}

function AboutDialog({ onClose }: { onClose: () => void }) {
  return createPortal(
    <div className="modal-backdrop" role="presentation">
      <div className="about-dialog" role="dialog" aria-modal="true">
        <div className="about-dialog__title">PitchLens</div>
        <div className="about-dialog__line">多轨 MIDI 编辑与频谱扒谱辅助</div>
        <div className="about-dialog__line">v0.1.0 · 开源扒谱辅助工具</div>
        <div className="about-dialog__actions">
          <button className="modal-button" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
