/**
 * 状态圆点
 *
 * 统一会话 / 任务 / 文件等场景的状态指示圆点。
 * - size sm（默认，10px）：卡片 / 列表标题里的主状态点；
 * - size xs（6px）：页签未保存标记、行内状态、运行中呼吸点等紧凑位置。
 *
 * status 语义：
 * active=强调色，streaming=强调色呼吸，success=成功，error=失败，
 * inactive=边框强色（灰），muted=次要文本色，faint=最浅文本色。
 */

import { cn } from "../../lib/cn";

export type StatusDotStatus =
  | "active"
  | "inactive"
  | "streaming"
  | "success"
  | "warning"
  | "error"
  | "muted"
  | "faint";

interface StatusDotProps {
  status: StatusDotStatus;
  size?: "xs" | "sm";
  className?: string;
  /** 可读名称；传入时不再对读屏隐藏 */
  label?: string;
  /** 原生 title 提示 */
  title?: string;
}

const statusClasses: Record<StatusDotStatus, string> = {
  active: "bg-accent",
  inactive: "bg-border-strong",
  streaming: "bg-accent ui-breathe",
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-error",
  muted: "bg-text-muted",
  faint: "bg-text-faint",
};

const SIZE_CLASS = {
  xs: "h-1.5 w-1.5",
  sm: "h-2.5 w-2.5",
};

export function StatusDot({
  status,
  size = "sm",
  className = "",
  label,
  title,
}: StatusDotProps) {
  return (
    <span
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      title={title}
      className={cn(
        "inline-block shrink-0 rounded-full",
        SIZE_CLASS[size],
        statusClasses[status],
        className,
      )}
    />
  );
}
