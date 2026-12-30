/**
 * 内层浮层（Select / Combobox / 菜单等）打开状态登记
 *
 * Drawer 的「点遮罩关闭」是挂在遮罩上的 onClick，绕过了 Radix DismissableLayer
 * 的层级判定：浮层打开时，第一次点击外部本应只关闭浮层，但这次点击同时落在
 * 遮罩上，会连同抽屉一起关掉。遮罩在 pointerdown 时用 hasOpenFloatingLayer()
 * 记下当时是否有内层浮层，有则本次点击只交给浮层消费、不关闭抽屉。
 */

import { useEffect } from "react";

let openLayerCount = 0;

/** 组件级 Hook：浮层 open 期间登记，关闭 / 卸载时注销 */
export function useFloatingLayerOpen(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    openLayerCount += 1;
    return () => {
      openLayerCount -= 1;
    };
  }, [open]);
}

/** 当前是否有内层浮层处于打开状态 */
export function hasOpenFloatingLayer(): boolean {
  return openLayerCount > 0;
}
