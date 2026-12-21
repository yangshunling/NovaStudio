/**
 * 问题导航 — 对话区右侧的提问索引
 *
 * 每个用户提问对应一条小刻度：点击滚动到该提问，滚动对话时自动高亮当前问题。
 * 竖栏上下各有一个箭头：回到会话开头 / 滚动到最新消息。
 * 只有 2 个及以上提问时才显示，避免单轮对话多出一条无用的竖栏。
 *
 * 定位依赖 assistant-ui 的 MessagePrimitive.Root 自带 data-message-id，
 * 以及 AssistantMessageList 中给滚动容器标注的 id="chat-viewport"。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronsDown, ChevronsUp } from "lucide-react";
import { useChatStore } from "../../stores/chat";
import { firstText } from "../../lib/utils";
import { requestRevealMessage } from "../../lib/chat-events";
import { useT } from "../../i18n";
import {
  findChatViewport,
  findMessageElement,
  scrollChatToBottom,
  scrollToMessage,
} from "../../lib/chat-scroll";

/**
 * 置顶 / 到底部箭头：裸图标 + 悬停浅表面，不套外圈，
 * 到达边缘时褪成透明（disabled:pointer-events-none 保证不挡消息点击）。
 */
const ARROW_CLASS =
  "ui-press flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-text disabled:pointer-events-none disabled:bg-transparent disabled:text-text-muted/25";

export function QuestionNav() {
  const t = useT();
  const sessionId = useChatStore((s) => s.currentSessionId);
  /*
   * 只订阅「用户提问集合」的签名：流式期间 messages 每 48ms 换引用，
   * 但用户消息本身不变，签名不变时本组件不再跟着重渲染。
   */
  const questionsSignature = useChatStore((s) => {
    const list = s.currentSessionId
      ? (s.messagesBySession[s.currentSessionId] ?? [])
      : [];
    let signature = "";
    for (const message of list) {
      if (message.role !== "user") continue;
      let textLength = 0;
      for (const event of message.content) {
        if (event.type === "text") textLength += event.content.length;
      }
      signature += `${message.id}:${message.content.length}:${textLength};`;
    }
    return signature;
  });
  const firstMessageId = useChatStore((s) => {
    const list = s.currentSessionId
      ? s.messagesBySession[s.currentSessionId]
      : undefined;
    return list?.[0]?.id ?? null;
  });
  /** 当前会话完整消息列表（非响应式快照，签名变化时用于重建问题列表） */
  const readMessages = () => {
    const state = useChatStore.getState();
    return state.currentSessionId
      ? (state.messagesBySession[state.currentSessionId] ?? [])
      : [];
  };
  const questions = useMemo(() => {
    void questionsSignature;
    return readMessages()
      .filter((message) => message.role === "user")
      .map((message) => ({
        id: message.id,
        text:
          firstText(message.content).replace(/\s+/g, " ").trim() ||
          t("chat.common.imagePlaceholder"),
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionsSignature, sessionId, t]);

  const [activeId, setActiveId] = useState<string | null>(null);
  /** 是否已贴顶 / 贴底：到达边缘时把对应箭头置灰，避免无效点击 */
  const [atTop, setAtTop] = useState(true);
  const [atBottom, setAtBottom] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  /** 只关心「有哪些问题」，避免流式输出每个 token 都重绑监听 */
  const idsKey = questions.map((question) => question.id).join("|");
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  /** 会话首条消息：用于判断「真的在开头」还是只是滚动窗口的顶部 */
  const firstMessageIdRef = useRef<string | null>(null);
  firstMessageIdRef.current = firstMessageId;

  // 切换会话 / 提问数量变化时，重新计算当前问题
  useEffect(() => {
    const viewport = findChatViewport();
    if (!viewport) return;

    const update = () => {
      // 边缘状态与问题数量无关：只有一轮提问的长会话也需要上下箭头。
      // 「顶部」不能只看 scrollTop：消息列表是窗口化的，窗口顶部之上
      // 可能还有未挂载的更早消息，此时首条消息不在 DOM 里，箭头仍要可用。
      const firstId = firstMessageIdRef.current;
      setAtTop(
        viewport.scrollTop <= 1 &&
          (!firstId || !!findMessageElement(viewport, firstId)),
      );
      setAtBottom(
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 1,
      );

      const list = questionsRef.current;
      if (list.length === 0) {
        setActiveId(null);
        return;
      }
      const viewportTop = viewport.getBoundingClientRect().top;
      const viewportBottom = viewportTop + viewport.clientHeight;
      /*
       * 高亮规则：取「已经进入过视口」的最后一个提问。
       *
       * 不能只认「顶边已越过视口顶部」的提问 —— 那样提问停在屏幕中间
       * 甚至下方时，导航仍停在上一题，用户明明看到了第 7 个问题，
       * 侧栏却还高亮第 6 个。这里只要提问的顶边越过视口底边，就归到它，
       * 与其后的回答一起算作「当前问题」。
       *
       * 消息列表是窗口化的：较新的消息才挂载，未挂载的一定在窗口之前，
       * 也就是全部位于视口上方。因此遇到缺失元素时不能跳过 ——
       * 它正是「当前视口上方最近的问题」的候选，否则滚到窗口顶部时
       * 会错误地高亮第 1 个问题。
       */
      let current = list[0].id;
      if (list.length <= 24) {
        for (const question of list) {
          const element = findMessageElement(viewport, question.id);
          if (!element) {
            current = question.id;
            continue;
          }
          // 还没进入视口（在屏幕下方）：后面的更靠下，不必再看
          if (element.getBoundingClientRect().top >= viewportBottom) break;
          current = question.id;
        }
      } else {
        // 问题很多时一次性读取已挂载消息的位置，避免逐题 querySelector + 测量
        const topById = new Map<string, number>();
        const mounted = viewport.querySelectorAll<HTMLElement>(
          "[data-message-id]",
        );
        for (const element of mounted) {
          const id = element.getAttribute("data-message-id");
          if (!id) continue;
          topById.set(id, element.getBoundingClientRect().top);
        }
        for (const question of list) {
          const top = topById.get(question.id);
          if (top === undefined) {
            current = question.id;
            continue;
          }
          if (top >= viewportBottom) break;
          current = question.id;
        }
      }
      setActiveId(current);
    };

    update();

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    viewport.addEventListener("scroll", onScroll, { passive: true });
    /*
     * 历史回放 / 流式追加会让消息节点晚于本次 effect 出现，观察到变化再算一次。
     * 流式 Markdown 重渲染会产生大量 mutation，若按帧触发等于持续强制同步布局；
     * 这里用 120ms 节流，既保证新消息出现后导航及时更新，又不和流式渲染抢主线程。
     */
    let mutationTimer: number | null = null;
    const onMutation = () => {
      if (mutationTimer !== null) return;
      mutationTimer = window.setTimeout(() => {
        mutationTimer = null;
        update();
      }, 120);
    };
    const observer = new MutationObserver(onMutation);
    observer.observe(viewport, { childList: true, subtree: true });

    return () => {
      viewport.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      if (mutationTimer !== null) window.clearTimeout(mutationTimer);
      observer.disconnect();
    };
  }, [sessionId, idsKey]);

  // 问题很多时导航自身会滚动：保证当前高亮项始终在可视区内
  useEffect(() => {
    if (!activeId) return;
    railRef.current
      ?.querySelector<HTMLElement>(`[data-question-id="${activeId}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  if (questions.length < 2) return null;

  const jumpTo = (id: string) => {
    // 消息在窗口之外时返回 false：请求消息列表展开到该条，展开后会自动滚动
    if (!scrollToMessage(id)) {
      requestRevealMessage(id);
      return;
    }
    setActiveId(id);
  };

  /**
   * 置顶：滚到会话的第一条消息。
   * 消息列表是窗口化的，首条可能尚未挂载 —— 此时请求展开到它，
   * 展开后 AssistantMessageList 会自动完成滚动。
   */
  const jumpToTop = () => {
    const first = readMessages()[0];
    if (!first) return;
    if (!scrollToMessage(first.id, { behavior: "smooth" })) {
      requestRevealMessage(first.id);
      return;
    }
    setActiveId(questions[0]?.id ?? null);
  };

  const jumpToBottom = () => scrollChatToBottom();

  return (
    <div
      data-question-nav
      aria-label={t("chat.questionNav.ariaLabel")}
      className="absolute right-2 top-1/2 z-20 flex max-h-full w-7 -translate-y-1/2 flex-col items-center gap-1"
    >
      <button
        type="button"
        title={t("chat.questionNav.backToStart")}
        aria-label={t("chat.questionNav.backToStart")}
        disabled={atTop}
        onClick={jumpToTop}
        className={ARROW_CLASS}
      >
        <ChevronsUp className="h-4 w-4" />
      </button>

      {/* 提问很多时只让中间索引滚动，上下箭头始终固定 */}
      <div
        ref={railRef}
        className="ui-scroll-hidden min-h-0 w-full flex-1 overflow-y-auto"
      >
        {/* m-auto：放得下时垂直居中，提问过多溢出时又能从上往下正常滚动 */}
        <div className="m-auto flex w-full flex-col items-center gap-0.5">
          {questions.map((question, index) => {
            const active = question.id === activeId;
            return (
              <button
                key={question.id}
                type="button"
                data-question-id={question.id}
                onClick={() => jumpTo(question.id)}
                title={
                  question.text ||
                  t("chat.questionNav.questionTitle", { index: index + 1 })
                }
                aria-label={t("chat.questionNav.jumpToQuestion", {
                  index: index + 1,
                })}
                aria-current={active ? "true" : undefined}
                className={`w-full cursor-pointer py-0.5 text-center ui-type-sub font-medium leading-none tabular-nums transition-colors ${
                  active
                    ? "text-accent"
                    : "text-text-muted/70 hover:text-text-secondary"
                }`}
              >
                {index + 1}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        title={t("chat.questionNav.scrollToLatest")}
        aria-label={t("chat.questionNav.scrollToLatest")}
        disabled={atBottom}
        onClick={jumpToBottom}
        className={ARROW_CLASS}
      >
        <ChevronsDown className="h-4 w-4" />
      </button>
    </div>
  );
}
