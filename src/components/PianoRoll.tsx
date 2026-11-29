import { Button } from "react-aria-components";
import {
  ArrowRightToLine,
  MousePointer2,
  Pencil,
  Repeat2,
  Scissors,
  SlidersHorizontal,
} from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { SNAP_OPTIONS, type SnapId } from "../editor/snap";
import { CompactSelect } from "./CompactSelect";
import { audioEngine } from "../audio/engine";
import { PianoRollCanvas } from "./PianoRollCanvas";
import { TimeRuler } from "./TimeRuler";
import { PianoVerticalScrollbar } from "./PianoVerticalScrollbar";
import "./PianoRoll.css";

const TOOLS = [
  { id: "select", icon: MousePointer2, label: "选择" },
  { id: "pencil", icon: Pencil, label: "铅笔" },
  { id: "scissors", icon: Scissors, label: "剪刀" },
] as const;

function PartBar() {
  const tick = useUiStore((state) => state.playheadTick);
  const viewport = useUiStore((state) => state.viewport);
  const x = 78 + (tick - viewport.scrollX) * viewport.pixelsPerTick;

  return (
    <div className="part-bar" aria-hidden="true">
      <div className="part-bar__fill" />
      <div className="part-bar__playhead" style={{ left: x }} />
    </div>
  );
}

export function PianoRoll() {
  const activeTool = useUiStore((state) => state.activeTool);
  const setActiveTool = useUiStore((state) => state.setActiveTool);
  const rollSnap = useUiStore((state) => state.rollSnap);
  const setRollSnap = useUiStore((state) => state.setRollSnap);
  const toggleInspector = useUiStore((state) => state.toggleInspector);
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const loopEnabled = useUiStore((state) => state.loopEnabled);
  const loopStartTick = useUiStore((state) => state.loopStartTick);
  const loopEndTick = useUiStore((state) => state.loopEndTick);
  const autoScrollMode = useUiStore((state) => state.autoScrollMode);
  const toggleAutoScroll = useUiStore((state) => state.toggleAutoScroll);
  const track = useProjectStore((state) =>
    state.project.tracks.find((entry) => entry.id === selectedTrackId),
  );

  return (
    <section className="piano-roll">
      <div className="piano-toolbar">
        <div className="piano-toolbar__tools">
          {TOOLS.map(({ id, icon: Icon, label }) => (
            <Button
              key={id}
              className={
                activeTool === id ? "tb-button tb-button--active" : "tb-button"
              }
              aria-label={label}
              aria-pressed={activeTool === id}
              onPress={() => setActiveTool(id)}
            >
              <Icon size={15} strokeWidth={1.7} />
            </Button>
          ))}
        </div>

        <div className="piano-toolbar__grid">
          <span className="toolbar-label">GRID</span>
          <CompactSelect
            ariaLabel="卷帘网格"
            value={rollSnap}
            options={SNAP_OPTIONS.map((option) => ({
              id: option.id,
              label: option.label,
            }))}
            onChange={(value) => setRollSnap(value as SnapId)}
            className="toolbar-select"
          />
        </div>

        <div className="piano-toolbar__transport">
          <Button
            className={
              loopEnabled ? "tb-button tb-button--active" : "tb-button"
            }
            aria-label="循环"
            aria-pressed={loopEnabled}
            isDisabled={loopEndTick <= loopStartTick}
            onPress={() => audioEngine.toggleLoop()}
          >
            <Repeat2 size={15} strokeWidth={1.8} />
          </Button>
          <Button
            className={
              autoScrollMode !== "off"
                ? "tb-button tb-button--active"
                : "tb-button"
            }
            aria-label="自动滚动"
            aria-pressed={autoScrollMode !== "off"}
            onPress={toggleAutoScroll}
          >
            <ArrowRightToLine size={15} strokeWidth={1.8} />
          </Button>
        </div>

        <div className="piano-toolbar__track">
          <span className="piano-toolbar__track-name">
            {track?.name ?? "未选择轨道"}
          </span>
          <Button
            className="tb-button"
            aria-label="轨道属性"
            onPress={() => toggleInspector(true)}
          >
            <SlidersHorizontal size={14} strokeWidth={1.7} />
          </Button>
        </div>
      </div>

      <PartBar />
      <div className="piano-ruler">
        <TimeRuler height={24} leftPadding={78} />
      </div>
      <div className="piano-canvas-row">
        <div className="piano-canvas-wrap">
          <PianoRollCanvas />
        </div>
        <PianoVerticalScrollbar />
      </div>
    </section>
  );
}
