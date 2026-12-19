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

export function useDialogFocusRestore(open = true) {
  const contentRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  // 在 render 阶段记录（Radix 的自动聚焦发生在 commit 之后的 effect 里）
  if (open && !wasOpenRef.current) {
    wasOpenRef.current = true;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
  } else if (!open) {
    wasOpenRef.current = false;
  }

  const onOpenAutoFocus = (event: Event) => {
    event.preventDefault();
    const panel = contentRef.current;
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
