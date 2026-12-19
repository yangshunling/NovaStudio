/**
 * 全局 Toast
 *
 * 展示层由 App 顶层挂载的 Sonner <ToastViewport /> 负责（样式通过 token 类
 * 在 ToastViewport 里统一配置）；这里只保留项目对外稳定的调用 API：
 *
 *   toast.success("已保存")
 *   toast.error(message, 5000)
 *   toast.info(message, { duration: 3000, action: { label, onClick } })
 *
 * 约定：
 * - duration <= 0 表示不自动消失（需要用户手动关闭）
 * - 错误的默认停留时间更长，给用户读完「发生了什么、下一步做什么」
 * - 相同 tone + message 的提醒去重（同一 id 更新而不是堆叠）
 */

import { toast as sonnerToast } from "sonner";

export type ToastTone = "success" | "error" | "info";

/** 提醒里的内联动作（例如「撤销」「重试」）：点击后执行并关闭这条提醒 */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastOptions {
  tone?: ToastTone;
  /** 自动消失时间（毫秒）；<= 0 表示常驻 */
  duration?: number;
  /** 内联动作按钮；用于可逆操作的「撤销」或失败后的「重试」 */
  action?: ToastAction;
}

const DEFAULT_DURATION = 2400;
/** 错误提醒默认停留更久：用户需要时间读清楚「发生了什么、下一步做什么」 */
const ERROR_DURATION = 6000;

export const TOAST_MAX_VISIBLE = 4;

function show(message: string, options?: ToastOptions): string {
  const tone = options?.tone ?? "info";
  const fallback = tone === "error" ? ERROR_DURATION : DEFAULT_DURATION;
  const rawDuration = Math.max(0, options?.duration ?? fallback);
  // 沿用「相同 tone + message 去重」：同一 id 再次触发时更新已有提醒
  const id = `${tone}:${message}`;
  const action = options?.action
    ? {
        label: options.action.label,
        onClick: () => {
          options.action?.onClick();
          sonnerToast.dismiss(id);
        },
      }
    : undefined;
  const toastOptions = {
    id,
    duration: rawDuration <= 0 ? Number.POSITIVE_INFINITY : rawDuration,
    action,
  };
  if (tone === "success") sonnerToast.success(message, toastOptions);
  else if (tone === "error") sonnerToast.error(message, toastOptions);
  else sonnerToast.info(message, toastOptions);
  return id;
}

/** 兼容旧的 (message, duration) 调用与新的 (message, options) 调用 */
function toOptions(
  tone: ToastTone,
  durationOrOptions?: number | ToastOptions,
): ToastOptions {
  if (typeof durationOrOptions === "number") {
    return { tone, duration: durationOrOptions };
  }
  return { ...durationOrOptions, tone: durationOrOptions?.tone ?? tone };
}

/** 面向调用方的便捷 API，可在任意模块（含非组件代码）中使用 */
export const toast = {
  show,
  success: (message: string, durationOrOptions?: number | ToastOptions) =>
    show(message, toOptions("success", durationOrOptions)),
  error: (message: string, durationOrOptions?: number | ToastOptions) =>
    show(message, toOptions("error", durationOrOptions)),
  info: (message: string, durationOrOptions?: number | ToastOptions) =>
    show(message, toOptions("info", durationOrOptions)),
  /** 带动作按钮的提醒（撤销 / 重试 / 查看） */
  action: (
    message: string,
    action: ToastAction,
    options?: Omit<ToastOptions, "action">,
  ) => show(message, { ...options, action }),
  dismiss: (id?: string | number) => sonnerToast.dismiss(id),
};
