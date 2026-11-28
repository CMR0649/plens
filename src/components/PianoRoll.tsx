import { useStore } from "zustand";
import {
  Button,
  Disclosure,
  DisclosurePanel,
} from "react-aria-components";
import {
  ChevronDown,
  ChevronUp,
  Ghost,
  Redo2,
  Undo2,
} from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { SNAP_OPTIONS, type SnapId } from "../editor/snap";
import {
  quantizeSelection,
  redoProject,
  undoProject,
} from "../editor/commands";
import { CompactSelect } from "./CompactSelect";
import { PianoRollCanvas } from "./PianoRollCanvas";
import { SpectrumSettings } from "./SpectrumSettings";
import "./PianoRoll.css";

const SNAP_SELECT_OPTIONS = SNAP_OPTIONS.map((option) => ({
  id: option.id,
  label: option.label,
}));

export function PianoRoll() {
  const collapsed = useUiStore((state) => state.pianoRollCollapsed);
  const setCollapsed = useUiStore((state) => state.setPianoRollCollapsed);
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const snap = useUiStore((state) => state.snap);
  const setSnap = useUiStore((state) => state.setSnap);
  const ghostNotesVisible = useUiStore(
    (state) => state.ghostNotesVisible,
  );
  const toggleGhostNotes = useUiStore(
    (state) => state.toggleGhostNotes,
  );
  const selectedNoteCount = useUiStore(
    (state) => state.selectedNoteIds.length,
  );
  const activeTrackName = useProjectStore((state) => {
    const track = state.project.tracks.find(
      (entry) => entry.id === selectedTrackId,
    );
    return track?.name ?? "";
  });
  const canUndo = useStore(
    useProjectStore.temporal,
    (state) => state.pastStates.length > 0,
  );
  const canRedo = useStore(
    useProjectStore.temporal,
    (state) => state.futureStates.length > 0,
  );

  return (
    <Disclosure
      className={({ isExpanded }) =>
        isExpanded ? "piano-roll" : "piano-roll piano-roll--collapsed"
      }
      isExpanded={!collapsed}
      onExpandedChange={(isExpanded) => setCollapsed(!isExpanded)}
    >
      <div className="panel-header piano-roll__header">
        <div className="piano-roll__identity">
          <span className="panel-header__title">钢琴卷帘</span>
          <span className="piano-roll__track">{activeTrackName}</span>
        </div>

        <div className="piano-roll__tools">
          <CompactSelect
            ariaLabel="吸附"
            value={snap}
            options={SNAP_SELECT_OPTIONS}
            onChange={(value) => setSnap(value as SnapId)}
            className="snap-select"
          />

          <Button
            className="tool-button tool-button--text"
            aria-label="量化"
            isDisabled={selectedNoteCount === 0 || snap === "off"}
            onPress={quantizeSelection}
          >
            Quantize
          </Button>

          <Button
            className={
              ghostNotesVisible
                ? "tool-button tool-button--active"
                : "tool-button"
            }
            aria-label="显示其他轨音符"
            aria-pressed={ghostNotesVisible}
            onPress={toggleGhostNotes}
          >
            <Ghost size={15} strokeWidth={1.8} />
          </Button>

          <SpectrumSettings />

          <Button
            className="tool-button"
            aria-label="撤销"
            isDisabled={!canUndo}
            onPress={undoProject}
          >
            <Undo2 size={15} strokeWidth={1.8} />
          </Button>

          <Button
            className="tool-button"
            aria-label="重做"
            isDisabled={!canRedo}
            onPress={redoProject}
          >
            <Redo2 size={15} strokeWidth={1.8} />
          </Button>

          <Button
            slot="trigger"
            className="panel-toggle"
            aria-label={collapsed ? "展开钢琴卷帘" : "收起钢琴卷帘"}
          >
            {collapsed ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      <DisclosurePanel className="piano-roll__surface">
        <PianoRollCanvas />
      </DisclosurePanel>
    </Disclosure>
  );
}
