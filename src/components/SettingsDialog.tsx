import { createPortal } from "react-dom";
import { Button } from "react-aria-components";
import { useUiStore } from "../state/uiStore";
import { useSpectrumSettings } from "../spectrum/settingsStore";
import { previewPitch } from "../audio/previewSynth";
import "./SettingsDialog.css";

export function SettingsDialog() {
  const open = useUiStore((state) => state.settingsOpen);
  const setOpen = useUiStore((state) => state.setSettingsOpen);
  const autoScrollMode = useUiStore((state) => state.autoScrollMode);
  const setAutoScrollMode = useUiStore((state) => state.setAutoScrollMode);
  const pauseBehavior = useUiStore((state) => state.pauseBehavior);
  const setPauseBehavior = useUiStore((state) => state.setPauseBehavior);
  const boundary = useUiStore((state) => state.autoScrollBoundary);
  const setBoundary = useUiStore((state) => state.setAutoScrollBoundary);
  const metronomeEnabled = useUiStore((state) => state.metronomeEnabled);
  const toggleMetronome = useUiStore((state) => state.toggleMetronome);
  const metronomeVolume = useUiStore((state) => state.metronomeVolume);
  const setMetronomeVolume = useUiStore((state) => state.setMetronomeVolume);
  const opacity = useSpectrumSettings((state) => state.opacity);
  const setOpacity = useSpectrumSettings((state) => state.setOpacity);

  if (!open) {
    return null;
  }

  return createPortal(
    <div className="modal-backdrop" role="presentation">
      <div
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="设置"
      >
        <div className="settings-dialog__title">
          <span>设置</span>
          <button
            className="settings-dialog__close"
            aria-label="关闭设置"
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        </div>

        <div className="settings-dialog__body">
          <section className="settings-section">
            <h3>音频</h3>
            <div className="settings-row">
              <span>音频后端</span>
              <span className="settings-value">Web Audio</span>
            </div>
            <div className="settings-row">
              <span>播放设备</span>
              <span className="settings-value">跟随系统默认</span>
            </div>
            <div className="settings-row settings-row--action">
              <span>输出测试</span>
              <Button
                className="modal-button"
                onPress={() => previewPitch(69, 100, 420)}
              >
                测试
              </Button>
            </div>
            <p className="settings-note">
              桌面端音频由系统 WebView 的 Web Audio 提供，设备切换请使用系统设置。
            </p>
          </section>

          <section className="settings-section">
            <h3>走带</h3>
            <div className="settings-row settings-row--select">
              <span>暂停时</span>
              <select
                className="settings-select"
                aria-label="暂停时"
                value={pauseBehavior}
                onChange={(event) =>
                  setPauseBehavior(
                    event.currentTarget.value as
                      | "none"
                      | "startAndView"
                      | "startOnly",
                  )
                }
              >
                <option value="none">什么都不做</option>
                <option value="startAndView">
                  将播放标记和视图移回开始播放处
                </option>
                <option value="startOnly">
                  将播放标记移回开始播放处，不回滚视图
                </option>
              </select>
            </div>
            <div className="settings-row settings-row--select">
              <span>自动滚动</span>
              <select
                className="settings-select"
                aria-label="自动滚动"
                value={autoScrollMode}
                onChange={(event) =>
                  setAutoScrollMode(
                    event.currentTarget.value as "off" | "fixed" | "page",
                  )
                }
              >
                <option value="off">关</option>
                <option value="fixed">固定播放标记</option>
                <option value="page">整页滚动</option>
              </select>
            </div>
            <label className="settings-range">
              <span>自动滚动边界</span>
              <input
                type="range"
                min={0.5}
                max={1}
                step={0.05}
                value={boundary}
                onChange={(event) =>
                  setBoundary(Number(event.currentTarget.value))
                }
              />
              <span className="settings-range__value">
                {boundary.toFixed(2)}
              </span>
            </label>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={metronomeEnabled}
                onChange={toggleMetronome}
              />
              启用节拍器
            </label>
            <label className="settings-range">
              <span>节拍器音量</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={metronomeVolume}
                onChange={(event) =>
                  setMetronomeVolume(Number(event.currentTarget.value))
                }
              />
              <span className="settings-range__value">
                {Math.round(metronomeVolume * 100)}%
              </span>
            </label>
          </section>

          <section className="settings-section">
            <h3>频谱</h3>
            <label className="settings-range">
              <span>透明度</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(opacity * 100)}
                onChange={(event) =>
                  setOpacity(Number(event.currentTarget.value) / 100)
                }
              />
              <span className="settings-range__value">
                {Math.round(opacity * 100)}%
              </span>
            </label>
          </section>
        </div>

        <div className="settings-dialog__actions">
          <Button className="modal-button" onPress={() => setOpen(false)}>
            关闭
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
