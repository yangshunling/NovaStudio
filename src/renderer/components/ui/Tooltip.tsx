/**
 * 悬浮提示
 *
 * 全站唯一的 tooltip 实现：按钮的说明文字不再交给原生 `title`
 * （延迟约 1 秒、样式跟随系统、键盘聚焦时不出现、深色皮肤下是一块浅灰方框）。
 *
 * 行为：
 * - 悬停延迟 400ms 出现；鼠标在最件事之间移动时不重复等待（warm 窗口）；
 * - 键盘 Tab 聚焦立即出现，这是原生 title 完全做不到的；
 * - Esc / 点击 / 滚动 / 缩放窗口立即关闭；
 * - Portal 到 body，父级的 overflow:hidden 不会把它裁掉；
 * - 按可用空间自动上下 / 左右翻转，并收拢在视口内。
 *
 * 无障碍：
 * - 气泡本身 role="tooltip"，通过 aria-describedby 关联到子元素；
 * - 若气泡文字与子元素的可访问名称（aria-label）相同，则**不**再加
 *   aria-describedby，否则读屏会把同一句话念两遍。
 *
 * 用法（子元素必须能接收鼠标 / 焦点事件，通常是 button）：
 *
 *   <Tooltip content="新建会话">
 *     <button aria-label="新建会话">…</button>
 *   </Tooltip>
 */

import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  FocusEvent as ReactFocusEvent,
  FocusEventHandler,
  MouseEvent as ReactMouseEvent,
  MouseEventHandler,
  ReactElement,
  ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { clamp } from "@shared/math";

export type TooltipSide = "top" | "bottom" | "left" | "right";

/** 悬停多久后出现：短于系统 title，长于「误划过去」 */
const SHOW_DELAY = 400;
/** 从上一个提示离开后的这段时间内，换到相邻元素立即显示 */
const WARM_WINDOW = 300;
/** 气泡与锚点的间距 */
const GAP = 6;
/** 气泡与视口边缘的最小距离 */
const VIEWPORT_MARGIN = 8;

let warmUntil = 0;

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

/** 锚点与气泡的矩形，交给纯函数计算落点，便于单独推理翻转逻辑 */
function computePosition(
  anchor: DOMRect,
  tip: DOMRect,
  preferred: TooltipSide,
): { top: number; left: number } {
  const opposite: Record<TooltipSide, TooltipSide> = {
    top: "bottom",
    bottom: "top",
    left: "right",
    right: "left",
  };
  const space: Record<TooltipSide, number> = {
    top: anchor.top,
    bottom: window.innerHeight - anchor.bottom,
    left: anchor.left,
    right: window.innerWidth - anchor.right,
  };
  const needed: Record<TooltipSide, number> = {
    top: tip.height + GAP,
    bottom: tip.height + GAP,
    left: tip.width + GAP,
    right: tip.width + GAP,
  };

  // 首选方向放不下、且对侧更宽裕时才翻转；否则宁可贴边收拢也不乱跳
  const side =
    space[preferred] < needed[preferred] &&
    space[opposite[preferred]] > space[preferred]
      ? opposite[preferred]
      : preferred;

  let top = 0;
  let left = 0;
  switch (side) {
    case "top":
      top = anchor.top - tip.height - GAP;
      left = anchor.left + anchor.width / 2 - tip.width / 2;
      break;
    case "bottom":
      top = anchor.bottom + GAP;
      left = anchor.left + anchor.width / 2 - tip.width / 2;
      break;
    case "left":
      top = anchor.top + anchor.height / 2 - tip.height / 2;
      left = anchor.left - tip.width - GAP;
      break;
    case "right":
      top = anchor.top + anchor.height / 2 - tip.height / 2;
      left = anchor.right + GAP;
      break;
  }

  return {
    top: clamp(
      top,
      VIEWPORT_MARGIN,
      Math.max(VIEWPORT_MARGIN, window.innerHeight - tip.height - VIEWPORT_MARGIN),
    ),
    left: clamp(
      left,
      VIEWPORT_MARGIN,
      Math.max(VIEWPORT_MARGIN, window.innerWidth - tip.width - VIEWPORT_MARGIN),
    ),
  };
}

export function Tooltip({
  content,
  children,
  side = "top",
  delay = SHOW_DELAY,
  disabled = false,
}: TooltipProps) {
  const tipId = useId();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(
    null,
  );
  const tipRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  /**
   * 记录「刚离开提示」的时刻：相邻按钮的提示因此不需要再等 400ms。
   * 只在真正显示过之后才记，避免鼠标快速划过一串按钮时全都秒开。
   */
  useEffect(() => {
    if (!open) return;
    return () => {
      warmUntil = Date.now() + WARM_WINDOW;
    };
  }, [open]);

  // 打开期间：Esc / 滚动 / 缩放都让提示失效（锚点位置会变，宁可先收起）
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    const onScroll = () => hide();
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, hide]);

  // 先以不可见状态挂载，量到真实尺寸后再定位，避免从 (0,0) 跳过去
  useLayoutEffect(() => {
    if (!open || !anchor) return;
    const tip = tipRef.current;
    if (!tip) return;
    setPosition(computePosition(anchor.getBoundingClientRect(), tip.getBoundingClientRect(), side));
  }, [open, anchor, side]);

  const show = useCallback(
    (element: HTMLElement) => {
      setAnchor(element);
      setPosition(null);
      setOpen(true);
    },
    [],
  );

  const scheduleShow = useCallback(
    (element: HTMLElement) => {
      clearTimer();
      if (delay <= 0 || Date.now() < warmUntil) show(element);
      else timerRef.current = window.setTimeout(() => show(element), delay);
    },
    [clearTimer, delay, show],
  );

  // 卸载时清掉待触发的定时器
  useEffect(() => clearTimer, [clearTimer]);

  const child =
    Children.count(children) === 1 && isValidElement(children)
      ? (children as ReactElement<Record<string, unknown>>)
      : null;

  if (!child || disabled || content === null || content === undefined || content === "") {
    return <>{children}</>;
  }

  const childProps = child.props as {
    onMouseEnter?: MouseEventHandler<HTMLElement>;
    onMouseLeave?: MouseEventHandler<HTMLElement>;
    onFocus?: FocusEventHandler<HTMLElement>;
    onBlur?: FocusEventHandler<HTMLElement>;
    onClick?: MouseEventHandler<HTMLElement>;
    "aria-label"?: string;
    "aria-describedby"?: string;
  };

  /*
   * 可访问名称与提示内容相同时不再声明 describedby：
   * 按钮已经被 aria-label 念过一遍，再把同样的字当「描述」念一遍是噪音。
   */
  const label = childProps["aria-label"];
  const describes =
    typeof content === "string" && content === label ? undefined : tipId;
  // 气泡只在打开时存在于 DOM：关闭时不要留下指向空节点的描述引用
  const describedBy = open
    ? [childProps["aria-describedby"], describes].filter(Boolean).join(" ") ||
      undefined
    : childProps["aria-describedby"];

  const handlers = {
    onMouseEnter: (event: ReactMouseEvent<HTMLElement>) => {
      childProps.onMouseEnter?.(event);
      scheduleShow(event.currentTarget);
    },
    onMouseLeave: (event: ReactMouseEvent<HTMLElement>) => {
      childProps.onMouseLeave?.(event);
      hide();
    },
    /*
     * 键盘用户：聚焦立即出现，失焦收起。
     * 只在 :focus-visible 时弹（鼠标点击也会先触发 focus），否则按下的瞬间
     * 会先闪出气泡再被 click 收掉。
     */
    onFocus: (event: ReactFocusEvent<HTMLElement>) => {
      childProps.onFocus?.(event);
      if (event.currentTarget.matches(":focus-visible")) {
        show(event.currentTarget);
      }
    },
    onBlur: (event: ReactFocusEvent<HTMLElement>) => {
      childProps.onBlur?.(event);
      hide();
    },
    // 已经按下了，提示不必继续挡在操作结果前面
    onClick: (event: ReactMouseEvent<HTMLElement>) => {
      childProps.onClick?.(event);
      hide();
    },
    "aria-describedby": describedBy,
  };

  return (
    <>
      {cloneElement(child, handlers)}
      {open &&
        anchor &&
        createPortal(
          <div
            ref={tipRef}
            id={tipId}
            role="tooltip"
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              // 定位完成前保持透明，避免看到从左上角飞过来
              opacity: position ? 1 : 0,
            }}
            className="ui-tooltip ui-glass-strong ui-ring pointer-events-none fixed z-[90] max-w-72 rounded-md px-2 py-1 ui-type-sub text-text break-words shadow-[var(--c-shadow-sm)]"
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}
