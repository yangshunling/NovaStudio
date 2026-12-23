/**
 * 全局 Toast 视口（Sonner）
 *
 * 固定顶部居中、标题栏与页头之下。定位/堆叠/滑动关闭/自动消失/悬停暂停
 * 全部由 Sonner 负责；这里只把外观映射到设计系统的 token 类（unstyled 模式）。
 */

import {
  AlertCircle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";
import type { CSSProperties } from "react";
import { Toaster } from "sonner";
import { platform } from "../../lib/ipc";
import { useT } from "../../i18n";
import { TOAST_MAX_VISIBLE } from "../../stores/toast";

/**
 * 顶部偏移：Windows 自绘标题栏（--c-layout-titlebar）在页面页头之上，
 * Sonner 视口 fixed 相对整个窗口，必须把标题栏高度一并算进去。
 */
const TOP_OFFSET =
  platform === "win32"
    ? "calc(var(--c-layout-titlebar) + var(--c-layout-header) + 12px)"
    : "calc(var(--c-layout-header) + 12px)";

/**
 * 宽度：toast 用 left/right:0 + mx-auto 居中，而不是 left-1/2 + translate。
 * 绝对定位同时设 left:50% 和 w-fit 时，浏览器只按容器剩余半边算可用宽度，
 * 会把短文案压成多行；toaster 需要配合铺满视口宽度（见下方 --width）。
 */
const TOAST_CLASS =
  "ui-glass-strong ui-ring ui-depth pointer-events-auto inset-x-0 mx-auto flex w-fit max-w-[min(92vw,560px)] items-center gap-2.5 overflow-hidden rounded-xl px-3.5 py-2 ui-type-body text-text";

export function ToastViewport() {
  const t = useT();

  return (
    <Toaster
      position="top-center"
      className="pointer-events-none"
      style={{ "--width": "100%" } as CSSProperties}
      offset={{ top: TOP_OFFSET }}
      mobileOffset={{ top: TOP_OFFSET }}
      gap={8}
      visibleToasts={TOAST_MAX_VISIBLE}
      closeButton
      icons={{
        success: <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />,
        error: <AlertCircle className="h-4 w-4 shrink-0 text-error" />,
        info: <Info className="h-4 w-4 shrink-0 text-accent" />,
        close: <X className="h-3.5 w-3.5" />,
      }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: t("shell.action.dismissToast"),
        classNames: {
          toast: TOAST_CLASS,
          content: "min-w-0 flex-1",
          title: "min-w-0 break-words",
          icon: "flex shrink-0 items-center",
          actionButton:
            "shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 ui-type-sub font-medium text-accent transition-colors hover:bg-surface-hover",
          closeButton:
            "order-last inline-flex shrink-0 items-center justify-center rounded-sm p-0.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text",
        },
      }}
    />
  );
}
