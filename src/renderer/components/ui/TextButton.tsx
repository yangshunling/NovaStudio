/**
 * 行内文字按钮
 *
 * 跟在正文 / 卡片旁边的小字操作（展开全部、复制、重试、恢复队列、显示输入…），
 * 无边框、无固定高度，悬停才浮出底色。
 *
 * 选型约定：
 * - 标准操作按钮（有描边 / 填充 / 固定高度）用 Button；
 * - 纯图标工具按钮用 IconAction；
 * - 本组件只负责行内文字型操作。
 */

import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export type TextButtonTone = "muted" | "accent" | "error" | "plain";
export type TextButtonSize = "xs" | "sm";

const TONE_CLASS: Record<TextButtonTone, string> = {
  muted: "text-text-muted hover:bg-surface-hover hover:text-text",
  accent: "text-accent hover:bg-surface-hover",
  error: "text-error/80 hover:bg-error/10 hover:text-error",
  /** 不附带文字色与悬停底色，由调用方通过 className 完全接管 */
  plain: "",
};

const SIZE_CLASS: Record<TextButtonSize, string> = {
  /** 22px 左右：跟在行内文本旁 */
  xs: "gap-1 rounded px-1.5 py-0.5 ui-type-sub",
  /** 28px 左右：卡片底部 / 独立小操作 */
  sm: "gap-1 rounded-md px-2 py-1 ui-type-sub",
};

export interface TextButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: TextButtonTone;
  size?: TextButtonSize;
  /** 可选的左侧图标（通常 12~14px） */
  icon?: ReactNode;
}

export const TextButton = forwardRef<HTMLButtonElement, TextButtonProps>(
  function TextButton(
    {
      tone = "muted",
      size = "xs",
      icon,
      children,
      className,
      type = "button",
      ...rest
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        {...rest}
        className={cn(
          "ui-press inline-flex items-center whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          SIZE_CLASS[size],
          TONE_CLASS[tone],
          className,
        )}
      >
        {icon}
        {children}
      </button>
    );
  },
);
