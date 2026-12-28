/**
 * Issue 时间线纯逻辑
 *
 * 从 IssueTimeline 抽出的无副作用计算：事件合并、每轮执行的开始时间映射、
 * 实时流式节点判定与节点内容判定；只依赖类型，便于单测。
 */

import type { Issue, IssueEvent } from "@shared/types";

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** 毫秒耗时 → m:ss（超过 1 小时为 h:mm:ss） */
export function formatDurationMs(durationMs: number): string {
  const total = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${pad2(minutes)}:${pad2(seconds)}`
    : `${minutes}:${pad2(seconds)}`;
}

/** Issue 累计耗时：已完成各轮耗时之和 + 正在执行轮次的起点 */
export interface IssueDurationSummary {
  /** 已结束轮次的耗时总和（毫秒） */
  finishedMs: number;
  /** 正在执行的轮次开始时间；没有进行中的轮次为 null */
  activeStartedAt: number | null;
}

/**
 * 汇总 Issue 的总耗时。
 *
 * 评论续跑 / 重试会产生多轮执行，总耗时必须是每一轮耗时之和，
 * 不能只看最终一次 startedAt → completedAt 的跨度（那样只算到最后一轮）。
 * 每轮按 started → completed / failed / stopped 配对；终态带 durationMs 时优先用它。
 */
export function summarizeIssueDuration(
  events: readonly IssueEvent[],
  issue: Pick<Issue, "status" | "startedAt">,
): IssueDurationSummary {
  let finishedMs = 0;
  let runStart: number | null = null;
  for (const event of events) {
    if (event.type === "started") {
      runStart = event.createdAt;
      continue;
    }
    if (
      event.type !== "completed" &&
      event.type !== "failed" &&
      event.type !== "stopped"
    ) {
      continue;
    }
    if (runStart !== null) {
      finishedMs +=
        event.payload.durationMs !== undefined
          ? Math.max(0, event.payload.durationMs)
          : Math.max(0, event.createdAt - runStart);
      runStart = null;
    } else if (event.payload.durationMs !== undefined) {
      // 旧事件缺失 started 时退回事件自带的耗时，避免漏算
      finishedMs += Math.max(0, event.payload.durationMs);
    }
  }
  const activeStartedAt =
    issue.status === "running"
      ? (runStart ?? issue.startedAt ?? null)
      : null;
  return { finishedMs, activeStartedAt };
}

/** 合并并去重事件，按 seq 稳定排序 */
export function mergeEvents(
  previous: readonly IssueEvent[],
  incoming: readonly IssueEvent[],
): IssueEvent[] {
  const bySeq = new Map<number, IssueEvent>();
  for (const event of previous) bySeq.set(event.seq, event);
  for (const event of incoming) bySeq.set(event.seq, event);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * 每个结束节点对应哪一次执行的开始时间：
 * 按事件顺序维护各会话最近一次 started 时间，结束节点取同一会话的开始时间，
 * 这样同一会话多次续跑时每个节点只展示各自那一轮的执行过程。
 */
export function buildRunStarts(
  events: readonly IssueEvent[],
  currentSessionId: string | null,
): Map<string, number> {
  const result = new Map<string, number>();
  const startBySession = new Map<string, number>();
  for (const event of events) {
    const sid = event.payload.sessionId ?? null;
    if (event.type === "started") {
      const effectiveSid = sid ?? currentSessionId;
      if (effectiveSid) startBySession.set(effectiveSid, event.createdAt);
      continue;
    }
    if (
      event.type === "completed" ||
      event.type === "failed" ||
      event.type === "stopped"
    ) {
      const effectiveSid = sid ?? currentSessionId;
      if (!effectiveSid) continue;
      const start = startBySession.get(effectiveSid);
      if (start !== undefined) result.set(event.id, start);
    }
  }
  return result;
}

/** 当前正在执行的 started 节点：展开后直接展示实时流式输出 */
export function isLiveStartEvent(event: IssueEvent, issue: Issue): boolean {
  return (
    event.type === "started" &&
    issue.status === "running" &&
    !!issue.sessionId &&
    event.payload.sessionId === issue.sessionId
  );
}

/**
 * 该节点应内联展示哪个会话的执行过程：
 * - 执行中：当前 started 节点展示实时流式输出；
 * - 结束节点（完成 / 失败 / 停止）：仅展示属于当前会话的过程。
 */
export function executionSessionIdFor(
  event: IssueEvent,
  issue: Issue,
): string | null {
  if (event.type === "started") {
    return isLiveStartEvent(event, issue) ? issue.sessionId : null;
  }
  if (
    event.type !== "completed" &&
    event.type !== "failed" &&
    event.type !== "stopped"
  ) {
    return null;
  }
  const eventSessionId = event.payload.sessionId ?? issue.sessionId;
  if (!eventSessionId) return null;
  // 手动重试 / 重新指派后旧会话已清理：仅展示属于当前会话的过程
  if (event.payload.sessionId && event.payload.sessionId !== issue.sessionId) {
    return null;
  }
  return eventSessionId;
}

/** 节点是否有可展开内容（详情或执行过程） */
export function eventHasContent(event: IssueEvent, issue: Issue): boolean {
  if (executionSessionIdFor(event, issue)) return true;
  switch (event.type) {
    case "updated":
      return (event.payload.changes?.length ?? 0) > 0;
    case "assigned":
      return true;
    case "commented":
      return Boolean(event.payload.comment);
    case "failed":
      return Boolean(event.payload.error);
    default:
      return false;
  }
}
