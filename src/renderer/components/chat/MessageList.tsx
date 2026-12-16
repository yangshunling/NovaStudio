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

import { memo, useMemo } from "react";
import { Bug, AlertTriangle } from "lucide-react";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import { UserBubble } from "../ui/UserBubble";
import { isToolResultError, firstText } from "../../lib/utils";
import { imageSrc } from "../../lib/attachment";
import { extractFileChanges } from "../../lib/tool-diff";
import { ToolCallCard } from "./ToolCallCard";
import { ThinkingCard } from "./ThinkingCard";
import { ReferenceBlock } from "./ReferenceBlock";
import type { AgentEvent } from "@shared/types";
import { useT } from "../../i18n";

// ============================================================================
// 类型定义
// ============================================================================

interface ToolGroup {
  kind: "tool";
  call: Extract<AgentEvent, { type: "tool_call" }>;
  result: Extract<AgentEvent, { type: "tool_result" }> | null;
}
interface StandaloneResult {
  kind: "result";
  ev: Extract<AgentEvent, { type: "tool_result" }>;
}
interface PlainEvent {
  kind: "event";
  ev: AgentEvent;
}
type RenderItem = ToolGroup | StandaloneResult | PlainEvent;

// ============================================================================
// 工具函数
// ============================================================================

/** 把 assistant 消息的事件数组按工具调用配对成渲染项 */
function groupAssistantEvents(events: AgentEvent[]): RenderItem[] {
  const items: RenderItem[] = [];
  for (const ev of events) {
    if (ev.type === "tool_call") {
      items.push({ kind: "tool", call: ev, result: null });
    } else if (ev.type === "tool_result") {
      let matched = false;
      for (let j = items.length - 1; j >= 0; j--) {
        const it = items[j];
        const sameCall =
          ev.callId && it.kind === "tool" && it.call.callId
            ? ev.callId === it.call.callId
            : it.kind === "tool" && it.call.name === ev.name;
        if (it.kind === "tool" && !it.result && sameCall) {
          it.result = ev;
          matched = true;
          break;
        }
      }
      if (!matched) items.push({ kind: "result", ev });
    } else {
      items.push({ kind: "event", ev });
    }
  }
  return items;
}

// ============================================================================
// 工具调用块（call + result 配对，与实时对话共用同一张卡片）
// ============================================================================

function ToolGroupBlock({ group }: { group: ToolGroup }) {
  const { call, result } = group;
  const hasError = !!result && isToolResultError(result);
  const changes = useMemo(
    () => extractFileChanges(call.name, call.input, call.kind, call.lineStarts),
    [call.name, call.input, call.kind, call.lineStarts],
  );

  return (
    <div className="mb-1.5 w-full">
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
      />
    </div>
  );
}

function StandaloneResultBlock({ item }: { item: StandaloneResult }) {
  const t = useT();
  const hasError = isToolResultError(item.ev);
  return (
    <div className="mb-1.5 flex items-center gap-2 rounded-lg border border-border/60 bg-surface-2/40 px-3 py-1.5 ui-type-note text-text-muted">
      <span
        className={`inline-block h-1.5 w-1.5 rounded-full ${
          hasError ? "bg-error" : "bg-success"
        }`}
      />
      <span className="font-mono">{item.ev.name}</span>
      <span>
        {hasError ? t("chat.tool.status.failed") : t("chat.tool.status.done")}
      </span>
    </div>
  );
}

// ============================================================================
// 单个事件渲染
// ============================================================================

function EventBlock({
  event,
  streaming,
}: {
  event: AgentEvent;
  /** 该块仍在实时增长：走流式 Markdown（节流由父级负责） */
  streaming?: boolean;
}) {
  switch (event.type) {
    case "thinking":
      return (
        <div className="mb-2">
          <ThinkingCard text={event.content} running={!!streaming} />
        </div>
      );

    case "error":
      return (
        <div className="mb-2 flex items-start gap-2.5 rounded-xl border border-error/30 bg-error-bg/70 px-3 py-2 ui-type-body text-error">
          <Bug className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0">{event.message}</span>
        </div>
      );

    // 非致命提示：运行仍在继续，用中性底 + 警示图标与致命错误区分开
    case "warning":
      return (
        <div className="mb-2 flex items-start gap-2.5 rounded-xl border border-border bg-surface-2/40 px-3 py-2 ui-type-body text-text-secondary">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
          <span className="min-w-0">{event.message}</span>
        </div>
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
            />
          </div>
        </div>
      );

    case "usage":
      // 用量只在运行记录里保留，不在每条消息末尾展示
      return null;

    case "done":
      return null;

    default:
      return null;
  }
}

// ============================================================================
// 消息块（user / assistant）— 对外导出
// ============================================================================

export const MessageGroup = memo(function MessageGroup({
  events,
  isUser,
  streaming = false,
}: {
  events: AgentEvent[];
  isUser: boolean;
  /** 消息仍在流式输出（仅影响最后一个事件块的渲染方式） */
  streaming?: boolean;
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
          {text}
        </UserBubble>
      </div>
    );
  }

  const items = groupAssistantEvents(events);
  if (items.length === 0) return null;
  return (
    <div className="mb-4 flex flex-col gap-1">
      {items.map((item, i) => {
        if (item.kind === "tool") return <ToolGroupBlock key={i} group={item} />;
        if (item.kind === "result") return <StandaloneResultBlock key={i} item={item} />;
        const isLast = i === items.length - 1;
        return (
          <EventBlock
            key={i}
            event={item.ev}
            streaming={streaming && isLast}
          />
        );
      })}
    </div>
  );
});
