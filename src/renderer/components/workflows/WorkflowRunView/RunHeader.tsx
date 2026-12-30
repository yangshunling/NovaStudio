import {
  AlertTriangle,
  ArrowLeft,
  RefreshCw,
  RotateCw,
  Square,
} from "lucide-react";
import { Button } from "../../ui/Button";
import { Elapsed } from "../../ui/Elapsed";
import { Spinner } from "../../ui/Spinner";
import { SubHeader } from "../../ui/Page";
import {
  ACTIVE_RUN_STATUSES,
  RUN_STATUS,
} from "../../../lib/workflow/status";
import type {
  WorkflowNodeRun,
  WorkflowRunDetail,
} from "@shared/types";
import { useT } from "../../../i18n";

export function RunHeader({
  run,
  rejectedNode,
  staleError,
  progressLabel,
  refreshing,
  busy,
  canResumeRun,
  onBack,
  onRefresh,
  onCancel,
  onResume,
}: {
  run: WorkflowRunDetail["run"];
  rejectedNode: WorkflowNodeRun | null;
  staleError: string | null;
  progressLabel: string;
  refreshing: boolean;
  busy: boolean;
  canResumeRun: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onCancel: () => void;
  onResume: () => void;
}) {
  const t = useT();
  const statusMeta = RUN_STATUS[run.status];
  const StatusIcon = statusMeta.icon;
  const active = ACTIVE_RUN_STATUSES.has(run.status);

  return (
    <>
        <SubHeader>
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={onBack}
            title={t("workflows.runView.backTitle")}
          >
            {t("workflows.runView.back")}
          </Button>

          <span className="h-5 w-px shrink-0 bg-border" />

          <div className="min-w-0">
            <p className="ui-type-title truncate text-text-secondary">
              {run.workflowName}
            </p>
            <p className="truncate ui-type-code-sm text-text-muted">
              {t("workflows.runView.runId", { id: run.id.slice(0, 8) })}
              {run.label ? ` · ${run.label}` : ""} ·{" "}
              {run.source === "trigger"
                ? run.triggerId
                  ? t("workflows.runView.sourceTriggerWithId", {
                      id: run.triggerId.slice(0, 8),
                    })
                  : t("workflows.runView.sourceTrigger")
                : t("workflows.runView.sourceManual")}{" "}
              · {run.workspacePath}
            </p>
          </div>

          <span
            className={`ml-1 flex shrink-0 items-center gap-1.5 ui-type-sub ${statusMeta.className}`}
          >
            {active ? (
              <Spinner className={`h-3.5 w-3.5 ${statusMeta.className}`} />
            ) : (
              <StatusIcon className="h-3.5 w-3.5" />
            )}
                       {t(statusMeta.labelKey)}
          </span>

          <Elapsed
            startedAt={run.startedAt}
            finishedAt={run.finishedAt}
            className="shrink-0 ui-type-code text-text-muted"
          />
          <span className="shrink-0 ui-type-note text-text-muted">
            {progressLabel}
          </span>

          <div className="min-w-0 flex-1" />

          {run.error && (
            <span className="max-w-64 truncate ui-type-note text-error" title={run.error}>
              {run.error}
            </span>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 rounded-full text-text-muted"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            loading={refreshing}
            onClick={onRefresh}
            title={t("workflows.runView.refreshTitle")}
            aria-label={t("workflows.runView.refreshTitle")}
          />

          {active && (
            <Button
              variant="dangerSoft"
              size="sm"
              className="shrink-0"
              icon={<Square className="h-3.5 w-3.5" />}
              onClick={onCancel}
              disabled={busy}
            >
              {t("workflows.runView.stop")}
            </Button>
          )}

          {!active &&
            canResumeRun &&
            (run.status === "failed" ||
              run.status === "canceled" ||
              run.status === "interrupted") && (
              <Button
                variant="primary"
                size="sm"
                className="shrink-0"
                icon={<RotateCw className="h-3.5 w-3.5" />}
                onClick={onResume}
                disabled={busy}
              >
                {t("workflows.runView.resume")}
              </Button>
            )}
        </SubHeader>

        {run.input && (
          <div className="flex items-start gap-2 border-b border-border bg-surface-hover/40 px-4 py-2 ui-type-note text-text-secondary">
            <span className="shrink-0 font-medium">
              {t("workflows.runView.runInput")}
            </span>
            <span
              className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap break-words"
              title={run.input}
            >
              {run.input}
            </span>
          </div>
        )}

        {rejectedNode && (
          <div className="flex items-start gap-2 border-b border-border bg-warning/10 px-4 py-2.5 ui-type-note text-text-secondary">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <span>
              {t("workflows.runView.rejectedBanner", {
                name: rejectedNode.nodeName,
              })}
            </span>
          </div>
        )}

        {staleError && (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-error/30 bg-error-bg px-4 py-2 ui-type-note text-error"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 break-words">
              {t("workflows.runView.staleError", { error: staleError })}
            </span>
            <Button
              variant="ghost"
              size="xs"
              icon={<RefreshCw className="h-3 w-3" />}
              loading={refreshing}
              onClick={onRefresh}
            >
              {t("workflows.runView.refresh")}
            </Button>
          </div>
        )}
    </>
  );
}
