/**
 * 响应式断点查询
 *
 * 用 matchMedia 监听视口宽度变化，订阅与清理交给 useSyncExternalStore：
 * 组件卸载时自动调用 matchMedia 返回的取消订阅函数，不会遗留监听器。
 *
 * 窄屏断点：窗口宽度 < 1280px 时，会话列表折叠为图标侧栏，
 * 把宽度让给对话区与右侧工作区面板；>= 1280px 保持三栏原状。
 * 该断点与侧边栏选中态、侧栏收起等窄屏适配共用。
 */

import { useCallback, useSyncExternalStore } from "react";

/** 窄屏媒体查询：窗口宽度 800–1279px 命中 */
const NARROW_VIEWPORT_QUERY = "(max-width: 1279px)";

function getMatchMedia(query: string): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  return window.matchMedia(query);
}

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const mql = getMatchMedia(query);
      if (!mql) return () => {};
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    [query],
  );

  const getSnapshot = useCallback(
    () => getMatchMedia(query)?.matches ?? false,
    [query],
  );

  /** 无 DOM 环境（测试 / SSR）默认按宽屏处理，不触发折叠 */
  const getServerSnapshot = useCallback(() => false, []);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** 当前窗口是否处于 < 1280px 的窄屏布局 */
export function useIsNarrowViewport(): boolean {
  return useMediaQuery(NARROW_VIEWPORT_QUERY);
}
