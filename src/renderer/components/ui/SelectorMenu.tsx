/**
 * 聊天选择器（模型 / 权限 / 工作区 / @ 提及）下拉菜单顶部的统一标题行：
 * 左侧标题（可带返回按钮等前置节点）、右侧键盘操作提示。
 * 让四个选择器的菜单头部不再各写一遍间距与排版类。
 */

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn";

/** 聊天选择器下拉菜单容器的统一外观（宽度由调用方通过 className 追加） */
export const SELECTOR_MENU_CLASS =
  "ui-dropdown ui-glass-strong ui-ring z-[60] max-w-[calc(100vw-2rem)] rounded-2xl p-1.5 shadow-[var(--c-shadow)] outline-none";

/** 下拉选项行的统一基座：高亮 / 选中态由调用方用 data-[*] 变体追加 */
export const SELECTOR_ITEM_CLASS =
  "flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-1.5 text-left outline-none transition-colors";

export function SelectorMenuHeader({
  title,
  hint,
  leading,
}: {
  title: ReactNode;
  hint?: ReactNode;
  /** 标题前的操作节点（如 @ 提及的返回按钮） */
  leading?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1 px-2 pb-1 pt-0.5">
      {leading}
      <span className="min-w-0 flex-1 truncate ui-type-sub text-text-muted">
        {title}
      </span>
      {hint && (
        <span className="shrink-0 ui-type-sub text-text-muted/70">{hint}</span>
      )}
    </div>
  );
}

/** 下拉选择器触发器右侧的统一箭头（展开时旋转 180°） */
export function SelectorChevron({ className }: { className?: string }) {
  return (
    <ChevronDown
      className={cn(
        "h-icon-sm w-icon-sm shrink-0 text-text-muted transition-transform",
        className ?? "data-[state=open]:rotate-180",
      )}
    />
  );
}
