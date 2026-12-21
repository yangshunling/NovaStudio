/**
 * 消息区滚动提示
 *
 * 三件事，都只服务「读到哪里了」：
 * - 顶部一道极薄的渐隐：滚动离开顶部后才出现，避免第一条消息被顶栏硬切；
 * - 底部一道固定渐隐：让最后一行文字自然淡入输入区，而不是撞在分界线上；
 * - 离开底部超过一屏后浮出「回到底部」（右侧已有问题导航时让位给它的箭头）。
 */
import { useEffect, useState } from "react";
import { ArrowDown } from "lucide-react";
import { findChatViewport, scrollChatToBottom } from "../../lib/chat-scroll";
import { useT } from "../../i18n";

export function ChatScrollOverlay({ sessionId }: { sessionId: string | null }) {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [awayFromBottom, setAwayFromBottom] = useState(false);

  useEffect(() => {
    const viewport = findChatViewport();
    if (!viewport) return;

    const update = () => {
      const { scrollTop, scrollHeight, clientHeight } = viewport;
      setScrolled(scrollTop > 8);
      setAwayFromBottom(scrollHeight - scrollTop - clientHeight > 220);
    };

    // 滚动事件按帧合并，避免每帧都读一次布局
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };

    update();
    // 会话切换 / 历史恢复时，消息晚一两帧才落地，补测一次
    const settle = window.setTimeout(update, 250);
    viewport.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", update);

    return () => {
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", update);
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
    };
  }, [sessionId]);

  return (
    <>
      <div
        aria-hidden
        className={`ui-scroll-fade ui-scroll-fade-top ${
          scrolled ? "opacity-100" : "opacity-0"
        }`}
      />
      <div aria-hidden className="ui-scroll-fade ui-scroll-fade-bottom" />
      <div className="ui-scroll-jump pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
        <button
          type="button"
          onClick={() => scrollChatToBottom()}
          tabIndex={awayFromBottom ? 0 : -1}
          aria-hidden={!awayFromBottom}
          className={`ui-press ui-glass-strong ui-ring ui-depth flex items-center gap-1.5 rounded-full px-3 py-1.5 ui-type-sub text-text-secondary transition-[opacity,translate] duration-[var(--c-motion-fast)] ease-[var(--c-ease-standard)] hover:text-text ${
            awayFromBottom
              ? "pointer-events-auto translate-y-0 opacity-100"
              : "pointer-events-none translate-y-1 opacity-0"
          }`}
        >
          <ArrowDown className="h-3.5 w-3.5" />
          {t("chat.scroll.toBottom")}
        </button>
      </div>
    </>
  );
}
