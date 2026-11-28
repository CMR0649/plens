import { SlidersHorizontal } from "lucide-react";
import "./Inspector.css";

export function Inspector() {
  return (
    <aside className="inspector" aria-label="检查器">
      <div className="panel-header">
        <span className="panel-header__title">检查器</span>
      </div>

      <div className="inspector__body">
        <div className="inspector__empty">
          <span className="inspector__icon" aria-hidden="true">
            <SlidersHorizontal size={21} strokeWidth={1.6} />
          </span>
          <p className="inspector__title">未选择对象</p>
          <p className="inspector__description">
            选择轨道或音符即可查看属性。
          </p>
        </div>

        <div className="inspector__note">
          <span className="inspector__note-label">属性面板</span>
          <span className="inspector__note-value">待接入</span>
        </div>
      </div>
    </aside>
  );
}
