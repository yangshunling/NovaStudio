/**
 * 右键 / 下拉菜单（Radix DropdownMenu）
 *
 * 全站只有这一套菜单尺寸与菜单项样式：
 * - 容器：200px 固定宽、圆角 2xl、玻璃背景（外壳统一取自 floatingStyles）、1.5 内边距、自动上下翻转/视口收拢
 * - 项：圆角 md、ui-type-note、14px 图标，data-[highlighted] 统一反馈
 *
 * 菜单以「坐标锚点」方式使用：调用方给出视口坐标 (x, y)，MenuPanel 内部用
 * 一个 1×1 的隐藏触发器锚定 Radix DropdownMenu，定位翻转、键盘导航、焦点锁、
 * Esc / 外部点击关闭全部由 Radix 负责。
 */

import { DropdownMenu } from "radix-ui";
import { useRef } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/cn";
import { FLOATING_ITEM_CLASS, FLOATING_SURFACE_CLASS } from "./floatingStyles";
import { useFloatingLayerOpen } from "./floatingLayer";

export const MENU_WIDTH = 200;

export function MenuPanel({
  x,
  y,
  width = MENU_WIDTH,
  horizontal = false,
  onClose,
  children,
  className = "",
}: {
  x: number;
  y: number;
  width?: number;
  /** 横排工具条形态：宽度随内容收缩，菜单项横向排列（输入框右键编辑菜单） */
  horizontal?: boolean;
  /** 用户按 Esc / 点击外部 / 选择菜单项关闭时回调 */
  onClose?: () => void;
  children: ReactNode;
  className?: string;
}) {
  // MenuPanel 只在打开时挂载
  useFloatingLayerOpen(true);
  // 关闭时把焦点还给打开菜单前的元素（坐标锚点本身不可见，不适合承接焦点）
  const previousFocusRef = useRef<HTMLElement | null>(null);
  if (previousFocusRef.current === null) {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
  }

  return (
    <DropdownMenu.Root
      open
      // 非模态：右键另一个条目时不必先关再点一次（与旧手写菜单一致）
      modal={false}
      onOpenChange={(next) => {
        if (!next) onClose?.();
      }}
    >
      {/*
       * 锚点必须 Portal 到 body：列表行常带 content-visibility / transform
       * （如 .ui-cv-row），这些祖先会成为 fixed 子元素的包含块，
       * 锚点的视口坐标就会相对行元素计算，菜单位置整体跑偏。
       */}
      {createPortal(
        <DropdownMenu.Trigger asChild>
          <span
            aria-hidden
            tabIndex={-1}
            style={{
              position: "fixed",
              left: x,
              top: y,
              width: 1,
              height: 1,
              pointerEvents: "none",
            }}
          />
        </DropdownMenu.Trigger>,
        document.body,
      )}
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          data-slot="menu-content"
          align="start"
          side="bottom"
          sideOffset={0}
          collisionPadding={8}
          style={horizontal ? undefined : { width }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // 若菜单项的动作已经把焦点交给新的输入框 / 弹窗（如行内重命名、
            // 确认框），不要抢回焦点；只有焦点落回 body 时才归还给打开前的元素
            const active = document.activeElement;
            if (
              active &&
              active !== document.body &&
              active !== document.documentElement
            ) {
              return;
            }
            const target = previousFocusRef.current;
            if (target && target.isConnected) {
              target.focus({ preventScroll: true });
            }
          }}
          className={cn(
            FLOATING_SURFACE_CLASS,
            horizontal
              ? "flex items-center gap-0.5 p-1"
              : "max-h-[min(70vh,340px)] overflow-y-auto p-1.5",
            className,
          )}
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({
  icon: Icon,
  label,
  danger = false,
  disabled = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onClick}
      className={cn(
        FLOATING_ITEM_CLASS,
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
        danger
          ? "text-error data-[highlighted]:bg-error-bg"
          : "text-text-secondary data-[highlighted]:bg-surface-hover data-[highlighted]:text-text",
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {label}
    </DropdownMenu.Item>
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="my-1 h-px bg-border" />;
}

/** 横排菜单项：用于 horizontal MenuPanel，只占内容宽度并保持单行 */
export function MenuToolbarItem({
  icon: Icon,
  label,
  disabled = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onClick}
      className={cn(
        "flex cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 ui-type-note outline-none transition-colors",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
        "text-text-secondary data-[highlighted]:bg-surface-hover data-[highlighted]:text-text",
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {label}
    </DropdownMenu.Item>
  );
}
