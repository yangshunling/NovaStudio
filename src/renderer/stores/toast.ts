/**
 * 全局 Toast 状态
 *
 * 任何模块都可以直接调用 `toast.success(...)` / `toast.error(...)`，
 * 不需要拿到组件引用。展示层由 App 顶层挂载的 <ToastViewport /> 统一渲染，
 * 因此整个工程只有一套提醒样式与位置（顶部居中）。
 *
 * 约定：
 * - 同时最多保留 MAX_TOASTS 条，新提醒插在最上面
 * - duration <= 0 表示不自动消失（需要用户手动关闭）
 * - 悬停 / 聚焦时暂停倒计时（pause），离开后按剩余时间续跑（resume）：
 *   正在读的提醒不应该在鼠标底下消失。剩余时间同时驱动进度条。
 */

import { create } from "zustand";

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

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  /** 自动消失时长（毫秒）；0 表示常驻。进度条按它计算总宽 */
  duration: number;
  action?: ToastAction;
  /** 倒计时暂停中（鼠标悬停 / 键盘聚焦） */
  paused?: boolean;
  /** 正在播退场：保留 140ms 再移除，保证「离开」也有动画 */
  closing?: boolean;
}

interface ToastState {
  toasts: ToastItem[];
  show: (message: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
  /** 暂停某条提醒的倒计时（悬停 / 聚焦进入） */
  pause: (id: string) => void;
  /** 按剩余时间续跑（悬停 / 聚焦离开） */
  resume: (id: string) => void;
}

const MAX_TOASTS = 4;
const DEFAULT_DURATION = 2400;
/** 错误提醒默认停留更久：用户需要时间读清楚「发生了什么、下一步做什么」 */
const ERROR_DURATION = 6000;

/** 自动关闭 / 退场移除的定时器，手动关闭时要一并清理 */
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** 自动关闭的截止时刻；暂停时据此算出剩余时间 */
const deadlines = new Map<string, number>();
/** 暂停时剩下的毫秒数 */
const remaining = new Map<string, number>();
/** 处于暂停态的 id（与 item.paused 同步，便于定时器逻辑判断） */
const paused = new Set<string>();

function stopTimer(id: string) {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
  deadlines.delete(id);
}

/** 只登记自动关闭；退场移除的定时器由 dismiss 自己管理 */
function armAutoDismiss(id: string, ms: number, fire: () => void) {
  deadlines.set(id, Date.now() + ms);
  remaining.set(id, ms);
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      deadlines.delete(id);
      remaining.delete(id);
      paused.delete(id);
      fire();
    }, ms),
  );
}

/** 丢弃一条提醒时，把它的所有计时状态一起清掉 */
function forget(id: string) {
  stopTimer(id);
  remaining.delete(id);
  paused.delete(id);
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  show: (message, options) => {
    const tone = options?.tone ?? "info";
    const fallbackDuration = tone === "error" ? ERROR_DURATION : DEFAULT_DURATION;
    const duration = Math.max(0, options?.duration ?? fallbackDuration);

    /*
     * 去重：相同 tone + message 的提醒已经在显示时，不重复堆叠，
     * 而是把已有那条的倒计时重置为完整时长（并清掉暂停态）。
     */
    const existing = get().toasts.find(
      (item) => !item.closing && item.tone === tone && item.message === message,
    );
    if (existing) {
      stopTimer(existing.id);
      paused.delete(existing.id);
      set((state) => ({
        toasts: state.toasts.map((item) =>
          item.id === existing.id
            ? { ...item, duration, action: options?.action, paused: false }
            : item,
        ),
      }));
      if (duration > 0) {
        armAutoDismiss(existing.id, duration, () =>
          get().dismiss(existing.id),
        );
      }
      return existing.id;
    }

    const id = crypto.randomUUID();
    const item: ToastItem = {
      id,
      message,
      tone,
      duration,
      action: options?.action,
    };

    set((state) => ({
      // 新提醒放在最上面；超出上限时丢弃最旧的
      toasts: [item, ...state.toasts].slice(0, MAX_TOASTS),
    }));

    // 被挤出列表的提醒不再需要计时，否则会在列表外继续倒数
    const alive = new Set(get().toasts.map((toast) => toast.id));
    for (const key of [...timers.keys()]) {
      if (!alive.has(key)) forget(key);
    }

    if (duration > 0) {
      armAutoDismiss(id, duration, () => get().dismiss(id));
    }
    return id;
  },

  dismiss: (id) => {
    const existing = get().toasts.find((item) => item.id === id);
    if (!existing || existing.closing) return;

    stopTimer(id);
    remaining.delete(id);
    paused.delete(id);

    // 先标记退场，140ms 后再真正移除；时长与 .ui-toast-out 一致
    set((state) => ({
      toasts: state.toasts.map((item) =>
        item.id === id ? { ...item, closing: true } : item,
      ),
    }));

    const removal = setTimeout(() => {
      timers.delete(id);
      set((state) => ({
        toasts: state.toasts.filter((item) => item.id !== id),
      }));
    }, 140);
    timers.set(id, removal);
  },

  pause: (id) => {
    // 只处理「还在自动倒计时」的提醒：常驻条与正在退场的条没有可暂停的计时
    if (!deadlines.has(id) || paused.has(id)) return;
    const deadline = deadlines.get(id);
    if (deadline === undefined) return;

    const left = Math.max(0, deadline - Date.now());
    stopTimer(id);
    remaining.set(id, left);
    paused.add(id);

    set((state) => ({
      toasts: state.toasts.map((item) =>
        item.id === id ? { ...item, paused: true } : item,
      ),
    }));
  },

  resume: (id) => {
    if (!paused.delete(id)) return;
    const left = remaining.get(id) ?? 0;

    set((state) => ({
      toasts: state.toasts.map((item) =>
        item.id === id ? { ...item, paused: false } : item,
      ),
    }));

    // 暂停期间已经到期（例如在后台停留很久）：立刻收起，不再续命
    if (left <= 0) {
      get().dismiss(id);
      return;
    }
    armAutoDismiss(id, left, () => get().dismiss(id));
  },
}));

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
  show: (message: string, options?: ToastOptions) =>
    useToastStore.getState().show(message, options),
  success: (message: string, durationOrOptions?: number | ToastOptions) =>
    useToastStore.getState().show(message, toOptions("success", durationOrOptions)),
  error: (message: string, durationOrOptions?: number | ToastOptions) =>
    useToastStore.getState().show(message, toOptions("error", durationOrOptions)),
  info: (message: string, durationOrOptions?: number | ToastOptions) =>
    useToastStore.getState().show(message, toOptions("info", durationOrOptions)),
  /** 带动作按钮的提醒（撤销 / 重试 / 查看） */
  action: (
    message: string,
    action: ToastAction,
    options?: Omit<ToastOptions, "action">,
  ) =>
    useToastStore.getState().show(message, { ...options, action }),
};
