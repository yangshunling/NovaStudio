/**
 * 子代理委派视图
 *
 * 把同一轮里的 Agent / Task 调用渲染成「主会话 → 多个子代理卡片」的
 * 可视化工作流：左侧主会话节点，通过连接线扇出到右侧子代理卡片；
 * 每张卡片显示标题、类型 / 模型、状态、任务与结果摘要，点「详情」查看完整过程。
 *
 * 实时对话、历史回放、自动化任务详情与工作流运行详情共用。
 */

import { useState } from "react";
import { AlertTriangle, Bot, Check } from "lucide-react";
import type { SubagentRun } from "../../lib/subagent-runs";
import { SubagentDetailDrawer } from "./SubagentDetailDrawer";
import {
  SubagentStatusPill,
  formatSubagentDuration,
} from "./SubagentStatusPill";
import { useT } from "../../i18n";

function firstLine(text: string | undefined, max = 140): string {
  if (!text) return "";
  const line = text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find(Boolean);
  if (!line) return "";
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

function SubagentCard({
  run,
  onOpenDetail,
}: {
  run: SubagentRun;
  onOpenDetail: () => void;
}) {
  const t = useT();
  const meta = [run.subagentType, run.model].filter(Boolean).join(" · ");
  const body = firstLine(run.prompt) || run.description;
  const result = firstLine(run.result, 160);
  const failed = run.status === "failed" || run.isError;

  return (
    <article className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-3 transition-colors hover:border-border-strong">
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-text-secondary">
          <Bot className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="truncate ui-type-label text-text" title={run.description}>
              {run.description}
            </span>
            {meta && (
              <span className="truncate ui-type-sub text-text-muted" title={meta}>
                {meta}
              </span>
            )}
          </div>
          {body && body !== run.description && (
            <p className="mt-1 line-clamp-2 ui-type-note text-text-secondary">
              {body}
            </p>
          )}
          {result && (
            <div
              className={`mt-2 flex items-start gap-1.5 ui-type-sub ${
                failed ? "text-error" : "text-text-secondary"
              }`}
            >
              {failed ? (
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              ) : (
                <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
              )}
              <span className="line-clamp-2 min-w-0 break-words">{result}</span>
            </div>
          )}
        </div>
        <SubagentStatusPill status={run.status} className="shrink-0" />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="min-w-0 truncate ui-type-sub tabular-nums text-text-muted">
          {run.durationMs !== undefined
            ? formatSubagentDuration(run.durationMs, t)
            : ""}
        </span>
        <button
          type="button"
          onClick={onOpenDetail}
          className="shrink-0 rounded-md px-1.5 py-0.5 ui-type-sub text-accent transition-colors hover:bg-surface-hover"
        >
          {t("chat.subagent.detail")}
        </button>
      </div>
    </article>
  );
}

export function SubagentGroup({
  runs,
  sessionId,
}: {
  runs: SubagentRun[];
  /** 会话 id：详情抽屉懒加载子代理对话时使用 */
  sessionId?: string | null;
}) {
  const t = useT();
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const selected = selectedCallId
    ? (runs.find(
        (run, index) =>
          (run.callId ?? `${run.description}-${index}`) === selectedCallId,
      ) ?? null)
    : null;

  if (runs.length === 0) return null;

  return (
    <section className="w-full rounded-xl border border-border bg-surface-2/30 p-3">
      <div className="mb-3 flex items-center gap-2">
        <Bot className="h-4 w-4 shrink-0 text-text-muted" />
        <span className="ui-type-label text-text">{t("chat.subagent.title")}</span>
        {runs.length > 1 && (
          <span className="ui-type-sub text-text-muted">
            {t("chat.subagent.parallel", { count: runs.length })}
          </span>
        )}
      </div>

      <div className="flex items-stretch">
        <div className="relative flex w-[72px] shrink-0 flex-col items-center justify-center gap-1.5">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-surface-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Bot className="h-4 w-4" />
            </span>
          </span>
          <span className="ui-type-sub text-text-secondary">
            {t("chat.subagent.main")}
          </span>
          <span
            aria-hidden
            className="absolute right-0 top-1/2 h-px w-3 bg-border"
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {runs.map((run, index) => {
            const key = run.callId ?? `${run.description}-${index}`;
            const isFirst = index === 0;
            const isLast = index === runs.length - 1;
            return (
              <div key={key} className="flex items-stretch">
                <div className="relative w-6 shrink-0" aria-hidden>
                  <span className="absolute left-0 top-1/2 h-px w-full bg-border" />
                  {runs.length > 1 && (
                    <span
                      className={`absolute left-0 w-px bg-border ${
                        isFirst
                          ? "bottom-0 top-1/2"
                          : isLast
                            ? "top-0 h-1/2"
                            : "bottom-0 top-0"
                      }`}
                    />
                  )}
                </div>
                <SubagentCard
                  run={run}
                  onOpenDetail={() => setSelectedCallId(key)}
                />
              </div>
            );
          })}
        </div>
      </div>

      {selected && (
        <SubagentDetailDrawer
          key={selected.callId ?? selectedCallId ?? "subagent"}
          run={selected}
          sessionId={sessionId}
          onClose={() => setSelectedCallId(null)}
        />
      )}
    </section>
  );
}
