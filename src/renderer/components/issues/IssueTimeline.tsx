/**
 * Issue 生命周期时间线
 *
 * 从创建、修改、指派、开始执行到完成 / 失败 / 停止 / 重试 / 评论，每条事件都有
 * 明确时间、操作方与修改详情；有内容的节点通过下拉箭头原地展开，结束节点内联
 * 展开该次执行过程；打开后实时订阅 issues:event 增量更新。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  Check,
  Clock,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Square,
  UserPlus,
  UserRound,
} from "lucide-react";
import type { TranslationKey } from "@shared/i18n";
import {
  isGeneralAssistantEmployeeId,
  type DigitalEmployee,
  type Issue,
  type IssueEvent,
  type IssueEventChange,
  type IssueEventType,
} from "@shared/types";
import { formatDateTime, pad2 } from "@shared/time";
import { ipc } from "../../lib/ipc";
import { cn } from "../../lib/cn";
import { toMessage } from "../../lib/utils";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { useEmployeesStore } from "../../stores/employees";
import { GROUP_ASSISTANT } from "../../lib/default-assistant";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { AssistantIcon } from "../ui/MessageAvatar";
import { Collapsible } from "../ui/Collapsible";
import { EmptyState, LoadingState } from "../ui/EmptyState";
import { IssueExecutionContent } from "./IssueExecutionContent";
import {
  buildRunStarts,
  eventHasContent,
  executionSessionIdFor,
  isLiveStartEvent,
  mergeEvents,
} from "./issueTimelineHelpers";
import { useT } from "../../i18n";

interface EventVisual {
  icon: LucideIcon;
  node: string;
  card?: string;
}

const EVENT_VISUAL: Record<IssueEventType, EventVisual> = {
  created: {
    icon: Plus,
    node: "border-accent/30 bg-accent-soft text-accent",
  },
  updated: {
    icon: Pencil,
    node: "border-border bg-surface-2 text-text-muted",
  },
  assigned: {
    icon: UserPlus,
    node: "border-accent/30 bg-accent-soft text-accent",
  },
  started: {
    icon: Play,
    node: "border-accent/30 bg-accent-soft text-accent",
  },
  completed: {
    icon: Check,
    node: "border-success/30 bg-surface-2 text-success",
    card: "border-success/25",
  },
  failed: {
    icon: AlertCircle,
    node: "border-error/30 bg-error-bg text-error",
    card: "border-error/25 bg-error-bg/15",
  },
  stopped: {
    icon: Square,
    node: "border-warning/30 bg-warning-bg text-warning",
  },
  retried: {
    icon: RotateCcw,
    node: "border-accent/30 bg-accent-soft text-accent",
  },
  commented: {
    icon: MessageSquare,
    node: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber",
  },
  verified: {
    icon: Check,
    node: "border-success/30 bg-surface-2 text-success",
    card: "border-success/25",
  },
};

const FIELD_LABEL_KEY: Record<IssueEventChange["field"], TranslationKey> = {
  prompt: "issues.timeline.field.prompt",
  project: "issues.timeline.field.project",
  employee: "issues.timeline.field.employee",
};

function eventTitleKey(event: IssueEvent): TranslationKey {
  switch (event.type) {
    case "created":
      return "issues.timeline.created";
    case "updated":
      return "issues.timeline.updated";
    case "assigned":
      return event.payload.previousEmployeeId
        ? "issues.timeline.reassigned"
        : "issues.timeline.assigned";
    case "started":
      return "issues.timeline.started";
    case "completed":
      return "issues.timeline.completed";
    case "failed":
      return "issues.timeline.failed";
    case "stopped":
      return "issues.timeline.stopped";
    case "retried":
      return "issues.timeline.retried";
    case "commented":
      return "issues.timeline.commented";
    case "verified":
      return "issues.timeline.verified";
  }
}

function formatDurationMs(durationMs: number): string {
  const total = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${pad2(minutes)}:${pad2(seconds)}`
    : `${minutes}:${pad2(seconds)}`;
}

function ActorBadge({
  event,
  employees,
}: {
  event: IssueEvent;
  employees: readonly DigitalEmployee[];
}) {
  const t = useT();

  if (event.actorType === "user") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/70 bg-surface-2/60 px-1.5 py-px ui-type-sub text-text-muted">
        <UserRound className="h-3 w-3" />
        {t("issues.timeline.actor.user")}
      </span>
    );
  }

  if (event.actorType === "system") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/70 bg-surface-2/60 px-1.5 py-px ui-type-sub text-text-muted">
        <Settings className="h-3 w-3" />
        {t("issues.timeline.actor.system")}
      </span>
    );
  }

  const isAssistant = isGeneralAssistantEmployeeId(event.actorId);
  const liveEmployee = event.actorId
    ? (employees.find((item) => item.id === event.actorId) ?? null)
    : null;
  const name =
    event.actorName ??
    (isAssistant
      ? GROUP_ASSISTANT.name
      : t("issues.timeline.actor.unknown"));

  return (
    <span className="inline-flex max-w-full shrink-0 items-center gap-1 rounded-md border border-border/70 bg-surface-2/60 px-1.5 py-px ui-type-sub font-medium text-text-secondary">
      {isAssistant ? (
        <AssistantIcon size={14} className="shrink-0 rounded-sm" />
      ) : (
        <EmployeeAvatar
          employee={liveEmployee ?? { name, avatar: null }}
          size={14}
          className="rounded-sm"
        />
      )}
      <span className="max-w-28 truncate">{name}</span>
    </span>
  );
}

function EventDetails({ event }: { event: IssueEvent }) {
  const t = useT();
  const { payload } = event;

  if (event.type === "updated" && payload.changes?.length) {
    return (
      <div className="space-y-1.5">
        {payload.changes.map((change, index) => {
          const before =
            change.before ??
            (change.field === "employee"
              ? t("issues.timeline.unassigned")
              : null);
          const after =
            change.after ??
            (change.field === "employee"
              ? t("issues.timeline.unassigned")
              : null);
          return (
            <div
              key={`${change.field}-${index}`}
              className="rounded-lg border border-border/60 bg-bg/30 p-2"
            >
              <div className="mb-1 ui-type-label text-text-muted">
                {t(FIELD_LABEL_KEY[change.field])}
              </div>
              <div className="space-y-1">
                {before !== null && (
                  <p className="flex gap-1.5 break-words whitespace-pre-wrap ui-type-note text-text-muted">
                    <span aria-hidden className="select-none text-error">
                      -
                    </span>
                    <span className="line-clamp-4 min-w-0">{before}</span>
                  </p>
                )}
                {after !== null && (
                  <p className="flex gap-1.5 break-words whitespace-pre-wrap ui-type-note text-text">
                    <span aria-hidden className="select-none text-success">
                      +
                    </span>
                    <span className="line-clamp-4 min-w-0">{after}</span>
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (event.type === "assigned") {
    const label = (id: string | null | undefined, name: string | null | undefined) => {
      if (!id) return t("issues.timeline.unassigned");
      if (isGeneralAssistantEmployeeId(id)) return GROUP_ASSISTANT.name;
      return name ?? t("issues.timeline.actor.unknown");
    };
    const after = label(payload.employeeId, payload.employeeName);
    return (
      <div className="flex flex-wrap items-center gap-1.5 ui-type-note text-text-muted">
        <span className="ui-type-label text-text-muted">
          {t("issues.timeline.field.employee")}
        </span>
        {payload.previousEmployeeId ? (
          <>
            <span>{label(payload.previousEmployeeId, payload.previousEmployeeName)}</span>
            <span aria-hidden className="text-text-faint">
              →
            </span>
            <span className="font-medium text-text">{after}</span>
          </>
        ) : (
          <span className="font-medium text-text">{after}</span>
        )}
      </div>
    );
  }

  if (event.type === "commented" && payload.comment) {
    return (
      <div className="rounded-lg border border-hue-amber/25 bg-hue-amber/10 px-2.5 py-2 ui-type-note text-text">
        <p className="whitespace-pre-wrap break-words">{payload.comment}</p>
      </div>
    );
  }

  if (event.type === "failed" && payload.error) {
    return (
      <div className="rounded-lg border border-error/20 bg-error-bg/30 px-2 py-1.5 ui-type-note text-error">
        <div className="flex items-start gap-1.5">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words whitespace-pre-wrap">
            {payload.error}
          </span>
        </div>
        {(payload.durationMs !== undefined ||
          (payload.exitCode !== undefined && payload.exitCode !== 0)) && (
          <div className="mt-1 flex flex-wrap gap-2 pl-5 text-text-muted">
            {payload.durationMs !== undefined && (
              <span>
                {t("issues.timeline.duration", {
                  duration: formatDurationMs(payload.durationMs),
                })}
              </span>
            )}
            {payload.exitCode !== undefined && payload.exitCode !== 0 && (
              <span>
                {t("issues.timeline.exitCode", { code: payload.exitCode })}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return null;
}

function TimelineItem({
  event,
  issue,
  employees,
  isLast,
  runStartAt,
}: {
  event: IssueEvent;
  issue: Issue;
  employees: readonly DigitalEmployee[];
  isLast: boolean;
  /** 本次执行过程对应的开始时间（用于只展示本轮执行消息） */
  runStartAt?: number;
}) {
  const t = useT();
  const liveStart = isLiveStartEvent(event, issue);
  const [expanded, setExpanded] = useState(liveStart);
  const visual = EVENT_VISUAL[event.type];
  const Icon = visual.icon;
  const hasContent = eventHasContent(event, issue);
  const eventSessionId = executionSessionIdFor(event, issue);
  const title = t(eventTitleKey(event));
  const durationBadge =
    event.type === "completed" && event.payload.durationMs !== undefined ? (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-accent/35 bg-accent-soft px-1.5 py-0.5 ui-type-label font-semibold tabular-nums text-accent">
        <Clock className="h-3.5 w-3.5" />
        {t("issues.timeline.duration", {
          duration: formatDurationMs(event.payload.durationMs),
        })}
      </span>
    ) : null;

  return (
    <li className="relative flex gap-2.5 pb-2 last:pb-0">
      {!isLast && (
        <span
          aria-hidden
          // 从图标底边（卡片上边框 1px + 内边距 8px + 图标 24px = 33px）连到下一个图标顶边
          className="absolute -bottom-[9px] left-3 top-[33px] w-px -translate-x-1/2 bg-border"
        />
      )}
      <span
        className={cn(
          // 下移与卡片内容区对齐（边框 1px + p-2），与标题行同为 24px 高
          "relative z-10 mt-[9px] grid h-6 w-6 shrink-0 place-items-center rounded-full border",
          visual.node,
        )}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div
        className={cn(
          "min-w-0 flex-1 overflow-hidden rounded-xl border border-border/70 bg-surface-2/40",
          visual.card,
        )}
      >
        {hasContent ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="flex min-h-6 w-full cursor-pointer flex-wrap items-center justify-between gap-x-2 gap-y-1 p-2 text-left outline-none transition-colors hover:bg-surface-hover/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40"
          >
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              <span className="ui-type-label font-medium text-text">
                {title}
              </span>
              <ActorBadge event={event} employees={employees} />
              {durationBadge}
            </span>
            <time
              dateTime={new Date(event.createdAt).toISOString()}
              className="shrink-0 ui-type-code-sm tabular-nums text-text-muted"
            >
              {formatDateTime(event.createdAt)}
            </time>
          </button>
        ) : (
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-2 gap-y-1 p-2">
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              <span className="ui-type-label font-medium text-text">
                {title}
              </span>
              <ActorBadge event={event} employees={employees} />
              {durationBadge}
            </span>
            <time
              dateTime={new Date(event.createdAt).toISOString()}
              className="shrink-0 ui-type-code-sm tabular-nums text-text-muted"
            >
              {formatDateTime(event.createdAt)}
            </time>
          </div>
        )}

        {hasContent && (
          <Collapsible open={expanded}>
            <div className="space-y-1.5 px-2 pb-2">
              <EventDetails event={event} />
              {eventSessionId && (
                <IssueExecutionContent
                  issue={issue}
                  sessionId={eventSessionId}
                  fromTimestamp={runStartAt}
                />
              )}
            </div>
          </Collapsible>
        )}
      </div>
    </li>
  );
}

export function IssueTimeline({ issue }: { issue: Issue }) {
  const t = useT();
  const employees = useEmployeesStore((s) => s.employees);
  const issueId = issue.id;
  const [events, setEvents] = useState<IssueEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const fetched = await ipc.listIssueEvents(issueId);
      if (requestId !== loadSeq.current) return;
      setEvents((prev) => mergeEvents(prev, fetched));
    } catch (err) {
      if (requestId !== loadSeq.current) return;
      setError(toMessage(err));
    } finally {
      if (requestId === loadSeq.current) setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    setEvents([]);
    void load();
    return () => {
      loadSeq.current += 1;
    };
  }, [load]);

  // 实时追加：执行器 / 服务写入新事件时立即出现在时间线里
  useIpcSubscription("issues:event", (event) => {
    if (event.issueId !== issueId) return;
    setEvents((prev) => mergeEvents(prev, [event]));
  });

  const runStartsByEvent = useMemo(
    () => buildRunStarts(events, issue.sessionId),
    [events, issue.sessionId],
  );

  if (loading && events.length === 0) {
    return <LoadingState size="compact" text={t("issues.detail.loading")} />;
  }

  if (error && events.length === 0) {
    return (
      <div
        role="alert"
        className="mx-auto flex max-w-sm flex-col items-center gap-2 rounded-xl border border-error/20 bg-error-bg/25 px-4 py-6 text-center"
      >
        <span className="grid h-9 w-9 place-items-center rounded-lg border border-error/25 bg-error-bg text-error">
          <AlertCircle className="h-4 w-4" />
        </span>
        <p className="ui-type-item text-text">
          {t("issues.timeline.loadFailed")}
        </p>
        <p className="max-w-xs break-words ui-type-note text-text-muted">
          {error}
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-md border border-border px-2.5 py-1 ui-type-sub text-text-secondary transition-colors hover:border-border-strong hover:text-text"
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <EmptyState
        size="compact"
        icon={<Clock />}
        title={t("issues.timeline.empty")}
      />
    );
  }

  return (
    <ol className="relative m-0 list-none space-y-0 p-0">
      {events.map((event, index) => (
        <TimelineItem
          key={event.id}
          event={event}
          issue={issue}
          employees={employees}
          isLast={index === events.length - 1}
          runStartAt={
            event.type === "started"
              ? event.createdAt
              : runStartsByEvent.get(event.id)
          }
        />
      ))}
    </ol>
  );
}
