/**
 * 应用内确认框
 *
 * 由 `confirmDialog()` 驱动，App 顶层挂载一次即可。
 * 不用 `window.confirm()`：原生对话框关闭后会让窗口丢失键盘焦点（见 stores/confirm.ts）。
 */

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogActions } from "./Dialog";
import { Button } from "./Button";
import { useConfirmStore } from "../../stores/confirm";
import { useT } from "../../i18n";

export function ConfirmDialog() {
  const t = useT();
  const request = useConfirmStore((s) => s.request);
  const settle = useConfirmStore((s) => s.settle);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  /*
   * 每个新请求把焦点落到安全选项：
   * - 普通确认落到「确认」；
   * - danger（删除等不可逆操作）落到「取消」，避免弹窗刚出现就按 Enter 误删。
   */
  useEffect(() => {
    if (!request) return;
    const target =
      request.tone === "danger" ? cancelRef.current : confirmRef.current;
    target?.focus();
  }, [request?.id, request?.tone]);

  if (!request) return null;

  const {
    title,
    message,
    confirmLabel = t("common.confirm"),
    cancelLabel = t("common.cancel"),
    tone = "default",
  } = request;

  /*
   * 挂到 body 并抬高一级：确认框可能由挂在 body 的弹窗（如群设置）触发，
   * 若留在 #root 里且同为 z-50，会因 DOM 顺序被压在触发它的弹窗下面。
   */
  return createPortal(
    <Dialog
      open
      onClose={() => settle(false)}
      title={title}
      width="sm"
      overlayClassName="z-[70]"
    >
      {message && (
        <p className="whitespace-pre-line ui-type-body text-text-secondary">
          {message}
        </p>
      )}

      <DialogActions>
        <Button ref={cancelRef} onClick={() => settle(false)}>
          {cancelLabel}
        </Button>
        <Button
          ref={confirmRef}
          variant={tone === "danger" ? "danger" : "primary"}
          onClick={() => settle(true)}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>,
    document.body,
  );
}
