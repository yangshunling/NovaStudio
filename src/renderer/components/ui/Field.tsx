/**
 * 表单字段：标签 + 控件 + 说明
 *
 * 头像、MCP、员工等表单共用，避免各页面各写一份同样的小组件。
 */

import { cloneElement, isValidElement, useId } from "react";
import type {
  InputHTMLAttributes,
  ReactElement,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";

/**
 * 输入框外观：按「宽度」与「密度」组合。
 *
 * - form：页面表单，12px + 设计 token 内边距；
 * - compact：工作流编辑器等紧凑面板，14px + 固定内边距。
 *
 * 宽度单独控制，避免再出现「先拼 w-full 再用正则删掉」的写法。
 */
export function inputClass({
  width = "full",
  density = "form",
}: {
  width?: "full" | "auto";
  density?: "form" | "compact";
} = {}): string {
  const widthClass = width === "full" ? "w-full" : "";
  const densityClass =
    density === "form"
      ? "ui-control px-inset ui-type-body"
      : "ui-control-sm px-3 ui-type-note";
  return `ui-ring rounded-lg bg-input-bg text-text placeholder-text-muted outline-none transition-colors focus:border-input-border-focus ${widthClass} ${densityClass}`.trim();
}

/** 页面表单的默认输入框（撑满宽度） */
export const FORM_INPUT_CLASS = inputClass();

/** 列表行内联重命名输入框（与完整表单的 36px 输入框区分） */
export const INLINE_INPUT_CLASS =
  "ui-ring min-w-0 flex-1 rounded-md border border-input-border bg-input-bg px-2 py-1 ui-type-body text-text outline-none transition-colors focus:border-input-border-focus";

/** 标准输入框：不带 Field 外壳的裸输入（搜索 / 下拉触发器 / 菜单内筛选） */
export function Input({
  className = "",
  size = "md",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  size?: "md" | "sm";
}) {
  const height = size === "md" ? "ui-control" : "ui-control-sm";
  return (
    <input
      className={`ui-ring rounded-input bg-input-bg px-3 text-text placeholder-text-muted outline-none transition-colors focus:border-input-border-focus ${height} ${className}`.trim()}
      {...props}
    />
  );
}

/** 单行输入框：外观固定，宽度默认撑满（固定宽度用外层 div 控制） */
export function TextInput({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${FORM_INPUT_CLASS} ${className}`.trim()} {...props} />;
}

/** 多行输入框 */
export function TextArea({
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea className={`${FORM_INPUT_CLASS} ${className}`.trim()} {...props} />
  );
}

export function Field({
  label,
  hint,
  required,
  className = "",
  children,
}: {
  label: string;
  hint?: ReactNode;
  required?: boolean;
  /** 额外类名：需要字段撑满剩余高度时传 flex-1 */
  className?: string;
  children: ReactNode;
}) {
  const labelId = useId();
  const controlId = useId();
  const hintId = useId();

  /*
   * 给原生输入框补 id / aria-labelledby；对不转发这些属性的自定义控件，
   * 外层 role=group + aria-labelledby 仍能提供可读的字段名。
   */
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: controlId,
        "aria-labelledby": labelId,
        ...(hint ? { "aria-describedby": hintId } : {}),
      })
    : children;

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={className.trim()}
    >
      <div className="mb-1.5 flex shrink-0 items-center gap-1 ui-type-label text-text-secondary">
        <label id={labelId} htmlFor={controlId} className="cursor-default">
          {label}
          {required && <span className="ml-0.5 text-error">*</span>}
        </label>
      </div>
      {control}
      {hint && (
        <p id={hintId} className="mt-1 shrink-0 ui-type-note text-text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
