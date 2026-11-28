import { Separator } from "react-aria-components";
import { useUiStore } from "../state/uiStore";
import "./StatusBar.css";

export function StatusBar() {
  const statusMessage = useUiStore((state) => state.statusMessage);
  const errorMessage = useUiStore((state) => state.errorMessage);
  const pixelsPerTick = useUiStore(
    (state) => state.viewport.pixelsPerTick,
  );
  const hasError = errorMessage !== null;
  const zoomPercent = Math.round((pixelsPerTick / 0.12) * 100);

  return (
    <footer className="status-bar" aria-label="状态栏">
      <div className="status-bar__group">
        <span className="status-bar__dot" aria-hidden="true" />
        <span className="status-bar__message">{statusMessage}</span>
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
        <span>缩放</span>
        <span className="status-bar__zoom">{zoomPercent}%</span>
      </div>
    </footer>
  );
}
