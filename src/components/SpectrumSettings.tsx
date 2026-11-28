import { createPortal } from "react-dom";
import { Button } from "react-aria-components";
import { useUiStore } from "../state/uiStore";
import { useSpectrumSettings } from "../spectrum/settingsStore";
import "./SpectrumSettings.css";

export function SpectrumSettings() {
  const open = useUiStore((state) => state.spectrumSettingsOpen);
  const setOpen = useUiStore((state) => state.setSpectrumSettingsOpen);
  const opacity = useSpectrumSettings((state) => state.opacity);
  const setOpacity = useSpectrumSettings((state) => state.setOpacity);

  if (!open) {
    return null;
  }

  return createPortal(
    <div className="modal-backdrop" role="presentation">
      <div className="spectrum-settings-panel" role="dialog" aria-modal="true">
        <div className="spectrum-settings-title">频谱设置</div>
        <div className="spectrum-settings-row">
          <span className="spectrum-settings-label">透明度</span>
          <div className="spectrum-settings-opacity">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(opacity * 100)}
              aria-label="频谱透明度"
              onChange={(event) =>
                setOpacity(Number(event.currentTarget.value) / 100)
              }
            />
            <span>{Math.round(opacity * 100)}%</span>
          </div>
        </div>
        <div className="spectrum-settings-actions">
          <Button className="modal-button" onPress={() => setOpen(false)}>
            关闭
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
