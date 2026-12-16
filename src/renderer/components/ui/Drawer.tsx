/**
 * 右侧抽屉骨架
 *
 * 统一处理：遮罩层 → 右侧面板 → Esc 关闭 → 点击遮罩关闭 → 焦点进入/归还。
 * 头部 / 正文 / 页脚由调用方按需组合：
 *
 *   <Drawer onClose={...} ariaLabel="MCP 服务">
 *     <DrawerHeader>…</DrawerHeader>
 *     <div className="min-h-0 flex-1 overflow-y-auto px-section py-card">…</div>
 *     <DrawerFooter>…</DrawerFooter>
 *   </Drawer>
 */

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { isTopOverlay, popOverlay, pushOverlay } from "./overlayStack";
import { useFocusTrap } from "./useFocusTrap";
import { useT } from "../../i18n";

/**
 * 抽屉内部的关闭入口。
 *
 * 关闭统一走 Drawer 的 dismiss：先播 150ms 退场，再调用调用方的 onClose。
 * 头部关闭按钮通过 context 获取它，避免各页面直接调用 onClose 绕过动画。
 */
const DrawerDismissContext = createContext<(() => void) | null>(null);

/** 抽屉内的取消 / 关闭按钮可用它拿到带退场的关闭函数 */
function useDrawerDismiss(): (() => void) | null {
  return useContext(DrawerDismissContext);
}

/** 抽屉宽度档位：sm=默认 token / md=680 / lg=760 */
type DrawerWidth = "sm" | "md" | "lg";

const DRAWER_WIDTHS: Record<DrawerWidth, string> = {
  sm: "w-[var(--c-layout-drawer)]",
  md: "w-[680px]",
  lg: "w-[760px]",
};

interface DrawerProps {
  onClose: () => void;
  /** 用户主动关闭（遮罩 / Esc）；缺省等于 onClose。编辑类抽屉传带确认的实现 */
  requestClose?: () => void;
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
  ariaLabel,
  width = "sm",
  widthClass,
  className = "",
  children,
}: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef({});
  const [closing, setClosing] = useState(false);
  /** 守卫取消关闭后淡回来：不重播滑入，否则抽屉会「退出去又滑回来」 */
  const [restoring, setRestoring] = useState(false);
  const closingRef = useRef(false);
  const leaveTimer = useRef<number | null>(null);

  // onClose / requestClose 每次渲染都可能是新函数，用 ref 持有，避免频繁重跑 effect
  const onCloseRef = useRef(onClose);
  onCloseRef.current = requestClose ?? onClose;

  /**
   * 先退场再真正关闭。
   *
   * 调用方的 onClose 可能会先弹「未保存」确认而不关闭；若如此，组件仍然挂载，
   * 下一帧把 closing 复位，面板会淡回来，不会出现「抽屉没了、确认框悬空」。
   */
  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    leaveTimer.current = window.setTimeout(() => {
      onCloseRef.current();
      // 若调用方没有真正关闭（弹了未保存确认），下一帧把面板淡回来。
      // restoring 保持为 true，避免动画结束后切回 ui-drawer-in 又滑入一次；
      // 下一次关闭时它会被 closing 覆盖，守卫再取消时重新触发淡入。
      requestAnimationFrame(() => {
        closingRef.current = false;
        setClosing(false);
        setRestoring(true);
      });
    }, 150);
  }, []);

  useEffect(
    () => () => {
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    },
    [],
  );

  useEffect(() => {
    const layer = layerRef.current;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    pushOverlay(layer);

    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) panel.focus();
    });
    // 只有最顶层浮层响应 Esc，避免一次按键关掉抽屉和它上面的确认框
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        isTopOverlay(layer)
      ) {
        dismiss();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      popOverlay(layer);
      previous?.focus({ preventScroll: true });
    };
  }, [dismiss]);

  // Tab / Shift+Tab 限制在抽屉内部
  useFocusTrap(panelRef, layerRef.current, true);

  /*
   * restoring 只会在「守卫生效、关闭被取消」时置真一次；
   * 用独立分支避免再套一层滑入（见 dismiss 的注释）。
   */
  const panelAnim = closing
    ? "ui-drawer-out"
    : restoring
      ? "ui-drawer-restore"
      : "ui-drawer-in";

  return (
    <DrawerDismissContext.Provider value={dismiss}>
      <div
        className={`fixed inset-0 z-50 flex justify-end ${
          closing ? "pointer-events-none" : ""
        }`}
        onClick={dismiss}
        role="presentation"
        aria-hidden={closing || undefined}
      >
        <div
          className={`${
            closing ? "ui-overlay-out" : "ui-overlay-in"
          } absolute inset-0 bg-bg/60 backdrop-blur-sm`}
        />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          tabIndex={-1}
          className={`${panelAnim} ui-panel-material relative flex h-full max-w-[94vw] flex-col border-l border-border-strong outline-none ${widthClass ?? DRAWER_WIDTHS[width]} ${className}`}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </div>
    </DrawerDismissContext.Provider>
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
      className={`flex h-[var(--c-layout-header)] shrink-0 items-center gap-3 border-b border-border px-section ${className}`}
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
      className={`min-h-0 flex-1 overflow-y-auto px-section py-card ${className}`.trim()}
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
      className={`flex shrink-0 items-center justify-between gap-3 border-t border-border px-section py-3 ${className}`}
    >
      {children}
    </div>
  );
}

/** 抽屉头部的关闭按钮，保证五个抽屉外观一致 */
export function DrawerCloseButton({ onClose }: { onClose: () => void }) {
  const t = useT();
  // 优先使用 Drawer 提供的退场关闭；脱离 Drawer 单独使用时退回 onClose
  const dismiss = useDrawerDismiss();
  return (
    <button
      type="button"
      onClick={dismiss ?? onClose}
      title={t("shell.action.close")}
      aria-label={t("shell.action.close")}
      className="rounded-md p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
    >
      <X className="h-4 w-4" />
    </button>
  );
}
