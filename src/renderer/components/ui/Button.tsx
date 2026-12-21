/**
 * 通用按钮（shadcn/ui 风格：cva 变体 + Tailwind token 工具类）
 *
 * 所有颜色 / 圆角 / 高度 / 动效来自 --c-* token 映射出的工具类，
 * 换肤只切 html[data-theme]，组件本身不出现任何具体皮肤 id 或硬编码色值。
 * 调用方传入的 className 经 cn 合并，冲突时覆盖默认样式。
 *
 *   <Button variant="primary" loading={saving} onClick={save}>保存</Button>
 *   <Button variant="dangerLink" size="sm" icon={<Trash2 />}>删除</Button>
 */

import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/cn";
import { Spinner } from "./Spinner";

/**
 * 按钮外观的唯一来源。
 * 焦点环：全局兜底是强调色；危险类变体用 important 把描边改成错误色
 * （全局规则未分层，优先级高于 Tailwind utilities 层）。
 */
const buttonVariants = cva(
  [
    "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap",
    "rounded-btn border font-medium outline-none",
    "transition-[color,background-color,border-color,box-shadow,translate,scale,filter]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-55",
    "[&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        /** 主按钮（发送 / 确认 / 下发任务）：实心主色 + 轻微浮起 */
        primary: [
          "border-btn-primary-border [background:var(--c-btn-primary-bg)] text-btn-primary-text shadow-[var(--c-btn-primary-shadow)]",
          "hover:-translate-y-px hover:brightness-105",
          "active:translate-y-0 active:scale-[0.97] active:brightness-95",
        ],
        /** 次级按钮（取消 / 常规操作）：描边 + 透明底 */
        ghost: [
          "border-btn-ghost-border bg-transparent text-btn-ghost-text",
          "hover:border-btn-ghost-hover-border hover:bg-btn-ghost-hover-bg hover:text-btn-ghost-hover-text hover:shadow-[var(--c-shadow-sm)]",
          "active:brightness-[0.96]",
        ],
        /** 危险按钮（删除等不可恢复操作）：实心错误色 */
        danger: [
          "border-error bg-error text-btn-danger-text",
          "focus-visible:outline-error!",
          "hover:brightness-[0.94] active:scale-[0.97] active:brightness-[0.88]",
        ],
        /** 危险操作的浅色按钮（终止运行 / 停止任务） */
        dangerSoft: [
          "border-error/40 bg-error-bg text-error",
          "focus-visible:outline-error!",
          "hover:border-error active:scale-[0.97]",
        ],
        /** 危险操作的次级入口（抽屉页脚的“删除”） */
        dangerLink: [
          "border-transparent bg-transparent text-error",
          "focus-visible:outline-error!",
          "hover:bg-error-bg active:brightness-[0.96]",
        ],
        /** 暖色强调操作（待办页生成周报等，与琥珀色分区呼应） */
        warm: [
          "border-hue-amber/50 bg-hue-amber/20 text-hue-amber",
          "hover:border-hue-amber hover:bg-hue-amber/25",
          "active:scale-[0.97]",
        ],
      },
      size: {
        /** md=36px/body */
        md: "h-control-lg px-card text-body",
        /** sm=32px/meta */
        sm: "h-control px-3 text-meta",
        /** xs=28px/meta */
        xs: "h-control-sm px-2.5 text-meta",
      },
    },
    defaultVariants: {
      variant: "ghost",
      size: "md",
    },
  },
);

interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** 提交中：显示转圈并禁用 */
  loading?: boolean;
  /** 按钮图标（loading 时会被转圈替代） */
  icon?: ReactNode;
  /** 以子元素为渲染节点（如包一层 <a>），样式与可访问性不变 */
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "ghost",
    size = "md",
    loading = false,
    icon,
    disabled,
    className,
    children,
    type = "button",
    asChild = false,
    ...rest
  },
  ref,
) {
  const Comp = asChild ? Slot : "button";
  const spinnerClass = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";

  return (
    <Comp
      ref={ref}
      data-slot="button"
      data-variant={variant ?? undefined}
      type={asChild ? undefined : type}
      disabled={asChild ? undefined : disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...rest}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? <Spinner className={spinnerClass} /> : icon}
          {children}
        </>
      )}
    </Comp>
  );
});

