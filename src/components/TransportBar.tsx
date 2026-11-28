import { useAppContext } from "../app/AppProviders";
import { useProjectStore } from "../state/projectStore";
import "./TransportBar.css";

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 3.4 12.4 8 5 12.6Z" fill="currentColor" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="4.4" y="3.4" width="2.4" height="9.2" rx="0.8" fill="currentColor" />
      <rect x="9.2" y="3.4" width="2.4" height="9.2" rx="0.8" fill="currentColor" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="4.2" y="4.2" width="7.6" height="7.6" rx="1.2" fill="currentColor" />
    </svg>
  );
}

export function TransportBar() {
  const { stage } = useAppContext();
  const bpm = useProjectStore((state) => state.project.bpm);

  return (
    <header className="transport-bar" aria-label="走带条">
      <div className="transport-bar__brand">
        <span className="transport-bar__mark" aria-hidden="true">
          PL
        </span>
        <div className="transport-bar__brand-text">
          <span className="transport-bar__name">PitchLens</span>
          <span className="transport-bar__subtitle">扒谱辅助工作台</span>
        </div>
      </div>

      <div className="transport-bar__controls" aria-label="播放控制（占位）">
        <button
          type="button"
          className="transport-button transport-button--primary"
          title="播放（阶段 2 实现）"
          aria-label="播放"
        >
          <PlayIcon />
        </button>
        <button
          type="button"
          className="transport-button"
          title="暂停（阶段 2 实现）"
          aria-label="暂停"
        >
          <PauseIcon />
        </button>
        <button
          type="button"
          className="transport-button"
          title="停止（阶段 2 实现）"
          aria-label="停止"
        >
          <StopIcon />
        </button>
      </div>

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
        <span className="transport-time__divider" aria-hidden="true" />
        <div className="transport-time__cell transport-time__cell--secondary">
          <span className="transport-time__value">00:00.000</span>
          <span className="transport-time__label">秒</span>
        </div>
      </div>

      <div className="transport-bar__meta">
        <span className="transport-bar__stage">阶段 {stage} · 外壳</span>
      </div>
    </header>
  );
}
