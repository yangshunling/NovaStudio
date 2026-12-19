/**
 * 幽灵图标按钮（方形、无描边）
 *
 * 工具栏 / 列表行 / 卡片角标的纯图标操作统一入口，替代散落的
 * `<button>` + `rounded-md p-1.5 text-text-muted hover:bg-surface-hover` 写法。
 *
 * 选型约定：
 * - 页头 / 列表头部等主要图标操作入口用 IconButton（无外圈、图标更大）；
 * - 尺寸紧凑的方形工具按钮（行内 / 工具条 / 角标）用本组件；
 * - 带文字的操作按体量用 Button（标准按钮）或 TextButton（行内小字按钮）。
 *
 * label 同时作为 aria-label 与默认 Tooltip 文案；外层已有 Tooltip 或
 * 需要作为 Radix Trigger 时传 tooltip={false}。组件转发 ref，可直接被
 * PopoverPrimitive.Trigger / Tooltip.Trigger 以 asChild 方式包裹。
 */

import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Tooltip } from "./Tooltip";

export type IconActionSize = "xs" | "sm" | "md";
export type IconActionTone = "muted" | "accent" | "error" | "success" | "plain";

const SIZE_CLASS: Record<IconActionSize, string> = {
  /** 20px：行内 / 角标 */
  xs: "h-5 w-5 rounded-sm",
  /** 28px：工具条（回车按钮、标签关闭、面板操作） */
  sm: "h-7 w-7 rounded-md",
  /** 32px：独立工具按钮 */
  md: "h-8 w-8 rounded-md",
};

const TONE_CLASS: Record<IconActionTone, string> = {
  muted: "text-text-muted hover:bg-surface-hover hover:text-text",
  accent: "text-accent hover:bg-surface-hover",
  error: "text-error/80 hover:bg-error/10 hover:text-error",
  success: "text-text-muted hover:bg-surface-hover hover:text-success",
  /** 不附带文字色与悬停底色，由调用方通过 className 完全接管 */
  plain: "",
};

export interface IconActionProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: ReactNode;
  /** 无障碍名称，同时作为默认 Tooltip 文案 */
  label: string;
  size?: IconActionSize;
  tone?: IconActionTone;
  /** 是否包裹 Tooltip；外层已有 Tooltip 或作为 Radix Trigger 时传 false */
  tooltip?: boolean;
}

export const IconAction = forwardRef<HTMLButtonElement, IconActionProps>(
  function IconAction(
    {
      icon,
      label,
      size = "sm",
      tone = "muted",
      tooltip = true,
      className,
      type = "button",
      ...rest
    },
    ref,
  ) {
    const button = (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        {...rest}
        className={cn(
          "ui-press inline-flex shrink-0 items-center justify-center transition-colors disabled:pointer-events-none disabled:opacity-40",
          SIZE_CLASS[size],
          TONE_CLASS[tone],
          className,
        )}
      >
        {icon}
      </button>
    );
    return tooltip ? <Tooltip content={label}>{button}</Tooltip> : button;
  },
);
