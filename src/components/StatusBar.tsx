import { Separator } from "react-aria-components";
import { MasterMeter } from "./MasterMeter";
import { useSpectrumData } from "../spectrum/dataStore";
import { useUiStore } from "../state/uiStore";
import "./StatusBar.css";

export function StatusBar() {
  const statusMessage = useUiStore((state) => state.statusMessage);
  const errorMessage = useUiStore((state) => state.errorMessage);
  const importStatus = useUiStore((state) => state.importStatus);
  const spectrumStatus = useSpectrumData((state) => state.status);
  const pixelsPerTick = useUiStore(
    (state) => state.viewport.pixelsPerTick,
  );
  const hasError = errorMessage !== null;
  const zoomPercent = Math.round((pixelsPerTick / 0.12) * 100);
  const stageLabel =
    importStatus?.stage === "hash"
      ? "读取"
      : importStatus?.stage === "decode"
        ? "解码"
        : "传输";
  const spectrumStageLabel =
    spectrumStatus?.stage === "analyze"
      ? "CQT 分析"
      : spectrumStatus?.stage === "cache"
        ? "频谱缓存"
        : "频谱传输";
  const progress = importStatus?.percent ?? spectrumStatus?.percent ?? null;

  return (
    <footer className="status-bar" aria-label="状态栏">
      <div className="status-bar__group">
        <span className="status-bar__dot" aria-hidden="true" />
        {importStatus ? (
          <>
            <span className="status-bar__message">
              {stageLabel} {importStatus.label}
            </span>
            <span className="status-bar__progress-text">
              {progress === null
                ? "…"
                : `${Math.round(progress * 100)}%`}
            </span>
            <div
              className="status-bar__progress"
              data-indeterminate={progress === null}
              aria-hidden="true"
            >
              <div
                className="status-bar__progress-fill"
                style={{
                  width:
                    progress === null
                      ? undefined
                      : `${Math.min(1, progress) * 100}%`,
                }}
              />
            </div>
          </>
        ) : spectrumStatus ? (
          <>
            <span className="status-bar__message">
              {spectrumStageLabel}
            </span>
            <span className="status-bar__progress-text">
              {progress === null
                ? "…"
                : `${Math.round(progress * 100)}%`}
            </span>
            <div
              className="status-bar__progress"
              data-indeterminate={progress === null}
              aria-hidden="true"
            >
              <div
                className="status-bar__progress-fill"
                style={{
                  width:
                    progress === null
                      ? undefined
                      : `${Math.min(1, progress) * 100}%`,
                }}
              />
            </div>
          </>
        ) : (
          <span className="status-bar__message">{statusMessage}</span>
        )}
        <Separator
          orientation="vertical"
          className="status-bar__divider"
        />
        <span className="status-bar__error-label">错误</span>
        <span
          className="status-bar__error"
          data-has-error={String(hasError)}
        >
          {errorMessage ?? "无"}
        </span>
      </div>

      <div className="status-bar__group status-bar__group--right">
        <MasterMeter />
        <span>缩放</span>
        <span className="status-bar__zoom">{zoomPercent}%</span>
      </div>
    </footer>
  );
}
