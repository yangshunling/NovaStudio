/**
 * 「有未保存修改？」确认的共享逻辑。
 *
 * 全站弹窗 / 抽屉关闭前都要先看两件事：操作是否在途（在途不允许关闭），
 * 有没有未保存修改（有则弹确认框）。这里把两件事收敛成一份实现，避免
 * 每个编辑器各写一遍 `busy → dirty → confirmDialog → onClose`。
 */

import { useCallback } from "react";
import { useT, type TFunction } from "../i18n";
import { confirmDialog } from "../stores/confirm";

/** 纯函数版本：dirty 为 false 直接返回 true；否则弹放弃确认框 */
export function confirmDiscardChanges(
  dirty: boolean,
  message: string,
  t: TFunction,
): Promise<boolean> {
  if (!dirty) return Promise.resolve(true);
  return confirmDialog({
    title: t("common.discardTitle"),
    message,
    confirmLabel: t("common.discardConfirm"),
    tone: "danger",
  });
}

/** 返回可直接传给 Dialog / Drawer 的 requestClose */
export function useDiscardGuard({
  busy = false,
  dirty,
  message,
  onClose,
}: {
  busy?: boolean;
  dirty: boolean;
  message: string;
  onClose: () => void;
}): () => Promise<void> {
  const t = useT();
  return useCallback(async () => {
    if (busy) return;
    if (!(await confirmDiscardChanges(dirty, message, t))) return;
    onClose();
  }, [busy, dirty, message, onClose, t]);
}
