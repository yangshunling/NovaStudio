/**
 * 分段页签 / 筛选器（Radix Tabs）
 *
 * 详情页页签、运行记录筛选、员工抽屉标签统一使用这套：
 * 容器 rounded-xl + surface-hover，选中项浮起为 surface 背景。
 * 键盘方向键 / Home / End、roving tabindex 与 ARIA 由 Radix Tabs 负责。
 */

import { Tabs } from "radix-ui";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Tooltip } from "./Tooltip";

interface SegmentedOption<T extends string> {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  count?: number;
  /** 仅有图标时提供可读名称 */
  title?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  fill = false,
  className = "",
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
  /** sm：工具条内的紧凑尺寸 */
  size?: "sm" | "md";
  /** 页签均分整行宽度（配合 w-full 使用） */
  fill?: boolean;
  className?: string;
}) {
  const compact = size === "sm";
  const listRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const optionKey = options.map((option) => option.id).join("\u0000");

  // 选中背景做成一块滑动的指示块：切换页签时从旧位置滑到新位置，
  // 而不是原地消失再出现。位置用 offsetLeft / offsetTop 相对列表容器测量。
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const activeEl = list.querySelector<HTMLElement>('[data-active="true"]');
      if (!activeEl) {
        setThumb(null);
        return;
      }
      const next = {
        x: activeEl.offsetLeft,
        y: activeEl.offsetTop,
        w: activeEl.offsetWidth,
        h: activeEl.offsetHeight,
      };
      setThumb((prev) =>
        prev &&
        prev.x === next.x &&
        prev.y === next.y &&
        prev.w === next.w &&
        prev.h === next.h
          ? prev
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    list
      .querySelectorAll<HTMLElement>('[data-slot="segmented-tab"]')
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [value, optionKey, size]);

  return (
    <Tabs.Root
      value={value}
      onValueChange={(next) => onChange(next as T)}
      className="contents"
    >
      <Tabs.List
        ref={listRef}
        aria-orientation="horizontal"
        className={cn(
          "relative flex flex-wrap items-center bg-surface-hover/60 shadow-[var(--c-inset-shadow)]",
          compact ? "gap-0.5 rounded-lg p-0.5" : "gap-1 rounded-xl p-1",
          fill && "w-full flex-nowrap",
          className,
        )}
      >
        {thumb && (
          <span
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 bg-surface shadow-[var(--c-shadow-sm)] transition-[transform,width,height] duration-[var(--c-motion-base)] ease-[var(--c-ease-out)]"
            style={{
              width: thumb.w,
              height: thumb.h,
              transform: `translate(${thumb.x}px, ${thumb.y}px)`,
              borderRadius: compact
                ? "var(--c-radius-md)"
                : "var(--c-radius-lg)",
            }}
          />
        )}
        {options.map((option) => {
          const active = option.id === value;
          return (
          // 纯图标页签靠 title 兜底说明；没有 title 时 Tooltip 自动不包装
          <Tooltip key={option.id} content={option.title}>
            <Tabs.Trigger
              value={option.id}
              aria-label={option.title}
              data-slot="segmented-tab"
              data-active={active || undefined}
              className={cn(
                "relative z-[1] flex items-center ui-type-label outline-none transition-[color,scale] duration-[var(--c-motion-fast)] ease-[var(--c-ease-standard)] active:scale-[0.98]",
                compact
                  ? "gap-1 rounded-md px-2 py-1"
                  : "gap-1.5 rounded-lg px-3 py-1.5",
                fill && "flex-1 justify-center",
                // 不用 data-[state]：外层 Tooltip.Trigger 会把自身的 data-state
                // 合并到 Tabs.Trigger 上，覆盖 Radix 写入的 active/inactive
                active ? "text-text" : "text-text-muted hover:text-text",
              )}
            >
              {option.icon}
              {option.label}
              {typeof option.count === "number" && (
                <span className="ui-type-sub tabular-nums text-text-muted">
                  {option.count}
                </span>
              )}
            </Tabs.Trigger>
          </Tooltip>
          );
        })}
      </Tabs.List>
    </Tabs.Root>
  );
}
