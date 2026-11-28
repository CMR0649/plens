import {
  Button,
  Disclosure,
  DisclosurePanel,
  Tooltip,
  TooltipTrigger,
} from "react-aria-components";
import { ChevronDown, ChevronUp, Piano } from "lucide-react";
import { useUiStore } from "../state/uiStore";
import "./PianoRoll.css";

export function PianoRoll() {
  const collapsed = useUiStore((state) => state.pianoRollCollapsed);
  const setCollapsed = useUiStore((state) => state.setPianoRollCollapsed);

  return (
    <Disclosure
      className={({ isExpanded }) =>
        isExpanded ? "piano-roll" : "piano-roll piano-roll--collapsed"
      }
      isExpanded={!collapsed}
      onExpandedChange={(isExpanded) => setCollapsed(!isExpanded)}
    >
      <div className="panel-header piano-roll__header">
        <span className="panel-header__title">钢琴卷帘</span>
        <div className="piano-roll__header-actions">
          <span className="piano-roll__status">空白工程</span>
          <TooltipTrigger delay={400}>
            <Button
              slot="trigger"
              className="panel-toggle"
              aria-label={collapsed ? "展开钢琴卷帘" : "收起钢琴卷帘"}
            >
              {collapsed ? (
                <ChevronUp size={15} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} aria-hidden="true" />
              )}
            </Button>
            <Tooltip className="app-tooltip" placement="bottom">
              {collapsed ? "展开钢琴卷帘" : "收起钢琴卷帘"}
            </Tooltip>
          </TooltipTrigger>
        </div>
      </div>

      <DisclosurePanel className="piano-roll__surface">
        <div className="piano-roll__empty">
          <span className="piano-roll__icon" aria-hidden="true">
            <Piano size={26} strokeWidth={1.6} />
          </span>
          <span className="piano-roll__eyebrow">阶段 2 实现</span>
          <h1 className="piano-roll__title">钢琴卷帘</h1>
          <p className="piano-roll__description">
            音符编辑、走带定位与网格缩放将在这里呈现。
          </p>
        </div>
      </DisclosurePanel>
    </Disclosure>
  );
}
