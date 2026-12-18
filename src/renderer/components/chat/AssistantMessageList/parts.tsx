import {
  createContext,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  MessagePrimitive,
  useAuiState,
  useMessagePartReasoning,
  useMessagePartText,
  type DataMessagePartProps,
  type ToolCallMessagePartProps,
} from "@assistant-ui/react";
import {
  AlertTriangle,
  Bug,
  Check,
  ChevronRight,
  Copy,
  ListTree,
  RotateCcw,
} from "lucide-react";
import { useChatStore } from "../../../stores/chat";
import { StreamingMarkdown } from "../../ui/MarkdownRenderer";
import { Collapsible } from "../../ui/Collapsible";
import { Spinner } from "../../ui/Spinner";
import { extractFileChanges } from "../../../lib/tool-diff";
import { markdownInterval, useThrottledValue } from "../../../hooks/useThrottledValue";
import { ToolCallCard } from "../ToolCallCard";
import { ThinkingCard } from "../ThinkingCard";
import { SubagentGroup } from "../SubagentGroup";
import { type SubagentRun } from "../../../lib/subagent-runs";
import { useT } from "../../../i18n";
import { useAppSettingsStore } from "../../../hooks/useAppSettings";
import { copyText } from "../../../lib/clipboard";
import { toast } from "../../../stores/toast";
import { toMessage } from "../../../lib/utils";
import {
  readNovaToolMetadata,
  readResultImages,
  readToolTarget,
  stringifyToolResult,
} from "./tool-metadata";

/**
 * 消息 part 渲染表。
 *
 * 必须放在模块作用域：`MessagePrimitive.Parts` 用引用比较 components，
 * 内联对象每次渲染都会换引用，流式期间整条消息的 part 分发会被反复击穿。
 */
export const ASSISTANT_PART_COMPONENTS = {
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
/**
 * 是否位于「过程分析」面板内：面板里的思考块、工具卡片一律折叠，
 * 由用户按需逐条点开，避免展开过程分析后内容一次性铺满屏幕。
 */
export const ProcessPanelContext = createContext(false);

/**
 * 群聊成员姓名列表：正文里的 @姓名 据此渲染成强调样式的提及。
 * 非群聊 / 未提供时为 null，不启用高亮。
 */
export const GroupMentionNamesContext = createContext<readonly string[] | null>(
  null,
);

/** 折叠态只渲染前一段正文，避免隐藏内容仍被完整解析成 DOM */
const COLLAPSED_PREVIEW_CHARS = 4_000;

function collapsedPreview(text: string): string {
  if (text.length <= COLLAPSED_PREVIEW_CHARS) return text;
  const cut = text.lastIndexOf("\n", COLLAPSED_PREVIEW_CHARS);
  return text.slice(0, cut > 2_000 ? cut : COLLAPSED_PREVIEW_CHARS);
}

function AnswerPart() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const mentionNames = useContext(GroupMentionNamesContext) ?? undefined;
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
          <StreamingMarkdown content={collapsedPreview(text)} streaming={false} renderEmoji mentionNames={mentionNames} />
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
      <StreamingMarkdown content={text} streaming={running} renderEmoji mentionNames={mentionNames} />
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

/**
 * 群聊回复的「过程分析」折叠条：默认只露一行标题，点开后按原顺序
 * 展示思考、工具调用与子代理过程；位于正文上方，让每个回答先看到结果。
 */
export function ProcessAnalysisCard({
  indices,
  running,
}: {
  indices: readonly number[];
  running: boolean;
}) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(true);

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-surface-2/40">
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-surface-hover/60"
      >
        <ListTree
          className={`h-4 w-4 shrink-0 ${
            running ? "text-accent" : "text-text-muted"
          }`}
        />
        <span className="min-w-0 flex-1 ui-type-label text-text">
          {t("chat.process.title")}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span
            className={`flex items-center gap-1.5 ui-type-sub ${
              running ? "text-accent" : "text-text-muted"
            }`}
          >
            {running ? (
              <Spinner className="h-3 w-3" />
            ) : (
              <Check className="h-3 w-3" />
            )}
            {running ? t("chat.process.running") : t("chat.tool.status.done")}
          </span>
          <ChevronRight
            className={`h-3 w-3 shrink-0 text-text-muted transition-transform ${
              collapsed ? "" : "rotate-90"
            }`}
          />
        </span>
      </button>
      <Collapsible open={!collapsed}>
        <ProcessPanelContext.Provider value={true}>
          <div className="ui-well flex flex-col gap-2 border-t border-border p-3">
            {indices.map((index) => (
              <MessagePrimitive.PartByIndex
                key={`process-${index}`}
                index={index}
                components={ASSISTANT_PART_COMPONENTS}
              />
            ))}
          </div>
        </ProcessPanelContext.Provider>
      </Collapsible>
    </div>
  );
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
  /** 过程分析面板内：工具卡片一律默认折叠，由用户手动展开 */
  const inProcessPanel = useContext(ProcessPanelContext);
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
      defaultCollapsed={inProcessPanel}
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
