/**
 * 右键菜单接线
 *
 * 收敛各页面重复的「useMenuState + 菜单 ref + 外部点击关闭 + 视口坐标收拢」：
 *
 *   const { menu, closing, openAt, close, ref } = useContextMenu<Item>(MENU_WIDTH, 96);
 *   <MenuPanel x={menu.x} y={menu.y} menuRef={ref} closing={closing}>…</MenuPanel>
 *
 * - `open` 接收视口坐标，适合键盘菜单键（贴住行右下角）；
 * - `openAt` 直接接收右键事件，内部 preventDefault 后按指针坐标打开；
 * - 菜单高度因行内容不同时，可在 open/openAt 的最后一个参数覆盖。
 */

import { useCallback, useRef } from "react";
import type { MouseEvent as ReactMouseEvent, RefObject } from "react";
import { clampMenuPosition } from "../lib/popup";
import { useDismissableLayer } from "./useDismissableLayer";
import { useMenuState } from "./useMenuState";

export interface ContextMenuSpot<T> {
  /** 菜单附带的业务对象；无对象的菜单传 null */
  value: T;
  x: number;
  y: number;
}

export interface ContextMenuController<T> {
  /** 打开中的菜单；null 表示关闭（退场期间仍保留，供动画使用） */
  menu: ContextMenuSpot<T> | null;
  /** 正在播退场 */
  closing: boolean;
  /** 在视口坐标打开 */
  open: (value: T, x: number, y: number, heightOverride?: number) => void;
  /** 右键事件入口：preventDefault 后按指针坐标打开 */
  openAt: (value: T, event: ReactMouseEvent, heightOverride?: number) => void;
  close: () => void;
  /** 传给 <MenuPanel menuRef> */
  ref: RefObject<HTMLDivElement>;
}

export function useContextMenu<T>(
  width: number,
  height: number,
  options?: { restoreFocus?: boolean },
): ContextMenuController<T> {
  const { menu, closing, openMenu, closeMenu } = useMenuState<ContextMenuSpot<T>>();
  const ref = useRef<HTMLDivElement>(null);
  /** 默认开启：Esc 关闭菜单时把焦点归还给打开前的触发元素 */
  const restoreFocus = options?.restoreFocus !== false;
  const restoreRef = useRef<HTMLElement | null>(null);

  // 外部点击 / Esc / 滚动 / 窗口缩放时关闭；Esc 时 useDismissableLayer 会恢复 restoreRef
  useDismissableLayer(Boolean(menu), closeMenu, [ref], restoreRef);

  const open = useCallback(
    (value: T, x: number, y: number, heightOverride?: number) => {
      // 记录打开前的焦点元素，避免菜单关闭后焦点落到被卸载的节点 / body
      if (
        restoreFocus &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
      ) {
        restoreRef.current = document.activeElement;
      }
      openMenu({
        value,
        ...clampMenuPosition(x, y, { width, height: heightOverride ?? height }),
      });
    },
    [openMenu, width, height, restoreFocus],
  );

  const openAt = useCallback(
    (value: T, event: ReactMouseEvent, heightOverride?: number) => {
      event.preventDefault();
      open(value, event.clientX, event.clientY, heightOverride);
    },
    [open],
  );

  return { menu, closing, open, openAt, close: closeMenu, ref };
}
