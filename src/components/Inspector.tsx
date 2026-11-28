import "./Inspector.css";

function InspectorIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M5 7h14M5 12h14M5 17h14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="9" cy="7" r="2.1" className="inspector__knob" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="15" cy="12" r="2.1" className="inspector__knob" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="11" cy="17" r="2.1" className="inspector__knob" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function Inspector() {
  return (
    <aside className="inspector" aria-label="检查器">
      <div className="panel-header">
        <span className="panel-header__title">检查器</span>
        <span className="inspector__badge">阶段 2</span>
      </div>

      <div className="inspector__body">
        <div className="inspector__empty">
          <span className="inspector__icon" aria-hidden="true">
            <InspectorIcon />
          </span>
          <p className="inspector__title">未选择对象</p>
          <p className="inspector__description">
            选择轨道或音符即可查看属性。
          </p>
        </div>

        <div className="inspector__note">
          <span className="inspector__note-label">属性面板</span>
          <span className="inspector__note-value">阶段 2 实现</span>
        </div>
      </div>
    </aside>
  );
}
