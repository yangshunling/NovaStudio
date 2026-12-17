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
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useExternalStoreRuntime,
  useMessagePartImage,
  useMessagePartReasoning,
  useMessagePartText,
  type DataMessagePartProps,
  type ThreadMessageLike,
  type ToolCallMessagePartProps,
} from "@assistant-ui/react";
import {
  AlertTriangle,
  Bot,
  Boxes,
  Bug,
  Check,
  ChevronRight,
  Copy,
  FileText,
  FolderTree,
  ListChecks,
  Pencil,
  RotateCcw,
} from "lucide-react";
import type {
  AgentEvent,
  Message,
  ReferenceKind,
  ToolKind,
  ToolResultImage,
} from "@shared/types";
import { clamp } from "@shared/math";
import { TOOL_TARGET_KEYS, readStringField } from "@shared/tool-input";
import {
  selectCurrentMessages,
  selectCurrentStreaming,
  selectEffectiveAgentId,
  selectEffectiveEmployeeId,
  useChatStore,
} from "../../stores/chat";
import { useEmployeesStore } from "../../stores/employees";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import {
  REVEAL_MESSAGE_EVENT,
  requestComposerFocus,
} from "../../lib/chat-events";
import { formatJson, getAgentName, toMessage } from "../../lib/utils";
import { imageSrc } from "../../lib/attachment";
import { copyText } from "../../lib/clipboard";
import { toast } from "../../stores/toast";
import { CHAT_VIEWPORT_ID, scrollToMessage } from "../../lib/chat-scroll";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import {
  AgentAvatar,
  EmployeeChatAvatar,
  NovaAvatar,
} from "../ui/MessageAvatar";
import { UserBubble } from "../ui/UserBubble";
import { extractFileChanges } from "../../lib/tool-diff";
import { markdownInterval, useThrottledValue } from "../../hooks/useThrottledValue";
import { ToolCallCard } from "./ToolCallCard";
import { ThinkingCard } from "./ThinkingCard";
import { ReferenceBlock } from "./ReferenceBlock";
import { SubagentGroup } from "./SubagentGroup";
import {
  groupAssistantEvents,
  isSubagentCall,
  type SubagentRun,
} from "../../lib/subagent-runs";
import { useT, type TFunction } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";

/**
 * 空会话的起手式：点击后填入输入框，由用户决定是否发送。
 * 每条带自己的分区色，空态不至于只有一种颜色。
 */
const SUGGESTIONS: ReadonlyArray<{
  icon: typeof FolderTree;
  labelKey: Parameters<TFunction>[0];
  descriptionKey: Parameters<TFunction>[0];
  promptKey: Parameters<TFunction>[0];
  hue: string;
}> = [
  {
    icon: FolderTree,
    labelKey: "chat.empty.suggestion.workspace.label",
    descriptionKey: "chat.empty.suggestion.workspace.description",
    promptKey: "chat.empty.suggestion.workspace.prompt",
    hue: "text-hue-teal",
  },
  {
    icon: ListChecks,
    labelKey: "chat.empty.suggestion.requirement.label",
    descriptionKey: "chat.empty.suggestion.requirement.description",
    promptKey: "chat.empty.suggestion.requirement.prompt",
    hue: "text-hue-moss",
  },
  {
    icon: FileText,
    labelKey: "chat.empty.suggestion.weekly.label",
    descriptionKey: "chat.empty.suggestion.weekly.description",
    promptKey: "chat.empty.suggestion.weekly.prompt",
    hue: "text-hue-amber",
  },
  {
    icon: Bug,
    labelKey: "chat.empty.suggestion.troubleshoot.label",
    descriptionKey: "chat.empty.suggestion.troubleshoot.description",
    promptKey: "chat.empty.suggestion.troubleshoot.prompt",
    hue: "text-hue-rose",
  },
];

/**
 * 消息窗口按「渲染成本」而不是条数来定。
 *
 * 只限制条数并不能限制成本：实测本地库中最长的会话有 40 条消息、
 * 正文合计 143 万字符，其中单条就有 32 万字符。按条数挂载 120 条时，
 * 打开会话会把全部正文一次性交给 Markdown 解析（约 1.6ms/KB），
 * 直接卡住一两秒。这里同时限制正文长度与事件数：
 * - 正文按字符计；
 * - 每个事件（工具调用 / 结果）折算固定权重，避免几百张工具卡片撑爆 DOM。
 */
const INITIAL_TEXT_BUDGET = 120_000;
const LOAD_EARLIER_BUDGET = 80_000;
/** 单次最多展开多少条（防止大量短消息一次挂太多） */
const LOAD_EARLIER_STEP = 40;
/** 首次最多挂载多少条 */
const INITIAL_MESSAGE_WINDOW = 120;
/** 单个事件折算的正文权重 */
const EVENT_WEIGHT = 120;

/** 模块级空实现：保持 assistant-ui store 对象的引用稳定 */
const NOOP_ON_NEW = async (): Promise<void> => {};

/** 估算一条消息的渲染成本 */
function messageWeight(message: Message): number {
  let chars = 0;
  for (const event of message.content) {
    if (event.type === "text" || event.type === "thinking") {
      chars += event.content.length;
    } else if (event.type === "tool_result") {
      // 工具输出可能很大；未展开时虽被截断展示，仍按原文长度折算成本
      chars += event.output.length;
    } else if (event.type === "tool_call") {
      // 写文件 / 编辑类工具卡片可能带行级 diff，按固定权重估算
      chars += event.kind === "write" ? 2_000 : EVENT_WEIGHT * 2;
    } else if (event.type === "subagent_event") {
      const inner = event.event;
      if (inner.type === "text" || inner.type === "thinking") {
        chars += inner.content.length;
      } else {
        chars += EVENT_WEIGHT;
      }
    }
  }
  return chars + message.content.length * EVENT_WEIGHT;
}

/** 折叠态只渲染前一段正文，避免隐藏内容仍被完整解析成 DOM */
const COLLAPSED_PREVIEW_CHARS = 4_000;

function collapsedPreview(text: string): string {
  if (text.length <= COLLAPSED_PREVIEW_CHARS) return text;
  const cut = text.lastIndexOf("\n", COLLAPSED_PREVIEW_CHARS);
  return text.slice(0, cut > 2_000 ? cut : COLLAPSED_PREVIEW_CHARS);
}

/**
 * 最近的窗口起点：从末尾往前累加，直到超出预算。
 * 最后一条消息无论多大都要包含，否则打开会话会是一片空白。
 */
function windowStartFor(messages: readonly Message[]): number {
  let weight = 0;
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const next = messageWeight(messages[i]);
    if (
      count > 0 &&
      (count >= INITIAL_MESSAGE_WINDOW || weight + next > INITIAL_TEXT_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, messages.length - count);
}

/** 「载入更早」：从当前窗口继续往前，直到用完本次预算 */
function earlierStartFor(messages: readonly Message[], start: number): number {
  let weight = 0;
  let count = 0;
  let index = start - 1;
  for (; index >= 0; index -= 1) {
    const next = messageWeight(messages[index]);
    if (
      count > 0 &&
      (count >= LOAD_EARLIER_STEP || weight + next > LOAD_EARLIER_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, index + 1);
}

/**
 * 消息 part 渲染表。
 *
 * 必须放在模块作用域：`MessagePrimitive.Parts` 用引用比较 components，
 * 内联对象每次渲染都会换引用，流式期间整条消息的 part 分发会被反复击穿。
 */
const ASSISTANT_PART_COMPONENTS = {
  Text: AnswerPart,
  Reasoning: ReasoningPart,
  data: {
    by_name: {
      novaError: ErrorPart,
      novaWarning: WarningPart,
      novaSubagents: SubagentsPart,
    },
  },
  tools: { Fallback: ToolPart },
};

/** system 消息只有纯文本，保持引用稳定以命中 assistant-ui 的 components 缓存 */
const SYSTEM_PART_COMPONENTS = { Text: SystemTextPart };

/** 用户消息的 part 表：正文 + 随消息发送的图片 */
const USER_PART_COMPONENTS = {
  Text: UserTextPart,
  Image: UserImagePart,
  data: {
    by_name: {
      novaReference: UserReferencePart,
    },
  },
};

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
}: {
  onSuggestion?: (text: string) => void;
} = {}) {
  const t = useT();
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
  const visibleMessages = useMemo(
    () => messages.slice(start),
    [messages, start],
  );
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
                className="rounded-lg border border-border bg-transparent px-3 py-1.5 ui-type-note text-text-secondary transition-colors hover:bg-surface-hover hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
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
            <ThreadEmpty onSuggestion={onSuggestion} />
          </ThreadPrimitive.Empty>
          <ThreadPrimitive.Messages components={THREAD_MESSAGE_COMPONENTS} />
        </ThreadPrimitive.Viewport>
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  );
}

function ThreadEmpty({
  onSuggestion,
}: {
  onSuggestion?: (text: string) => void;
}) {
  const t = useT();
  const projects = useChatStore((s) => s.projects);
  const currentProjectId = useChatStore((s) => s.currentProjectId);
  const loadingHistory = useChatStore(
    (s) =>
      s.loadingHistoryFor !== null &&
      s.loadingHistoryFor === s.currentSessionId,
  );
  const historyError = useChatStore((s) =>
    s.currentSessionId ? s.historyErrorBySession[s.currentSessionId] : undefined,
  );
  const selectSession = useChatStore((s) => s.selectSession);
  const pendingFirstMessage = useChatStore((s) => s.pendingFirstMessage);
  const project = projects.find((p) => p.id === currentProjectId);
  const agents = useChatStore((s) => s.agents);
  const agentId = useChatStore(selectEffectiveAgentId);
  const selectedModel = useChatStore((s) => s.selectedModel);
  const agentName = getAgentName(agents, agentId);
  const modelLabel = selectedModel ?? t("chat.messages.followDefaultModel");

  if (loadingHistory) {
    return (
      <div className="history-loading ui-glass ui-ring mx-auto mt-24 flex w-64 flex-col items-center gap-4 rounded-lg px-6 py-6">
        <div className="history-progress">
          <div className="history-progress-bar" />
        </div>
        <p className="ui-type-body text-text-secondary">
          {t("chat.messages.historyRestoring")}
        </p>
      </div>
    );
  }

  /*
   * 历史加载失败：必须与「空会话」区分开。
   * 否则用户会以为历史丢了，甚至在其实有内容的会话里继续发消息。
   */
  if (historyError) {
    return (
      <div className="mx-auto mt-24 flex w-full max-w-sm flex-col items-center gap-3 rounded-lg border border-border bg-surface px-6 py-6 text-center">
        <AlertTriangle className="h-5 w-5 text-error" aria-hidden />
        <p className="ui-type-body font-medium text-text">
          {t("chat.messages.historyLoadFailed")}
        </p>
        <p className="ui-type-note text-text-muted break-words">{historyError}</p>
        <button
          type="button"
          onClick={() => {
            const id = useChatStore.getState().currentSessionId;
            if (id) void selectSession(id);
          }}
          className="ui-btn ui-btn-sm"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t("common.retry")}
        </button>
      </div>
    );
  }

  /*
   * 首条消息发出后会话创建是异步的：先显示用户气泡预览与等待提示，
   * 避免输入框已清空、界面却停在空态让人怀疑没发出去。
   */
  if (pendingFirstMessage) {
    const preview =
      pendingFirstMessage.display.trim() ||
      (pendingFirstMessage.hasImages
        ? t("chat.common.imagePlaceholder")
        : "") ||
      pendingFirstMessage.references[0]?.name ||
      "";
    return (
      <div className="mx-auto flex min-h-full w-full max-w-[var(--c-layout-content)] flex-col justify-center gap-3 py-12">
        <div className="flex justify-end">
          <UserBubble>
            <span className="opacity-80">
              {preview || t("chat.messages.emptyMessage")}
            </span>
          </UserBubble>
        </div>
        <div className="flex items-center justify-end gap-2 ui-type-sub text-text-muted">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-border border-t-accent" />
          {t("chat.messages.creatingSession")}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col justify-center py-12">
      <div className="mx-auto w-full max-w-[var(--c-layout-content)]">
        <div className="@container max-w-[var(--c-layout-chat-column)]">
          {/* 标题：主语是任务，不是欢迎语 */}
          <h1 className="ui-type-hero font-medium text-text">
            {t("chat.empty.title")}
          </h1>
          <p className="mt-2 max-w-[56ch] ui-type-body text-text-secondary">
            {project
              ? t("chat.empty.subtitleProject", { name: project.name })
              : t("chat.empty.subtitleNoProject")}
          </p>

          {/* 本次会话的真实上下文：工作区 / Agent / 模型 */}
          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 ui-type-sub text-text-muted">
            <span className="flex min-w-0 items-center gap-1.5">
              <FolderTree className="h-3.5 w-3.5 shrink-0 text-hue-teal" />
              <span className="truncate">
                {project?.name ?? t("chat.empty.noWorkspace")}
              </span>
            </span>
            <span aria-hidden className="text-text-muted/50">·</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="truncate">{agentName}</span>
            </span>
            <span aria-hidden className="text-text-muted/50">·</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <Boxes className="h-3.5 w-3.5 shrink-0 text-hue-moss" />
              <span className="truncate">{modelLabel}</span>
            </span>
          </div>

          {/* 起手式：四条真实任务，颜色区分类型 */}
          {onSuggestion && (
            <div className="ui-stagger mt-7 grid w-full grid-cols-1 gap-2.5 @[560px]:grid-cols-2">
              {SUGGESTIONS.map(
                ({
                  icon: Icon,
                  labelKey,
                  descriptionKey,
                  promptKey,
                  hue,
                }) => (
                  <button
                    key={labelKey}
                    type="button"
                    onClick={() => onSuggestion(t(promptKey))}
                    className="group flex items-start gap-3 rounded-lg border border-border bg-surface-2/40 p-3 text-left transition-[translate,border-color,box-shadow] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--c-shadow-sm)]"
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center ${hue}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="min-w-0 truncate ui-type-item font-medium text-text">
                          {t(labelKey)}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-muted opacity-0 transition-[opacity,translate] group-hover:translate-x-0.5 group-hover:opacity-100" />
                      </span>
                      <span className="mt-0.5 block truncate ui-type-sub text-text-muted">
                        {t(descriptionKey)}
                      </span>
                    </span>
                  </button>
                ),
              )}
            </div>
          )}

          <p className="mt-5 ui-type-sub text-text-muted">
            {t("chat.empty.shortcutHint")}
          </p>
        </div>
      </div>
    </div>
  );
}

/** 新消息入场的判定窗口 */
const FRESH_MESSAGE_MS = 1500;

/**
 * 只有「刚创建」的消息播一次入场。
 * 在挂载时把结论固定下来（而不是每次渲染重新算时间）：
 * 历史消息时间戳早已过去，不会在打开旧会话时集体上浮；
 * 流式期间也不会因为跨过 1.5s 再触发一次重渲染。
 */
function useFreshMessage(): boolean {
  const createdAt = useAuiState((s) => s.message.createdAt);
  const [fresh] = useState(
    () => Date.now() - createdAt.getTime() < FRESH_MESSAGE_MS,
  );
  return fresh;
}

function UserMessage() {
  const t = useT();
  const fresh = useFreshMessage();
  const text = useAuiState((s) =>
    s.message.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .filter(Boolean)
      .join("\n\n"),
  );
  const editInComposer = () => {
    if (!text.trim()) return;
    const state = useChatStore.getState();
    state.setDraft(
      state.currentSessionId ?? "__new__",
      text,
    );
    requestComposerFocus();
  };

  return (
    <MessagePrimitive.Root
      className={`group/message relative mx-auto mb-4 flex max-w-[var(--c-layout-content)] flex-wrap justify-end last:mb-0 ${
        fresh ? "ui-msg-in" : ""
      }`}
    >
      <UserBubble>
        <MessagePrimitive.Parts components={USER_PART_COMPONENTS} />
      </UserBubble>
      {/*
       * 操作行独占第二行并右对齐，与气泡右缘对齐；按钮常驻占位、
       * 只做透明度过渡，避免悬停时把下方消息整体推下去。
       */}
      <div className="mt-2 flex w-full items-center justify-end gap-1">
        {text.trim() && (
          <div className={MESSAGE_ACTION_REVEAL}>
            <button
              type="button"
              onClick={editInComposer}
              title={t("chat.messages.editTitle")}
              aria-label={t("chat.messages.editAria")}
              className={MESSAGE_ACTION_CLASS}
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{t("chat.messages.edit")}</span>
            </button>
          </div>
        )}
        <CopyMessageButton title={t("chat.messages.copyMessageTitle")} />
      </div>
      <NovaAvatar className="ui-chat-avatar-right" />
    </MessagePrimitive.Root>
  );
}

function UserTextPart() {
  const part = useMessagePartText();
  // 纯图片消息没有正文：空字符串不要占出行高
  return part.text ? <>{part.text}</> : null;
}

function UserImagePart() {
  const t = useT();
  const part = useMessagePartImage();
  return (
    <img
      src={part.image}
      alt={part.filename ?? t("chat.common.imageAlt")}
      className="mb-1.5 max-h-64 w-auto max-w-full rounded-lg border border-border/50 object-contain last:mb-0"
    />
  );
}

/** 用户消息里的引用块：文件 / 会话 / 工具 / 技能 / 知识库 */
function UserReferencePart(
  props: DataMessagePartProps<{
    kind: ReferenceKind;
    name: string;
    detail?: string;
  }>,
) {
  return <ReferenceBlock {...props.data} />;
}

/**
 * system 消息：时间线上的上下文分界。
 *
 * 切换工作区后由主进程写入，显示为一条安静的分界提示。
 * 不带头像，也不套助手回复的气泡。
 */
function SystemMessage() {
  return (
    <MessagePrimitive.Root className="mx-auto mb-4 flex max-w-[var(--c-layout-content)] items-center gap-3 last:mb-0">
      <span aria-hidden className="h-px min-w-4 flex-1 bg-border/80" />
      <div className="min-w-0 shrink-0 px-1 text-center ui-type-sub text-text-muted">
        <MessagePrimitive.Parts components={SYSTEM_PART_COMPONENTS} />
      </div>
      <span aria-hidden className="h-px min-w-4 flex-1 bg-border/80" />
    </MessagePrimitive.Root>
  );
}

function SystemTextPart() {
  const part = useMessagePartText();
  return <>{part.text}</>;
}

function AssistantMessage() {
  const t = useT();
  const agents = useChatStore((s) => s.agents);
  const agentId = useChatStore(selectEffectiveAgentId);
  const employees = useEmployeesStore((s) => s.employees);
  /*
   * 回答者优先级：消息自己记录 > 会话当前绑定。
   *
   * 消息上记的是「这条回复当时谁答的」，所以中途换员工不会把历史回复的
   * 头像一起改掉；undefined 才是真的没有记录（旧数据 / CLI 回放），
   * 此时回退到会话绑定。显式 null 表示当时就没用数字员工。
   */
  const sessionEmployeeId = useChatStore(selectEffectiveEmployeeId);
  const messageEmployeeId = useAuiState((s) => {
    const value = s.message.metadata.custom.employeeId;
    return typeof value === "string" || value === null ? value : undefined;
  });
  const employee = useMemo(() => {
    const id = messageEmployeeId === undefined ? sessionEmployeeId : messageEmployeeId;
    return id ? (employees.find((item) => item.id === id) ?? null) : null;
  }, [messageEmployeeId, sessionEmployeeId, employees]);
  /*
   * 用消息级状态而不是某个 part 的状态：思考 / 调工具 / 写正文都算「在跑」。
   * 挂在 part 上时，只要当前正在产出思考块，正文 part 就处于完成态，
   * 提示语会时隐时现。消息级状态在整个回复结束前一直为 running。
   */
  const running = useAuiState((s) => s.message.status?.type === "running");
  const messageId = useAuiState((s) => s.message.id);
  const fresh = useFreshMessage();

  return (
    <MessagePrimitive.Root
      className={`group/message relative mx-auto mb-4 max-w-[var(--c-layout-content)] last:mb-0 ${
        fresh ? "ui-msg-in" : ""
      }`}
    >
      {employee ? (
        <EmployeeChatAvatar
          employee={employee}
          className="ui-chat-avatar-left"
        />
      ) : (
        <AgentAvatar
          agents={agents}
          agentId={agentId}
          className="ui-chat-avatar-left"
        />
      )}
      {/* 同一回复内的 part 间距统一由 gap 控制，part 自身不再带下边距，
          否则「最后一块是什么」会改变消息尾部的留白。 */}
      <div className="flex w-full min-w-0 flex-col gap-2">
        <MessagePrimitive.Parts components={ASSISTANT_PART_COMPONENTS} />
        {/* 固定在整条回复末尾：不论是思考、工具调用还是正文流式，只要没结束就一直在 */}
        {running && <WorkingIndicator />}
        {/* 回复结束后才出现：流式复制到一半的文本没有意义 */}
        {!running && (
          <div className="flex items-center gap-1">
            <CopyMessageButton title={t("chat.messages.copyAnswerTitle")} />
            <RegenerateButton messageId={messageId} />
          </div>
        )}
      </div>
    </MessagePrimitive.Root>
  );
}

/**
 * 「复制消息」按钮，助手回复与用户消息共用。
 *
 * 只聚合正文 part：思考过程与工具输出不属于用户想带走的那段文案，
 * 混进剪贴板反而要再手工删一遍。多段正文之间用空行连接，保持段落分隔。
 *
 * 按钮常驻占一行高度（只做透明度过渡），否则悬停时出现会把下面的消息
 * 整体推下去，阅读时视线跟着跳。
 */
/**
 * 消息操作按钮的统一样式与显隐约定：
 * 所有操作（编辑 / 复制 / 重新生成）共用同一套按钮外观，
 * 常驻占位、仅在悬浮消息或键盘聚焦时浮现，避免显隐不一致或撑动布局。
 */
const MESSAGE_ACTION_CLASS =
  "flex items-center gap-1.5 rounded-md border border-transparent px-2 py-1 ui-type-sub text-text-muted transition-colors hover:border-border/70 hover:bg-surface-hover hover:text-text disabled:cursor-not-allowed disabled:opacity-30";
const MESSAGE_ACTION_REVEAL =
  "flex h-6 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover/message:opacity-100";

/** 重新生成这条回答：复用该轮用户消息（含图片 / 引用），替换掉当前回复 */
function RegenerateButton({ messageId }: { messageId: string }) {
  const t = useT();
  const streaming = useChatStore(selectCurrentStreaming);
  const [busy, setBusy] = useState(false);
  const disabled = streaming || busy;
  return (
    <div className={MESSAGE_ACTION_REVEAL}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          void useChatStore
            .getState()
            .retryTurn(messageId)
            .catch((err) => {
              toast.error(toMessage(err), 5000);
            })
            .finally(() => setBusy(false));
        }}
        title={
          streaming
            ? t("chat.messages.regenerateRunning")
            : t("chat.messages.regenerateTitle")
        }
        aria-label={t("chat.messages.regenerateTitle")}
        className={MESSAGE_ACTION_CLASS}
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span>{t("chat.messages.regenerate")}</span>
      </button>
    </div>
  );
}

function CopyMessageButton({ title }: { title: string }) {
  const t = useT();
  const text = useAuiState((s) =>
    s.message.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .filter(Boolean)
      .join("\n\n"),
  );
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  if (!text) return null;

  const copy = () => {
    void copyText(text).then((ok) => {
      if (!ok) {
        toast.error(t("chat.messages.copyFailedManual"));
        return;
      }
      setCopied(true);
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div className={MESSAGE_ACTION_REVEAL}>
      <button
        type="button"
        onClick={copy}
        title={copied ? t("chat.messages.copied") : title}
        aria-label={copied ? t("chat.messages.copied") : title}
        className={MESSAGE_ACTION_CLASS}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-success" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        <span>
          {copied ? t("chat.messages.copied") : t("chat.messages.copy")}
        </span>
      </button>
    </div>
  );
}

/**
 * 「正在运行」——回复进行中的常驻状态。
 *
 * 文案 + 三柱脉冲 + 已用时间：脉冲与侧栏会话行的运行态保持同一套视觉语言。
 * 计时器放在叶子节点里，父组件不跟着每秒重渲染。
 */
function WorkingIndicator() {
  const t = useT();
  /*
   * 起始时间取自这条回复的 createdAt，而不是组件挂载时刻。
   *
   * 切换会话会卸载消息列表，切回来时组件重新挂载；若以挂载时刻起算，
   * 计时就会从 0 重新开始。createdAt 跟着消息存在 store 里（流式更新
   * 只换 content，保留 timestamp），因此切走再回来能接着上次的数字走。
   */
  const startedAt = useAuiState((s) => s.message.createdAt.getTime());
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
  );

  useEffect(() => {
    const tick = () =>
      setSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    // 挂载时先对齐一次，避免切回会话后的首帧显示旧的 0
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return (
    <div
      className="flex items-center gap-2 ui-type-sub text-text-muted"
      role="status"
    >
      <span
        className="ui-running-pulse flex h-2.5 shrink-0 items-end gap-[2px]"
        aria-hidden
      >
        <i />
        <i />
        <i />
      </span>
      <span>{t("chat.messages.running")}</span>
      <span className="tabular-nums">{seconds}s</span>
    </div>
  );
}

function AnswerPart() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  /*
   * 直接渲染权威文本，不再套 useSmooth 的打字机动画。
   *
   * useSmooth 会在 part 对象身份变化（流式时每个 delta 都会新建）时把
   * 已显示文本清空重播，于是文字永远追不上流，表现为“一个字一个字往外蹦”。
   * 事件已经由主进程 + 渲染进程合并过，直接渲染本身就是平滑的。
   */
  const part = useMessagePartText();
  const running = part.status.type === "running";
  /*
   * Markdown 解析是 O(文本长度) 的，而且流式期间每次都要从头解析。
   * 固定 80ms 在长回复上会明显吃掉主线程（实测 32KB 单次约 48ms），
   * 因此间隔随文本长度自适应：短文本保持打字机手感，长文本降低刷新频率。
   */
  const text = useThrottledValue(part.text, markdownInterval(part.text.length));
  const [expanded, setExpanded] = useState(false);
  /** 超长回答默认折叠，避免一条回复长期占满整个视口 */
  const isLong =
    !running && (text.length > 6000 || text.split("\n").length > 80);

  // 助手正文不再套气泡外框：正文直接落在内容列上，与输入框左右对齐
  if (isLong && !expanded) {
    return (
      <div className="relative w-full text-text">
        <div className="max-h-[28rem] overflow-hidden">
          <StreamingMarkdown content={collapsedPreview(text)} streaming={false} />
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-bg to-transparent"
        />
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 ui-type-sub text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
          >
            {t("chat.messages.expandAnswer", {
              count: text.length.toLocaleString(locale),
            })}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full text-text">
      <StreamingMarkdown content={text} streaming={running} />
      {isLong && expanded && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 ui-type-sub text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
          >
            {t("chat.messages.collapseAnswer")}
          </button>
        </div>
      )}
    </div>
  );
}

function ReasoningPart() {
  const part = useMessagePartReasoning();
  const running = part.status.type === "running";
  // 思考块默认折叠，展开时同样需要节流（原因见 AnswerPart）
  const text = useThrottledValue(part.text, markdownInterval(part.text.length, 120));

  return <ThinkingCard text={text} running={running} />;
}

function ToolPart(props: ToolCallMessagePartProps) {
  const meta = readNovaToolMetadata(props.providerMetadata);
  const kind = meta?.kind ?? "other";
  const target = meta?.target || readToolTarget(props.args);
  const hasError = !!props.isError;
  const done = props.result !== undefined;
  /*
   * 只有运行中的消息才显示“进行中”。
   * 运行被中断 / 超时 / 进程异常结束时，已发出的 tool_call 可能永远等不到
   * result；此时消息本身已经结束，不能再把它显示成“一直进行中”。
   */
  const running = props.status?.type === "running";
  /*
   * 改动类工具（Edit / Write / MultiEdit…）把 input 里的新旧文本转成 diff。
   * 只在参数对象变化时重算：历史消息按消息缓存转换结果，不会反复执行。
   */
  const changes = useMemo(
    () => extractFileChanges(props.toolName, props.args, kind, meta?.lineStarts),
    [props.toolName, props.args, kind, meta?.lineStarts],
  );
  /*
   * 结果对象在每次转换时都会重建（`{ output, isError, images }`），但内部的
   * images 数组引用来自事件本身、是稳定的。按 images 引用缓存过滤结果：
   * 否则每次刷新都会得到一个新数组，memo 化的 ToolCallCard 等于失效。
   */
  const rawImages =
    props.result && typeof props.result === "object"
      ? (props.result as { images?: unknown }).images
      : undefined;
  const resultImages = useMemo(
    () => readResultImages(rawImages),
    [rawImages],
  );
  /*
   * 工具输出可能很大，JSON.stringify 是 O(输出长度)。卡片在每次消息列表
   * 重挂载 / 重渲染时都会走到这里，按 result 引用缓存一次即可。
   */
  const resultText = useMemo(
    () => (done ? stringifyToolResult(props.result) : undefined),
    [done, props.result],
  );

  return (
    <ToolCallCard
      toolName={props.toolName}
      target={target}
      kind={kind}
      args={props.args}
      argsText={props.argsText}
      result={resultText}
      resultImages={resultImages}
      isError={hasError}
      running={running}
      changes={changes}
    />
  );
}

function SubagentsPart(
  props: DataMessagePartProps<{ runs: SubagentRun[] }>,
) {
  const sessionId = useChatStore((s) => s.currentSessionId);
  return (
    <div className="w-full">
      <SubagentGroup runs={props.data.runs} sessionId={sessionId} />
    </div>
  );
}

function ErrorPart(props: DataMessagePartProps<{ message: string }>) {
  const t = useT();
  const messageId = useAuiState((s) => s.message.id);
  const [retrying, setRetrying] = useState(false);
  const retry = () => {
    if (retrying) return;
    setRetrying(true);
    // 按「这条错误所属的轮次」重试：带图片/引用，复用原用户气泡，不重复提问
    void useChatStore
      .getState()
      .retryTurn(messageId)
      .catch((err) => {
        toast.error(toMessage(err), 5000);
      })
      .finally(() => setRetrying(false));
  };

  const copy = () => {
    void copyText(props.data.message).then((ok) => {
      if (ok) toast.success(t("chat.messages.errorCopied"));
      else toast.error(t("chat.messages.copyFailed"));
    });
  };

  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-error/30 bg-error-bg/70 px-3 py-2 ui-type-body text-error">
      <Bug className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 whitespace-pre-wrap">
        {props.data.message}
      </span>
      <span className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={retry}
          disabled={retrying}
          title={t("chat.messages.retryTurn")}
          aria-label={t("chat.messages.retryTurn")}
          className="rounded-sm p-1 text-error/80 transition-colors hover:bg-error/10 hover:text-error disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={copy}
          title={t("chat.messages.copyError")}
          aria-label={t("chat.messages.copyError")}
          className="rounded-sm p-1 text-error/80 transition-colors hover:bg-error/10 hover:text-error"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
      </span>
    </div>
  );
}

function WarningPart(props: DataMessagePartProps<{ message: string }>) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-2/40 px-3 py-2 ui-type-body text-text-secondary">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
      <span className="min-w-0">{props.data.message}</span>
    </div>
  );
}

function toThreadMessage(message: Message, streaming: boolean): ThreadMessageLike {
  if (message.role === "system") {
    // 宿主写入的分隔提示：不是 Agent 回复，渲染成时间线上的分界线
    return {
      id: message.id,
      role: "system",
      createdAt: new Date(message.timestamp),
      content: textFromEvents(message.content),
    };
  }

  if (message.role === "user") {
    return {
      id: message.id,
      role: "user",
      createdAt: new Date(message.timestamp),
      content: userContentParts(message.content),
    };
  }

  return {
    id: message.id,
    role: "assistant",
    createdAt: new Date(message.timestamp),
    status: streaming
      ? { type: "running" }
      : { type: "complete", reason: "stop" },
    content: assistantParts(message),
    /*
     * 回答者随消息一起带进 assistant-ui 的展示层。
     * 只有「确实记录过」才写这个键：undefined 要留给渲染时回退到会话绑定，
     * 直接写成 null 会被误读成「当时就没用员工」。
     */
    ...(message.employeeId !== undefined
      ? { metadata: { custom: { employeeId: message.employeeId } } }
      : {}),
  };
}

/*
 * 事件 → part 对象缓存。
 *
 * 流式期间每条 delta 都让最后一条消息的 content 数组换新，assistant-ui 会
 * 重新调用 convertMessage；但此前的 text / tool_call 事件对象本身没变。
 * 按事件对象缓存 part，已完成的块在后续刷新里保持同一引用，卡片与文本块
 * 不会因为外层重建而被连带重渲染。
 */
const simplePartCache = new WeakMap<object, any>();
const toolResultCache = new WeakMap<
  object,
  { output: string; isError?: boolean; images?: ToolResultImage[] }
>();
const toolCallPartCache = new WeakMap<
  object,
  { base: any; linked: WeakMap<object, any> }
>();
const partSourceEvent = new WeakMap<object, object>();

function getSimplePart(event: object, build: () => any): any {
  const cached = simplePartCache.get(event);
  if (cached) return cached;
  const part = build();
  simplePartCache.set(event, part);
  return part;
}

function getToolResult(event: {
  type: "tool_result";
  output: string;
  isError?: boolean;
  images?: ToolResultImage[];
}): { output: string; isError?: boolean; images?: ToolResultImage[] } {
  const cached = toolResultCache.get(event);
  if (cached) return cached;
  const result = {
    output: event.output,
    isError: event.isError,
    images: event.images,
  };
  toolResultCache.set(event, result);
  return result;
}

function attachToolResult(part: any, result: object, isError?: boolean): any {
  const source = partSourceEvent.get(part);
  const cache = source ? toolCallPartCache.get(source) : undefined;
  if (!cache) return { ...part, result, isError: !!isError };
  const cached = cache.linked.get(result);
  if (cached) return cached;
  const linked = { ...part, result, isError: !!isError };
  cache.linked.set(result, linked);
  return linked;
}

function assistantParts(
  message: Message,
): Extract<ThreadMessageLike["content"], readonly unknown[]> {
  const parts: any[] = [];

  /*
   * 历史消息修复：旧版解码在并行工具调用时可能把同一个 callId 的
   * tool_call 记录两次，而 tool_result 只有一份。顺序配对只能关掉其中
   * 一个，另一份会永久停在“进行中”。这里按 callId 收集已有结果，
   * 最后把仍未配对的同名调用一并补上结果（重复的那份也视为完成）。
   */
  const resultsByCall = new Map<
    string,
    { output: string; isError?: boolean; images?: ToolResultImage[] }
  >();
  for (const event of message.content) {
    if (event.type === "tool_result" && event.callId && !resultsByCall.has(event.callId)) {
      resultsByCall.set(event.callId, getToolResult(event));
    }
  }

  /*
   * 子代理委派：把 Agent / Task 调用与它的回执、状态、内部事件收拢成
   * 一个 novaSubagents data part，由 SubagentGroup 渲染成可视化工作流。
   */
  const subagentCallIdSet = new Set<string>();
  const subagentGroups = new Map<string, SubagentRun[]>();
  for (const item of groupAssistantEvents(message.content)) {
    if (item.kind !== "subagents") continue;
    const firstCallId = item.runs[0]?.callId;
    for (const run of item.runs) {
      if (run.callId) subagentCallIdSet.add(run.callId);
    }
    if (firstCallId) subagentGroups.set(firstCallId, item.runs);
  }

  for (const event of message.content) {
    if (event.type === "subagent_status" || event.type === "subagent_event") {
      continue;
    }
    switch (event.type) {
      case "thinking":
        parts.push(
          getSimplePart(event, () => ({
            type: "reasoning",
            id: `${message.id}-reason-${parts.length}`,
            text: event.content,
          })),
        );
        break;
      case "text":
        parts.push(
          getSimplePart(event, () => ({
            type: "text",
            id: `${message.id}-text-${parts.length}`,
            text: event.content,
          })),
        );
        break;
      case "tool_call": {
        if (
          (event.callId && subagentCallIdSet.has(event.callId)) ||
          isSubagentCall(event)
        ) {
          const runs = event.callId ? subagentGroups.get(event.callId) : undefined;
          if (runs) {
            parts.push({
              type: "data",
              name: "novaSubagents",
              data: { runs },
            });
          }
          break;
        }
        let cache = toolCallPartCache.get(event);
        if (!cache) {
          const base = {
            type: "tool-call",
            toolCallId: event.callId ?? `${message.id}-tool-${parts.length}`,
            toolName: event.name,
            args: asJSONObject(event.input),
            argsText: formatJson(event.input),
            providerMetadata: {
              nova: {
                kind: event.kind,
                target: event.target,
                lineStarts: event.lineStarts,
              },
            },
          };
          cache = { base, linked: new WeakMap() };
          toolCallPartCache.set(event, cache);
          partSourceEvent.set(base, event);
        }
        parts.push(cache.base);
        break;
      }
      case "tool_result": {
        if (event.callId && subagentCallIdSet.has(event.callId)) break;
        const index = findOpenTool(parts, event.name, event.callId);
        const result = getToolResult(event);
        if (index >= 0) {
          parts[index] = attachToolResult(parts[index], result, event.isError);
        } else {
          parts.push(
            getSimplePart(event, () => ({
              type: "tool-call",
              toolCallId: `${message.id}-tool-${parts.length}`,
              toolName: event.name,
              args: {},
              result,
              isError: !!event.isError,
            })),
          );
        }
        break;
      }
      case "error":
        parts.push(
          getSimplePart(event, () => ({
            type: "data",
            name: "novaError",
            data: { message: event.message },
          })),
        );
        break;
      case "warning":
        parts.push(
          getSimplePart(event, () => ({
            type: "data",
            name: "novaWarning",
            data: { message: event.message },
          })),
        );
        break;
      case "message_end":
        parts.push(...assistantParts({ ...message, content: event.blocks }));
        break;
      default:
        break;
    }
  }

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part?.type !== "tool-call" || part.result !== undefined) continue;
    const result = resultsByCall.get(part.toolCallId);
    if (result) parts[i] = attachToolResult(part, result, result.isError);
  }

  return parts;
}

function findOpenTool(parts: any[], name: string, callId?: string): number {
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const part = parts[i];
    if (
      part?.type === "tool-call" &&
      part.result === undefined &&
      (callId ? part.toolCallId === callId : part.toolName === name)
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * 用户消息 → assistant-ui parts。
 * 图片转成 data URL；纯图片消息没有 text part，避免气泡里多出一行空白。
 */
function userContentParts(
  events: AgentEvent[],
): Extract<ThreadMessageLike["content"], readonly unknown[]> {
  const parts: any[] = [];
  for (const event of events) {
    if (event.type === "text") {
      if (event.content) parts.push({ type: "text", text: event.content });
    } else if (event.type === "image") {
      const src = imageSrc(event);
      if (src) parts.push({ type: "image", image: src });
    } else if (event.type === "reference") {
      parts.push({
        type: "data",
        name: "novaReference",
        data: {
          kind: event.kind,
          name: event.name,
          detail: event.detail,
        },
      });
    }
  }
  return parts;
}

function textFromEvents(events: AgentEvent[]): string {
  return events
    .filter((event): event is Extract<AgentEvent, { type: "text" }> => event.type === "text")
    .map((event) => event.content)
    .join("");
}

function asJSONObject(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : { value: input };
}

function readNovaToolMetadata(
  metadata: ToolCallMessagePartProps["providerMetadata"],
): { kind: ToolKind; target: string; lineStarts?: number[] } | null {
  const nova = metadata?.nova as
    | { kind?: ToolKind; target?: string; lineStarts?: number[] }
    | undefined;
  if (!nova) return null;
  return {
    kind: nova.kind ?? "other",
    target: nova.target ?? "",
    lineStarts: nova.lineStarts,
  };
}

function readToolTarget(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  return readStringField(
    args as Record<string, unknown>,
    TOOL_TARGET_KEYS,
  );
}

/** tool-call part 的 result.images 里携带的工具输出图片 */
function readResultImages(images: unknown): ToolResultImage[] | undefined {
  if (!Array.isArray(images)) return undefined;
  const valid = images.filter(
    (image): image is ToolResultImage =>
      !!image &&
      typeof image === "object" &&
      typeof (image as { mediaType?: unknown }).mediaType === "string" &&
      (typeof (image as { data?: unknown }).data === "string" ||
        typeof (image as { ref?: unknown }).ref === "string"),
  );
  return valid.length > 0 ? valid : undefined;
}

function stringifyToolResult(result: unknown): string {
  if (result == null) return "";
  if (typeof result === "string") return result;
  if (
    typeof result === "object" &&
    "output" in result &&
    typeof (result as { output?: unknown }).output === "string"
  ) {
    return (result as { output: string }).output;
  }
  return formatJson(result);
}
