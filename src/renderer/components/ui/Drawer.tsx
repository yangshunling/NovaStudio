/**
 * 右侧抽屉骨架（Radix Dialog）
 *
 * 统一处理：遮罩层 → 右侧面板 → Esc 关闭 → 焦点进入/归还/陷阱。
 * 点击遮罩缺省不关闭（避免误触丢失正在编辑的内容），只能通过关闭按钮 / Esc 退出；
 * 需要「点遮罩等同取消」的抽屉传 closeOnOverlayClick。
 * 全部由 Radix Dialog 负责；头部 / 正文 / 页脚由调用方按需组合：
 *
 *   <Drawer onClose={...} ariaLabel="MCP 服务">
 *     <DrawerHeader>…</DrawerHeader>
 *     <div className="min-h-0 flex-1 overflow-y-auto px-section py-card">…</div>
 *     <DrawerFooter>…</DrawerFooter>
 *   </Drawer>
 */

import { Dialog as DialogPrimitive } from "radix-ui";
import { forwardRef, useRef } from "react";
import type { ReactNode } from "react";
import { useDialogFocusRestore } from "../../hooks/useDialogFocusRestore";
import { cn } from "../../lib/cn";
import { CloseButton } from "./CloseButton";
import { hasOpenFloatingLayer } from "./floatingLayer";

/** 抽屉宽度档位：sm=默认 token / md=680 / lg=760 / xl=960 */
type DrawerWidth = "sm" | "md" | "lg" | "xl";

const DRAWER_WIDTHS: Record<DrawerWidth, string> = {
  sm: "w-[var(--c-layout-drawer)]",
  md: "w-[var(--c-layout-drawer-md,680px)]",
  lg: "w-[var(--c-layout-drawer-lg,760px)]",
  xl: "w-[var(--c-layout-drawer-xl)]",
};

interface DrawerProps {
  onClose: () => void;
  /** 用户主动关闭（关闭按钮 / Esc）；缺省等于 onClose。编辑类抽屉传带确认的实现 */
  requestClose?: () => void;
  /** 点击遮罩收起抽屉（走 requestClose / onClose，语义与取消按钮一致）；缺省不关闭 */
  closeOnOverlayClick?: boolean;
  /** 抽屉的可读名称 */
  ariaLabel: string;
  /** 宽度档位；优先于 widthClass */
  width?: DrawerWidth;
  /** 自定义面板宽度（Tailwind 类名），覆盖 width */
  widthClass?: string;
  /** 额外面板类名 */
  className?: string;
  children: ReactNode;
}

export function Drawer({
  onClose,
  requestClose,
  closeOnOverlayClick = false,
  ariaLabel,
  width = "sm",
  widthClass,
  className = "",
  children,
}: DrawerProps) {
  const handleRequestClose = requestClose ?? onClose;
  const { contentRef, onOpenAutoFocus, onCloseAutoFocus } =
    useDialogFocusRestore();
  /** 本次点击的 pointerdown 发生时是否有内层浮层打开（有则仅由浮层消费这次点击） */
  const consumedByFloatingLayerRef = useRef(false);

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next) handleRequestClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-slot="drawer-overlay"
          className="ui-overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[2px]"
          // 显式挂点击回调而不是放开 Radix 的外部点击关闭：
          // 起止点都在遮罩上的单击才算，拖选文字松手落到遮罩上不会误触
          {...(closeOnOverlayClick
            ? {
                onPointerDown: () => {
                  // 浮层打开时这一次点击先用于关闭浮层，不连带关闭抽屉
                  consumedByFloatingLayerRef.current = hasOpenFloatingLayer();
                },
                onClick: () => {
                  if (consumedByFloatingLayerRef.current) {
                    consumedByFloatingLayerRef.current = false;
                    return;
                  }
                  handleRequestClose();
                },
              }
            : {})}
        />
        <DialogPrimitive.Content
          ref={contentRef}
          tabIndex={-1}
          data-slot="drawer-content"
          aria-label={ariaLabel}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          // 点击遮罩 / 外部不关闭抽屉，避免误触丢失编辑内容
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className={cn(
            "ui-drawer-panel ui-panel-material fixed right-0 top-0 z-50 flex h-full max-w-[94vw] flex-col border-l border-border-strong outline-none",
            widthClass ?? DRAWER_WIDTHS[width],
            className,
          )}
        >
          {/* Radix Dialog 要求内容里有 Title；抽屉头部由调用方自定义，这里补一个隐藏标题 */}
          <DialogPrimitive.Title className="sr-only">
            {ariaLabel}
          </DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** 抽屉头部：固定高度、底部分隔线 */
export function DrawerHeader({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-[var(--c-layout-header)] shrink-0 items-center gap-3 border-b border-border px-section",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** 抽屉正文：可滚动区域，内边距与弹窗保持一致 */
export const DrawerBody = forwardRef<
  HTMLDivElement,
  { children: ReactNode; className?: string }
>(function DrawerBody({ children, className = "" }, ref) {
  return (
    <div
      ref={ref}
      className={cn(
        "min-h-0 flex-1 overflow-y-auto px-section py-card",
        className,
      )}
    >
      {children}
    </div>
  );
});

/** 抽屉页脚：固定在底部、顶部分隔线 */
export function DrawerFooter({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-between gap-3 border-t border-border px-section py-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** 抽屉头部的关闭按钮，保证五个抽屉外观一致 */
export function DrawerCloseButton({ onClose }: { onClose: () => void }) {
  return <CloseButton onClose={onClose} />;
}
