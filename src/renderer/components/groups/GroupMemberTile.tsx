/**
 * 团队成员卡片（头像墙统一原子）
 *
 * 新建团队的可选员工、群设置里的当前成员 / 固定助手 / 可添加成员
 * 共用同一套「头像 + 姓名 + 职位 + 右上角角标」结构与选中 / 固定 / 停用态，
 * 差异通过 props（badge / selected / fixed / muted / variant / onClick）表达。
 */

import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";

interface GroupMemberTileProps {
  name: string;
  role: string;
  avatar?: string | null;
  /** 头像边长，默认 40（新建团队墙略大，传 44） */
  avatarSize?: number;
  /** 右上角角标（勾选 / 加号 / 锁 / 移除按钮等），由调用方决定样式 */
  badge?: ReactNode;
  /** 强调选中态（浅强调底色 + 描边） */
  selected?: boolean;
  /** 固定成员态（如通用助手：浅强调底 + 细描边，不可操作） */
  fixed?: boolean;
  /** 弱化态（如已停用员工） */
  muted?: boolean;
  /** "add"：悬停时用强调色描边与底色，提示可添加 */
  variant?: "default" | "add";
  onClick?: () => void;
  ariaLabel?: string;
  ariaPressed?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
}

export function GroupMemberTile({
  name,
  role,
  avatar = null,
  avatarSize = 40,
  badge,
  selected = false,
  fixed = false,
  muted = false,
  variant = "default",
  onClick,
  ariaLabel,
  ariaPressed,
  disabled = false,
  title,
  className,
}: GroupMemberTileProps) {
  const interactive = typeof onClick === "function";
  const classes = cn(
    "relative flex min-w-0 flex-col items-center gap-0.5 rounded-xl border px-1.5 pb-2 pt-2.5 text-center transition-colors",
    interactive && "ui-press disabled:cursor-not-allowed disabled:opacity-60",
    selected && "border-accent/50 bg-accent-soft shadow-[var(--c-shadow-sm)]",
    !selected && fixed && "border-accent/20 bg-accent-soft/40",
    !selected &&
      !fixed &&
      muted &&
      "border-border/50 bg-surface-2/60 opacity-70",
    !selected &&
      !fixed &&
      !muted &&
      (variant === "add"
        ? "border-transparent hover:border-accent/40 hover:bg-accent-soft/40"
        : "border-transparent hover:border-border/70 hover:bg-surface-2"),
    className,
  );

  const content = (
    <>
      <span className="relative">
        <EmployeeAvatar employee={{ name, avatar }} size={avatarSize} />
        {badge && (
          <span className="absolute -right-1.5 -top-1.5">{badge}</span>
        )}
      </span>
      <span className="mt-0.5 max-w-full truncate ui-type-note font-medium leading-tight text-text">
        {name}
      </span>
      <span className="max-w-full truncate ui-type-sub leading-tight text-text-muted">
        {role}
      </span>
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-pressed={ariaPressed}
        title={title}
        className={classes}
      >
        {content}
      </button>
    );
  }
  return (
    <div title={title} className={classes}>
      {content}
    </div>
  );
}
