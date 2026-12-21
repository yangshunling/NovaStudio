/**
 * Radix Dialog 的焦点进场 / 归还约定
 *
 * 项目里的 Dialog / 抽屉都没有使用 Dialog.Trigger，因此 Radix 默认的焦点
 * 归还目标（triggerRef）为空，关闭后焦点会掉到 body。这里统一处理：
 * - 打开前记录聚焦元素，关闭时归还（即使父组件直接卸载弹层也能归还）；
 * - 打开时保留内部 autoFocus 元素；没有 autoFocus 时聚焦面板本身，
 *   与旧手写弹层的行为保持一致（而不是聚焦第一个可 Tab 的元素）。
 */

import { useRef } from "react";

export function useDialogFocusRestore() {
  const contentRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const onOpenAutoFocus = (event: Event) => {
    event.preventDefault();
    const panel = contentRef.current;
    const active = document.activeElement;
    // 在打开回调里记录触发元素（此前仍聚焦在打开前的控件上）；
    // 若内部 autoFocus 已把焦点放进面板内，则保留原有记录
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== document.documentElement &&
      !panel?.contains(active)
    ) {
      previousFocusRef.current = active;
    }
    if (panel && !panel.contains(document.activeElement)) panel.focus();
  };

  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    const active = document.activeElement;
    // 若关闭动作打开了另一个弹窗 / 输入框并已接管焦点，不抢回
    if (
      active &&
      active !== document.body &&
      active !== document.documentElement
    ) {
      return;
    }
    const target = previousFocusRef.current;
    if (target && target.isConnected) {
      target.focus({ preventScroll: true });
    }
  };

  return { contentRef, onOpenAutoFocus, onCloseAutoFocus };
}
