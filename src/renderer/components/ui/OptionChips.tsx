/**
 * 选项段按钮组
 *
 * 收敛「主从式单选/多选 chips」的重复样式。三处典型用法：
 *
 *   // 1. 配置项的单选段（字号、定时方式）：value 字符串，item.id 单选
 *   <OptionChips
 *     items={options}
 *     selected={value}
 *     onSelect={setValue}
 *     showCount          // 选中态在 chip 上展示计数
 *   />
 *
 *   // 2. 页面筛选（来源、星期）：selected 集合，可多选
 *   <OptionChips
 *     items={FILTERS}
 *     selected={selectedSet}     // Set<string> 或 string[]
 *     onToggle={(id) => toggle(id)}
 *     trailing={<span>说明</span>}
 *   />
 *
 * items: { id: string; label: ReactNode; count?: number }[]；item.id === "all"
 * 或 match "all" 的 id 不作为 key 冲突源；选中态 chip = accent-soft 强调，
 * 未选中 = surface-2 中性；可选 count 角标。
 *
 * 不适合：带详细描述的卡片式单选、自定义复杂内容——那些保留各自实现。
 */

import type { ReactNode } from "react";

interface ChipItem {
  id: string | number;
  label: ReactNode;
  /** chip 右上角的小计数，不传则不显示 */
  count?: number;
  /** chip 是否禁用 */
  disabled?: boolean;
}

type ChipId = string | number;

interface BaseProps {
  items: ChipItem[];
  className?: string;
  /** 紧跟在 chips 后的说明，通常右对齐（如「只读来源可引用」） */
  trailing?: ReactNode;
  variant?: "pill" | "rect";
  /** pill 变体的内边距：sm（默认，筛选条）/ md（表单内选项） */
  size?: "sm" | "md";
  /** Field cloneElement 注入：让外层 label 关联到选项组 */
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

interface SingleModeProps extends BaseProps {
  mode: "single";
  selected: ChipId;
  onSelect: (id: ChipId) => void;
}

interface MultiModeProps extends BaseProps {
  mode: "multi";
  selected: Set<ChipId> | ReadonlyArray<ChipId>;
  onToggle: (id: ChipId) => void;
}

type OptionChipsProps = SingleModeProps | MultiModeProps;

const CHIPS_CONTAINER = "flex flex-wrap items-center gap-1.5";

export function OptionChips(props: OptionChipsProps) {
  const { items, className = "", trailing, variant = "pill", size = "sm" } = props;
  const isSelected = (id: ChipId) =>
    props.mode === "single"
      ? props.selected === id
      : props.selected instanceof Set
        ? props.selected.has(id)
        : props.selected.includes(id);

  const disabled = "disabled:cursor-not-allowed disabled:opacity-55";
  const chipClass = (active: boolean) =>
    variant === "pill"
      ? `rounded-md border ui-type-note transition-colors ${disabled} ${
          size === "sm" ? "px-2 py-1" : "px-3 py-1.5"
        } ${
          active
            ? "border-accent/30 bg-accent-soft font-medium text-accent"
            : "border-border bg-transparent text-text-secondary hover:bg-surface-hover hover:text-text"
        }`
      : `flex-1 rounded-lg border px-3 py-2 ui-type-body font-medium transition-colors ${disabled} ${
          active
            ? "border-accent/30 bg-accent-soft text-accent"
            : "border-border bg-transparent text-text-secondary hover:bg-surface-hover hover:text-text"
        }`;

  return (
    <div
      id={props.id}
      role="group"
      aria-labelledby={props["aria-labelledby"]}
      aria-describedby={props["aria-describedby"]}
      className={`${CHIPS_CONTAINER} ${className}`.trim()}
    >
      {items.map((item) => {
        const active = isSelected(item.id);
        const handleClick = () => {
          if (item.disabled) return;
          if (props.mode === "single") props.onSelect(item.id);
          else props.onToggle(item.id);
        };
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            aria-pressed={active}
            onClick={handleClick}
            className={chipClass(active)}
          >
            {item.label}
            {item.count !== undefined && (
              <span className="ml-1 tabular-nums opacity-70">{item.count}</span>
            )}
          </button>
        );
      })}
      {trailing && <span className="ml-auto ui-type-note text-text-muted">{trailing}</span>}
    </div>
  );
}