import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { previewPitch } from "../audio/previewSynth";
import { clamp } from "../editor/geometry";
import "./Inspector.css";

interface InspectorFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}

function InspectorField({
  label,
  value,
  min,
  max,
  onCommit,
}: InspectorFieldProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);

    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }

    const next = clamp(Math.round(parsed), min, max);
    setDraft(String(next));
    onCommit(next);
  };

  return (
    <label className="inspector-field">
      <span className="inspector-field__label">{label}</span>
      <input
        className="inspector-field__input"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }

          if (event.key === "Escape") {
            setDraft(String(value));
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function Inspector() {
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const selectedNoteIds = useUiStore((state) => state.selectedNoteIds);
  const track = useProjectStore((state) =>
    state.project.tracks.find((entry) => entry.id === selectedTrackId),
  );
  const updateNotes = useProjectStore((state) => state.updateNotes);

  const selectedNote =
    selectedNoteIds.length === 1 && track?.kind === "midi"
      ? track.notes.find((note) => note.id === selectedNoteIds[0])
      : undefined;

  const commit = (patch: {
    midi?: number;
    startTick?: number;
    durationTick?: number;
    velocity?: number;
  }) => {
    if (!track || !selectedNote) {
      return;
    }

    updateNotes(track.id, [{ id: selectedNote.id, patch }]);

    if (patch.midi !== undefined) {
      previewPitch(patch.midi, selectedNote.velocity, 150);
    }
  };

  return (
    <aside className="inspector" aria-label="检查器">
      <div className="panel-header">
        <span className="panel-header__title">检查器</span>
      </div>

      <div className="inspector__body">
        {selectedNote ? (
          <div className="inspector__fields">
            <InspectorField
              label="音高"
              value={selectedNote.midi}
              min={0}
              max={127}
              onCommit={(midi) => commit({ midi })}
            />
            <InspectorField
              label="起点"
              value={selectedNote.startTick}
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              onCommit={(startTick) => commit({ startTick })}
            />
            <InspectorField
              label="时值"
              value={selectedNote.durationTick}
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              onCommit={(durationTick) => commit({ durationTick })}
            />
            <InspectorField
              label="力度"
              value={selectedNote.velocity}
              min={1}
              max={127}
              onCommit={(velocity) => commit({ velocity })}
            />
          </div>
        ) : selectedNoteIds.length > 1 ? (
          <div className="inspector__count">
            {selectedNoteIds.length} 个音符
          </div>
        ) : (
          <div className="inspector__empty" aria-hidden="true">
            <SlidersHorizontal size={18} strokeWidth={1.6} />
          </div>
        )}
      </div>
    </aside>
  );
}
