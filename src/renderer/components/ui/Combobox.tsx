/**
 * 可输入的下拉选择器（Combobox）
 *
 * 与 Select 共用一套浮层样式与交互习惯，区别是触发器本身是输入框：
 * - 聚焦 / 点击箭头展开全部候选项；
 * - 输入时按关键字过滤，仍可保留自定义值（适配自定义网关的模型名）；
 * - Enter 选中高亮项，Esc 关闭，方向和 Tab 键可正常操作。
 */

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { FORM_INPUT_CLASS } from "./Field";
import { estimateMenuHeight, placePopup } from "../../lib/popup";
import { useDismissableLayer } from "../../hooks/useDismissableLayer";
import { useT } from "../../i18n";

export interface ComboboxOption {
  value: string;
  /** 省略时直接用 value 展示 */
  label?: string;
}

interface ComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<ComboboxOption>;
  placeholder?: string;
  /** 外层宽度类；输入框会自动占满 */
  className?: string;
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
  "aria-label"?: string;
  /** Field cloneElement 注入：把外层 label / 说明关联到输入框 */
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

export function Combobox({
  value,
  onChange,
  options,
  placeholder,
  className = "",
  minMenuWidth = 180,
  onOpen,
  freeText = true,
  optionStyle,
  inputStyle,
  "aria-label": ariaLabel,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: ComboboxProps) {
  const t = useT();
  const listboxId = useId();
  const optionId = (index: number) => `${listboxId}-option-${index}`;
  const [open, setOpen] = useState(false);
  /** null = 未输入关键字，展示全部候选 */
  const [query, setQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const visibleOptions = useMemo(() => {
    if (query === null) return options;
    const keyword = query.trim().toLowerCase();
    if (!keyword) return options;
    return options.filter((option) =>
      (option.label ?? option.value).toLowerCase().includes(keyword),
    );
  }, [options, query]);

  /** 不可自由输入时，关闭状态回显已选项的名称 */
  const selectedLabel = useMemo(
    () => options.find((option) => option.value === value)?.label ?? value,
    [options, value],
  );
  /*
   * 只读下拉：展开时输入框留空作搜索框（当前选中项改由 placeholder 提示），
   * 关闭后回显已选项。这样聚焦时不需要全选文字，也不会出现整段高亮。
   */
  const displayValue = freeText ? value : open ? (query ?? "") : selectedLabel;
  const inputPlaceholder =
    !freeText && open ? selectedLabel || placeholder : placeholder;

  const openMenu = (resetQuery = true) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    if (resetQuery) setQuery(null);
    setActiveIndex(0);
    setPosition(
      placePopup(wrapper.getBoundingClientRect(), {
        minWidth: minMenuWidth,
        estimatedHeight: estimateMenuHeight(options.length),
      }),
    );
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

  // 外部点击 / Esc / 滚动 / 窗口缩放时关闭
  useDismissableLayer(open, close, [wrapperRef, menuRef], inputRef);

  // 候选列表变化时把高亮项收拢在范围内
  useEffect(() => {
    setActiveIndex((index) =>
      visibleOptions.length === 0
        ? 0
        : Math.min(index, visibleOptions.length - 1),
    );
  }, [visibleOptions]);

  // 高亮项滚动进可视区（长列表用方向键移动时不会跑出视野）
  useEffect(() => {
    if (!open) return;
    const active = menuRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`,
    );
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // 中文输入法选词期间的回车 / 方向键属于输入法，不要当成选择或关闭
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "Tab") {
      close();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (visibleOptions.length === 0) return;
      setActiveIndex((index) => {
        const step = event.key === "ArrowDown" ? 1 : -1;
        return (
          (index + step + visibleOptions.length) % visibleOptions.length
        );
      });
      return;
    }
    if (event.key === "Enter") {
      if (!open) return;
      event.preventDefault();
      const option = visibleOptions[activeIndex];
      if (option) pick(option);
      else close();
    }
  };

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <input
        ref={inputRef}
        id={id}
        value={displayValue}
        placeholder={inputPlaceholder}
        style={inputStyle}
        spellCheck={false}
        autoComplete="off"
        role="combobox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && visibleOptions[activeIndex]
            ? optionId(activeIndex)
            : undefined
        }
        aria-autocomplete="list"
        onChange={(event) => {
          const next = event.target.value;
          // 只读下拉：输入仅用于过滤，不把半截关键字写回设置
          if (freeText) onChange(next);
          setQuery(next);
          setActiveIndex(0);
          // 输入后保持菜单展开，展示过滤结果
          if (!open) openMenu(false);
        }}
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
        className={`${FORM_INPUT_CLASS} pr-8`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("shell.action.expandOptions")}
        onClick={() => {
          if (open) close();
          else openMenu();
          inputRef.current?.focus();
        }}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            tabIndex={-1}
            data-nova-combobox-menu=""
            style={{
              left: position.left,
              top: position.top,
              width: position.width,
              maxHeight: 320,
            }}
            className="ui-dropdown-in ui-glass-strong ui-ring ui-depth fixed z-[60] overflow-y-auto rounded-xl p-1.5"
          >
            {visibleOptions.length === 0 ? (
              <div className="px-2.5 py-2 ui-type-note text-text-muted">
                {freeText ? t("shell.combobox.noMatchFreeText") : t("shell.combobox.noMatch")}
              </div>
            ) : (
              visibleOptions.map((option, index) => {
                const display = option.label ?? option.value;
                const selected = option.value === value;
                return (
                  <button
                    key={option.value}
                    id={optionId(index)}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    data-option-index={index}
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => pick(option)}
                    className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left ui-type-note transition-colors ${
                      selected
                        ? "bg-accent-soft font-medium text-accent"
                        : index === activeIndex
                          ? "bg-surface-hover text-text"
                          : "text-text-secondary hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    <span
                      className="min-w-0 flex-1 truncate"
                      style={optionStyle?.(option)}
                    >
                      {display}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
