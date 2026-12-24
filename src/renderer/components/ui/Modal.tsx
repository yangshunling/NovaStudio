/**
 * 通用模态框骨架（Radix Dialog）
 *
 * 统一处理：遮罩层 → 居中容器 → Esc 关闭 → 焦点进入/归还/焦点陷阱 /
 * 背景 inert。全部由 Radix Dialog 负责，不再手写浮层栈与焦点锁。
 * 点击遮罩不关闭，只能通过关闭按钮 / Esc 退出。
 * 可选 size 控制尺寸（默认自适应内容）。
 *
 * 这是底层容器：只负责遮罩、面板、Esc、焦点。标准「标题 + 内容 + 操作」
 * 结构请用上层 <Dialog>；左菜单 + 右内容这类自定义布局才直接用 Modal。
 */

import { Dialog as DialogPrimitive } from "radix-ui";
import type { CSSProperties, ReactNode } from "react";
import { useDialogFocusRestore } from "../../hooks/useDialogFocusRestore";
import { cn } from "../../lib/cn";
import { CloseButton } from "./CloseButton";

interface ModalProps {
  /** 是否显示 */
  open: boolean;
  onClose: () => void;
  /** 容器宽度（Tailwind 类名），默认 w-[480px] */
  widthClass?: string;
  /** 容器自定义样式（可选） */
  size?: CSSProperties;
  /** 额外容器类名 */
  className?: string;
  /** 没有 ModalHeader 时用的可读名称（可选） */
  ariaLabel?: string;
  /**
   * 用户主动关闭（关闭按钮 / 按 Esc）。
   * 缺省等于 onClose；有未保存内容的弹窗应传入带确认的实现。
   */
  requestClose?: () => void;
  /**
   * 外层固定容器的层级类名，默认 z-50。
   * 需要稳定压在其他弹窗之上时传入更高层级（例如全局确认框）。
   */
  overlayClassName?: string;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  widthClass = "w-[var(--c-layout-modal-md,480px)] max-w-[90vw]",
  size,
  className = "",
  ariaLabel,
  requestClose,
  overlayClassName = "z-50",
  children,
}: ModalProps) {
  const handleRequestClose = requestClose ?? onClose;
  const { contentRef, onOpenAutoFocus, onCloseAutoFocus } =
    useDialogFocusRestore();

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) handleRequestClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-slot="modal-overlay"
          className={cn(
            "ui-overlay fixed inset-0 bg-scrim backdrop-blur-[2px]",
            overlayClassName,
          )}
        />
        <DialogPrimitive.Content
          ref={contentRef}
          tabIndex={-1}
          data-slot="modal-content"
          aria-label={ariaLabel}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          // 点击遮罩 / 外部不关闭弹窗，避免误触丢失正在填写的内容
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className={cn(
            "ui-modal-panel ui-panel-material ui-ring fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100vh-48px)] flex-col overflow-y-auto rounded-2xl outline-none",
            widthClass,
            overlayClassName,
            className,
          )}
          style={size}
        >
          {ariaLabel && (
            <DialogPrimitive.Title className="sr-only">
              {ariaLabel}
            </DialogPrimitive.Title>
          )}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

interface ModalHeaderProps {
  title: string;
  onClose: () => void;
  className?: string;
}

/** 模态框标题栏：左侧标题 + 右侧关闭按钮 */
export function ModalHeader({
  title,
  onClose,
  className = "mb-4",
}: ModalHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between", className)}>
      <DialogPrimitive.Title asChild>
        <h2 className="ui-type-title text-text">{title}</h2>
      </DialogPrimitive.Title>
      <CloseButton onClose={onClose} />
    </div>
  );
}
