// ============================================================================
// 实时对话缓冲
//
// 协议：主进程按严格递增的 seq 推送原始事件；节点详情接口返回同一 attempt/round
// 的快照 { seq, events }，其中 events[i] 对应的 seq 为 i + 1（前缀，可能因
// LIVE_EVENT_LIMIT 只保留前一段），seq 是主进程总推送数。
// 渲染层按 seq 去重合并后重放 appendEvent 得到可渲染事件流。
// ============================================================================

import { appendEvent } from "@shared/agent-events";
import { LIVE_EVENT_LIMIT } from "@shared/workflow-config";
import type { AgentEvent, WorkflowNodeLiveTranscript } from "@shared/types";

interface LiveItem {
  seq: number;
  event: AgentEvent;
}

interface LiveEntry {
  attempt: number;
  round: number;
  seq: number;
  items: LiveItem[];
  folded: AgentEvent[];
}

export type LiveMap = Record<string, LiveEntry>;

export interface LivePayload {
  nodeRunId: string;
  attempt: number;
  round: number;
  seq: number;
  event: AgentEvent;
}

/** 按 seq 顺序把原始事件折叠成可渲染的事件流（与聊天页的收敛规则一致） */
function foldItems(items: readonly LiveItem[]): AgentEvent[] {
  let events: AgentEvent[] = [];
  for (const item of items) {
    events = appendEvent(events, item.event);
  }
  return events;
}

/** 用一组乱序/重复事件构造完整条目：按 seq 排序去重，超出上限保留最近一段 */
function buildEntry(
  attempt: number,
  round: number,
  items: readonly LiveItem[],
  seqOverride?: number,
): LiveEntry {
  const bySeq = new Map<number, LiveItem>();
  for (const item of items) bySeq.set(item.seq, item);
  let sorted = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  if (sorted.length > LIVE_EVENT_LIMIT) sorted = sorted.slice(-LIVE_EVENT_LIMIT);
  return {
    attempt,
    round,
    seq: seqOverride ?? sorted[sorted.length - 1]?.seq ?? 0,
    items: sorted,
    folded: foldItems(sorted),
  };
}

/**
 * 按节点分批合并一组推送事件。
 *
 * - 尝试 / 轮次变化时重置条目；
 * - 重复或更旧的 seq 跳过；
 * - 连续 seq 走增量折叠（避免每个 token 重折整段历史）；
 * - 出现缺口（快照还没到）时合并后整体重排，后续快照补齐即可。
 */
export function mergeLiveNodeBatch(
  prev: LiveMap,
  nodeRunId: string,
  payloads: readonly LivePayload[],
): LiveMap {
  const existing = prev[nodeRunId];
  let current = existing;
  let changed = false;
  let items = existing ? [...existing.items] : [];
  let folded = existing ? existing.folded : [];
  let seq = existing?.seq ?? 0;
  let attempt = existing?.attempt ?? 0;
  let round = existing?.round ?? 0;

  for (const payload of payloads) {
    const item: LiveItem = { seq: payload.seq, event: payload.event };
    if (
      !current ||
      attempt !== payload.attempt ||
      round !== payload.round
    ) {
      current = buildEntry(payload.attempt, payload.round, [item]);
      attempt = current.attempt;
      round = current.round;
      seq = current.seq;
      items = current.items;
      folded = current.folded;
      changed = true;
      continue;
    }
    if (item.seq <= seq) continue; // 重复或更旧的事件
    if (item.seq !== seq + 1) {
      // 中间有缺口（快照未到）：整体重排去重
      current = buildEntry(attempt, round, [...items, item]);
      items = current.items;
      folded = current.folded;
      seq = current.seq;
      changed = true;
      continue;
    }
    folded = appendEvent(folded, item.event);
    items = [...items, item];
    if (items.length > LIVE_EVENT_LIMIT) {
      items = items.slice(-LIVE_EVENT_LIMIT);
    }
    seq = item.seq;
    current = { attempt, round, seq, items, folded };
    changed = true;
  }

  if (!changed || !current) return prev;
  return { ...prev, [nodeRunId]: current };
}

/** 合并节点详情接口返回的快照（通常是推送序列的前缀） */
export function mergeLiveSnapshot(
  prev: LiveMap,
  nodeRunId: string,
  snapshot: WorkflowNodeLiveTranscript,
): LiveMap {
  const incoming = snapshot.events.map((event, index) => ({
    seq: index + 1,
    event,
  }));
  const current = prev[nodeRunId];
  if (
    !current ||
    current.attempt !== snapshot.attempt ||
    current.round !== snapshot.round
  ) {
    return {
      ...prev,
      [nodeRunId]: buildEntry(
        snapshot.attempt,
        snapshot.round,
        incoming,
        snapshot.seq,
      ),
    };
  }

  const existingSeqs = new Set(current.items.map((item) => item.seq));
  const hasNewItem = incoming.some((item) => !existingSeqs.has(item.seq));
  const nextSeq = Math.max(current.seq, snapshot.seq);
  if (!hasNewItem) {
    return nextSeq > current.seq
      ? { ...prev, [nodeRunId]: { ...current, seq: nextSeq } }
      : prev;
  }
  return {
    ...prev,
    [nodeRunId]: buildEntry(
      snapshot.attempt,
      snapshot.round,
      [...current.items, ...incoming],
      nextSeq,
    ),
  };
}
