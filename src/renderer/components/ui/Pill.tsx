/**
 * 标记文字（Badge）
 *
 * 统一 Agent/项目/状态的紧凑标记：描边小方块，不用实色药丸。
 * variant 只决定文字色，颜色仍表示语义（强调 / 成功 / 失败 / 警告）。
 * 需要其他配色（分区色 / Agent 标识色等）时用 toneClassName 覆盖。
 */

import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Tooltip } from "./Tooltip";

type PillVariant = "accent" | "neutral" | "success" | "error" | "warning";
type PillSize = "sm" | "md";

interface PillProps {
  icon?: ReactNode;
  children: ReactNode;
  variant?: PillVariant;
  /** sm=默认紧凑徽标；md=24px 高的胶囊（待办优先级 / 标签等） */
  size?: PillSize;
  maxWidth?: string;
  className?: string;
  /** 覆盖 variant 的配色（Agent 标识色等动态 tone） */
  toneClassName?: string;
  title?: string;
}

const variantClasses: Record<PillVariant, string> = {
  accent: "border-accent/25 text-accent",
  neutral: "border-border text-text-muted",
  success: "border-success/25 text-success",
  error: "border-error/30 text-error",
  warning: "border-warning/30 text-warning",
};

const SIZE_CLASSES: Record<PillSize, string> = {
  sm: "gap-1 px-1.5 py-0.5 ui-type-sub",
  md: "h-6 shrink-0 gap-1 whitespace-nowrap px-2 ui-type-sub font-semibold leading-none",
};

/**
 * 胶囊类名生成器：供需要自定义宿主元素（如可点击的 TextButton 标签）复用同一套外观。
 */
export function pillClass({
  variant = "neutral",
  size = "sm",
  toneClassName,
  className,
}: {
  variant?: PillVariant;
  size?: PillSize;
  toneClassName?: string;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex items-center rounded-md border [&>svg]:shrink-0",
    SIZE_CLASSES[size],
    toneClassName ?? variantClasses[variant],
    className,
  );
}

export function Pill({
  icon,
  children,
  variant = "neutral",
  size = "sm",
  maxWidth = "",
  className = "",
  toneClassName,
  title,
}: PillProps) {
  const body = (
    <span
      className={pillClass({ variant, size, toneClassName, className })}
    >
      {icon}
      <span className={cn("truncate", maxWidth)}>{children}</span>
    </span>
  );
  return title ? <Tooltip content={title}>{body}</Tooltip> : body;
}
