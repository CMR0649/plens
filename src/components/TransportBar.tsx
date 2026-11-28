import {
  Button,
  Toolbar,
} from "react-aria-components";
import {
  Metronome,
  Pause,
  Play,
  Square,
  type LucideIcon,
} from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import {
  formatBarBeatTick,
  formatTimeMs,
  parseTimeSignature,
  timeSignatureKey,
  TIME_SIGNATURES,
} from "../editor/time";
import { CompactSelect } from "./CompactSelect";
import "./TransportBar.css";

interface TransportControl {
  label: string;
  icon: LucideIcon;
  primary?: boolean;
}

const TRANSPORT_CONTROLS: TransportControl[] = [
  { label: "播放", icon: Play, primary: true },
  { label: "暂停", icon: Pause },
  { label: "停止", icon: Square },
];

const TIME_SIGNATURE_OPTIONS = TIME_SIGNATURES.map((signature) => {
  const key = timeSignatureKey(signature);
  return { id: key, label: key };
});

export function TransportBar() {
  const bpm = useProjectStore((state) => state.project.bpm);
  const ppq = useProjectStore((state) => state.project.ppq);
  const signature = useProjectStore(
    (state) => state.project.timeSignature,
  );
  const setTimeSignature = useProjectStore(
    (state) => state.setTimeSignature,
  );
  const timeDisplayMode = useUiStore((state) => state.timeDisplayMode);
  const toggleTimeDisplayMode = useUiStore(
    (state) => state.toggleTimeDisplayMode,
  );
  const metronomeEnabled = useUiStore((state) => state.metronomeEnabled);
  const toggleMetronome = useUiStore((state) => state.toggleMetronome);
  const playheadTick = useUiStore((state) => state.playheadTick);

  const timeValue =
    timeDisplayMode === "bars"
      ? formatBarBeatTick(playheadTick, ppq, signature)
      : formatTimeMs(playheadTick, ppq, bpm);
  const timeLabel =
    timeDisplayMode === "bars" ? "BAR:BEAT:TICK" : "M:S:MS";

  return (
    <header className="transport-bar" aria-label="走带条">
      <Toolbar className="transport-bar__controls" aria-label="播放控制">
        {TRANSPORT_CONTROLS.map(({ label, icon: Icon, primary }) => (
          <Button
            key={label}
            className={
              primary
                ? "transport-button transport-button--primary"
                : "transport-button"
            }
            aria-label={label}
          >
            <Icon
              size={16}
              strokeWidth={2}
              fill={primary ? "currentColor" : "none"}
            />
          </Button>
        ))}
      </Toolbar>

      <div className="transport-readout" aria-label="速度">
        <span className="transport-readout__label">BPM</span>
        <span className="transport-readout__value">
          {bpm.toFixed(2)}
        </span>
      </div>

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
        className="transport-time"
        aria-label="切换时间显示"
        onPress={toggleTimeDisplayMode}
      >
        <span className="transport-time__value">{timeValue}</span>
        <span className="transport-time__label">{timeLabel}</span>
      </Button>
    </header>
  );
}
