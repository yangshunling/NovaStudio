/**
 * 子代理委派视图
 *
 * 把同一轮里的 Agent / Task 调用渲染成「主会话 → 多个子代理卡片」的
 * 可视化工作流：左侧主会话节点，通过连接线扇出到右侧子代理卡片；
 * 每张卡片显示标题、类型 / 模型、状态、任务与结果摘要，点「详情」查看完整过程。
 *
 * 状态色语义（见 SubagentStatusPill.SUBAGENT_STATUS_TONE）：
 * 进行中=强调色、已完成=绿、已停止=红、失败=红；卡片的边框 / 图标 / 左侧色条 /
 * 分支连接线都跟随该状态着色，整体不再是一片灰。
 *
 * 实时对话、历史回放、自动化任务详情与工作流运行详情共用。
 */

import { useState } from "react";
import { AlertTriangle, Bot, Check, Clock3, XCircle } from "lucide-react";
import type { SubagentRun } from "../../lib/subagent-runs";
import type { SubagentStatus } from "@shared/types";
import { SubagentDetailDrawer } from "./SubagentDetailDrawer";
import {
  SUBAGENT_STATUS_TONE,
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

function StatusIcon({
  status,
  className,
}: {
  status: SubagentStatus;
  className?: string;
}) {
  if (status === "completed") return <Check className={className} />;
  if (status === "failed") return <AlertTriangle className={className} />;
  if (status === "stopped") return <XCircle className={className} />;
  return <Clock3 className={className} />;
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
  const tone = SUBAGENT_STATUS_TONE[run.status];

  const summary = result || (body && body !== run.description ? body : "");

  return (
    <article
      className={`ui-hover-lift group relative min-w-0 flex-1 overflow-hidden rounded-xl border bg-surface px-4 py-3.5 pl-[18px] transition-colors ${tone.card}`}
    >
      {/* 左侧状态色条：一眼扫出每条子代理的运行态 */}
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 w-[3px] ${tone.bar}`}
      />

      <div className="flex items-center gap-3">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${tone.icon}`}
        >
          <Bot className="h-4 w-4" />
        </span>
        <span
          className="min-w-0 flex-1 truncate ui-type-label font-medium text-text"
          title={run.description}
        >
          {run.description}
        </span>
        {meta && (
          <span
            className="hidden max-w-[40%] shrink-0 truncate ui-type-sub text-text-muted sm:block"
            title={meta}
          >
            {meta}
          </span>
        )}
        {run.durationMs !== undefined && (
          <span
            className={`flex shrink-0 items-center gap-1 ui-type-sub tabular-nums ${tone.fg}`}
          >
            <StatusIcon status={run.status} className="h-3 w-3" />
            {formatSubagentDuration(run.durationMs, t)}
          </span>
        )}
        <SubagentStatusPill status={run.status} className="shrink-0" />
        <button
          type="button"
          onClick={onOpenDetail}
          className={`ui-press shrink-0 rounded-md border border-transparent px-1.5 py-0.5 ui-type-sub font-medium transition-colors hover:border-current hover:bg-current/10 ${tone.fg}`}
        >
          {t("chat.subagent.detail")}
        </button>
      </div>

      {summary && (
        <div
          className={`mt-2 flex items-start gap-1.5 pl-11 ui-type-sub ${
            failed && result ? "text-error" : "text-text-secondary"
          }`}
        >
          {result &&
            (failed ? (
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            ) : (
              <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
            ))}
          <span className="line-clamp-2 min-w-0 break-words">{summary}</span>
        </div>
      )}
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

  const runningCount = runs.filter((run) => run.status === "running").length;
  const anyRunning = runningCount > 0;

  return (
    <section className="w-full rounded-2xl border border-border bg-surface-2/30 p-3">
      <div className="mb-3 flex items-center gap-2">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
            anyRunning
              ? "bg-accent-soft text-accent"
              : "bg-surface-2 text-text-muted"
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
        </span>
        <span className="ui-type-label font-medium text-text">
          {t("chat.subagent.title")}
        </span>
        {runs.length > 1 && (
          <span className="ui-type-sub text-text-muted">
            {t("chat.subagent.parallel", { count: runs.length })}
          </span>
        )}
        {anyRunning && (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent-soft px-2 py-0.5 ui-type-sub text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            {runningCount}/{runs.length}
          </span>
        )}
      </div>

      <div className="flex items-stretch">
        <div className="relative flex w-[72px] shrink-0 flex-col items-center justify-center gap-1.5">
          <span
            className={`flex h-14 w-14 items-center justify-center rounded-full border bg-surface-2 ${
              anyRunning ? "border-accent/40" : "border-border"
            }`}
          >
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

        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          {runs.map((run, index) => {
            const key = run.callId ?? `${run.description}-${index}`;
            const isFirst = index === 0;
            const isLast = index === runs.length - 1;
            const tone = SUBAGENT_STATUS_TONE[run.status];
            return (
              <div key={key} className="flex items-stretch">
                <div className="relative w-6 shrink-0" aria-hidden>
                  <span
                    className={`absolute left-0 top-1/2 h-px w-full ${
                      isFirst && isLast ? tone.connector : "bg-border"
                    }`}
                  />
                  {runs.length > 1 && (
                    <>
                      <span
                        className={`absolute left-0 w-px bg-border ${
                          isFirst
                            ? "bottom-0 top-1/2"
                            : isLast
                              ? "top-0 h-1/2"
                              : "bottom-0 top-0"
                        }`}
                      />
                      <span
                        className={`absolute left-0 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface-2 ${tone.dot}`}
                      />
                    </>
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
