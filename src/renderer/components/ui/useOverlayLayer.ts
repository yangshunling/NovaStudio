/**
 * 浮层生命周期公共钩子
 *
 * 统一 Modal / Drawer 的公共部分：
 * - 入栈 / 出栈（overlayStack），保证 Esc 只关最顶层浮层；
 * - Esc 关闭（回调通过 ref 持有，避免每次渲染重新订阅 keydown）；
 * - 打开时记录原焦点、下一帧把焦点交给面板，关闭 / 卸载时归还焦点；
 * - 焦点陷阱（useFocusTrap）。
 *
 * 各浮层自己的退场动画 / dismiss 计时逻辑仍留在调用方。
 */

import { useEffect, useRef, type RefObject } from "react";
import { isTopOverlay, popOverlay, pushOverlay } from "./overlayStack";
import { useFocusTrap } from "./useFocusTrap";

export function useOverlayLayer(
  panelRef: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape: () => void,
): void {
  const layerRef = useRef({});
  // 调用方回调每次渲染都可能是新函数，用 ref 持有最新实现，避免重跑 effect
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return;

    const layer = layerRef.current;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    pushOverlay(layer);

    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) panel.focus();
    });

    // 只有最顶层浮层响应 Esc，避免一次按键关掉多层浮层
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && isTopOverlay(layer)) {
        onEscapeRef.current();
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      popOverlay(layer);
      previous?.focus({ preventScroll: true });
    };
  }, [active, panelRef]);

  // Tab / Shift+Tab 限制在面板内部
  useFocusTrap(panelRef, layerRef.current, active);
}
