/**
 * 消息渲染共享组件
 *
 * 统一 ChatArea（对话区）和 TaskDetailDrawer（自动化详情抽屉）的消息展示。
 *
 * 组件层级：
 *   MessageGroup（对外导出）
 *     ├─ 用户消息：右对齐气泡
 *     └─ 助手消息：groupAssistantEvents 配对后渲染
 *          ├─ ToolGroupBlock（工具调用 call + result 配对，可折叠）
 *          ├─ StandaloneResultBlock（未配对的独立 tool_result）
 *          └─ EventBlock（text / thinking / error）
 *
 * 工具调用只消费事件里的 kind / target / lineStarts —— 工具名与参数形状的知识
 * 在 provider 侧，本文件不认识任何具体工具。
 */

import { memo, useMemo, useState } from "react";
import { Bug, Check, ChevronRight, ListTree } from "lucide-react";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import { EmojiText } from "../ui/Emoji";
import { Notice } from "../ui/Notice";
import { StatusDot } from "../ui/StatusDot";
import { UserBubble } from "../ui/UserBubble";
import { Collapsible } from "../ui/Collapsible";
import { Spinner } from "../ui/Spinner";
import { isToolResultError, firstText } from "../../lib/utils";
import { imageSrc } from "../../lib/attachment";
import { extractFileChanges } from "../../lib/tool-diff";
import {
  groupAssistantEvents,
  type RenderItem,
  type StandaloneResultItem,
  type SubagentGroupItem,
  type ToolGroupItem,
} from "../../lib/subagent-runs";
import { ToolCallCard } from "./ToolCallCard";
import { ThinkingCard } from "./ThinkingCard";
import { ReferenceBlock } from "./ReferenceBlock";
import { SubagentGroup } from "./SubagentGroup";
import type { AgentEvent } from "@shared/types";
import { useT } from "../../i18n";

// ============================================================================
// 渲染项类型（分组逻辑在 lib/subagent-runs）
// ============================================================================

type ToolGroup = ToolGroupItem;
type StandaloneResult = StandaloneResultItem;
type SubagentView = SubagentGroupItem;

// ============================================================================
// 工具调用块（call + result 配对，与实时对话共用同一张卡片）
// ============================================================================

function ToolGroupBlock({
  group,
  defaultCollapsed = false,
  compact = false,
}: {
  group: ToolGroup;
  /** 位于过程折叠面板内：非写入类工具默认折叠（与群聊过程分析一致） */
  defaultCollapsed?: boolean;
  /** 过程面板内使用紧凑间距（外边距由面板 gap 统一控制） */
  compact?: boolean;
}) {
  const { call, result } = group;
  const hasError = !!result && isToolResultError(result);
  const changes = useMemo(
    () => extractFileChanges(call.name, call.input, call.kind, call.lineStarts),
    [call.name, call.input, call.kind, call.lineStarts],
  );

  return (
    <div className={`${compact ? "" : "mb-1.5 "}w-full`}>
      <ToolCallCard
        toolName={call.name}
        target={call.target || ""}
        kind={call.kind}
        args={call.input}
        result={result ? result.output : undefined}
        resultImages={result?.images}
        isError={hasError}
        running={!result}
        changes={changes}
        defaultCollapsed={defaultCollapsed}
      />
    </div>
  );
}

function StandaloneResultBlock({
  item,
  compact = false,
}: {
  item: StandaloneResult;
  compact?: boolean;
}) {
  const t = useT();
  const hasError = isToolResultError(item.ev);
  return (
    <div className={`${compact ? "" : "mb-1.5 "}flex items-center gap-2 rounded-lg border border-border/60 bg-surface-2/40 px-3 py-1.5 ui-type-note text-text-muted`}>
      <StatusDot status={hasError ? "error" : "success"} size="xs" />
      <span className="font-mono">{item.ev.name}</span>
      <span>
        {hasError ? t("chat.tool.status.failed") : t("chat.tool.status.done")}
      </span>
    </div>
  );
}

function SubagentViewBlock({
  group,
  sessionId,
  compact = false,
}: {
  group: SubagentView;
  sessionId?: string | null;
  compact?: boolean;
}) {
  return (
    <div className={`${compact ? "" : "mb-1.5 "}w-full`}>
      <SubagentGroup runs={group.runs} sessionId={sessionId} />
    </div>
  );
}

// ============================================================================
// 单个事件渲染
// ============================================================================

function EventBlock({
  event,
  streaming,
  compact = false,
}: {
  event: AgentEvent;
  /** 该块仍在实时增长：走流式 Markdown（节流由父级负责） */
  streaming?: boolean;
  compact?: boolean;
}) {
  switch (event.type) {
    case "thinking":
      return (
        <div className={compact ? "" : "mb-2"}>
          <ThinkingCard text={event.content} running={!!streaming} />
        </div>
      );

    case "error":
      return (
        <Notice tone="error" icon={<Bug />} className="mb-2">
          {event.message}
        </Notice>
      );

    // 非致命提示：运行仍在继续，用中性底 + 警示图标与致命错误区分开
    case "warning":
      return (
        <Notice tone="warning" className="mb-2">
          {event.message}
        </Notice>
      );

    case "text":
      return (
        <div className="mb-2">
          <div className="w-full">
            {/* 长文本按块切分：历史消息一次解析后不再随父级刷新重跑；
                实时增长的消息只重解析尾块，避免每批事件全量重解析+重高亮 */}
            <StreamingMarkdown
              content={event.content}
              streaming={!!streaming}
              renderEmoji
            />
          </div>
        </div>
      );

    case "usage":
      // 用量只在运行记录里保留，不在每条消息末尾展示
      return null;

    default:
      return null;
  }
}

// ============================================================================
// 过程折叠面板（参考群聊「过程分析」）
// ============================================================================

/** 是否属于「过程」：思考、工具调用 / 结果、子代理；正文与错误提示留在外层 */
function isProcessItem(item: RenderItem): boolean {
  if (item.kind === "event") return item.ev.type === "thinking";
  return true;
}

/** 按分组渲染项（过程面板内外共用） */
function renderItem(
  item: RenderItem,
  options: {
    key: number;
    streaming: boolean;
    sessionId?: string | null;
    inProcessPanel?: boolean;
  },
) {
  if (item.kind === "tool") {
    return (
      <ToolGroupBlock
        key={options.key}
        group={item}
        defaultCollapsed={options.inProcessPanel}
        compact={options.inProcessPanel}
      />
    );
  }
  if (item.kind === "result") {
    return (
      <StandaloneResultBlock
        key={options.key}
        item={item}
        compact={options.inProcessPanel}
      />
    );
  }
  if (item.kind === "subagents") {
    return (
      <SubagentViewBlock
        key={options.key}
        group={item}
        sessionId={options.sessionId}
        compact={options.inProcessPanel}
      />
    );
  }
  return (
    <EventBlock
      key={options.key}
      event={item.ev}
      streaming={options.streaming}
      compact={options.inProcessPanel}
    />
  );
}

/**
 * 执行步骤折叠条：默认只露一行标题，点开后按原顺序展示思考、工具调用与子代理。
 * 外观与群聊回复的 ProcessAnalysisCard 保持一致。
 */
function ProcessPanel({
  entries,
  lastIndex,
  running,
  sessionId,
}: {
  entries: Array<{ item: RenderItem; index: number }>;
  lastIndex: number;
  running: boolean;
  sessionId?: string | null;
}) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(true);

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-surface-2/40">
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-expanded={!collapsed}
        className="ui-hover-surface flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-surface-hover/60"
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
        <div className="ui-well flex flex-col gap-1 border-t border-border p-2">
          {entries.map(({ item, index }) =>
            renderItem(item, {
              key: index,
              streaming: running && index === lastIndex,
              sessionId,
              inProcessPanel: true,
            }),
          )}
        </div>
      </Collapsible>
    </div>
  );
}

// ============================================================================
// 消息块（user / assistant）— 对外导出
// ============================================================================

export const MessageGroup = memo(function MessageGroup({
  events,
  isUser,
  streaming = false,
  sessionId,
  collapseProcess = false,
}: {
  events: AgentEvent[];
  isUser: boolean;
  /** 消息仍在流式输出（仅影响最后一个事件块的渲染方式） */
  streaming?: boolean;
  /** 会话 id：子代理详情懒加载对话时使用 */
  sessionId?: string | null;
  /**
   * 把思考 / 工具调用 / 子代理收进默认折叠的「过程分析」面板，只露出正文
   * （与群聊回复一致）。Issue 执行详情使用。
   */
  collapseProcess?: boolean;
}) {
  const t = useT();
  if (isUser) {
    const text = firstText(events);
    const images = events.filter(
      (event): event is Extract<AgentEvent, { type: "image" }> =>
        event.type === "image",
    );
    const references = events.filter(
      (event): event is Extract<AgentEvent, { type: "reference" }> =>
        event.type === "reference",
    );
    return (
      <div className="mb-4 flex justify-end">
        <UserBubble>
          {references.map((reference) => (
            <ReferenceBlock
              key={`${reference.kind}:${reference.name}`}
              kind={reference.kind}
              name={reference.name}
              detail={reference.detail}
            />
          ))}
          {images.map((image, index) => {
            const src = imageSrc(image);
            if (!src) return null;
            return (
              <img
                key={index}
                src={src}
                alt={t("chat.common.imageAlt")}
                className="mb-1.5 max-h-64 w-auto max-w-full rounded-lg border border-border/50 object-contain last:mb-0"
              />
            );
          })}
          {text &&
            (references.length > 0 || images.length > 0 ? (
              <span className="mt-3 block">
                <EmojiText text={text} />
              </span>
            ) : (
              <EmojiText text={text} />
            ))}
        </UserBubble>
      </div>
    );
  }

  const items = groupAssistantEvents(events);
  if (items.length === 0) return null;
  const lastIndex = items.length - 1;

  if (collapseProcess) {
    const processEntries: Array<{ item: RenderItem; index: number }> = [];
    const bodyEntries: Array<{ item: RenderItem; index: number }> = [];
    items.forEach((item, index) => {
      if (isProcessItem(item)) {
        processEntries.push({ item, index });
      } else if (!(item.kind === "event" && item.ev.type === "usage")) {
        bodyEntries.push({ item, index });
      }
    });
    return (
      <div className="mb-4 flex flex-col gap-1">
        {processEntries.length > 0 && (
          <ProcessPanel
            entries={processEntries}
            lastIndex={lastIndex}
            running={streaming}
            sessionId={sessionId}
          />
        )}
        {bodyEntries.map(({ item, index }) =>
          renderItem(item, {
            key: index,
            streaming: streaming && index === lastIndex,
            sessionId,
          }),
        )}
      </div>
    );
  }

  return (
    <div className="mb-4 flex flex-col gap-1">
      {items.map((item, i) =>
        renderItem(item, {
          key: i,
          streaming: streaming && i === lastIndex,
          sessionId,
        }),
      )}
    </div>
  );
});
