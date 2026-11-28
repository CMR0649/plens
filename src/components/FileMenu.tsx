import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "react-aria-components";
import {
  Download,
  FileMusic,
  FolderOpen,
  Save,
  Upload,
} from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { inspectMidiFile } from "../ipc/midi";
import type { MidiExportIssue, MidiPreview } from "../midi/types";
import {
  exportMidiToPath,
  importMidiToProject,
  isTauriRuntime,
  loadProjectFromPath,
  pickMidiFile,
  pickMidiSavePath,
  pickProjectFile,
  pickProjectSavePath,
  saveProjectToPath,
} from "../project/fileActions";
import { MidiImportPreview } from "./MidiImportPreview";
import "./FileMenu.css";

type PreviewState = {
  path: string;
  mode: "open" | "import";
  preview: MidiPreview;
};

function SaveProjectDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: (embedAudio: boolean) => void;
}) {
  const [embed, setEmbed] = useState(true);

  return createPortal(
    <div className="modal-backdrop">
      <div className="file-dialog" role="dialog" aria-modal="true">
        <div className="file-dialog__title">保存 PitchLens 工程</div>
        <label className="file-dialog__check">
          <input
            type="checkbox"
            checked={embed}
            onChange={(event) => setEmbed(event.currentTarget.checked)}
          />
          嵌入音频文件
        </label>
        <div className="file-dialog__hint">
          不嵌入时工程只保存音频路径；换机或移动文件后可能找不到音频。
        </div>
        <div className="file-dialog__actions">
          <Button className="modal-button" onPress={onCancel}>
            取消
          </Button>
          <Button
            className="modal-button modal-button--primary"
            onPress={() => onConfirm(embed)}
          >
            保存…
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ExportIssues({
  issues,
  onClose,
}: {
  issues: MidiExportIssue[];
  onClose: () => void;
}) {
  return createPortal(
    <div className="modal-backdrop">
      <div className="file-dialog file-dialog--wide" role="dialog" aria-modal="true">
        <div className="file-dialog__title">MIDI 导出被拒绝</div>
        <div className="file-dialog__hint">
          请先修正以下数据，再重新导出。
        </div>
        <div className="file-issues">
          {issues.map((issue, index) => (
            <div key={`${issue.trackId}-${issue.noteId}-${index}`}>
              {issue.trackName || "工程"} · {issue.noteId || issue.field}：
              {issue.message}
            </div>
          ))}
        </div>
        <div className="file-dialog__actions">
          <Button className="modal-button" onPress={onClose}>
            关闭
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function FileMenu() {
  const project = useProjectStore((state) => state.project);
  const setErrorMessage = useUiStore((state) => state.setErrorMessage);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [saveDialog, setSaveDialog] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [issues, setIssues] = useState<MidiExportIssue[] | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".file-menu")) {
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

  const withError = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const openMidi = (mode: "open" | "import") => {
    setOpen(false);
    void withError(async () => {
      const path = await pickMidiFile();
      if (!path) {
        return;
      }
      const midiPreview = await inspectMidiFile(path);
      setPreview({ path, mode, preview: midiPreview });
    });
  };

  return (
    <div className="file-menu-trigger" ref={triggerRef}>
      <Button
        className="transport-button transport-button--file"
        aria-label="文件"
        aria-expanded={open}
        onPress={() => {
          const rect = triggerRef.current?.getBoundingClientRect();
          setPosition({
            top: (rect?.bottom ?? 0) + 6,
            left: rect?.left ?? 0,
          });
          setOpen((value) => !value);
        }}
      >
        <FolderOpen size={16} strokeWidth={1.8} />
      </Button>

      {open
        ? createPortal(
            <div
              className="file-menu"
              style={{ top: position.top, left: position.left }}
              role="menu"
            >
              <button
                className="file-menu__item"
                onClick={() => {
                  setOpen(false);
                  void withError(async () => {
                    const path = await pickProjectFile();
                    if (path) {
                      await loadProjectFromPath(path);
                    }
                  });
                }}
              >
                <FolderOpen size={14} />
                打开工程…
              </button>
              <button
                className="file-menu__item"
                onClick={() => {
                  setOpen(false);
                  if (!isTauriRuntime()) {
                    return;
                  }
                  setSaveDialog(true);
                }}
              >
                <Save size={14} />
                保存工程…
              </button>
              <div className="file-menu__separator" />
              <button
                className="file-menu__item"
                onClick={() => openMidi("open")}
              >
                <FileMusic size={14} />
                打开 MIDI…
              </button>
              <button
                className="file-menu__item"
                onClick={() => openMidi("import")}
              >
                <Upload size={14} />
                导入 MIDI…
              </button>
              <button
                className="file-menu__item"
                onClick={() => {
                  setOpen(false);
                  void withError(async () => {
                    const path = await pickMidiSavePath(project.title);
                    if (!path) {
                      return;
                    }
                    const outcome = await exportMidiToPath(path, project);
                    if (!outcome.saved) {
                      setIssues(outcome.issues);
                    } else if (outcome.warnings.length > 0) {
                      useUiStore
                        .getState()
                        .setStatusMessage(outcome.warnings.join("；"));
                    }
                  });
                }}
              >
                <Download size={14} />
                导出 MIDI…
              </button>
            </div>,
            document.body,
          )
        : null}

      {saveDialog ? (
        <SaveProjectDialog
          onCancel={() => setSaveDialog(false)}
          onConfirm={(embed) => {
            setSaveDialog(false);
            void withError(async () => {
              const path = await pickProjectSavePath(project.title);
              if (path) {
                await saveProjectToPath(path, project, embed);
              }
            });
          }}
        />
      ) : null}

      {preview ? (
        <MidiImportPreview
          preview={preview.preview}
          mode={preview.mode}
          targetPpq={project.ppq}
          onCancel={() => setPreview(null)}
          onConfirm={(selected) => {
            const current = preview;
            setPreview(null);
            void withError(async () => {
              await importMidiToProject(
                current.path,
                selected,
                current.mode,
              );
            });
          }}
        />
      ) : null}

      {issues ? (
        <ExportIssues issues={issues} onClose={() => setIssues(null)} />
      ) : null}
    </div>
  );
}
