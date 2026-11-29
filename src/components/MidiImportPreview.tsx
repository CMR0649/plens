import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "react-aria-components";
import type { MidiPreview } from "../midi/types";
import {
  formatChannels,
  formatDroppedStats,
} from "../project/fileActions";
import "./MidiImportPreview.css";

interface MidiImportPreviewProps {
  preview: MidiPreview;
  mode: "open" | "import";
  targetPpq: number;
  onConfirm: (selected: number[]) => void;
  onCancel: () => void;
}

export function MidiImportPreview({
  preview,
  mode,
  targetPpq,
  onConfirm,
  onCancel,
}: MidiImportPreviewProps) {
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(preview.tracks.map((track) => track.sourceIndex)),
  );
  const ordered = useMemo(
    () => [...preview.tracks].sort((a, b) => a.sourceIndex - b.sourceIndex),
    [preview.tracks],
  );

  const toggle = (index: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  return createPortal(
    <div className="modal-backdrop" role="presentation">
      <div
        className="midi-preview"
        role="dialog"
        aria-modal="true"
        aria-label={mode === "open" ? "打开 MIDI" : "导入 MIDI"}
      >
        <div className="midi-preview__header">
          <div>
            <div className="midi-preview__title">
              {mode === "open" ? "打开 MIDI" : "导入 MIDI"}
            </div>
            <div className="midi-preview__file">{preview.name}</div>
          </div>
          <div className="midi-preview__meta">
            FORMAT {preview.format} · PPQ {preview.division}
            {mode === "import" && preview.division !== targetPpq
              ? ` → ${targetPpq}`
              : ""}
          </div>
        </div>

        <div className="midi-preview__notice">
          {mode === "open"
            ? "将替换当前工程；只导入勾选的 track。"
            : "将追加到当前工程；保留当前 tempo map。"}
        </div>

        {preview.tempoEvents.length > 0 ? (
          <div className="midi-preview__summary">
            tempo 事件 {preview.tempoEvents.length} 个
            {mode === "import" ? "（追加时不应用）" : ""}
          </div>
        ) : null}

        {preview.dropped.length > 0 ? (
          <div className="midi-preview__dropped">
            丢弃：{formatDroppedStats(preview.dropped)}
          </div>
        ) : null}

        <div className="midi-preview__tracks">
          {ordered.map((track) => (
            <label
              key={track.sourceIndex}
              className={
                selected.has(track.sourceIndex)
                  ? "midi-preview__track midi-preview__track--selected"
                  : "midi-preview__track"
              }
            >
              <input
                type="checkbox"
                checked={selected.has(track.sourceIndex)}
                onChange={() => toggle(track.sourceIndex)}
              />
              <span className="midi-preview__track-main">
                <span className="midi-preview__track-name">
                  {track.name}
                </span>
                <span className="midi-preview__track-meta">
                  {track.noteCount} notes
                  {track.channels.length > 0
                    ? ` · ${formatChannels(track.channels)}`
                    : ""}
                </span>
                {track.dropped.length > 0 ||
                track.unmatchedOff > 0 ||
                track.unmatchedOn > 0 ? (
                  <span className="midi-preview__track-warn">
                    {track.dropped.length > 0
                      ? `丢弃 ${formatDroppedStats(track.dropped)}`
                      : ""}
                    {track.unmatchedOff > 0
                      ? ` · 未配对 off ${track.unmatchedOff}`
                      : ""}
                    {track.unmatchedOn > 0
                      ? ` · 未配对 on ${track.unmatchedOn}`
                      : ""}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </div>

        {preview.warnings.length > 0 ? (
          <div className="midi-preview__warnings">
            {preview.warnings.map((warning) => (
              <div key={warning}>{warning}</div>
            ))}
          </div>
        ) : null}

        <div className="midi-preview__actions">
          <Button className="modal-button" onPress={onCancel}>
            取消
          </Button>
          <Button
            className="modal-button modal-button--primary"
            isDisabled={selected.size === 0}
            onPress={() => onConfirm([...selected])}
          >
            确认导入
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
