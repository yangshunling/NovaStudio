/**
 * 行内提示条（错误 / 警告 / 信息）
 *
 * 收敛散落在各处的「圆角描边提示框」：图标 + 可选标题 + 正文 + 可选操作。
 * 尺寸两档：md 用于消息流 / 抽屉等阅读场景，sm 用于卡片、表单内的紧凑提示。
 *
 *   <Notice tone="error" action={<IconAction ... />}>{message}</Notice>
 *   <Notice tone="warning" size="sm">{hint}</Notice>
 */

import type { ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { cn } from "../../lib/cn";

export type NoticeTone = "error" | "warning" | "info";
export type NoticeSize = "md" | "sm";

const TONE_CLASS: Record<NoticeTone, string> = {
  error: "border-error/30 bg-error-bg/70 text-error",
  warning: "border-border bg-surface-2/40 text-text-secondary",
  info: "border-border bg-surface-2/40 text-text-secondary",
};

const SIZE_CLASS: Record<NoticeSize, { root: string; icon: string }> = {
  md: { root: "gap-2.5 rounded-xl px-3 py-2 ui-type-body", icon: "h-4 w-4" },
  sm: {
    root: "gap-1.5 rounded-lg px-2.5 py-1.5 ui-type-note",
    icon: "h-3.5 w-3.5",
  },
};

const DEFAULT_ICONS: Record<NoticeTone, ReactNode> = {
  error: <AlertTriangle />,
  warning: <AlertTriangle />,
  info: <Info />,
};

interface NoticeProps {
  tone?: NoticeTone;
  /** 自定义图标；传 null 不显示图标 */
  icon?: ReactNode | null;
  /** 可选的加粗标题行 */
  title?: ReactNode;
  /** 正文 */
  children?: ReactNode;
  /** 右侧操作区（重试 / 复制等） */
  action?: ReactNode;
  size?: NoticeSize;
  className?: string;
  /** 正文容器的额外类名（如 whitespace-pre-wrap / line-clamp） */
  bodyClassName?: string;
  role?: "alert" | "status";
}

export function Notice({
  tone = "error",
  icon,
  title,
  children,
  action,
  size = "md",
  className = "",
  bodyClassName = "",
  role,
}: NoticeProps) {
  const sizes = SIZE_CLASS[size];
  const iconNode =
    icon === null ? null : (
      <span
        aria-hidden
        className={cn(
          "mt-0.5 shrink-0 [&>svg]:h-full [&>svg]:w-full",
          sizes.icon,
          tone === "error" ? "" : "text-text-muted",
        )}
      >
        {icon ?? DEFAULT_ICONS[tone]}
      </span>
    );

  return (
    <div
      role={role ?? (tone === "error" ? "alert" : undefined)}
      className={cn(
        "flex items-start",
        sizes.root,
        TONE_CLASS[tone],
        className,
      )}
    >
      {iconNode}
      <div className="min-w-0 flex-1">
        {title != null && <div className="font-medium">{title}</div>}
        {children != null && (
          <div
            className={cn(
              "min-w-0",
              title != null && "mt-0.5 ui-type-note",
              bodyClassName,
            )}
          >
            {children}
          </div>
        )}
      </div>
      {action != null && (
        <span className="flex shrink-0 items-center gap-0.5">{action}</span>
      )}
    </div>
  );
}
