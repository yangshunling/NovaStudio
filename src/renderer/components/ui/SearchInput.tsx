/**
 * 搜索输入框 —— 全站搜索框的唯一实现
 *
 * 收敛各 View 里重复手写的「圆角搜索框 + 图标 + 清除按钮」。
 * 所有搜索框统一使用本组件，视觉（高度 / 圆角 / 描边 / 图标 / 字号 / 清除按钮）
 * 只在这里定义；要调整全站搜索框外观，改这一处即可。
 *
 *   <SearchInput value={query} onChange={setQuery} placeholder="搜索名称 / 描述" />
 *   <SearchInput widthClass="w-full" value={...} onChange={...} placeholder="搜索名称" />
 *
 * 布局相关的宽度 / 外边距通过 widthClass / className 由调用方控制。
 */

import { forwardRef, useImperativeHandle, useRef } from "react";
import type { KeyboardEventHandler } from "react";
import { Search, X } from "lucide-react";
import { IconAction } from "./IconAction";
import { useT } from "../../i18n";
import { cn } from "../../lib/cn";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** 无障碍名称；省略时退回 placeholder */
  ariaLabel?: string;
  /** 容器宽度（布局用），默认 w-64（需要撑满父容器时传 "w-full"） */
  widthClass?: string;
  /** 打开面板即聚焦（如表情选择器） */
  autoFocus?: boolean;
  className?: string;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  function SearchInput(
    {
      value,
      onChange,
      placeholder,
      ariaLabel,
      widthClass = "w-64",
      className = "",
      autoFocus,
      onKeyDown,
    },
    ref,
  ) {
    const t = useT();
    const inputRef = useRef<HTMLInputElement>(null);
    /** 把内部输入框转发给调用方的 ref（清空后需要把焦点还给输入框） */
    useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, []);
    return (
      <div
        data-slot="search-input"
        className={cn(
          "ui-ring h-control-lg flex items-center gap-1.5 rounded-input bg-input-bg px-3 text-text",
          widthClass,
          className,
        )}
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-text-muted" />
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            // Esc 清空当前搜索词；有内容时优先清空，不把事件冒泡给外层关闭弹层
            if (
              event.key === "Escape" &&
              value !== "" &&
              !event.defaultPrevented
            ) {
              event.preventDefault();
              event.stopPropagation();
              onChange("");
            }
          }}
          placeholder={placeholder}
          aria-label={ariaLabel ?? placeholder}
          className="min-w-0 flex-1 bg-transparent ui-type-note outline-none placeholder:text-placeholder"
        />
        {value !== "" && (
          <IconAction
            icon={<X className="h-3 w-3" />}
            label={t("empty.clearSearch")}
            size="xs"
            tone="plain"
            onClick={() => {
              onChange("");
              // 点清除按钮后把焦点交还输入框，可以直接继续打字
              inputRef.current?.focus();
            }}
            className="shrink-0 rounded-full text-text-muted hover:text-text"
          />
        )}
      </div>
    );
  },
);
