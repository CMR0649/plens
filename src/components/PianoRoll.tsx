import "./PianoRoll.css";

function PianoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect
        x="3.25"
        y="5.25"
        width="17.5"
        height="13.5"
        rx="1.75"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M8.2 5.5v7.2M12 5.5v7.2M15.8 5.5v7.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path
        d="M6.3 5.5h1.7v4.4H6.3zM10.1 5.5h1.7v4.4h-1.7zM13.9 5.5h1.7v4.4h-1.7zM17.7 5.5h1.7v4.4h-1.7z"
        fill="currentColor"
      />
      <path
        d="M3.5 12.7h17"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.55"
      />
    </svg>
  );
}

export function PianoRoll() {
  return (
    <section className="piano-roll" aria-label="钢琴卷帘">
      <div className="panel-header piano-roll__header">
        <span className="panel-header__title">钢琴卷帘</span>
        <span className="piano-roll__status">空白工程</span>
      </div>

      <div className="piano-roll__surface">
        <div className="piano-roll__empty">
          <span className="piano-roll__icon" aria-hidden="true">
            <PianoIcon />
          </span>
          <span className="piano-roll__eyebrow">阶段 2 实现</span>
          <h1 className="piano-roll__title">钢琴卷帘</h1>
          <p className="piano-roll__description">
            音符编辑、走带定位与网格缩放将在这里呈现。
          </p>
        </div>
      </div>
    </section>
  );
}
