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

import { ToggleGroup } from "radix-ui";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

interface ChipItem {
  id: string | number;
  label: ReactNode;
  /** 选项前置图标（segmented 变体用来放策略 / 门禁图标等） */
  icon?: ReactNode;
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
  /**
   * pill      ：紧凑胶囊（默认）
   * rect      ：表单内等宽方块
   * choice    ：待办周报等面板里的选项按钮（圆角按钮，选中提亮）
   * filter    ：筛选条里的胶囊页签
   * segmented ：工作流节点属性等整宽分段选择器（等分列 + 图标 + 选中提亮）
   */
  variant?: "pill" | "rect" | "choice" | "filter" | "segmented";
  /** 选中态语义色：accent=默认强调色，warm=琥珀暖色（仅 choice 生效） */
  tone?: "accent" | "warm";
  /** 选中项前显示对勾（仅 choice 生效） */
  showCheck?: boolean;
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

const CHIP_MOTION =
  "outline-none transition-[color,background-color,border-color,box-shadow,scale] duration-[var(--c-motion-fast)] ease-[var(--c-ease-standard)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55";

const CHIP_BASE = [
  CHIP_MOTION,
  "data-[state=on]:border-accent/30 data-[state=on]:bg-accent-soft data-[state=on]:text-accent data-[state=on]:shadow-[var(--c-shadow-sm)]",
  "data-[state=off]:border-border data-[state=off]:bg-transparent data-[state=off]:text-text-secondary",
  "data-[state=off]:hover:bg-surface-hover data-[state=off]:hover:text-text",
];

const CHOICE_OFF =
  "data-[state=off]:border-border data-[state=off]:bg-transparent data-[state=off]:text-text-secondary data-[state=off]:hover:border-border-strong data-[state=off]:hover:text-text";

const CHOICE_ACCENT = [
  CHIP_MOTION,
  CHOICE_OFF,
  "data-[state=on]:border-accent data-[state=on]:bg-selected data-[state=on]:font-semibold data-[state=on]:text-text",
];

const CHOICE_WARM = [
  CHIP_MOTION,
  CHOICE_OFF,
  "data-[state=on]:border-hue-amber data-[state=on]:bg-hue-amber/15 data-[state=on]:font-semibold data-[state=on]:text-hue-amber",
];

const FILTER_CHIP = [
  CHIP_MOTION,
  CHOICE_OFF,
  "data-[state=on]:border-accent/50 data-[state=on]:bg-selected data-[state=on]:font-semibold data-[state=on]:text-text",
];

function chipClass(
  variant: "pill" | "rect" | "choice" | "filter" | "segmented",
  size: "sm" | "md",
  tone: "accent" | "warm",
) {
  if (variant === "segmented") {
    return cn(
      "ui-press flex items-center justify-center gap-1.5 rounded-md px-2 py-2 ui-type-body font-medium transition-colors",
      "data-[state=on]:bg-surface data-[state=on]:text-text",
      "data-[state=off]:text-text-muted data-[state=off]:hover:bg-surface/60 data-[state=off]:hover:text-text",
    );
  }
  if (variant === "choice") {
    return cn(
      "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3.5 ui-type-note",
      tone === "warm" ? CHOICE_WARM : CHOICE_ACCENT,
    );
  }
  if (variant === "filter") {
    return cn(
      "inline-flex h-7 items-center rounded-full border px-3.5 ui-type-note",
      FILTER_CHIP,
    );
  }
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

function ChipContent({
  item,
  selected,
  showCheck,
}: {
  item: ChipItem;
  selected: boolean;
  showCheck: boolean;
}) {
  return (
    <>
      {showCheck && selected && (
        <Check aria-hidden className="h-3 w-3 shrink-0" strokeWidth={2.8} />
      )}
      {item.icon}
      {item.label}
      {item.count !== undefined && (
        <span className="ml-1 tabular-nums opacity-70">{item.count}</span>
      )}
    </>
  );
}

export function OptionChips(props: OptionChipsProps) {
  const {
    items,
    className = "",
    trailing,
    variant = "pill",
    tone = "accent",
    showCheck = false,
    size = "sm",
  } = props;

  const isSelected = (id: ChipId) =>
    props.mode === "single"
      ? props.selected === id
      : props.selected instanceof Set
        ? props.selected.has(id)
        : props.selected.includes(id);

  const itemClass = cn(
    variant === "choice" || variant === "filter" ? "inline-flex items-center" : "",
    chipClass(variant, size, tone),
  );
  const isSegmented = variant === "segmented";
  const groupProps = {
    id: props.id,
    "aria-labelledby": props["aria-labelledby"],
    "aria-describedby": props["aria-describedby"],
    className: cn(
      isSegmented
        ? "grid gap-1 rounded-xl bg-surface-hover p-1"
        : "flex flex-wrap items-center gap-1.5",
      className,
    ),
    style: isSegmented
      ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }
      : undefined,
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
              <ChipContent
                item={item}
                selected={props.selected === item.id}
                showCheck={variant === "choice" && showCheck}
              />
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
              <ChipContent
                item={item}
                selected={isSelected(item.id)}
                showCheck={variant === "choice" && showCheck}
              />
            </ToggleGroup.Item>
          ))}
          {trailingNode}
        </ToggleGroup.Root>
      );
}
