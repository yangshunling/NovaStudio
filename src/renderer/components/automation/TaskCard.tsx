/**
 * 任务卡片 — 自动化看板中的单个任务条目
 *
 * 状态色编码（pending=muted, running=accent pulse, completed=success, failed=error）
 * hover 显示操作按钮（重试 / 删除）；执行中显示旋转图标与「停止」按钮
 */

import { RotateCcw, AlertCircle, Eye, Square, Clock, UserRound } from "lucide-react";
import { ConfirmDeleteButton } from "../ui/ConfirmDeleteButton";
import { IconButton } from "../ui/IconButton";
import { AgentPill } from "../ui/AgentPill";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import { Pill } from "../ui/Pill";
import { StatusDot } from "../ui/StatusDot";
import { timeAgo } from "../../lib/utils";
import { useEmployeesStore } from "../../stores/employees";
import type { AutomationTask, Project } from "@shared/types";
import type { AgentInfo } from "@shared/contracts/agent";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";

export function TaskCard({
  task,
  project,
  agents,
  onDelete,
  onRetry,
  onStop,
  onViewDetail,
  pending = null,
}: {
  task: AutomationTask;
  project?: Project;
  agents: AgentInfo[];
  onDelete: () => void;
  onRetry: () => void;
  onStop: () => void;
  onViewDetail: () => void;
  /** 当前任务正在提交的操作：按钮禁用并显示进行中，防止重复点击 */
  pending?: "retry" | "stop" | "delete" | null;
}) {
  const t = useT();
  const employees = useEmployeesStore((s) => s.employees);
  const employee = task.employeeId
    ? employees.find((item) => item.id === task.employeeId)
    : null;

  const isRunning = task.status === "running";
  const isFailed = task.status === "failed";
  const isCompleted = task.status === "completed";
  const canDelete = task.status === "pending" || task.status === "completed" || task.status === "failed";
  // 执行中（有 sessionId）/ 已完成 / 失败 都可以查看详情
  const canViewDetail = (isRunning && !!task.sessionId) || isCompleted || isFailed;

  const shortPrompt =
    task.prompt.length > 24 ? `${task.prompt.slice(0, 24)}…` : task.prompt;
  const detailLabel = t("automation.card.viewDetailAria", { prompt: shortPrompt });

  return (
    <div
      aria-busy={pending ? true : undefined}
      className="group relative rounded-xl border border-border bg-surface-2/40 p-card transition-[translate,border-color,box-shadow] duration-[var(--c-motion-base)] ease-enter active:scale-[0.99] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--c-hover-shadow,var(--c-shadow-sm))]"
    >
      {/* 状态点 + Prompt — 右侧留出操作按钮空间。
          查看详情放在独立的按钮里，避免在 role="button" 卡片内嵌套其它按钮。 */}
      <div className="flex items-start gap-2 pr-32">
        <StatusDot
          status={isRunning ? "streaming" : isCompleted ? "success" : isFailed ? "error" : "inactive"}
          className="mt-1.5"
        />
        {canViewDetail ? (
          <button
            type="button"
            onClick={onViewDetail}
            aria-label={detailLabel}
            title={task.prompt}
            className="line-clamp-2 min-w-0 flex-1 text-left ui-type-item text-text hover:text-text"
          >
            {task.prompt}
          </button>
        ) : (
          <p
            className="line-clamp-2 min-w-0 flex-1 ui-type-item text-text"
            title={task.prompt}
          >
            {task.prompt}
          </p>
        )}
      </div>

      {/* 错误信息（失败时）：最多两行，完整原因通过 title 查看 */}
      {isFailed && task.error && (
        <div
          className="mt-2 flex items-start gap-1.5 rounded-md bg-error-bg/50 px-2 py-1 ui-type-note text-error"
          title={task.error}
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="line-clamp-2 min-w-0 break-words">{task.error}</span>
        </div>
      )}

      {/* 项目 + Agent 标签 */}
      <div className="mt-2.5 flex items-center gap-2 ui-type-sub">
        {project && (
          <Pill
            icon={<FolderTypeIcon size={12} />}
            variant="neutral"
          >
            {project.name}
          </Pill>
        )}
        {task.agentId && <AgentPill agents={agents} agentId={task.agentId} />}
        {employee && (
          <Pill icon={<UserRound className="h-3 w-3" />} variant="accent">
            {employee.name}
          </Pill>
        )}
      </div>

      {/* 时间 */}
      <div className="mt-2 flex items-center gap-1 ui-type-sub text-text-muted">
        <Clock className="h-3 w-3" />
        {isRunning && task.startedAt
          ? t("automation.card.statusRunning", {
              time: timeAgo(task.startedAt),
            })
          : isCompleted && task.completedAt
            ? t("automation.card.statusCompleted", {
                time: timeAgo(task.completedAt),
              })
            : isFailed && task.completedAt
              ? t("automation.card.statusFailed", {
                  time: timeAgo(task.completedAt),
                })
              : timeAgo(task.createdAt)}
      </div>

      {/* 操作按钮（hover 显示；失败 / 完成态常显，因为"手动重试"是失败任务的主要出路） */}
      {canDelete && (
        <div
          className={`absolute right-2 top-2 flex items-center gap-1 transition-opacity ${
            isFailed || isCompleted
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
          }`}
        >
          {(isFailed || isCompleted) && (
            <IconButton
              icon={
                pending === "retry" ? (
                  <Spinner
 className="h-4 w-4"
                    label={t("automation.card.retrying")}
                  />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )
              }
              label={
                isCompleted
                  ? t("automation.card.rerun")
                  : t("automation.card.retry")
              }
              tone="accent"
              disabled={Boolean(pending)}
              onClick={() => { if (!pending) onRetry(); }}
            />
          )}
          {canViewDetail && (
            <IconButton
              icon={<Eye className="h-4 w-4" />}
              label={detailLabel}
              onClick={onViewDetail}
            />
          )}
          <span className={pending ? "pointer-events-none opacity-40" : ""}>
            <ConfirmDeleteButton onConfirm={onDelete} className="rounded-md" iconSize={16} />
          </span>
        </div>
      )}

      {/* 执行中：旋转图标 + 查看详情 + 停止按钮 */}
      {isRunning && (
        <div className="absolute right-2 top-2 flex items-center gap-1">
          {canViewDetail && (
            <IconButton
              icon={<Eye className="h-4 w-4" />}
              label={detailLabel}
              onClick={onViewDetail}
            />
          )}
          {pending === "stop" ? (
            <Spinner
              className="h-4 w-4 text-accent"
              label={t("automation.card.stopping")}
            />
          ) : (
            <Spinner className="h-4 w-4 text-accent" />
          )}
          <IconButton
            icon={<Square className="h-3.5 w-3.5" />}
            label={t("automation.card.stop")}
            tone="danger"
            disabled={Boolean(pending)}
            onClick={() => { if (!pending) onStop(); }}
          />
        </div>
      )}
    </div>
  );
}
