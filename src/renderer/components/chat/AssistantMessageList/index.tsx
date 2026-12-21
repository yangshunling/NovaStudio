/**
 * assistant-ui 消息列表适配层
 *
 * Nova 继续持有 AgentEvent / Zustand / SQLite；本组件只把领域事件转换成
 * assistant-ui 的 ThreadMessageLike，并使用其 Thread / Message / Part 原语渲染。
 * 视觉样式全部走 Nova 的语义 token，因此昼夜皮肤自动兼容。
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
} from "@assistant-ui/react";
import type { Message } from "@shared/types";
import { clamp } from "@shared/math";
import { selectCurrentMessages, useChatStore } from "../../../stores/chat";
import { useEmployeesCatalog } from "../../../hooks/useEmployeesCatalog";
import { REVEAL_MESSAGE_EVENT } from "../../../lib/chat-events";
import {
  CHAT_VIEWPORT_ID,
  scrollChatToBottom,
  scrollToMessage,
} from "../../../lib/chat-scroll";
import { useT } from "../../../i18n";
import { earlierStartFor, windowStartFor } from "./message-window";
import {
  NOOP_ON_NEW,
  delegationMessage,
  toThreadMessage,
} from "./message-conversion";
import { ThreadEmpty } from "./ThreadEmpty";
import { SystemMessage, UserMessage } from "./user-system-messages";
import { ChatThreadContext } from "./thread-context";
import { AssistantMessage } from "./AssistantMessage";

/**
 * ThreadPrimitive.Messages 的组件表同样必须保持引用稳定。
 * 内联对象会让 assistant-ui 在每次渲染时认为消息级组件变了，
 * 从而跳过它对单条消息的缓存。
 */
const THREAD_MESSAGE_COMPONENTS = {
  UserMessage,
  AssistantMessage,
  SystemMessage,
};

export function AssistantMessageList({
  onSuggestion,
  isGroupChat = false,
  groupId = null,
  sessionTitle = "",
}: {
  onSuggestion?: (text: string) => void;
  isGroupChat?: boolean;
  /** 当前群聊的群 id（仅群聊） */
  groupId?: string | null;
  /** 当前会话标题（空态展示用） */
  sessionTitle?: string;
} = {}) {
  const t = useT();
  const threadInfo = useMemo(
    () => ({ isGroupChat, groupId, sessionTitle }),
    [isGroupChat, groupId, sessionTitle],
  );
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  const messages = useChatStore(selectCurrentMessages);
  const streaming = useChatStore(
    (s) => !!s.streamingBySession[s.currentSessionId ?? ""],
  );

  /*
   * 回复头像要解析数字员工档案（头像 / 名称）。
   * 聊天页不一定进过员工页，这里兜底拉一次；store 内部已做过加载去重。
   */
  useEmployeesCatalog();

  /*
   * 窗口化：只把最近一段消息交给 assistant-ui。
   *
   * 长会话下真正昂贵的是「转换 + 渲染所有历史消息」，仅靠 CSS 跳过绘制
   * 并不能省掉 React/Markdown 的成本。这里默认只挂载最近 120 条，顶部
   * 提供「载入更早」，既保留可回看能力，又让打开长会话的成本与长度无关。
   *
   * 窗口必须和会话一起保存：切换会话时，如果沿用上一个会话的 windowStart，
   * 首帧就可能把新会话的整段历史挂载出来（例如从 10 条会话切到 1000 条，
   * windowStart=0 会先渲染 1000 条，等 effect 再改回最近 120 条）。
   * 那一帧的 Markdown 解析 / 布局就是切换时「卡一下」的来源。
   */
  const [messageWindow, setMessageWindow] = useState<{
    sessionId: string | null;
    start: number;
  }>(() => ({
    sessionId: currentSessionId,
    start: windowStartFor(messages),
  }));
  /** 载入更早前的高度，用于抵消前插造成的滚动跳变 */
  const prependHeightRef = useRef<number | null>(null);
  /** 远程分页前插后强制触发一次高度校正（start 可能本来就是 0） */
  const [prependVersion, setPrependVersion] = useState(0);
  /** 需要展开窗口后滚动到的消息 id（问题导航点击未挂载消息时） */
  const revealIdRef = useRef<string | null>(null);

  const total = messages.length;
  /*
   * 当前会话的默认窗口起点。
   * 依赖只取长度：流式期间数组每 16ms 换一次引用，但长度不变，切窗成本
   * 没必要跟着每个 token 重算；历史整体替换时长度一定会变。
   */
  const defaultStart = useMemo(
    () => windowStartFor(messages),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentSessionId, messages.length],
  );
  // 第一帧就用「当前会话」的窗口，而不是上一个会话遗留的 start
  const baseStart =
    messageWindow.sessionId === currentSessionId
      ? messageWindow.start
      : defaultStart;
  const start = clamp(baseStart, 0, Math.max(0, total - 1));
  const hasMore = useChatStore((s) =>
    s.currentSessionId ? !!s.hasMoreBySession[s.currentSessionId] : false,
  );
  const loadingEarlier = useChatStore((s) =>
    s.currentSessionId
      ? !!s.loadingEarlierBySession[s.currentSessionId]
      : false,
  );
  const loadEarlierMessages = useChatStore((s) => s.loadEarlierMessages);
  const earlierError = useChatStore((s) =>
    s.currentSessionId
      ? s.earlierErrorBySession[s.currentSessionId]
      : undefined,
  );
  /** 群聊当前正在路由分派的用户消息 id（没有则为 null） */
  const routingMessageId = useChatStore((s) =>
    s.currentSessionId
      ? (s.routingMessageBySession[s.currentSessionId] ?? null)
      : null,
  );
  /*
   * 群聊的分派过程以「通用助手的一条消息」呈现：
   * - 正在分派：通用助手消息里显示进行中状态；
   * - 命中成员：通用助手消息变成「@成员 + 理由」，随后由该成员回复；
   * - 未命中：通用助手自己处理，短暂显示处理中直到正式回复开始。
   * 这些都是渲染层按用户消息 meta / 路由状态派生的合成消息，不落库。
   */
  const visibleMessages = useMemo(() => {
    const base = messages.slice(start);
    const needsDerive =
      routingMessageId !== null ||
      base.some(
        (message) =>
          message.role === "user" && Boolean(message.meta?.groupAssignment),
      );
    if (!needsDerive) return base;
    const out: Message[] = [];
    for (let i = 0; i < base.length; i += 1) {
      const message = base[i];
      out.push(message);
      if (message.role !== "user") continue;
      const assignment = message.meta?.groupAssignment;
      if (assignment?.routedBy === "router" && assignment.targetEmployeeId) {
        out.push(
          delegationMessage(message, {
            state: "assigned",
            targetEmployeeId: assignment.targetEmployeeId,
            ...(assignment.targetSnapshot
              ? { targetSnapshot: assignment.targetSnapshot }
              : {}),
            ...(assignment.reason ? { reason: assignment.reason } : {}),
          }),
        );
        continue;
      }
      const next = base[i + 1];
      const nextIsAssistant = next?.role === "assistant";
      if (!nextIsAssistant && message.id === routingMessageId) {
        out.push(
          delegationMessage(message, {
            state: "routing",
            targetEmployeeId: null,
          }),
        );
      } else if (
        !nextIsAssistant &&
        streaming &&
        assignment?.routedBy === "fallback"
      ) {
        out.push(
          delegationMessage(message, {
            state: "processing",
            targetEmployeeId: null,
          }),
        );
      }
    }
    return out;
  }, [messages, start, routingMessageId, streaming]);
  const messageCount = visibleMessages.length;

  /** 在保留当前窗口偏移的前提下更新窗口，并把窗口归属到当前会话 */
  const setWindowStart = useCallback(
    (updater: (baseStart: number) => number) => {
      setMessageWindow((current) => {
        const base =
          current.sessionId === currentSessionId
            ? current.start
            : windowStartFor(messages);
        return {
          sessionId: currentSessionId,
          start: Math.max(0, updater(base)),
        };
      });
    },
    [currentSessionId, messages.length],
  );

  // 问题导航请求查看一条可能尚未挂载的消息
  const revealStateRef = useRef({
    sessionId: currentSessionId,
    messages,
    start,
  });
  revealStateRef.current = { sessionId: currentSessionId, messages, start };
  useEffect(() => {
    const onReveal = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (!id) return;

      const current = revealStateRef.current;
      const index = current.messages.findIndex((message) => message.id === id);
      if (index < 0) return;

      if (index >= current.start) {
        // 会话刚切换 / 历史刚到达时，DOM 可能还差一两帧，重试而不是直接放弃
        let attempts = 0;
        const attempt = () => {
          if (scrollToMessage(id)) return;
          if (attempts++ < 5) requestAnimationFrame(attempt);
        };
        requestAnimationFrame(attempt);
        return;
      }

      // 目标在窗口之前：向前扩到目标附近，渲染完成后再滚动。
      // 这里直接给绝对起点，不能走「相对当前窗口」的 updater：
      // 事件监听只注册一次，闭包里的 base 可能属于上一个会话。
      revealIdRef.current = id;
      setMessageWindow({
        sessionId: current.sessionId,
        start: Math.max(0, index - 5),
      });
    };

    window.addEventListener(REVEAL_MESSAGE_EVENT, onReveal);
    return () => window.removeEventListener(REVEAL_MESSAGE_EVENT, onReveal);
  }, []);

  // 展开后滚动到目标消息。DOM 可能晚一两帧才提交（assistant-ui 再渲染），
  // 因此重试几帧；滚动本身带落点校正，见 lib/chat-scroll。
  useEffect(() => {
    const id = revealIdRef.current;
    if (!id) return;
    revealIdRef.current = null;
    let attempts = 0;
    let frame = 0;
    const attempt = () => {
      if (scrollToMessage(id)) return;
      if (attempts++ < 5) frame = requestAnimationFrame(attempt);
    };
    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  }, [start]);

  /*
   * 切换会话后回到最新消息：滚动容器被所有会话复用，
   * 上一个会话停在半途的位置如果不复位，新会话会打开在任意偏移处。
   */
  useEffect(() => {
    // 切会话时作废上一会话的前插滚动补偿
    prependHeightRef.current = null;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        scrollChatToBottom("instant");
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [currentSessionId]);

  // 前插更早消息后抵消高度差，保持用户当前阅读位置
  useLayoutEffect(() => {
    const previousHeight = prependHeightRef.current;
    if (previousHeight === null) return;
    prependHeightRef.current = null;
    const viewport = document.getElementById(CHAT_VIEWPORT_ID);
    if (!viewport) return;
    viewport.scrollTop += viewport.scrollHeight - previousHeight;
  }, [start, prependVersion]);

  const loadEarlier = () => {
    const viewport = document.getElementById(CHAT_VIEWPORT_ID);
    prependHeightRef.current = viewport?.scrollHeight ?? null;

    if (start > 0) {
      // 本地窗口里还有更早的消息：按预算继续展开
      setWindowStart((base) => earlierStartFor(messages, base));
      return;
    }

    if (!hasMore || loadingEarlier || !currentSessionId) {
      prependHeightRef.current = null;
      return;
    }

    // 本地窗口已经到底：向主进程取更早的一页
    void loadEarlierMessages(currentSessionId)
      .then((added) => {
        // 等待期间可能已切走会话：旧会话的结果不能污染当前窗口 / 滚动补偿
        if (useChatStore.getState().currentSessionId !== currentSessionId) {
          prependHeightRef.current = null;
          return;
        }
        if (added > 0) {
          setMessageWindow({ sessionId: currentSessionId, start: 0 });
          setPrependVersion((value) => value + 1);
        } else {
          prependHeightRef.current = null;
        }
      })
      .catch(() => {
        prependHeightRef.current = null;
      });
  };

  /*
   * convertMessage 必须保持引用稳定。
   *
   * assistant-ui 以 callback 引用作为转换缓存的失效条件：回调每次渲染都新建，
   * 缓存就会整体丢弃，导致每来一个 token 都把**整个窗口**重新转换一遍
   * （重建 part、序列化每个工具调用参数）。长会话下这是最主要的卡顿来源。
   */
  const convertMessage = useCallback(
    (message: Message, index: number) =>
      toThreadMessage(message, streaming && index === messageCount - 1),
    [streaming, messageCount],
  );

  /*
   * store 对象保持引用稳定：useExternalStoreRuntime 内部每次渲染都会
   * setAdapter，adapter 引用不变时才能命中它的 early-return；不稳定的
   * 对象会让整窗快照更新在无关重渲染时也执行一次。
   */
  const runtimeStore = useMemo(
    () => ({
      messages: visibleMessages,
      isRunning: streaming,
      convertMessage,
      // 输入框仍由 Nova 管理，这里只借用 assistant-ui 的展示运行时。
      onNew: NOOP_ON_NEW,
    }),
    [visibleMessages, streaming, convertMessage],
  );
  const runtime = useExternalStoreRuntime<Message>(runtimeStore);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ChatThreadContext.Provider value={threadInfo}>
      <ThreadPrimitive.Root className="relative h-full">
        <ThreadPrimitive.Viewport
          id={CHAT_VIEWPORT_ID}
          className="ui-chat-scale ui-chat-gutter h-full overflow-y-auto py-4"
        >
          {(start > 0 || hasMore || earlierError) && (
            <div className="flex flex-col items-center gap-1.5 pb-3">
              <button
                type="button"
                onClick={loadEarlier}
                disabled={loadingEarlier}
                className="ui-press rounded-lg border border-border bg-transparent px-3 py-1.5 ui-type-note text-text-secondary transition-colors hover:bg-surface-hover hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingEarlier
                  ? t("chat.messages.loadingEarlier")
                  : earlierError
                    ? t("chat.messages.loadEarlierFailed")
                    : t("chat.messages.loadEarlier")}
              </button>
              {earlierError && !loadingEarlier && (
                <p className="ui-type-sub text-error break-words">
                  {earlierError}
                </p>
              )}
            </div>
          )}
          <ThreadPrimitive.Empty>
            <ThreadEmpty onSuggestion={onSuggestion} isGroupChat={isGroupChat} />
          </ThreadPrimitive.Empty>
          <ThreadPrimitive.Messages components={THREAD_MESSAGE_COMPONENTS} />
        </ThreadPrimitive.Viewport>
      </ThreadPrimitive.Root>
      </ChatThreadContext.Provider>
    </AssistantRuntimeProvider>
  );
}
