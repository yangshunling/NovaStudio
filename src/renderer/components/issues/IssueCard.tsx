/**
 * Issue 卡片 — Issues 看板中的单个 Issue 条目（参考 Linear 的紧凑卡片结构）
 *
 * 三行结构：
 * - 顶行：左侧 `#编号`，右侧状态与操作（执行中直接显示停止按钮；失败 / 完成态常显操作）
 * - 中间：Issue 标题（两行截断；可查看详情时点击卡片任意空白区域或标题打开抽屉）
 * - 底栏：左侧工作区与执行人标签（点击执行人标签打开指派弹框），右侧时间
 *
 * 待指派卡片用虚线「待指派」标签作为指派入口，顶栏提供编辑 / 删除；
 * 失败态点击执行人标签可重新指派，已完成只展示执行人不可再指派。其余次要操作 hover 显示。
 */

import { useEffect, useState, type MouseEvent } from "react";
import {
  RotateCcw,
  AlertCircle,
  Square,
  UserRound,
  Pencil,
  Folder,
  Trash2,
} from "lucide-react";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Tooltip } from "../ui/Tooltip";
import { StatusDot } from "../ui/StatusDot";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { AssistantIcon } from "../ui/MessageAvatar";
import { timeAgo } from "../../lib/utils";
import { useEmployeesStore } from "../../stores/employees";
import type { Issue, Project } from "@shared/types";
import {
  canAssignIssue,
  canDeleteIssue,
  canEditIssue,
  canReassignIssue,
  canRetryIssue,
  canViewIssueDetail,
} from "@shared/issue-policy";
import { issueStatusDotStatus, resolveIssueAssignee } from "./issueDisplay";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";

/** 卡片底栏头像统一尺寸：与 12px 的工作区图标 / 说明文字协调，不压过标题 */
const CARD_AVATAR_SIZE = 14;

/** 卡片底栏标签（工作区 / 执行人）共用外观 */
const TAG_CLASS =
  "inline-flex min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5 ui-type-sub";

export function IssueCard({
  issue,
  project,
  onDelete,
  onRetry,
  onStop,
  onAssign,
  onEdit,
  onViewDetail,
  pending = null,
}: {
  issue: Issue;
  project?: Project;
  onDelete: () => void;
  onRetry: () => void;
  onStop: () => void;
  /** 点击待指派标签 / 失败态执行人标签时，传入触发元素作为指派浮层锚点 */
  onAssign: (anchor: HTMLElement) => void;
  /** 编辑待指派 Issue 的描述与工作区 */
  onEdit: () => void;
  onViewDetail: () => void;
  /** 当前 Issue 正在提交的操作：按钮禁用并显示进行中，防止重复点击 */
  pending?: "retry" | "stop" | "delete" | null;
}) {
  const t = useT();
  /** 删除二次确认：在卡片原位置原地展开「取消 / 确定」，不再弹浮层 */
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const employees = useEmployeesStore((s) => s.employees);
  const { isAssistant, employee, name: assigneeName } =
    resolveIssueAssignee(issue, employees);

  const isRunning = issue.status === "running";
  const isFailed = issue.status === "failed";
  const isReview = issue.status === "review";
  const isCompleted = issue.status === "completed";
  /** 顶部状态点：状态色只落在这一处与错误 / 运行徽标上 */
  const statusDot = issueStatusDotStatus(issue.status);
  const canAssign = canAssignIssue(issue);
  const canReassign = canReassignIssue(issue);
  const canDelete = canDeleteIssue(issue);
  const canEdit = canEditIssue(issue);
  const canRetry = canRetryIssue(issue);
  /** 失败 / 待处理 / 已完成（仅删除）/ 待指派（可编辑）时操作常显，其余 hover 显示 */
  const actionsVisible = isFailed || isReview || isCompleted || canEdit;
  const canViewDetail = canViewIssueDetail(issue);

  const openAssign = (anchor: HTMLElement) => {
    if (!pending) onAssign(anchor);
  };

  // 确认态超时自动退回普通操作，避免误触后一直停在确认按钮上
  useEffect(() => {
    if (!confirmingDelete) return;
    const timer = setTimeout(() => setConfirmingDelete(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmingDelete]);

  // 状态变化后不再允许删除时（例如被调度器拾取开始执行）收起确认态
  useEffect(() => {
    if (!canDelete && confirmingDelete) setConfirmingDelete(false);
  }, [canDelete, confirmingDelete]);

  const shortPrompt =
    issue.prompt.length > 24 ? `${issue.prompt.slice(0, 24)}…` : issue.prompt;
  const detailLabel = t("issues.card.viewDetailAria", { prompt: shortPrompt });

  // 状态由列与顶部状态点表达，右下角只保留时间，不再重复文字状态
  const timeAnchor =
    isRunning && issue.startedAt
      ? issue.startedAt
      : (isCompleted || isFailed || isReview) && issue.completedAt
        ? issue.completedAt
        : issue.createdAt;
  const timeText = timeAgo(timeAnchor);

  // 整卡可点击打开详情；卡片内部的操作按钮（停止 / 编辑 / 重试 / 删除 / 指派标签）各自处理点击，不触发抽屉
  const handleCardClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!canViewDetail) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        'button, a, input, textarea, select, [role="button"]',
      )
    ) {
      return;
    }
    onViewDetail();
  };

  return (
    <div
      aria-busy={pending ? true : undefined}
      onClick={handleCardClick}
      className={`group relative flex flex-col gap-2 rounded-xl border border-border p-3 [background:var(--c-card-gradient,var(--c-surface-2))] shadow-[var(--c-raised-shadow,var(--c-shadow-sm))] transition-[translate,border-color,box-shadow] duration-[var(--c-motion-base)] ease-enter hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--c-hover-shadow,var(--c-raised-shadow))]${canViewDetail ? " cursor-pointer" : ""}`}
    >
      {/* 顶行：状态点 + 工单号；右侧状态与操作 */}
      <div className="flex min-w-0 items-center justify-between gap-1.5">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface-2/80 px-2 py-0.5 ui-type-item font-semibold tabular-nums text-text">
          <StatusDot status={statusDot} size="xs" />
          #{issue.number}
        </span>

        <div className="flex min-w-0 shrink-0 items-center gap-0.5">
          {isRunning && (
            <IconButton
              size="2xs"
              tone="danger"
              className="text-error"
              icon={
                pending === "stop" ? (
                  <Spinner label={t("issues.card.stopping")} />
                ) : (
                  <Square />
                )
              }
              label={
                pending === "stop"
                  ? t("issues.card.stopping")
                  : t("issues.card.stop")
              }
              disabled={Boolean(pending)}
              onClick={() => { if (!pending) onStop(); }}
            />
          )}

          {canDelete && (
            <div
              className={`flex items-center gap-0.5 transition-opacity ${
                confirmingDelete || actionsVisible
                  ? "opacity-100"
                  : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
              }`}
            >
              {confirmingDelete ? (
                <span className="flex items-center gap-0.5 rounded-lg border border-error/25 bg-error-bg/40 p-0.5">
                  <Button
                    size="xs"
                    variant="ghost"
                    className="h-6 rounded-md px-2"
                    onClick={() => setConfirmingDelete(false)}
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button
                    size="xs"
                    variant="danger"
                    className="h-6 rounded-md px-2"
                    loading={pending === "delete"}
                    disabled={Boolean(pending) && pending !== "delete"}
                    onClick={() => {
                      if (!pending) onDelete();
                    }}
                  >
                    {t("common.confirm")}
                  </Button>
                </span>
              ) : (
                <>
                  {canEdit && (
                    <IconButton
                      size="2xs"
                      icon={<Pencil />}
                      label={t("issues.card.edit")}
                      disabled={Boolean(pending)}
                      onClick={() => { if (!pending) onEdit(); }}
                    />
                  )}
                  {canRetry && (
                    <IconButton
                      size="2xs"
                      icon={
                        pending === "retry" ? (
                          <Spinner label={t("issues.card.retrying")} />
                        ) : (
                          <RotateCcw />
                        )
                      }
                      label={
                        isReview || isCompleted
                          ? t("issues.card.rerun")
                          : t("issues.card.retry")
                      }
                      tone="accent"
                      disabled={Boolean(pending)}
                      onClick={() => { if (!pending) onRetry(); }}
                    />
                  )}
                  <IconButton
                    size="2xs"
                    tone="danger"
                    icon={<Trash2 />}
                    label={t("common.delete")}
                    disabled={Boolean(pending)}
                    onClick={() => setConfirmingDelete(true)}
                  />
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 标题：两行截断，可查看详情时点击打开抽屉 */}
      {canViewDetail ? (
        <button
          type="button"
          onClick={onViewDetail}
          aria-label={detailLabel}
          title={issue.prompt}
          className="line-clamp-2 text-left ui-type-body font-medium leading-snug text-text transition-colors hover:text-accent"
        >
          {issue.prompt}
        </button>
      ) : (
        <p
          className="line-clamp-2 ui-type-body font-medium leading-snug text-text"
          title={issue.prompt}
        >
          {issue.prompt}
        </p>
      )}

      {/* 错误信息（失败时）：最多两行，完整原因通过 title 查看 */}
      {isFailed && issue.error && (
        <div
          className="flex items-start gap-1.5 rounded-lg border border-error/25 bg-error-bg/40 px-2 py-1.5 ui-type-sub text-error"
          title={issue.error}
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="line-clamp-2 min-w-0 break-words">{issue.error}</span>
        </div>
      )}

      {/* 底栏：工作区与执行人标签（点击执行人标签指派 / 重新指派）；右侧时间 */}
      <div className="flex min-w-0 items-end justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {project && (
            <span
              className={`${TAG_CLASS} max-w-32 border-border/70 bg-surface-2/60 text-text-muted`}
              title={project.name}
            >
              <Folder className="h-3 w-3 shrink-0 text-accent" />
              <span className="truncate">{project.name}</span>
            </span>
          )}

          {assigneeName ? (
            canReassign ? (
              <Tooltip content={t("issues.assign.reassign")}>
                <button
                  type="button"
                  aria-label={t("issues.assign.reassign")}
                  disabled={Boolean(pending)}
                  onClick={(event) => openAssign(event.currentTarget)}
                  title={assigneeName}
                  className={`${TAG_CLASS} ui-press max-w-32 border-border/70 bg-surface-2/60 font-medium text-text-secondary transition-colors hover:border-accent/40 hover:bg-accent-soft/50 hover:text-text focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-45`}
                >
                  {isAssistant ? (
                    <AssistantIcon
                      size={CARD_AVATAR_SIZE}
                      className="shrink-0 rounded-sm"
                    />
                  ) : (
                    <EmployeeAvatar
                      employee={employee!}
                      size={CARD_AVATAR_SIZE}
                      className="rounded-sm"
                    />
                  )}
                  <span className="truncate">{assigneeName}</span>
                </button>
              </Tooltip>
            ) : (
              <span
                className={`${TAG_CLASS} max-w-32 border-border/70 bg-surface-2/60 font-medium text-text-secondary`}
                title={assigneeName}
              >
                {isAssistant ? (
                  <AssistantIcon
                    size={CARD_AVATAR_SIZE}
                    className="shrink-0 rounded-sm"
                  />
                ) : (
                  <EmployeeAvatar
                    employee={employee!}
                    size={CARD_AVATAR_SIZE}
                    className="rounded-sm"
                  />
                )}
                <span className="truncate">{assigneeName}</span>
              </span>
            )
          ) : canAssign || canReassign ? (
            <Tooltip
              content={t(
                canAssign
                  ? "issues.assign.action"
                  : "issues.assign.reassign",
              )}
            >
              <button
                type="button"
                aria-label={t(
                  canAssign
                    ? "issues.assign.action"
                    : "issues.assign.reassign",
                )}
                disabled={Boolean(pending)}
                onClick={(event) => openAssign(event.currentTarget)}
                className={`${TAG_CLASS} ui-press shrink-0 border-dashed border-border-strong text-text-muted transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-45`}
              >
                <UserRound className="h-3 w-3 shrink-0" />
                <span>
                  {t(
                    canAssign
                      ? "issues.column.pending"
                      : "issues.assign.reassign",
                  )}
                </span>
              </button>
            </Tooltip>
          ) : null}
        </div>

        <span className="shrink-0 whitespace-nowrap ui-type-sub text-text-muted">
          {timeText}
        </span>
      </div>
    </div>
  );
}
