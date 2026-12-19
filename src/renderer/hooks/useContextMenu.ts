/**
 * 右键 / 坐标菜单的状态控制器
 *
 * 只保存「当前菜单挂在哪、附带哪个业务对象」；定位翻转、外部点击、Esc、
 * 键盘导航、焦点归还全部由 Radix DropdownMenu（见 ui/Menu.tsx）负责，
 * 这里不再监听任何事件。
 *
 *   const { menu, openAt, open, close } = useContextMenu<Item>();
 *   {menu && <MenuPanel x={menu.x} y={menu.y} onClose={close}>…</MenuPanel>}
 */

import { useCallback, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";

export interface ContextMenuSpot<T> {
  /** 菜单附带的业务对象；无对象的菜单传 null */
  value: T;
  x: number;
  y: number;
}

export interface ContextMenuController<T> {
  /** 打开中的菜单；null 表示关闭 */
  menu: ContextMenuSpot<T> | null;
  /** 在视口坐标打开 */
  open: (value: T, x: number, y: number) => void;
  /** 右键事件入口：preventDefault 后按指针坐标打开 */
  openAt: (value: T, event: ReactMouseEvent) => void;
  close: () => void;
}

export function useContextMenu<T>(): ContextMenuController<T> {
  const [menu, setMenu] = useState<ContextMenuSpot<T> | null>(null);

  const open = useCallback((value: T, x: number, y: number) => {
    setMenu({ value, x, y });
  }, []);

  const openAt = useCallback(
    (value: T, event: ReactMouseEvent) => {
      event.preventDefault();
      open(value, event.clientX, event.clientY);
    },
    [open],
  );

  const close = useCallback(() => setMenu(null), []);

  return { menu, open, openAt, close };
}
