import { useProjectStore } from "../state/projectStore";
import "./TrackPanel.css";

export function TrackPanel() {
  const tracks = useProjectStore((state) => state.project.tracks);

  return (
    <aside className="track-panel" aria-label="轨道列表">
      <div className="panel-header">
        <span className="panel-header__title">轨道</span>
        <span className="panel-header__count">{tracks.length}</span>
      </div>

      <div className="track-panel__list">
        {tracks.map((track) => (
          <article key={track.id} className="track-row">
            <span
              className="track-row__color"
              style={{ backgroundColor: track.color }}
              aria-hidden="true"
            />
            <div className="track-row__info">
              <span className="track-row__name">{track.name}</span>
              <span className="track-row__kind">
                {track.kind === "midi" ? "MIDI" : "音频"}
              </span>
            </div>
            <div className="track-row__toggles">
              <button
                type="button"
                className="track-toggle"
                title="静音（阶段 2 实现）"
                aria-label={`静音 ${track.name}`}
              >
                M
              </button>
              <button
                type="button"
                className="track-toggle"
                title="独奏（阶段 2 实现）"
                aria-label={`独奏 ${track.name}`}
              >
                S
              </button>
            </div>
          </article>
        ))}
      </div>

      <p className="track-panel__hint">轨道编辑将在阶段 2 开放</p>
    </aside>
  );
}
