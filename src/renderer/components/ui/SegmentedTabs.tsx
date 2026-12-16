/**
 * 分段页签 / 筛选器
 *
 * 详情页页签、运行记录筛选、员工抽屉标签统一使用这套：
 * 容器 rounded-xl + surface-hover，选中项浮起为 surface 背景。
 */

import { useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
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
  className = "",
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
  /** sm：工具条内的紧凑尺寸（文件预览的图标切换等） */
  size?: "md" | "sm";
  className?: string;
}) {
  const compact = size === "sm";
  const containerRef = useRef<HTMLDivElement>(null);
  const hasActiveOption = options.some((option) => option.id === value);

  /** 标准 tablist 键盘：左右方向键切换并移动焦点，Home/End 到首尾 */
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    if (options.length === 0) return;
    const currentIndex = Math.max(
      0,
      options.findIndex((option) => option.id === value),
    );
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? options.length - 1
          : event.key === "ArrowRight"
            ? (currentIndex + 1) % options.length
            : (currentIndex - 1 + options.length) % options.length;
    const next = options[nextIndex];
    if (!next) return;
    if (next.id !== value) onChange(next.id);
    requestAnimationFrame(() => {
      const buttons =
        containerRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      buttons?.[nextIndex]?.focus();
    });
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-orientation="horizontal"
      onKeyDown={handleKeyDown}
      className={`flex flex-wrap items-center ${
        compact ? "gap-0.5 rounded-lg p-0.5" : "gap-1 rounded-xl p-1"
      } bg-surface-hover/60 ${className}`.trim()}
    >
      {options.map((option, index) => {
        const active = option.id === value;
        return (
          // 纯图标页签靠 title 兜底说明；没有 title 时 Tooltip 自动不包装
          <Tooltip key={option.id} content={option.title}>
            <button
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active || (!hasActiveOption && index === 0) ? 0 : -1}
              aria-label={option.title}
              onClick={() => onChange(option.id)}
              className={`flex items-center ${
                compact
                  ? "gap-1 rounded-md px-2 py-1"
                  : "gap-1.5 rounded-lg px-3 py-1.5"
              } ui-type-label transition-colors ${
                active
                  ? "bg-surface text-text"
                  : "text-text-muted hover:text-text"
              }`}
            >
              {option.icon}
              {option.label}
              {typeof option.count === "number" && (
                <span className="ui-type-sub tabular-nums opacity-60">
                  {option.count}
                </span>
              )}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
