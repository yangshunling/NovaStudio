/**
 * 子代理详情里的执行过程视图
 *
 * 与主对话消费同一套事件模型与工具卡片，但不依赖 MessageGroup
 * （避免 MessageList → SubagentGroup → MessageList 的循环依赖）。
 */

import { memo, useMemo } from "react";
import { Bug } from "lucide-react";
import type { AgentEvent } from "@shared/types";
import { extractFileChanges } from "../../lib/tool-diff";
import { isToolResultError } from "../../lib/utils";
import { groupAssistantEvents } from "../../lib/subagent-runs";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import { Notice } from "../ui/Notice";
import { StatusDot } from "../ui/StatusDot";
import { ToolCallCard } from "./ToolCallCard";
import { ThinkingCard } from "./ThinkingCard";
import { useT } from "../../i18n";

export const SubagentTranscript = memo(function SubagentTranscript({
  events,
  streaming = false,
}: {
  events: AgentEvent[];
  streaming?: boolean;
}) {
  const t = useT();
  const items = useMemo(() => groupAssistantEvents(events), [events]);

  if (items.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      {items.map((item, index) => {
        if (item.kind === "tool") {
          const { call, result } = item;
          const changes = extractFileChanges(
            call.name,
            call.input,
            call.kind,
            call.lineStarts,
          );
          return (
            <ToolCallCard
              key={index}
              toolName={call.name}
              target={call.target || ""}
              kind={call.kind}
              args={call.input}
              result={result ? result.output : undefined}
              resultImages={result?.images}
              isError={!!result && isToolResultError(result)}
              running={!result}
              changes={changes}
            />
          );
        }
        if (item.kind === "result") {
          const failed = isToolResultError(item.ev);
          return (
            <div
              key={index}
              className="flex items-center gap-2 rounded-lg border border-border/60 bg-surface-2/40 px-3 py-1.5 ui-type-note text-text-muted"
            >
              <StatusDot status={failed ? "error" : "success"} size="xs" />
              <span className="font-mono">{item.ev.name}</span>
              <span>
                {failed
                  ? t("chat.tool.status.failed")
                  : t("chat.tool.status.done")}
              </span>
            </div>
          );
        }
        if (item.kind === "subagents") {
          // 子代理内部再委派的孙代理暂以摘要行展示，详情由外层主视图承载
          return (
            <div
              key={index}
              className="rounded-lg border border-border/60 bg-surface-2/40 px-3 py-1.5 ui-type-note text-text-muted"
            >
              {item.runs.map((run) => run.description).join(" / ")}
            </div>
          );
        }
        const ev = item.ev;
        switch (ev.type) {
          case "thinking":
            return <ThinkingCard key={index} text={ev.content} running={false} />;
          case "text":
            return (
              <StreamingMarkdown
                key={index}
                content={ev.content}
                streaming={streaming && index === items.length - 1}
              />
            );
          case "error":
            return (
              <Notice key={index} tone="error" icon={<Bug />}>
                {ev.message}
              </Notice>
            );
          case "warning":
            return (
              <Notice key={index} tone="warning">
                {ev.message}
              </Notice>
            );
          default:
            return null;
        }
      })}
    </div>
  );
});
