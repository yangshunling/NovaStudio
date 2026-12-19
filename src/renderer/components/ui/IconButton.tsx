/**
 * 圆形图标按钮
 *
 * 所有「只有图标」的操作入口都用它：新建 / 刷新 / 关闭 / 重试 / 危险操作。
 * 样式经 cva 定义，全部走 token 工具类；调用方只关心图标与动作。
 */

import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/cn";
import { Tooltip } from "./Tooltip";

const iconButtonVariants = cva(
  [
    "ui-press inline-flex shrink-0 items-center justify-center rounded-full border",
    "[background:var(--c-btn-round-bg)] text-btn-round-text shadow-[var(--c-btn-round-shadow)]",
    "hover:-translate-y-px hover:border-btn-round-hover-border hover:text-btn-round-hover-text",
    "disabled:pointer-events-none disabled:opacity-55",
  ],
  {
    variants: {
      size: {
        xs: "size-control-sm",
        sm: "size-control",
        md: "size-control-lg",
        /** 跟随 --c-size-icon-btn（聊天 / 终端顶栏） */
        icon: "size-icon-btn",
      },
      tone: {
        default: "",
        muted: "text-text-muted hover:text-text",
        accent: "text-accent hover:text-accent-hover",
        danger: "text-text-muted hover:bg-error-bg hover:text-error",
      },
    },
    defaultVariants: {
      size: "md",
      tone: "default",
    },
  },
);

type IconButtonSize = NonNullable<VariantProps<typeof iconButtonVariants>["size"]>;
type IconButtonTone = NonNullable<VariantProps<typeof iconButtonVariants>["tone"]>;

interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: ReactNode;
  /** 可读名称：同时作为 aria-label 与悬浮提示文字；调用方也可显式覆盖 */
  label: string;
  size?: IconButtonSize;
  tone?: IconButtonTone;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      icon,
      label,
      size = "md",
      tone = "default",
      className,
      type = "button",
      ...rest
    },
    ref,
  ) {
    return (
      /*
       * 悬浮提示统一由 Tooltip 提供：不再写原生 title，
       * 否则会出现「系统灰框 + 自绘气泡」两层提示。
       * 气泡文字与 aria-label 相同，Tooltip 会自动跳过 aria-describedby。
       */
      <Tooltip content={label}>
        <button
          ref={ref}
          data-slot="icon-button"
          type={type}
          aria-label={label}
          {...rest}
          className={cn(iconButtonVariants({ size, tone }), className)}
        >
          {icon}
        </button>
      </Tooltip>
    );
  },
);
