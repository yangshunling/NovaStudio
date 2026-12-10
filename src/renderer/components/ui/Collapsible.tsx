/**
 * 高度可过渡的折叠容器
 *
 * 折叠区域不再用 `{open && ...}` 直接挂载 / 卸载：那会让高度从 0 瞬变，
 * 是聊天流里最明显的「廉价信号」。这里用 grid-template-rows 的 0fr → 1fr
 * 过渡（height: auto 无法过渡），并在关闭后保留 children 到动画结束。
 *
 * 时序由 usePresence 统一管理；本组件只负责「用什么内容」：
 * - 打开时用调用方给的最新 children；
 * - 关闭动画期间用最后一次打开时的内容，调用方可以同时把 children 置空；
 * - 动画结束后释放缓存，不长期持有旧元素树。
 */
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { usePresence } from "../../hooks/usePresence";

/** 需与 .ui-collapse 的 grid-template-rows 过渡时长保持一致 */
const COLLAPSE_MS = 200;

export function Collapsible({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const mounted = usePresence(open, COLLAPSE_MS);
  const cacheRef = useRef<ReactNode>(children);
  if (open) cacheRef.current = children;

  const content = open ? children : mounted ? cacheRef.current : null;

  // 退场结束后清掉缓存：长生命周期的卡片不该一直持有已卸载的子树
  useEffect(() => {
    if (!open && !mounted) cacheRef.current = null;
  }, [open, mounted]);

  return (
    <div className="ui-collapse" data-open={open ? "true" : "false"} aria-hidden={open ? undefined : true}>
      <div className="ui-collapse-body">{content}</div>
    </div>
  );
}
