/**
 * 悬浮提示（Radix Tooltip）
 *
 * 全站唯一的 tooltip 实现：定位翻转、碰撞收拢、悬停延迟与「相邻元素免等待」、
 * 键盘聚焦出现、Esc / 滚动 / 缩放关闭、Portal 到 body、aria-describedby
 * 关联全部由 Radix Tooltip 负责。
 *
 * 全局的 TooltipProvider 挂在 App 根部（delayDuration=400 / skipDelayDuration=300，
 * 与原先「悬停 400ms 出现、离开后 300ms 内切换立即显示」的节奏一致）。
 *
 * 用法（子元素必须能接收 ref 与鼠标 / 焦点事件，通常是 button）：
 *
 *   <Tooltip content="新建会话">
 *     <button aria-label="新建会话">…</button>
 *   </Tooltip>
 */

import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";

type TooltipSide = "top" | "bottom" | "left" | "right";

/** 悬停多久后出现：短于系统 title，长于「误划过去」 */
const SHOW_DELAY = 400;
/** 气泡与锚点的间距 */
const GAP = 6;
/** 气泡与视口边缘的最小距离 */
const VIEWPORT_MARGIN = 8;

interface TooltipProps {
  /** 提示内容；为空时不做任何包装 */
  content: ReactNode;
  /** 单个可交互元素（button / a / 带 role 的节点） */
  children: ReactNode;
  /** 首选方向；空间不足时自动翻到对侧 */
  side?: TooltipSide;
  /** 悬停延迟，毫秒 */
  delay?: number;
  /** 临时关闭提示（例如只在侧栏收起时才需要提示） */
  disabled?: boolean;
}

export function Tooltip({
  content,
  children,
  side = "top",
  delay = SHOW_DELAY,
  disabled = false,
}: TooltipProps) {
  if (
    disabled ||
    content === null ||
    content === undefined ||
    content === ""
  ) {
    return <>{children}</>;
  }

  return (
    <TooltipPrimitive.Root delayDuration={delay}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={GAP}
          collisionPadding={VIEWPORT_MARGIN}
          className="ui-tooltip ui-glass-strong ui-ring pointer-events-none z-[90] max-w-72 rounded-md px-2 py-1 ui-type-sub text-text break-words shadow-[var(--c-shadow-sm)]"
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export const TooltipProvider = TooltipPrimitive.Provider;
