/**
 * 路径面包屑
 *
 * 用于层级目录导航（如知识库子目录）：
 * - 除最后一段外都可点击跳转；最后一段为当前所在位置，不可点击
 * - 层级过深时折叠中间段为「…」按钮，点击后用统一菜单列出被隐藏的层级
 * - 单段名称过长时截断，悬停提示完整名称
 */

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronRight, MoreHorizontal } from "lucide-react";

import { cn } from "../../lib/cn";
import { MenuItem, MenuPanel } from "./Menu";
import { Tooltip } from "./Tooltip";

export interface BreadcrumbItem {
  key: string;
  label: string;
  /** 图标组件（lucide），镂空时只显示文字 */
  icon?: LucideIcon;
  /** 点击跳转；缺省表示不可点击（当前层级） */
  onSelect?: () => void;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  /** 无障碍名称（nav 的 aria-label） */
  ariaLabel: string;
  /** 折叠省略号按钮的可读名称 / 提示 */
  moreLabel: string;
  /** 最多显示几段（含首段与末段），超出后折叠中间段；至少为 3 才生效 */
  maxItems?: number;
  className?: string;
}

export function Breadcrumb({
  items,
  ariaLabel,
  moreLabel,
  maxItems = 5,
  className = "",
}: BreadcrumbProps) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  if (items.length === 0) return null;

  const collapsible = items.length > maxItems && maxItems >= 3;
  const tailCount = maxItems - 2;
  const head = collapsible ? items.slice(0, 1) : items;
  const hidden = collapsible ? items.slice(1, items.length - tailCount) : [];
  const tail = collapsible ? items.slice(items.length - tailCount) : [];

  const renderItem = (item: BreadcrumbItem, index: number) => {
    const current = index === items.length - 1;
    const Icon = item.icon;
    const interactive = !current && Boolean(item.onSelect);
    const label = (
      <span className="max-w-44 truncate">{item.label}</span>
    );
    const content = (
      <>
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />}
        {label}
      </>
    );

    if (!interactive) {
      return (
        <span
          key={item.key}
          aria-current={current ? "page" : undefined}
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 ui-type-body",
            current ? "font-medium text-text" : "text-text-muted",
          )}
        >
          {content}
        </span>
      );
    }

    return (
      <Tooltip key={item.key} content={item.label}>
        <button
          type="button"
          onClick={item.onSelect}
          className="ui-press inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 ui-type-body text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
        >
          {content}
        </button>
      </Tooltip>
    );
  };

  const hiddenStartIndex = head.length;

  return (
    <nav aria-label={ariaLabel} className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-0.5">
        {head.map((item, index) => (
          <li key={item.key} className="flex min-w-0 items-center gap-0.5">
            {renderItem(item, index)}
            {index < items.length - 1 && <Separator />}
          </li>
        ))}

        {hidden.length > 0 && (
          <li className="flex min-w-0 items-center gap-0.5">
            <Tooltip content={moreLabel}>
              <button
                type="button"
                aria-label={moreLabel}
                aria-haspopup="menu"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setMenu({ x: rect.left, y: rect.bottom + 4 });
                }}
                className="ui-press inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
            <Separator />
          </li>
        )}

        {tail.map((item, index) => (
          <li
            key={item.key}
            className="flex min-w-0 items-center gap-0.5 last:flex-1"
          >
            {renderItem(item, hiddenStartIndex + hidden.length + index)}
            {hiddenStartIndex + hidden.length + index < items.length - 1 && (
              <Separator />
            )}
          </li>
        ))}
      </ol>

      {menu && hidden.length > 0 && (
        <MenuPanel
          x={menu.x}
          y={menu.y}
          width={220}
          onClose={() => setMenu(null)}
        >
          {hidden.map((item) => (
            <MenuItem
              key={item.key}
              icon={item.icon ?? MoreHorizontal}
              label={item.label}
              onClick={() => {
                setMenu(null);
                item.onSelect?.();
              }}
            />
          ))}
        </MenuPanel>
      )}
    </nav>
  );
}

function Separator() {
  return (
    <ChevronRight
      aria-hidden
      className="h-3.5 w-3.5 shrink-0 text-text-muted opacity-60"
    />
  );
}
