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
): ContextMenuController<T> {
  const { menu, closing, openMenu, closeMenu } = useMenuState<ContextMenuSpot<T>>();
  const ref = useRef<HTMLDivElement>(null);

  // 外部点击 / Esc / 滚动 / 窗口缩放时关闭
  useDismissableLayer(Boolean(menu), closeMenu, [ref]);

  const open = useCallback(
    (value: T, x: number, y: number, heightOverride?: number) => {
      openMenu({
        value,
        ...clampMenuPosition(x, y, { width, height: heightOverride ?? height }),
      });
    },
    [openMenu, width, height],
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
