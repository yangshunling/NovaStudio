/**
 * 运行记录列表页
 *
 * 工作区级 / 工作流级共用。表格列出每次执行的状态、开始、完成、总耗时，
 * 点击「详情」进入该次运行的节点明细页。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Circle,
  RefreshCw,
  Square,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { Button } from "../ui/Button";
import { EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import { Page } from "../ui/Page";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { formatDateTime, formatDuration } from "@shared/time";
import { ACTIVE_RUN_STATUSES, RUN_STATUS } from "../../lib/workflow/status";
import {
  refreshWorkflowRuns,
  registerWorkflowRunLoader,
} from "../../lib/workflow-run-sync";
import type { WorkflowRun } from "@shared/types";
import { errorMessage } from "@shared/error";
import { useT } from "../../i18n";

export function WorkflowRunHistoryView({
  title,
  workspaceId,
  workflowId,
  onBack,
  onOpenRun,
}: {
  title: string;
  /** 工作区级入口 */
  workspaceId?: string;
  /** 工作流级入口 */
  workflowId?: string;
  onBack: () => void;
  onOpenRun: (runId: string, workflowId: string) => void;
}) {
  const t = useT();
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<
    "all" | "manual" | "trigger"
  >("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "failed" | "succeeded"
  >("all");
  const [refreshing, setRefreshing] = useState(false);
  /** 行级操作忙态：每条运行独立，互不禁用；记录具体动作以便对应按钮显示 loading */
  const pendingRef = useRef<Record<string, "rerun" | "stop" | "delete">>({});
  const [pendingByRun, setPendingByRun] = useState<
    Record<string, "rerun" | "stop" | "delete">
  >({});
  const beginRunAction = (id: string, kind: "rerun" | "stop" | "delete") => {
    if (pendingRef.current[id]) return false;
    pendingRef.current[id] = kind;
    setPendingByRun((current) => ({ ...current, [id]: kind }));
    return true;
  };
  const endRunAction = (id: string) => {
    delete pendingRef.current[id];
    setPendingByRun((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };
  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };
  /** 运行记录可能很多，先展示 50 条，按需加载更多 */
  const [visibleCount, setVisibleCount] = useState(50);
  const runsRef = useRef(runs);
  runsRef.current = runs;
  /** 轮询失败只提示一次，避免活跃运行时每 2 秒刷屏 */
  const loadErrorReported = useRef(false);

  const load = useCallback(async () => {
    try {
      const list = workspaceId
        ? await ipc.listWorkspaceRuns(workspaceId)
        : workflowId
          ? await ipc.listWorkflowRuns(workflowId)
          : [];
      setRuns(list);
      setError(null);
      loadErrorReported.current = false;
    } catch (err) {
      const message = errorMessage(err);
      // 首屏没有数据才整页错误；已有数据时保留快照，只轻提示
      if (runsRef.current.length === 0) {
        setError(message);
      } else if (!loadErrorReported.current) {
        loadErrorReported.current = true;
        toast.error(t("workflows.history.refreshFailed"), 5000);
      }
    } finally {
      setLoading(false);
    }
  }, [workspaceId, workflowId, t]);

  useEffect(() => {
    setLoading(true);
    // 订阅 + 兜底轮询统一由 workflow-run-sync 持有
    const off = registerWorkflowRunLoader({
      run: load,
      isActive: () =>
        runsRef.current.some((run) => ACTIVE_RUN_STATUSES.has(run.status)),
    });
    void refreshWorkflowRuns();
    return off;
  }, [load]);

  // 只有存在活跃运行时才轮询；历史记录不会变化，没必要一直打 IPC
  const visibleRuns = useMemo(() => {
    // 续跑的运行 createdAt 可能很早，但仍在执行：活跃运行始终置顶
    const ordered = [...runs].sort((a, b) => {
      const activeA = ACTIVE_RUN_STATUSES.has(a.status);
      const activeB = ACTIVE_RUN_STATUSES.has(b.status);
      if (activeA !== activeB) return activeA ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
    return ordered.filter((run) => {
      if (sourceFilter !== "all" && run.source !== sourceFilter) return false;
      if (statusFilter === "active")
        return ACTIVE_RUN_STATUSES.has(run.status);
      if (statusFilter === "failed")
        return run.status === "failed" || run.status === "interrupted";
      if (statusFilter === "succeeded") return run.status === "succeeded";
      return true;
    });
  }, [runs, sourceFilter, statusFilter]);

  const shownRuns = visibleRuns.slice(0, visibleCount);

  useEffect(() => {
    setVisibleCount(50);
  }, [sourceFilter, statusFilter]);

  /** 以相同工作流重新发起一次手动运行 */
  const rerun = async (run: WorkflowRun) => {
    if (!beginRunAction(run.id, "rerun")) return;
    try {
      // 重跑沿用上一次的输入；标识加时间后缀，已有的「重跑」后缀先剥掉，避免无限叠加
      const baseLabel = run.label
        ?.replace(
          /(?:\s*(?:（重跑(?: \d{2}:\d{2})?）|\(Rerun(?: \d{2}:\d{2})?\)))+$/g,
          "",
        )
        .trim();
      const now = new Date();
      const stamp = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes(),
      ).padStart(2, "0")}`;
      const next = await ipc.startWorkflowRun(run.workflowId, {
        label: baseLabel
          ? t("workflows.history.rerunWithBase", { base: baseLabel, stamp })
          : t("workflows.history.rerunLabel", { stamp }),
        input: run.input ?? undefined,
      });
      onOpenRun(next.id, next.workflowId);
    } catch (err) {
      toast.error(errorMessage(err), 5000);
    } finally {
      endRunAction(run.id);
    }
  };

  /** 终止一条正在运行的实例；已产生的产物保留，之后可以继续运行 */
  const stopRun = async (run: WorkflowRun) => {
    if (pendingRef.current[run.id]) return;
    const confirmed = await confirmDialog({
      title: t("workflows.history.stopTitle", {
        label: run.label || `#${run.id.slice(0, 8)}`,
      }),
      message: t("workflows.history.stopMessage"),
      confirmLabel: t("workflows.history.stop"),
      tone: "danger",
    });
    if (!confirmed) return;
    if (!beginRunAction(run.id, "stop")) return;

    try {
      // false：运行已经结束（可能刚被别处处理），提示刷新而不是静默成功
      const handled = await ipc.cancelWorkflowRun(run.id);
      // cancel 只代表终止请求已受理；真正结束会由 run_finished 事件刷新这一行
      if (handled) toast.info(t("workflows.history.stopping"));
      else toast.error(t("workflows.history.alreadyEnded"), 4000);
      await load();
    } catch (err) {
      toast.error(errorMessage(err), 5000);
    } finally {
      endRunAction(run.id);
    }
  };

  /** 删除单次运行及其会话 / 产物 */
  const removeRun = async (run: WorkflowRun) => {
    if (pendingRef.current[run.id]) return;
    const confirmed = await confirmDialog({
      title: t("workflows.history.deleteTitle", {
        id: run.id.slice(0, 8),
      }),
      message: t("workflows.history.deleteMessage"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;
    if (!beginRunAction(run.id, "delete")) return;

    try {
      await ipc.deleteWorkflowRun(run.id);
      await load();
      toast.success(t("workflows.history.deleted"));
    } catch (err) {
      toast.error(errorMessage(err), 5000);
    } finally {
      endRunAction(run.id);
    }
  };



  return (
    <Page>
        <header className="ui-glass relative z-10 flex h-[var(--c-layout-header)] shrink-0 items-center gap-3 border-b border-border px-4">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={onBack}
            title={t("workflows.history.back")}
          >
            {t("workflows.history.back")}
          </Button>

          <span className="h-5 w-px shrink-0 bg-border" />

          <p className="ui-type-title min-w-0 truncate text-text-secondary">
            {title}
          </p>

          <span className="shrink-0 ui-type-sub tabular-nums text-text-muted">
            {t("workflows.history.totalRuns", { count: runs.length })}
          </span>

          <div className="min-w-0 flex-1" />

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            icon={<RefreshCw className="h-4 w-4" />}
            loading={refreshing}
            disabled={refreshing}
            onClick={() => void handleRefresh()}
          >
            {t("workflows.history.refresh")}
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {error ? (
            <ErrorState
              message={error}
              size="compact"
              title={t("workflows.history.loadErrorTitle")}
              onRetry={() => void load()}
            />
          ) : loading ? (
            <LoadingState text={t("workflows.history.loading")} size="compact" />
          ) : runs.length === 0 ? (
            <EmptyState
              size="compact"
              hue="blue"
              icon={<Circle />}
              title={t("workflows.history.emptyTitle")}
              description={t("workflows.history.emptyDesc")}
            />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <SegmentedTabs
                  value={sourceFilter}
                  onChange={setSourceFilter}
                  options={[
                    { id: "all", label: t("workflows.history.sourceAll") },
                    { id: "manual", label: t("workflows.history.sourceManual") },
                    {
                      id: "trigger",
                      label: t("workflows.history.sourceTrigger"),
                    },
                  ] as const}
                />
                <SegmentedTabs
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { id: "all", label: t("workflows.history.statusAll") },
                    { id: "active", label: t("workflows.history.statusActive") },
                    { id: "failed", label: t("workflows.history.statusFailed") },
                    {
                      id: "succeeded",
                      label: t("workflows.history.statusSucceeded"),
                    },
                  ] as const}
                />
                <span className="ml-auto ui-type-code-sm text-text-muted">
                  {Math.min(visibleCount, visibleRuns.length)} / {visibleRuns.length}
                </span>
              </div>

              {visibleRuns.length === 0 ? (
                <p className="py-12 text-center ui-type-body text-text-muted">
                  {t("workflows.history.noMatches")}
                </p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-border">
                  <div className="flex items-center gap-3 border-b border-border bg-surface-hover/50 px-4 py-2.5 ui-type-label text-text-muted">
                    <span className="w-24 shrink-0">
                      {t("workflows.history.colStatus")}
                    </span>
                    <span className="min-w-0 flex-1">
                      {t("workflows.history.colWorkflow")}
                    </span>
                    <span className="w-44 shrink-0 text-right">
                      {t("workflows.history.colActions")}
                    </span>
                  </div>

                  {shownRuns.map((run) => {
                const meta = RUN_STATUS[run.status];
                const Icon = meta.icon;
                const active = ACTIVE_RUN_STATUSES.has(run.status);
                const startedAt = run.startedAt ?? run.createdAt;

                return (
                  <div
                    key={run.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenRun(run.id, run.workflowId)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onOpenRun(run.id, run.workflowId);
                      }
                    }}
                    className="ui-cv-row ui-interactive flex w-full items-start gap-3 border-b border-border px-4 py-3 text-left last:border-b-0 hover:bg-surface-hover"
                  >
                    <span
                      className={`flex w-24 shrink-0 items-center gap-1.5 pt-0.5 ui-type-label ${meta.className}`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${active ? "animate-spin" : ""}`}
                      />
                      {t(meta.labelKey)}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <span className="min-w-0 truncate ui-type-body font-medium text-text">
                          {run.workflowName}
                        </span>
                        {run.label && (
                          <span
                            className="min-w-0 max-w-60 truncate ui-type-note text-text-secondary"
                            title={run.label}
                          >
                            {run.label}
                          </span>
                        )}
                        <span
                          className={`shrink-0 ui-type-sub ${
                            run.source === "trigger"
                              ? "text-accent"
                              : "text-text-muted"
                          }`}
                        >
                          {run.source === "trigger"
                            ? t("workflows.history.sourceTrigger")
                            : t("workflows.history.sourceManual")}
                        </span>
                        {run.source === "trigger" && run.triggerId && (
                          <span
                            className="ui-type-code-sm text-text-muted"
                            title={run.triggerId}
                          >
                            {run.triggerId.slice(0, 8)}
                          </span>
                        )}
                        <span className="ui-type-code-sm text-text-muted">
                          {formatDateTime(startedAt)}
                        </span>
                        <span className="ui-type-sub text-text-muted">→</span>
                        <span className="ui-type-code-sm text-text-muted">
                          {formatDateTime(run.finishedAt)}
                        </span>
                        <span className="ui-type-code-sm text-text-secondary">
                          {formatDuration(run.startedAt, run.finishedAt, Date.now())}
                        </span>
                      </div>

                      {/* 两个唯一标识始终完整展示，便于和产物目录 / 数据库对账 */}
                      <div className="mt-1 flex flex-col gap-0.5 ui-type-code-sm text-text-muted">
                        <span
                          className="break-all"
                          title={t("workflows.history.workflowIdLabel")}
                        >
                          {t("workflows.history.workflowIdValue", {
                            id: run.workflowId,
                          })}
                        </span>
                        <span
                          className="break-all"
                          title={t("workflows.history.runIdLabel")}
                        >
                          {t("workflows.history.runIdValue", { id: run.id })}
                        </span>
                      </div>
                      {run.input && (
                        <p
                          className="mt-1 line-clamp-2 whitespace-pre-wrap break-words ui-type-sub text-text-secondary"
                          title={run.input}
                        >
                          {t("workflows.history.inputPreview", {
                            input: run.input,
                          })}
                        </p>
                      )}
                      {run.error && (
                        <p
                          className="mt-1 truncate ui-type-sub text-error"
                          title={run.error}
                        >
                          {run.error}
                        </p>
                      )}
                    </div>

                    <span className="flex w-44 shrink-0 items-center justify-end gap-1 pt-0.5">
                      {active ? (
                        <Button
                          variant="dangerSoft"
                          size="xs"
                          className="rounded-full"
                          icon={<Square className="h-3 w-3" />}
                          onClick={(event) => {
                            event.stopPropagation();
                            void stopRun(run);
                          }}
                          disabled={Boolean(pendingByRun[run.id])}
                          loading={pendingByRun[run.id] === "stop"}
                          title={t("workflows.history.stopTitleHint")}
                        >
                          {t("workflows.history.stop")}
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="xs"
                          className="rounded-full"
                          onClick={(event) => {
                            event.stopPropagation();
                            void rerun(run);
                          }}
                          disabled={Boolean(pendingByRun[run.id])}
                          loading={pendingByRun[run.id] === "rerun"}
                        >
                          {t("workflows.history.rerun")}
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          void removeRun(run);
                        }}
                        disabled={
                          active || Boolean(pendingByRun[run.id])
                        }
                        title={
                          active
                            ? t("workflows.history.deleteDisabledActive")
                            : t("workflows.history.deleteTitleHint")
                        }
                        className="flex h-7 items-center rounded-md px-2 ui-type-label text-error transition-colors hover:bg-error-bg disabled:opacity-40"
                      >
                        {pendingByRun[run.id] === "delete"
                          ? t("workflows.history.deleting")
                          : t("common.delete")}
                      </button>
                      <span className="flex items-center gap-1 ui-type-label text-accent">
                        {t("workflows.history.details")}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </span>
                  </div>
                );
                  })}
                </div>
              )}
            </>
          )}
        </div>
    </Page>
  );
}
