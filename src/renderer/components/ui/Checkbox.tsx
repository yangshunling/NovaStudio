/**
 * 复选框 / 单选框
 *
 * 全站统一的自绘表单选择控件：
 * - 外观完全由 --c-* token 驱动（描边、底色、强调色、外发光、动效），
 *   不随操作系统/浏览器默认样式漂移；
 * - 底层仍是原生 <input type="checkbox|radio">，键盘、表单、读屏语义不变；
 * - 勾选图标使用弹性曲线缩放淡入，按压有轻微回弹，聚焦有统一焦点环。
 */

import { forwardRef } from "react";
import type { InputHTMLAttributes } from "react";
import { Check } from "lucide-react";
import { cn } from "../../lib/cn";

interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  size?: "sm" | "md" | "lg";
  /** 勾选后的语义色：accent=普通选择，success=完成标记 */
  tone?: "accent" | "success";
}

const BOX_SIZE = { sm: "h-3.5 w-3.5", md: "h-4 w-4", lg: "h-5 w-5" } as const;
const CHECK_SIZE = { sm: "h-2.5 w-2.5", md: "h-3 w-3", lg: "h-3 w-3" } as const;

/** 可见外壳（复选框 / 单选框共用） */
const SHELL_CLASS =
  "flex h-full w-full items-center justify-center border border-border-strong bg-input-bg shadow-[var(--c-inset-shadow)] transition-[background-color,border-color,box-shadow,scale] duration-[var(--c-motion-fast)] ease-[var(--c-ease-standard)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-active:scale-90 peer-disabled:opacity-50";

const SHELL_TONE = {
  accent:
    "peer-hover:border-accent peer-checked:border-accent peer-checked:bg-accent peer-checked:text-accent-foreground peer-checked:shadow-[var(--c-shadow-sm)]",
  success:
    "peer-hover:border-accent peer-hover:bg-accent-soft peer-checked:border-success peer-checked:bg-success/15 peer-checked:text-success peer-checked:peer-hover:border-success peer-checked:peer-hover:bg-success/20",
} as const;

/** 透明原生输入：覆盖在外壳之上，承接点击 / 键盘 / 读屏 */
const INPUT_CLASS =
  "peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer appearance-none rounded-sm opacity-0 disabled:cursor-not-allowed disabled:opacity-50";

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox(
    { size = "sm", tone = "accent", className, ...rest },
    ref,
  ) {
    return (
      <span
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center",
          BOX_SIZE[size],
          className,
        )}
      >
        <input ref={ref} type="checkbox" {...rest} className={INPUT_CLASS} />
        <span
          aria-hidden
          className={cn(
            SHELL_CLASS,
            size === "lg" ? "rounded-md" : "rounded-sm",
            SHELL_TONE[tone],
            "peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100",
          )}
        >
          <Check
            className={cn(
              "scale-75 opacity-0 transition-[scale,opacity] duration-[var(--c-motion-fast)] ease-[var(--c-ease-spring)]",
              CHECK_SIZE[size],
            )}
            strokeWidth={3.2}
          />
        </span>
      </span>
    );
  },
);

/** 单选按钮（与 Checkbox 同一套外壳 / 尺寸 / 状态约定） */
export const Radio = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size">
>(function Radio({ className, ...rest }, ref) {
  return (
    <span
      className={cn(
        "relative inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center",
        className,
      )}
    >
      <input ref={ref} type="radio" {...rest} className={INPUT_CLASS} />
      <span
        aria-hidden
        className={cn(
          SHELL_CLASS,
          "rounded-full",
          "peer-checked:border-accent peer-checked:[&>span]:scale-100",
        )}
      >
        <span className="h-1.5 w-1.5 scale-0 rounded-full bg-accent transition-transform duration-[var(--c-motion-fast)] ease-[var(--c-ease-spring)]" />
      </span>
    </span>
  );
});
