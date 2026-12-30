/**
 * 下拉选择器（Radix Select）
 *
 * 原生 <select> 的列表由操作系统渲染，无法跟随皮肤；Radix Select 提供
 * 完全受控的浮层：定位翻转、碰撞收拢、Portal、键盘（方向键 / Enter / Esc /
 * 首字母跳转）、焦点归还、ARIA combobox/listbox 均由 Radix 负责，
 * 样式全部由 --c-* token 工具类接管。
 */

import { Select as SelectPrimitive } from "radix-ui";
import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { SelectorChevron } from "./SelectorMenu";
import { FLOATING_SURFACE_CLASS } from "./floatingStyles";
import { useFloatingLayerOpen } from "./floatingLayer";
import { cn } from "../../lib/cn";
import { useT } from "../../i18n";

export interface SelectOption {
  value: string;
  label: string;
  /** 选项图标（头像 / 品牌图）；菜单与触发器都会展示 */
  icon?: ReactNode;
  /** 与名称同一行的补充说明（如工作区路径）；不传则只显示名称 */
  description?: string;
  /** 悬浮时显示的完整说明（例如工作区绝对路径） */
  title?: string;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  /** 触发器样式（沿用各表单位置现有的输入框 class） */
  className?: string;
  /** 浮层最小宽度；默认 180，长选项可单独调大 */
  minMenuWidth?: number;
  /** 浮层顶部的分组标题（如「工作区」） */
  header?: ReactNode;
  /** 无选项时的提示文案；缺省用通用空态文案 */
  emptyText?: ReactNode;
  /** 触发器内同时展示选项的 description（如名称 + 路径同行） */
  showDescriptionInTrigger?: boolean;
  "aria-label"?: string;
  /** Field cloneElement 注入：把外层 label / 说明关联到触发按钮 */
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

/** Radix Select 不允许空字符串作为选项值；统一加前缀编码，解码后还原业务值 */
const encodeValue = (value: string) => `v:${value}`;
const decodeValue = (value: string) => value.slice(2);

export function Select({
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  className,
  minMenuWidth = 180,
  header,
  emptyText,
  showDescriptionInTrigger = false,
  "aria-label": ariaLabel,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: SelectProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  useFloatingLayerOpen(open);
  const selected = options.find((option) => option.value === value);
  const placeholderText =
    placeholder ?? t("shell.select.placeholder");

  return (
    <SelectPrimitive.Root
      value={selected ? encodeValue(value) : undefined}
      onValueChange={(next) => onChange(decodeValue(next))}
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        data-slot="select-trigger"
        className={cn(
          "group flex h-control items-center justify-between gap-2 text-left outline-none transition-colors",
          "disabled:cursor-not-allowed disabled:opacity-50",
          "data-[placeholder]:text-text-muted",
          className,
        )}
      >
        {/*
         * Radix 的 Select.Value 不透传 className / style（只保留它自己的
         * pointerEvents），直接写在它上面会导致触发器内容失去 flex 布局：
         * 图标与文字被拆成两行、截断也失效。这里用 asChild 把布局类挂到
         * 自己的 span 上，选中值展示时才生效，占位文案仍由 Radix 渲染。
         */}
        <SelectPrimitive.Value placeholder={placeholderText} asChild>
          <span className="flex min-w-0 flex-1 items-center gap-2 truncate">
            {selected?.icon && (
              <span className="flex shrink-0 items-center">{selected.icon}</span>
            )}
            {showDescriptionInTrigger && selected?.description ? (
              <>
                <span className="max-w-[45%] shrink-0 truncate ui-type-item font-medium">
                  {selected.label}
                </span>
                <span className="min-w-0 flex-1 truncate ui-type-code-sm text-text-muted">
                  {selected.description}
                </span>
              </>
            ) : (
              <span className="min-w-0 flex-1 truncate">{selected?.label}</span>
            )}
          </span>
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild>
          <SelectorChevron className="group-data-[state=open]:rotate-180" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          data-slot="select-content"
          style={{
            width: `max(var(--radix-select-trigger-width), ${minMenuWidth}px)`,
          }}
          className={cn(FLOATING_SURFACE_CLASS, "overflow-hidden p-1.5")}
        >
          <SelectPrimitive.Viewport className="max-h-80 overflow-y-auto">
            {header && (
              <div className="px-2.5 pb-1 pt-1.5 ui-type-sub text-text-muted">
                {header}
              </div>
            )}
            {options.length === 0 ? (
              <div className="px-2.5 py-2 ui-type-note text-text-muted">
                {emptyText ?? t("shell.select.empty")}
              </div>
            ) : (
              options.map((option) => {
                const active = option.value === value;
                return (
                  <SelectPrimitive.Item
                    key={option.value}
                    value={encodeValue(option.value)}
                    disabled={option.disabled}
                    textValue={option.label}
                    title={option.title}
                    className={cn(
                      "relative flex w-full select-none items-center gap-2 rounded-md px-2.5 py-2 text-left ui-type-note outline-none transition-colors",
                      "data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
                      "data-[highlighted]:bg-surface-hover data-[highlighted]:text-text",
                      active
                        ? "text-accent data-[state=checked]:bg-accent-soft data-[state=checked]:font-medium data-[state=checked]:text-accent"
                        : "text-text-secondary",
                    )}
                  >
                    {option.icon && (
                      <span className="flex shrink-0 items-center">
                        {option.icon}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      <SelectPrimitive.ItemText>
                        {option.label}
                      </SelectPrimitive.ItemText>
                      {option.description && (
                        <span
                          className={cn(
                            "ml-2 ui-type-code-sm",
                            active ? "text-accent/75" : "text-text-muted",
                          )}
                        >
                          {option.description}
                        </span>
                      )}
                    </span>
                    <SelectPrimitive.ItemIndicator className="shrink-0">
                      <Check className="h-3.5 w-3.5" />
                    </SelectPrimitive.ItemIndicator>
                  </SelectPrimitive.Item>
                );
              })
            )}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
