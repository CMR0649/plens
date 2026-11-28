import { useEffect, useState } from "react";
import { Button, Toolbar } from "react-aria-components";
import {
  Metronome,
  Pause,
  Play,
  Repeat,
  Square,
  type LucideIcon,
} from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import {
  formatBarBeatTick,
  formatTimeMs,
  parseTimeSignature,
  tempoAtTick,
  timeSignatureKey,
  TIME_SIGNATURES,
} from "../editor/time";
import { audioEngine } from "../audio/engine";
import { CompactSelect } from "./CompactSelect";
import { FileMenu } from "./FileMenu";
import "./TransportBar.css";

interface TransportControl {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  onPress: () => void;
}

const TIME_SIGNATURE_OPTIONS = TIME_SIGNATURES.map((signature) => {
  const key = timeSignatureKey(signature);
  return { id: key, label: key };
});

function ProjectTitleField() {
  const title = useProjectStore((state) => state.project.title);
  const setTitle = useProjectStore((state) => state.setTitle);
  const [draft, setDraft] = useState(title);

  useEffect(() => {
    setDraft(title);
  }, [title]);

  const commit = () => {
    const next = draft.trim() || "未命名工程";
    setDraft(next);
    setTitle(next);
  };

  return (
    <input
      className="transport-title"
      aria-label="工程名"
      value={draft}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={commit}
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

function BpmField() {
  const tempoMap = useProjectStore((state) => state.project.tempoMap);
  const bpm = tempoAtTick(tempoMap, 0);
  const setBpm = useProjectStore((state) => state.setBpm);
  const [draft, setDraft] = useState(String(Math.round(bpm)));

  useEffect(() => {
    setDraft(String(Math.round(bpm)));
  }, [bpm]);

  const commit = () => {
    const next = Number(draft);

    if (!Number.isFinite(next)) {
      setDraft(String(Math.round(bpm)));
      return;
    }

    const rounded = Math.min(300, Math.max(20, Math.round(next)));
    setDraft(String(rounded));
    setBpm(rounded);
  };

  return (
    <div className="transport-readout" aria-label="速度">
      <span className="transport-readout__label">BPM</span>
      <input
        className="transport-readout__value transport-readout__input"
        type="number"
        inputMode="numeric"
        min={20}
        max={300}
        step={1}
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }

          if (event.key === "Escape") {
            setDraft(String(Math.round(bpm)));
            event.currentTarget.blur();
          }
        }}
      />
    </div>
  );
}

function TransportTimeDisplay() {
  const timeDisplayMode = useUiStore((state) => state.timeDisplayMode);
  const toggleTimeDisplayMode = useUiStore(
    (state) => state.toggleTimeDisplayMode,
  );
  const playheadTick = useUiStore((state) => state.playheadTick);
  const ppq = useProjectStore((state) => state.project.ppq);
  const tempoMap = useProjectStore((state) => state.project.tempoMap);
  const signature = useProjectStore((state) => state.project.timeSignature);
  const timeValue =
    timeDisplayMode === "bars"
      ? formatBarBeatTick(playheadTick, ppq, signature)
      : formatTimeMs(playheadTick, ppq, tempoMap);
  const timeLabel = timeDisplayMode === "bars" ? "BAR:BEAT:TICK" : "M:S:MS";

  return (
    <Button
      className="transport-time"
      aria-label="切换时间显示"
      onPress={toggleTimeDisplayMode}
    >
      <span className="transport-time__value">{timeValue}</span>
      <span className="transport-time__label">{timeLabel}</span>
    </Button>
  );
}

export function TransportBar() {
  const isPlaying = useUiStore((state) => state.isPlaying);
  const loopEnabled = useUiStore((state) => state.loopEnabled);
  const loopStartTick = useUiStore((state) => state.loopStartTick);
  const loopEndTick = useUiStore((state) => state.loopEndTick);
  const metronomeEnabled = useUiStore((state) => state.metronomeEnabled);
  const toggleMetronome = useUiStore((state) => state.toggleMetronome);
  const signature = useProjectStore((state) => state.project.timeSignature);
  const setTimeSignature = useProjectStore(
    (state) => state.setTimeSignature,
  );

  const controls: TransportControl[] = [
    {
      label: "播放",
      icon: Play,
      active: isPlaying,
      onPress: () => audioEngine.play(),
    },
    {
      label: "暂停",
      icon: Pause,
      onPress: () => audioEngine.pause(),
    },
    {
      label: "停止",
      icon: Square,
      onPress: () => audioEngine.stop(),
    },
  ];

  return (
    <header className="transport-bar" aria-label="走带条">
      <FileMenu />
      <ProjectTitleField />

      <Toolbar className="transport-bar__controls" aria-label="播放控制">
        {controls.map(({ label, icon: Icon, active, onPress }) => (
          <Button
            key={label}
            className={
              active
                ? "transport-button transport-button--active"
                : label === "播放"
                  ? "transport-button transport-button--primary"
                  : "transport-button"
            }
            aria-label={label}
            aria-pressed={active}
            onPress={onPress}
          >
            <Icon
              size={16}
              strokeWidth={2}
              fill={label === "播放" ? "currentColor" : "none"}
            />
          </Button>
        ))}
      </Toolbar>

      <BpmField />

      <CompactSelect
        ariaLabel="拍号"
        value={timeSignatureKey(signature)}
        options={TIME_SIGNATURE_OPTIONS}
        onChange={(key) => setTimeSignature(parseTimeSignature(key))}
        className="transport-signature"
      />

      <Button
        className={
          metronomeEnabled
            ? "metronome-button metronome-button--active"
            : "metronome-button"
        }
        aria-label="节拍器"
        aria-pressed={metronomeEnabled}
        onPress={toggleMetronome}
      >
        <Metronome size={16} strokeWidth={1.8} />
      </Button>

      <Button
        className={
          loopEnabled
            ? "loop-button loop-button--active"
            : "loop-button"
        }
        aria-label="循环"
        aria-pressed={loopEnabled}
        isDisabled={loopEndTick <= loopStartTick}
        onPress={() => audioEngine.toggleLoop()}
      >
        <Repeat size={16} strokeWidth={1.8} />
      </Button>

      <TransportTimeDisplay />
    </header>
  );
}
