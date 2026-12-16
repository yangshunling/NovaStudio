/**
 * 全局 Toast 视口
 *
 * 固定在顶部居中、顶栏之下，避免遮住各页面的返回 / 保存等操作。
 * 只负责渲染与关闭，状态与时限由 stores/toast.ts 管理。
 *
 * 交互与无障碍：
 * - 鼠标悬停 / 键盘聚焦时暂停倒计时，离开后按剩余时间继续；
 * - 底部一条细进度条表示剩余时间，暂停时同步停住；
 * - 错误用 role="alert"（立即播报），其余用 role="status"（礼貌播报）。
 *   容器不再声明 aria-live：每个提醒自带 live role，嵌套两层会让读屏念两遍。
 */

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useToastStore, type ToastTone } from "../../stores/toast";
import { Tooltip } from "./Tooltip";
import { platform } from "../../lib/ipc";
import { useT } from "../../i18n";

/**
 * 顶部偏移：Windows 自绘标题栏（--c-layout-titlebar）在页面页头之上，
 * fixed 定位相对整个窗口，必须把标题栏高度一并算进去，否则提醒会压住页头按钮。
 */
const TOP_OFFSET =
  platform === "win32"
    ? "calc(var(--c-layout-titlebar) + var(--c-layout-header) + 12px)"
    : "calc(var(--c-layout-header) + 12px)";

const TONE_STYLE: Record<
  ToastTone,
  { icon: typeof CheckCircle2; className: string; bar: string }
> = {
  success: {
    icon: CheckCircle2,
    className: "text-success",
    bar: "bg-success/70",
  },
  error: { icon: AlertCircle, className: "text-error", bar: "bg-error/70" },
  info: { icon: Info, className: "text-accent", bar: "bg-accent/70" },
};

export function ToastViewport() {
  const t = useT();
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);
  const pause = useToastStore((state) => state.pause);
  const resume = useToastStore((state) => state.resume);

  return (
    <div
      // 顶栏高度随皮肤变化，用内联 calc 保证 + 号两侧有空格（CSS 规范要求）
      style={{ top: TOP_OFFSET }}
      className="pointer-events-none fixed inset-x-0 z-[200] flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((item) => {
        const { icon: Icon, className, bar } = TONE_STYLE[item.tone];
        return (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            aria-atomic="true"
            aria-hidden={item.closing || undefined}
            onMouseEnter={() => pause(item.id)}
            onMouseLeave={() => resume(item.id)}
            // 键盘用户把焦点移进提醒时同样暂停；焦点离开整条提醒才续跑
            onFocus={() => pause(item.id)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                resume(item.id);
              }
            }}
            className={`${
              item.closing ? "ui-toast-out" : "ui-toast-in"
            } ui-glass-strong ui-ring ui-depth relative flex w-fit max-w-[min(92vw,560px)] items-center gap-2.5 overflow-hidden rounded-xl px-3.5 py-2 ui-type-body text-text ${
              item.closing ? "pointer-events-none" : "pointer-events-auto"
            }`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${className}`} />
            <span className="min-w-0 flex-1 break-words">{item.message}</span>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  item.action?.onClick();
                  dismiss(item.id);
                }}
                className="shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 ui-type-sub font-medium text-accent transition-colors hover:bg-surface-hover"
              >
                {item.action.label}
              </button>
            )}
            <Tooltip content={t("shell.action.dismissToast")}>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label={t("shell.action.dismissToast")}
                className="shrink-0 rounded-sm p-0.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
            {/* 剩余时间：常驻提醒（duration<=0）与退场中不画 */}
            {item.duration > 0 && !item.closing && (
              <span
                aria-hidden
                className={`ui-toast-progress absolute inset-x-0 bottom-0 h-0.5 ${bar}`}
                style={{
                  animationDuration: `${item.duration}ms`,
                  animationPlayState: item.paused ? "paused" : "running",
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
