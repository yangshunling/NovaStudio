/**
 * 纯图标按钮
 *
 * 所有「只有图标」的操作入口都用它：新建 / 刷新 / 关闭 / 重试 / 危险操作。
 * 不画外圈与底座，只保留图标本身；悬停时浮出一层浅表面色作为点击反馈。
 * 图标尺寸由组件按 size 统一放大，调用方只关心图标与动作。
 */

import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/cn";
import { Tooltip } from "./Tooltip";

const iconButtonVariants = cva(
  [
    "ui-press inline-flex shrink-0 items-center justify-center rounded-md bg-transparent",
    "text-text-secondary transition-[color,background-color,translate]",
    "hover:-translate-y-px hover:bg-surface-hover hover:text-text",
    "disabled:pointer-events-none disabled:opacity-45",
  ],
  {
    variants: {
      size: {
        /** 超紧凑（卡片内操作）：24px 热区 + 14px 图标 */
        "2xs": "size-6 [&>svg]:size-3.5",
        xs: "size-control-sm [&>svg]:size-[18px]",
        sm: "size-control [&>svg]:size-5",
        md: "size-control-lg [&>svg]:size-5",
        /** 跟随 --c-size-icon-btn（聊天 / 终端顶栏） */
        icon: "size-icon-btn [&>svg]:size-5",
      },
      tone: {
        default: "",
        muted: "text-text-muted hover:bg-surface-hover hover:text-text",
        accent: "text-accent hover:bg-accent-soft hover:text-accent-hover",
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
