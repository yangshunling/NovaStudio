/**
 * 表单字段与输入控件（shadcn/ui 风格）
 *
 * 标签 + 控件 + 说明的组合由 Field 统一；输入框只是一层语义 token 类，
 * 所有颜色 / 高度 / 圆角 / 焦点描边来自 --c-* 映射出的工具类。
 *
 * 为兼容现有调用方（Select 触发器等非 input 节点），保留 inputClass /
 * FORM_INPUT_CLASS 两个导出；原生输入统一走 <Input> / <TextInput> / <TextArea>。
 */

import { cloneElement, forwardRef, isValidElement, useId } from "react";
import type {
  InputHTMLAttributes,
  ReactElement,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "../../lib/cn";

/**
 * 输入框外观：按「宽度」与「密度」组合。
 *
 * - form：页面表单，12px + 设计 token 内边距；
 * - compact：工作流编辑器等紧凑面板，14px + 固定内边距。
 */
export function inputClass({
  width = "full",
  density = "form",
}: {
  width?: "full" | "auto";
  density?: "form" | "compact";
} = {}): string {
  return cn(
    "ui-ring bg-input-bg text-text placeholder-text-muted outline-none transition-colors focus:border-input-border-focus",
    width === "full" ? "w-full" : "",
    density === "form"
      ? "h-control rounded-input px-inset ui-type-body"
      : "ui-control-sm rounded-lg px-3 ui-type-note",
  );
}

/** 页面表单的默认输入框（撑满宽度） */
export const FORM_INPUT_CLASS = inputClass();

const INPUT_FRAMED_BASE =
  "ui-ring bg-input-bg text-text placeholder-text-muted outline-none transition-colors focus:border-input-border-focus";
/** 无边框形态：作为自定义外壳（输入区 / 设置控件 / 文档标题）内部的裸输入 */
const INPUT_BARE_BASE =
  "min-w-0 bg-transparent p-0 text-text outline-none placeholder:text-placeholder";

/** 标准输入框：不带 Field 外壳的裸输入（搜索 / 下拉触发器 / 菜单内筛选） */
const INPUT_SIZE_CLASS = {
  /** 40px：页面表单 / 搜索 / 普通输入 */
  md: "h-control rounded-input px-3",
  /** 32px：紧凑面板 / 下拉内搜索 */
  sm: "ui-control-sm rounded-input px-3",
  /** 28px：标签内重命名等行内极小输入 */
  xs: "h-7 rounded-md px-2 ui-type-note",
} as const;

export const Input = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
    size?: keyof typeof INPUT_SIZE_CLASS;
    /** framed=自带描边；bare=无边框，由外层容器提供外壳 */
    variant?: "framed" | "bare";
  }
>(function Input({ className, size = "md", variant = "framed", ...props }, ref) {
  return (
    <input
      ref={ref}
      data-slot="input"
      className={cn(
        variant === "bare"
          ? INPUT_BARE_BASE
          : cn(INPUT_FRAMED_BASE, INPUT_SIZE_CLASS[size]),
        className,
      )}
      {...props}
    />
  );
});

/** 单行输入框：外观固定，宽度默认撑满（固定宽度用外层 div 控制） */
export const TextInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function TextInput({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      data-slot="input"
      className={cn(FORM_INPUT_CLASS, className)}
      {...props}
    />
  );
});

/** 多行输入框：与单行输入同一套描边 / 底色 / 聚焦反馈，但不锁死高度（由 rows 与调用方 className 决定） */
const TEXTAREA_FRAMED_BASE =
  "ui-ring block min-h-[calc(var(--c-size-control-lg)*1.2)] w-full rounded-input bg-input-bg px-inset py-2 ui-type-body text-text placeholder-text-muted outline-none transition-colors focus:border-input-border-focus";
const TEXTAREA_BARE_BASE =
  "block w-full bg-transparent p-0 text-text outline-none placeholder:text-placeholder";

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & {
    /** framed=自带描边；bare=无边框，由外层容器提供外壳 */
    variant?: "framed" | "bare";
  }
>(function TextArea({ className, variant = "framed", ...props }, ref) {
  return (
    <textarea
      ref={ref}
      data-slot="textarea"
      className={cn(
        variant === "bare" ? TEXTAREA_BARE_BASE : TEXTAREA_FRAMED_BASE,
        className,
      )}
      {...props}
    />
  );
});

/** 表单字段标题的统一外观（供 FieldLabel 与无法复用组件的场景引用） */
export const FIELD_LABEL_CLASS = "block cursor-default ui-type-body font-medium text-text";

/**
 * 表单字段标题：统一承担「标题层」，字号比说明文字高一档、全亮、中等字重，
 * 与下方 muted 色的说明文字拉开层次。
 * Field 与自定义分组选择器（部门 / 成员选择）共用，避免各处手写标签样式。
 */
export function FieldLabel({
  label,
  required,
  id,
  htmlFor,
  className = "",
}: {
  label: ReactNode;
  required?: boolean;
  id?: string;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <label
      id={id}
      htmlFor={htmlFor}
      className={cn(FIELD_LABEL_CLASS, className)}
    >
      {label}
      {required && <span className="ml-0.5 text-error">*</span>}
    </label>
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
      data-slot="field"
      className={className.trim()}
    >
      <div className="mb-1.5 flex shrink-0 items-center gap-1">
        <FieldLabel
          id={labelId}
          htmlFor={controlId}
          label={label}
          required={required}
        />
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
