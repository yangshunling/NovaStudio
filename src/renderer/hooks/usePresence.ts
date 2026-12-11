/**
 * 退场动画的挂载保持
 *
 * React 在 open 变为 false 的那一刻就会卸载子元素，退场动画没有机会播放。
 * usePresence 在关闭后继续返回 true 一小段时间，让调用方把退场动画播完。
 *
 * 只负责时间，不关心动画本身：调用方用 CSS 过渡 / 关键帧决定怎么退场。
 * 调用方通常把返回值与 open 组合使用：
 *   const mounted = open || usePresence(open, 140);
 */
import { useEffect, useState } from "react";

export function usePresence(open: boolean, exitMs: number): boolean {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;

    const timer = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [open, exitMs, mounted]);

  return mounted;
}
