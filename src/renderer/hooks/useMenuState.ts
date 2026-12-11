/**
 * 右键 / 下拉菜单的开关与退场
 *
 * 菜单由各页面条件渲染，直接 setMenu(null) 会瞬间卸载，没有退场可播。
 * 这里把「显示」与「值」拆开：关闭时先隐藏，由 usePresence 保留挂载
 * 一段时间播退场，结束后再清空值。
 */
import { useCallback, useEffect, useState } from "react";
import { usePresence } from "./usePresence";

export function useMenuState<T>(exitMs = 120) {
  const [value, setValue] = useState<T | null>(null);
  const [visible, setVisible] = useState(false);
  const mounted = usePresence(visible, exitMs);

  const openMenu = useCallback((next: T) => {
    setValue(next);
    setVisible(true);
  }, []);

  const closeMenu = useCallback(() => {
    setVisible(false);
  }, []);

  // 退场结束（或从未打开）后释放值；打开中不要清，否则会清掉刚设置的新菜单
  useEffect(() => {
    if (!mounted && !visible) setValue(null);
  }, [mounted, visible]);

  return {
    // 打开的那一帧 usePresence 还没把 mounted 置 true，用 visible 兜住
    menu: visible || mounted ? value : null,
    // 同步推导，避免关闭后第一帧还保持可点
    closing: mounted && !visible,
    openMenu,
    closeMenu,
  };
}
