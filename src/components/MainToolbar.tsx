import { useEffect, useState } from "react";
import { Button } from "react-aria-components";
import {
  MousePointer2,
  Pause,
  Pencil,
  Play,
  Scissors,
  Square,
  type LucideIcon,
} from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import {
  formatBarBeatTick,
  formatTimeMs,
  tempoAtTick,
} from "../editor/time";
import { SNAP_OPTIONS, type SnapId } from "../editor/snap";
import { audioEngine } from "../audio/engine";
import { CompactSelect } from "./CompactSelect";
import "./MainToolbar.css";

const SNAP_SELECT = SNAP_OPTIONS.map((option) => ({
  id: option.id,
  label: option.label,
}));

const TOOLS: {
  id: "select" | "pencil" | "scissors";
  icon: LucideIcon;
  label: string;
}[] = [
  { id: "select", icon: MousePointer2, label: "选择" },
  { id: "pencil", icon: Pencil, label: "铅笔" },
  { id: "scissors", icon: Scissors, label: "剪刀" },
];

function PositionDisplay() {
  const mode = useUiStore((state) => state.timeDisplayMode);
  const toggle = useUiStore((state) => state.toggleTimeDisplayMode);
  const tick = useUiStore((state) => state.playheadTick);
  const ppq = useProjectStore((state) => state.project.ppq);
  const tempoMap = useProjectStore((state) => state.project.tempoMap);
  const signature = useProjectStore((state) => state.project.timeSignature);
  const raw = formatBarBeatTick(tick, ppq, signature);
  const compactBars = raw
    .split(":")
    .map((part, index) => String(Number(part) + (index === 2 ? 1 : 0)))
    .join(":");
  const value = mode === "bars" ? compactBars : formatTimeMs(tick, ppq, tempoMap);

  return (
    <div className="display-group display-group--position">
      <span className="display-group__label">位置</span>
      <button className="display" onClick={toggle} aria-label="切换位置显示">
        {value}
      </button>
    </div>
  );
}

function SpeedDisplay() {
  const tempoMap = useProjectStore((state) => state.project.tempoMap);
  const setBpm = useProjectStore((state) => state.setBpm);
  const bpm = tempoAtTick(tempoMap, 0);
  const [draft, setDraft] = useState(String(Math.round(bpm)));

  useEffect(() => setDraft(String(Math.round(bpm))), [bpm]);

  const commit = () => {
    const value = Number(draft);
    if (!Number.isFinite(value)) {
      setDraft(String(Math.round(bpm)));
      return;
    }
    const rounded = Math.min(300, Math.max(20, Math.round(value)));
    setDraft(String(rounded));
    setBpm(rounded);
  };

  return (
    <div className="display-group">
      <span className="display-group__label">速度</span>
      <div className="display display--input">
        <input
          aria-label="速度"
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              setDraft(String(Math.round(bpm)));
              event.currentTarget.blur();
            }
          }}
        />
        <span>BPM</span>
      </div>
    </div>
  );
}

function SignatureDisplay() {
  const signature = useProjectStore((state) => state.project.timeSignature);
  const setTimeSignature = useProjectStore((state) => state.setTimeSignature);
  const value = `${signature.numerator}/${signature.denominator}`;

  return (
    <div className="display-group">
      <span className="display-group__label">拍号</span>
      <CompactSelect
        ariaLabel="拍号"
        value={value}
        options={["2/4", "3/4", "4/4", "5/4", "6/8", "7/8"].map((id) => ({
          id,
          label: id,
        }))}
        onChange={(next) => {
          const [numerator, denominator] = next.split("/").map(Number);
          setTimeSignature({ numerator, denominator });
        }}
        className="display-select"
      />
    </div>
  );
}

export function MainToolbar() {
  const activeTool = useUiStore((state) => state.activeTool);
  const setActiveTool = useUiStore((state) => state.setActiveTool);
  const snap = useUiStore((state) => state.snap);
  const setSnap = useUiStore((state) => state.setSnap);
  const isPlaying = useUiStore((state) => state.isPlaying);

  return (
    <div className="main-toolbar">
      <div className="main-toolbar__group">
        {TOOLS.map(({ id, icon: Icon, label }) => (
          <Button
            key={id}
            className={
              activeTool === id
                ? "tb-button tb-button--active"
                : "tb-button"
            }
            aria-label={label}
            aria-pressed={activeTool === id}
            onPress={() => setActiveTool(id)}
          >
            <Icon size={16} strokeWidth={1.7} />
          </Button>
        ))}
      </div>

      <div className="main-toolbar__group main-toolbar__group--grid">
        <span className="toolbar-label">GRID</span>
        <CompactSelect
          ariaLabel="全局网格"
          value={snap}
          options={SNAP_SELECT}
          onChange={(value) => setSnap(value as SnapId)}
          className="toolbar-select"
        />
      </div>

      <div className="main-toolbar__group main-toolbar__group--transport">
        <Button
          className="tb-button"
          aria-label="停止"
          onPress={() => audioEngine.stop()}
        >
          <Square size={14} strokeWidth={2} />
        </Button>
        <Button
          className={
            isPlaying ? "tb-button tb-button--active" : "tb-button tb-button--play"
          }
          aria-label={isPlaying ? "暂停" : "播放"}
          onPress={() => {
            if (isPlaying) {
              audioEngine.pause();
            } else {
              audioEngine.play();
            }
          }}
        >
          {isPlaying ? (
            <Pause size={16} strokeWidth={2} />
          ) : (
            <Play size={17} strokeWidth={2} fill="currentColor" />
          )}
        </Button>
      </div>

      <div className="main-toolbar__displays">
        <PositionDisplay />
        <SpeedDisplay />
        <SignatureDisplay />
      </div>
    </div>
  );
}
