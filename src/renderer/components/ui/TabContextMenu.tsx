/**
 * 标签页的公共交互：中键关闭 + 右键关闭菜单。
 *
 * 中心区域标签栏（会话 / 文件 / 终端）与工作区文件标签栏使用同一套
 * 浏览器式操作，只有关闭回调与文案前缀不同，这里统一结构。
 */

import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { ChevronLeft, ChevronRight, Trash2, X, XCircle } from "lucide-react";
import { MenuItem, MenuPanel, MenuSeparator } from "./Menu";

/** 标签的中键 / 右键手势处理 */
export function tabPointerHandlers({
  onContextMenu,
  onMiddleClick,
}: {
  onContextMenu: (event: ReactMouseEvent) => void;
  onMiddleClick: () => void;
}) {
  return {
    onContextMenu,
    // 中键按下时阻止 Chromium 的自动滚动，抬起后再关闭标签
    onMouseDown: (event: ReactMouseEvent) => {
      if (event.button === 1) event.preventDefault();
    },
    onAuxClick: (event: ReactMouseEvent) => {
      if (event.button === 1) {
        event.preventDefault();
        onMiddleClick();
      }
    },
  };
}

export interface TabMenuLabels {
  close: string;
  closeOthers: string;
  closeLeft: string;
  closeRight: string;
  closeAll: string;
}

export function TabActionsMenu({
  x,
  y,
  onCloseMenu,
  index,
  total,
  labels,
  leadingItems,
  onCloseOne,
  onCloseOthers,
  onCloseLeft,
  onCloseRight,
  onCloseAll,
}: {
  x: number;
  y: number;
  onCloseMenu: () => void;
  index: number;
  total: number;
  labels: TabMenuLabels;
  /** 置顶在关闭操作之前的专用项（如终端标签的「重命名」） */
  leadingItems?: ReactNode;
  onCloseOne: () => void;
  onCloseOthers: () => void;
  onCloseLeft: () => void;
  onCloseRight: () => void;
  onCloseAll: () => void;
}) {
  const run = (action: () => void) => {
    action();
    onCloseMenu();
  };
  return (
    <MenuPanel x={x} y={y} onClose={onCloseMenu}>
      {leadingItems && (
        <>
          {leadingItems}
          <MenuSeparator />
        </>
      )}
      <MenuItem
        icon={X}
        label={labels.close}
        onClick={() => run(onCloseOne)}
      />
      <MenuItem
        icon={XCircle}
        label={labels.closeOthers}
        disabled={total <= 1}
        onClick={() => run(onCloseOthers)}
      />
      <MenuSeparator />
      <MenuItem
        icon={ChevronLeft}
        label={labels.closeLeft}
        disabled={index === 0}
        onClick={() => run(onCloseLeft)}
      />
      <MenuItem
        icon={ChevronRight}
        label={labels.closeRight}
        disabled={index === total - 1}
        onClick={() => run(onCloseRight)}
      />
      <MenuSeparator />
      <MenuItem
        icon={Trash2}
        label={labels.closeAll}
        danger
        onClick={() => run(onCloseAll)}
      />
    </MenuPanel>
  );
}
