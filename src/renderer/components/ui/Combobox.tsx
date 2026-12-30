/**
 * 可输入的下拉选择器（Radix Popover + cmdk Command）
 *
 * 与 Select 共用一套浮层样式与交互习惯，区别是触发器本身是输入框：
 * - 聚焦 / 点击箭头展开全部候选项；
 * - 输入时按关键字过滤，仍可保留自定义值（适配自定义网关的模型名）；
 * - Enter 选中高亮项，Esc 关闭，方向和 Tab 键可正常操作。
 *
 * 浮层定位 / 外部点击 / Esc 由 Radix Popover 负责；候选项的高亮移动、
 * Enter 选择、键盘与 ARIA 由 cmdk Command 负责；这里只保留「输入框即触发器」
 * 的业务状态（展开、过滤关键字、只读回显）。
 *
 * 输入框使用原生 <input> 而不是 Command.Input：
 * Command.Input 会把 id / aria-labelledby / aria-expanded 写死为内部值，
 * 导致 Field 注入的 id / aria-labelledby 失效、折叠时 aria-expanded 仍为 true。
 */

import { Popover as PopoverPrimitive } from "radix-ui";
import { Command, useCommandState } from "cmdk";
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  RefObject,
} from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn";
import { FORM_INPUT_CLASS, inputClass } from "./Field";
import { IconAction } from "./IconAction";
import { FLOATING_SURFACE_CLASS } from "./floatingStyles";
import { useFloatingLayerOpen } from "./floatingLayer";
import { useT } from "../../i18n";

export interface ComboboxOption {
  value: string;
  /** 省略时直接用 value 展示 */
  label?: string;
  /** 选项图标（头像 / 品牌图）；浮层与触发器回显都会展示 */
  icon?: ReactNode;
  /** 与名称同一行的补充说明（如职位）；参与搜索匹配 */
  description?: string;
}

interface ComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<ComboboxOption>;
  placeholder?: string;
  /** 外层宽度类；输入框会自动占满 */
  className?: string;
  /** 输入框密度：md 为页面表单（40px），sm 为紧凑面板（32px） */
  size?: "md" | "sm";
  /** 浮层最小宽度；默认 180，长选项可单独调大 */
  minMenuWidth?: number;
  /** 展开下拉时触发，可用于按最新条件刷新候选项 */
  onOpen?: () => void;
  /**
   * 是否允许输入任意值（默认 true，适配模型名这类自定义值）。
   * 为 false 时输入只用于过滤，关闭后回显当前选中项，不会把半截关键字写回。
   */
  freeText?: boolean;
  /** 候选项行内样式（字体选择器用来让每个名字用自身字体预览） */
  optionStyle?: (option: ComboboxOption) => CSSProperties;
  /** 输入框文字样式（跟随当前选中字体） */
  inputStyle?: CSSProperties;
  /** 挂载后自动聚焦输入框（只读下拉会直接展开并进入搜索） */
  autoFocus?: boolean;
  "aria-label"?: string;
  /** Field cloneElement 注入：把外层 label / 说明关联到输入框 */
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

/** 输入框拆成独立组件，以便在 Command 上下文里读取当前高亮项 id */
function ComboboxInput({
  inputRef,
  id,
  open,
  listboxId,
  value,
  placeholder,
  style,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  autoFocus,
  onChangeValue,
  onFocus,
  onClick,
  onKeyDown,
  className,
}: {
  inputRef: RefObject<HTMLInputElement>;
  id?: string;
  open: boolean;
  listboxId?: string;
  value: string;
  placeholder?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  autoFocus?: boolean;
  onChangeValue: (next: string) => void;
  onFocus: () => void;
  onClick: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  className: string;
}) {
  const activeOptionId = useCommandState(
    (state) => state.selectedItemId as string | undefined,
  );
  return (
    <input
      ref={inputRef}
      id={id}
      value={value}
      placeholder={placeholder}
      style={style}
      spellCheck={false}
      autoComplete="off"
      role="combobox"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listboxId : undefined}
      aria-activedescendant={open ? activeOptionId : undefined}
      aria-autocomplete="list"
      autoFocus={autoFocus}
      onChange={(event) => onChangeValue(event.target.value)}
      onFocus={onFocus}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={className}
    />
  );
}

export function Combobox({
  value,
  onChange,
  options,
  placeholder,
  className = "",
  size = "md",
  minMenuWidth = 180,
  onOpen,
  freeText = true,
  optionStyle,
  inputStyle,
  autoFocus = false,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  id,
}: ComboboxProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  useFloatingLayerOpen(open);
  /** cmdk List 生成的 listbox id（用于 aria-controls） */
  const [listboxId, setListboxId] = useState<string | undefined>(undefined);
  const handleListRef = useCallback((node: HTMLDivElement | null) => {
    if (node && node.id) setListboxId(node.id);
  }, []);
  /** null = 未输入关键字，展示全部候选 */
  const [query, setQuery] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  const visibleOptions = useMemo(() => {
    if (query === null) return options;
    const keyword = query.trim().toLowerCase();
    if (!keyword) return options;
    return options.filter((option) =>
      (option.label ?? option.value).toLowerCase().includes(keyword) ||
      (option.description ?? "").toLowerCase().includes(keyword),
    );
  }, [options, query]);

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  );
  /** 不可自由输入时，关闭状态回显已选项的名称 */
  const selectedLabel = selectedOption?.label ?? value;
  /** 关闭状态下回显已选项图标（展开后输入框作为搜索框，不再展示） */
  const triggerIcon = !open ? selectedOption?.icon : undefined;
  /*
   * 只读下拉：展开时输入框留空作搜索框（当前选中项改由 placeholder 提示），
   * 关闭后回显已选项。这样聚焦时不需要全选文字，也不会出现整段高亮。
   */
  const displayValue = freeText ? value : open ? (query ?? "") : selectedLabel;
  const inputPlaceholder =
    !freeText && open ? selectedLabel || placeholder : placeholder;

  const openMenu = (resetQuery = true) => {
    if (resetQuery) setQuery(null);
    setOpen(true);
    onOpen?.();
  };

  const close = () => {
    setOpen(false);
    setQuery(null);
  };

  const pick = (option: ComboboxOption) => {
    onChange(option.value);
    close();
    inputRef.current?.focus();
  };

  const handleValueChange = (next: string) => {
    // 只读下拉：输入仅用于过滤，不把半截关键字写回设置
    if (freeText) onChange(next);
    setQuery(next);
    // 输入后保持菜单展开，展示过滤结果
    if (!open) openMenu(false);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    // 中文输入法选词期间的回车 / 方向键属于输入法
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openMenu();
        return;
      }
      // 菜单关闭时 cmdk 根节点仍会拦截 Home / End / Enter（导致输入框里
      // 光标移动与回车失效），只在这些键上截停，其它按键照常冒泡
      if (event.key === "Home" || event.key === "End" || event.key === "Enter") {
        event.stopPropagation();
      }
      return;
    }
    // 没有候选时回车关闭（有候选时交给 cmdk 选中当前高亮项）
    if (event.key === "Enter" && visibleOptions.length === 0) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  const isAnchorTarget = (target: EventTarget | null) =>
    target instanceof Node && Boolean(anchorRef.current?.contains(target));

  return (
    <Command shouldFilter={false} loop className={cn("relative", className)}>
      <PopoverPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <PopoverPrimitive.Anchor asChild>
          <div ref={anchorRef} className="relative">
            {triggerIcon && (
              <span className="pointer-events-none absolute left-2.5 top-1/2 flex -translate-y-1/2 items-center">
                {triggerIcon}
              </span>
            )}
            <ComboboxInput
              inputRef={inputRef}
              id={id}
              open={open}
              listboxId={listboxId}
              value={displayValue}
              placeholder={inputPlaceholder}
              style={inputStyle}
              ariaLabel={ariaLabel}
              ariaLabelledBy={ariaLabelledBy}
              ariaDescribedBy={ariaDescribedBy}
              autoFocus={autoFocus}
              onChangeValue={handleValueChange}
              onFocus={() => {
                // 只读下拉：聚焦即展开，输入框已清空，直接输入就是搜索关键字
                if (freeText || open) return;
                openMenu();
              }}
              onClick={() => {
                if (open) return;
                openMenu();
              }}
              onKeyDown={handleKeyDown}
              className={cn(
                size === "sm"
                  ? inputClass({ density: "compact" })
                  : FORM_INPUT_CLASS,
                "shrink-0 pr-8",
                triggerIcon && "pl-9",
              )}
            />
            <IconAction
              icon={
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform",
                    open && "rotate-180",
                  )}
                />
              }
              label={t("shell.action.expandOptions")}
              tabIndex={-1}
              onClick={() => {
                if (open) close();
                else openMenu();
                inputRef.current?.focus();
              }}
              className="absolute right-1 top-1/2 -translate-y-1/2"
            />
          </div>
        </PopoverPrimitive.Anchor>

        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="start"
            side="bottom"
            sideOffset={4}
            collisionPadding={8}
            data-slot="combobox-content"
            role="presentation"
            // 焦点始终留在输入框里，浮层不抢焦点
            onOpenAutoFocus={(event) => event.preventDefault()}
            // 输入框与箭头属于触发器本身：焦点在它们之间移动不算「离开浮层」
            onFocusOutside={(event) => {
              if (isAnchorTarget(event.target)) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (isAnchorTarget(event.target)) event.preventDefault();
            }}
            style={{
              width: `max(var(--radix-popover-trigger-width), ${minMenuWidth}px)`,
            }}
            className={cn(FLOATING_SURFACE_CLASS, "overflow-hidden p-1.5")}
          >
            <Command.List
              ref={handleListRef}
              label={ariaLabel ?? placeholder ?? t("shell.action.expandOptions")}
              className="max-h-80 overflow-y-auto"
            >
              {visibleOptions.length === 0 ? (
                <div className="px-2.5 py-2 ui-type-note text-text-muted">
                  {freeText
                    ? t("shell.combobox.noMatchFreeText")
                    : t("shell.combobox.noMatch")}
                </div>
              ) : (
                visibleOptions.map((option) => {
                  const display = option.label ?? option.value;
                  const selected = option.value === value;
                  return (
                    <Command.Item
                      key={option.value}
                      value={option.value === "" ? "\u0000" : option.value}
                      onSelect={() => pick(option)}
                      className={cn(
                        "ui-hover-surface flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-2 text-left ui-type-note outline-none transition-colors",
                        selected
                          ? "bg-accent-soft font-medium text-accent"
                          : "text-text-secondary hover:bg-surface-hover hover:text-text data-[selected=true]:bg-surface-hover data-[selected=true]:text-text",
                      )}
                    >
                      {option.icon && (
                        <span className="flex shrink-0 items-center">
                          {option.icon}
                        </span>
                      )}
                      <span
                        className="min-w-0 flex-1 truncate"
                        style={optionStyle?.(option)}
                      >
                        {display}
                        {option.description && (
                          <span
                            className={cn(
                              "ml-2 ui-type-code-sm",
                              selected ? "text-accent/75" : "text-text-muted",
                            )}
                          >
                            {option.description}
                          </span>
                        )}
                      </span>
                      {selected && (
                        <Check className="h-3.5 w-3.5 shrink-0" />
                      )}
                    </Command.Item>
                  );
                })
              )}
            </Command.List>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </Command>
  );
}
