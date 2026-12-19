/**
 * 选项段按钮组（Radix ToggleGroup）
 *
 * 收敛「主从式单选/多选 chips」的重复样式。三处典型用法：
 *
 *   // 1. 配置项的单选段（字号、定时方式）：value 字符串，item.id 单选
 *   <OptionChips
 *     items={options}
 *     selected={value}
 *     onSelect={setValue}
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
 * 键盘方向键、roving focus、aria-pressed 由 Radix ToggleGroup 负责；
 * 选中态由 data-state="on" 驱动样式。
 *
 * 不适合：带详细描述的卡片式单选、自定义复杂内容——那些保留各自实现。
 */

import * as ToggleGroup from "@radix-ui/react-toggle-group";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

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

/** Radix ToggleGroup 的值必须是字符串；给数字 id 加前缀避免与字符串 id 撞车 */
const encodeId = (id: ChipId) => (typeof id === "number" ? `n:${id}` : `s:${id}`);
const decodeId = (value: string): ChipId => {
  const raw = value.slice(2);
  return value.startsWith("n:") ? Number(raw) : raw;
};

const CHIP_BASE = [
  "outline-none transition-[color,background-color,border-color,box-shadow,scale] duration-[var(--c-motion-fast)] ease-[var(--c-ease-standard)] active:scale-[0.97]",
  "data-[state=on]:border-accent/30 data-[state=on]:bg-accent-soft data-[state=on]:text-accent data-[state=on]:shadow-[var(--c-shadow-sm)]",
  "data-[state=off]:border-border data-[state=off]:bg-transparent data-[state=off]:text-text-secondary",
  "data-[state=off]:hover:bg-surface-hover data-[state=off]:hover:text-text",
  "disabled:cursor-not-allowed disabled:opacity-55",
];

function chipClass(variant: "pill" | "rect", size: "sm" | "md") {
  if (variant === "pill") {
    return cn(
      "rounded-md border ui-type-note",
      size === "sm" ? "px-2 py-1" : "px-3 py-1.5",
      "data-[state=on]:font-medium",
      CHIP_BASE,
    );
  }
  return cn(
    "flex-1 rounded-lg border px-3 py-2 ui-type-body font-medium",
    CHIP_BASE,
  );
}

function ChipContent({ item }: { item: ChipItem }) {
  return (
    <>
      {item.label}
      {item.count !== undefined && (
        <span className="ml-1 tabular-nums opacity-70">{item.count}</span>
      )}
    </>
  );
}

export function OptionChips(props: OptionChipsProps) {
  const { items, className = "", trailing, variant = "pill", size = "sm" } = props;

  const isSelected = (id: ChipId) =>
    props.mode === "single"
      ? props.selected === id
      : props.selected instanceof Set
        ? props.selected.has(id)
        : props.selected.includes(id);

  const itemClass = chipClass(variant, size);
  const groupProps = {
    id: props.id,
    "aria-labelledby": props["aria-labelledby"],
    "aria-describedby": props["aria-describedby"],
    className: cn("flex flex-wrap items-center gap-1.5", className),
  };

  const trailingNode = trailing && (
    <span className="ml-auto ui-type-note text-text-muted">{trailing}</span>
  );

  return props.mode === "single" ? (
        <ToggleGroup.Root
          type="single"
          value={encodeId(props.selected)}
          // 再次点击已选中项时 Radix 会传空串：忽略即可保持「始终选中一项」
          onValueChange={(next) => {
            if (!next) return;
            props.onSelect(decodeId(next));
          }}
          {...groupProps}
        >
          {items.map((item) => (
            <ToggleGroup.Item
              key={item.id}
              value={encodeId(item.id)}
              disabled={item.disabled}
              className={itemClass}
            >
              <ChipContent item={item} />
            </ToggleGroup.Item>
          ))}
          {trailingNode}
        </ToggleGroup.Root>
      ) : (
        <ToggleGroup.Root
          type="multiple"
          value={items.filter((item) => isSelected(item.id)).map((item) => encodeId(item.id))}
          onValueChange={(next) => {
            const nextSet = new Set(next);
            const changed = items.find(
              (item) => isSelected(item.id) !== nextSet.has(encodeId(item.id)),
            );
            if (changed) props.onToggle(changed.id);
          }}
          {...groupProps}
        >
          {items.map((item) => (
            <ToggleGroup.Item
              key={item.id}
              value={encodeId(item.id)}
              disabled={item.disabled}
              className={itemClass}
            >
              <ChipContent item={item} />
            </ToggleGroup.Item>
          ))}
          {trailingNode}
        </ToggleGroup.Root>
      );
}
