import {
  Button,
  Separator,
  Toolbar,
  Tooltip,
  TooltipTrigger,
} from "react-aria-components";
import { Pause, Play, Square, type LucideIcon } from "lucide-react";
import { useProjectStore } from "../state/projectStore";
import "./TransportBar.css";

interface TransportControl {
  label: string;
  hint: string;
  icon: LucideIcon;
  primary?: boolean;
}

const TRANSPORT_CONTROLS: TransportControl[] = [
  { label: "播放", hint: "播放（阶段 2 实现）", icon: Play, primary: true },
  { label: "暂停", hint: "暂停（阶段 2 实现）", icon: Pause },
  { label: "停止", hint: "停止（阶段 2 实现）", icon: Square },
];

export function TransportBar() {
  const bpm = useProjectStore((state) => state.project.bpm);

  return (
    <header className="transport-bar" aria-label="走带条">
      <div className="transport-bar__brand">
        <span className="transport-bar__mark" aria-hidden="true">
          PL
        </span>
        <span className="transport-bar__name">PitchLens</span>
      </div>

      <Toolbar className="transport-bar__controls" aria-label="播放控制">
        {TRANSPORT_CONTROLS.map(({ label, hint, icon: Icon, primary }) => (
          <TooltipTrigger key={label} delay={400}>
            <Button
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
            <Tooltip className="app-tooltip" placement="bottom">
              {hint}
            </Tooltip>
          </TooltipTrigger>
        ))}
      </Toolbar>

      <div className="transport-readout" aria-label="速度">
        <span className="transport-readout__label">BPM</span>
        <span className="transport-readout__value">{bpm.toFixed(2)}</span>
      </div>

      <div className="transport-time" aria-label="当前位置">
        <div className="transport-time__cell">
          <span className="transport-time__value transport-time__value--primary">
            001:01:000
          </span>
          <span className="transport-time__label">小节:拍:tick</span>
        </div>
        <Separator
          orientation="vertical"
          className="transport-time__divider"
        />
        <div className="transport-time__cell transport-time__cell--secondary">
          <span className="transport-time__value">00:00.000</span>
          <span className="transport-time__label">秒</span>
        </div>
      </div>
    </header>
  );
}
