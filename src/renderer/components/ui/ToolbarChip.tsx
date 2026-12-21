/**
 * 输入框工具条上的下拉触发器（模型 / 权限 / 工作区 / Agent 选择器共用）
 *
 * 外观类 .ui-toolbar-chip 统一负责高度 / 圆角 / 悬停 / 展开态；
 * 这里只收敛「前置图标 + 单行标签 + 右侧箭头」的固定结构。
 * 转发 ref，可直接作为 Radix Trigger 的 asChild 子节点。
 */

import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

interface ToolbarChipProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** 左侧图标 / 徽标 */
  leading?: ReactNode;
  /** 当前值文案（单行截断） */
  label: ReactNode;
  /** 右侧节点（通常为 SelectorChevron 或锁定图标） */
  trailing?: ReactNode;
  labelClassName?: string;
}

export const ToolbarChip = forwardRef<HTMLButtonElement, ToolbarChipProps>(
  function ToolbarChip(
    { leading, label, trailing, labelClassName, className, type = "button", ...rest },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        {...rest}
        className={cn("ui-toolbar-chip shrink-0", className)}
      >
        {leading}
        <span
          className={cn("min-w-0 truncate text-left font-medium", labelClassName)}
        >
          {label}
        </span>
        {trailing}
      </button>
    );
  },
);
