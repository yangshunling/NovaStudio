/**
 * Issue 详情抽屉 — 生命周期时间线
 *
 * 头部与元信息固定，评论区固定在底部，仅中央时间线区域滚动；有内容的节点
 * 通过下拉展开详情，结束节点内联展开该次执行过程。
 */

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Clock,
  Folder,
  RotateCcw,
} from "lucide-react";

import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerHeader,
} from "../ui/Drawer";
import { Button } from "../ui/Button";
import { Pill } from "../ui/Pill";
import { StatusDot } from "../ui/StatusDot";
import { Elapsed } from "../ui/Elapsed";
import { AssistantIcon } from "../ui/MessageAvatar";
import { useChatStore } from "../../stores/chat";
import { useEmployeesStore } from "../../stores/employees";
import { useIssueStore } from "../../stores/issues";
import { canRetryIssue, canVerifyIssue } from "@shared/issue-policy";
import type { Issue } from "@shared/types";
import { issueStatusDotStatus, resolveIssueAssignee } from "./issueDisplay";
import { IssueTimeline } from "./IssueTimeline";
import { IssueComments } from "./IssueComments";
import { useIssueEvents } from "./useIssueEvents";
import {
  formatDurationMs,
  summarizeIssueDuration,
} from "./issueTimelineHelpers";
import { useT } from "../../i18n";

export function IssueDetailDrawer({
  issue,
  onClose,
}: {
  issue: Issue;
  onClose: () => void;
}) {
  const t = useT();
  const projects = useChatStore((s) => s.projects);
  const employees = useEmployeesStore((s) => s.employees);
  const {
    isAssistant,
    employee,
    name: assigneeName,
  } = resolveIssueAssignee(issue, employees);
  const statusDot = issueStatusDotStatus(issue.status);
  const isRunning = issue.status === "running";
  const verifyIssue = useIssueStore((s) => s.verifyIssue);
  const retryIssue = useIssueStore((s) => s.retryIssue);
  const canVerify = canVerifyIssue(issue);
  const canRetry = canRetryIssue(issue);
  const [verifying, setVerifying] = useState(false);
  const [retrying, setRetrying] = useState(false);
  /** 生命周期事件供头部总耗时与时间线共用一次加载结果 */
  const {
    events,
    loading: eventsLoading,
    error: eventsError,
    reload: reloadEvents,
  } = useIssueEvents(issue.id);
  const { finishedMs, activeStartedAt } = useMemo(
    () => summarizeIssueDuration(events, issue),
    [events, issue],
  );

  const handleVerify = async () => {
    if (verifying || retrying) return;
    setVerifying(true);
    try {
      const ok = await verifyIssue(issue.id);
      if (ok) onClose();
    } finally {
      setVerifying(false);
    }
  };

  const handleRetry = async () => {
    if (verifying || retrying) return;
    setRetrying(true);
    try {
      await retryIssue(issue.id);
    } finally {
      setRetrying(false);
    }
  };

  const project = projects.find((p) => p.id === issue.projectId);

  return (
      <Drawer onClose={onClose} ariaLabel={t("issues.detail.title")} width="md">
        {/* 抽屉头 */}
        <DrawerHeader className="px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface-2/80 px-2 py-0.5 ui-type-item font-semibold tabular-nums text-text">
              <StatusDot status={statusDot} size="xs" />
              #{issue.number}
            </span>
            <span className="truncate ui-type-item font-medium text-text">
              {t("issues.detail.title")}
            </span>
            {isRunning && (
              <span className="shrink-0 ui-type-note text-accent">
                {t("issues.detail.live")}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canRetry && (
              <Button
                size="xs"
                variant="ghost"
                icon={<RotateCcw className="h-3 w-3" />}
                loading={retrying}
                disabled={retrying || verifying}
                onClick={() => void handleRetry()}
              >
                {t(issue.status === "review" ? "issues.card.rerun" : "issues.card.retry")}
              </Button>
            )}
            {canVerify && (
              <Button
                size="xs"
                variant="primary"
                icon={<Check className="h-3 w-3" />}
                loading={verifying}
                disabled={verifying || retrying}
                onClick={() => void handleVerify()}
              >
                {t("issues.card.verify")}
              </Button>
            )}
            <DrawerCloseButton onClose={onClose} />
          </div>
        </DrawerHeader>

        {/* Issue 元信息 */}
        <div className="shrink-0 space-y-2.5 border-b border-border bg-surface-2/25 px-4 py-3">
          <p className="whitespace-pre-wrap break-words ui-type-item text-text">
            {issue.prompt}
          </p>
          <div className="flex flex-wrap items-center gap-2 ui-type-sub">
            {project && (
              <Pill
                variant="neutral"
                icon={<Folder className="h-3 w-3 text-accent" />}
              >
                {project.name}
              </Pill>
            )}
            {isAssistant ? (
              <Pill variant="neutral" icon={<AssistantIcon size={12} />}>
                {assigneeName}
              </Pill>
            ) : employee ? (
              <Pill
                variant="neutral"
                icon={
                  <EmployeeAvatar
                    employee={employee}
                    size={14}
                    className="rounded-sm"
                  />
                }
              >
                {employee.name}
              </Pill>
            ) : null}
            {issue.startedAt && !(eventsLoading && events.length === 0) && (
              <span className="inline-flex items-center gap-1 rounded-md border border-accent/25 bg-accent-soft/60 px-1.5 py-0.5 ui-type-sub text-accent">
                <Clock className="h-3 w-3" />
                {t("issues.detail.totalDurationLabel")}
                {activeStartedAt !== null ? (
                  /*
                   * 进行中：把已结束轮次的耗时折进起点，复用 Elapsed 的秒级自计时，
                   * 显示的就是「历史累计 + 本轮已用」。
                   */
                  <Elapsed
                    startedAt={activeStartedAt - finishedMs}
                    finishedAt={null}
                    className="font-semibold tabular-nums"
                  />
                ) : (
                  <span className="font-semibold tabular-nums">
                    {formatDurationMs(finishedMs)}
                  </span>
                )}
              </span>
            )}
          </div>
          {issue.error && (
            <div className="flex items-start gap-2 rounded-lg border border-error/25 bg-error-bg/40 px-2.5 py-2 ui-type-sub text-error">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{issue.error}</span>
            </div>
          )}
        </div>

        {/* 中央滚动区：生命周期时间线（节点原地下拉展开详情与执行过程） */}
        <DrawerBody className="px-4 py-3">
          <IssueTimeline
            issue={issue}
            events={events}
            loading={eventsLoading}
            error={eventsError}
            onRetry={() => void reloadEvents()}
          />
        </DrawerBody>

        {/* 底部固定评论输入条：不随中央区域滚动 */}
        <IssueComments issue={issue} onClose={onClose} />
      </Drawer>
  );
}
