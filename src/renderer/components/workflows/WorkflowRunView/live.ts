// ============================================================================
// 实时对话缓冲
//
// 主进程按 seq 推送原始事件；节点详情接口同时返回一份快照。
// 两侧可能乱序到达，因此按 seq 去重合并，再按顺序重放 appendEvent。
// ============================================================================

import { appendEvent } from "@shared/agent-events";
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

/** 与主进程保持一致的事件上限：超出后只保留最近一段，避免长节点吃满内存 */
const MAX_LIVE_EVENTS = 20_000;

/**
 * 合并相邻的同类型增量事件。
 *
 * 逐条 appendEvent 处理相邻 text_delta / thinking_delta 与先合并 delta
 * 再处理一次的结果完全等价（都是拼接到同一个块），但可以避免每来一个
 * token 就复制一次正文与事件数组。只合并真正相邻的同类型事件，
 * 非增量事件保持原有顺序与边界。
 */
function coalesceDeltas(events: readonly AgentEvent[]): AgentEvent[] {
  const merged: AgentEvent[] = [];
  for (const event of events) {
    const last = merged[merged.length - 1];
    if (event.type === "text_delta" && last?.type === "text_delta") {
      merged[merged.length - 1] = {
        type: "text_delta",
        delta: last.delta + event.delta,
      };
    } else if (
      event.type === "thinking_delta" &&
      last?.type === "thinking_delta"
    ) {
      merged[merged.length - 1] = {
        type: "thinking_delta",
        delta: last.delta + event.delta,
      };
    } else {
      merged.push(event);
    }
  }
  return merged;
}

/** 把事件批量折叠到已有事件流上；只在真正需要追加时复制数组 */
function foldAppendedEvents(
  folded: AgentEvent[],
  incoming: readonly AgentEvent[],
): AgentEvent[] {
  let events = folded;
  for (const event of coalesceDeltas(incoming)) {
    events = appendEvent(events, event);
  }
  return events;
}

/** 按 seq 顺序把原始事件折叠成可渲染的事件流（与聊天页的收敛规则一致） */
function foldLiveItems(items: LiveItem[]): AgentEvent[] {
  const sorted = [...items].sort((a, b) => a.seq - b.seq);
  let events: AgentEvent[] = [];
  for (const event of coalesceDeltas(sorted.map((item) => item.event))) {
    events = appendEvent(events, event);
  }
  return events;
}

function liveEntryFrom(
  attempt: number,
  round: number,
  items: LiveItem[],
): LiveEntry {
  let sorted = [...items].sort((a, b) => a.seq - b.seq);
  if (sorted.length > MAX_LIVE_EVENTS) {
    sorted = sorted.slice(-MAX_LIVE_EVENTS);
  }
  return {
    attempt,
    round,
    seq: sorted[sorted.length - 1]?.seq ?? 0,
    items: sorted,
    folded: foldLiveItems(sorted),
  };
}

export interface LivePayload {
  nodeRunId: string;
  attempt: number;
  round: number;
  seq: number;
  event: AgentEvent;
}

/**
 * 按节点分批合并一组推送事件。
 *
 * 顺序语义与逐条合并完全一致：尝试 / 轮次变化时重置条目；重复或更旧的
 * seq 跳过；连续 seq 追加；出现缺口或超出上限时整体重排并重算 folded。
 * 区别在于整个批次只在末尾更新一次条目，items 只拼接一次，
 * 相邻的同类 delta 先合并再折叠，避免逐事件复制整段历史。
 */
export function mergeLiveNodeBatch(
  prev: LiveMap,
  nodeRunId: string,
  payloads: readonly LivePayload[],
): LiveMap {
  const existing = prev[nodeRunId];
  let hasEntry = Boolean(existing);
  let attempt = existing?.attempt ?? 0;
  let round = existing?.round ?? 0;
  let seq = existing?.seq ?? 0;
  let baseItems: LiveItem[] = existing?.items ?? [];
  let baseFolded: AgentEvent[] = existing?.folded ?? [];
  const appendedItems: LiveItem[] = [];
  const appendedEvents: AgentEvent[] = [];
  let changed = false;

  /** 把当前累积的增量落成完整条目（缺口 / 超限裁剪时使用） */
  const materialize = (items: LiveItem[], nextSeq?: number): void => {
    const entry = liveEntryFrom(attempt, round, items);
    const entrySeq = nextSeq === undefined ? entry.seq : nextSeq;
    baseItems = entry.items;
    baseFolded = entry.folded;
    seq = entrySeq;
    appendedItems.length = 0;
    appendedEvents.length = 0;
  };

  for (const payload of payloads) {
    const item: LiveItem = { seq: payload.seq, event: payload.event };
    if (!hasEntry || attempt !== payload.attempt || round !== payload.round) {
      const entry = liveEntryFrom(payload.attempt, payload.round, [item]);
      hasEntry = true;
      attempt = entry.attempt;
      round = entry.round;
      seq = entry.seq;
      baseItems = entry.items;
      baseFolded = entry.folded;
      appendedItems.length = 0;
      appendedEvents.length = 0;
      changed = true;
      continue;
    }
    if (item.seq <= seq) continue; // 重复或更旧的事件
    if (item.seq === seq + 1) {
      if (baseItems.length + appendedItems.length + 1 > MAX_LIVE_EVENTS) {
        // 超出上限：只保留最近一段，并保持 seq 与主进程一致
        materialize([...baseItems, ...appendedItems, item], item.seq);
      } else {
        appendedItems.push(item);
        appendedEvents.push(item.event);
        seq = item.seq;
      }
      changed = true;
      continue;
    }
    // 中间有缺口（快照还没到）：整体重排后重算
    const previousSeq = seq;
    materialize([...baseItems, ...appendedItems, item]);
    seq = Math.max(seq, previousSeq, item.seq);
    changed = true;
  }

  if (!changed || !hasEntry) return prev;
  const items =
    appendedItems.length > 0 ? [...baseItems, ...appendedItems] : baseItems;
  const folded =
    appendedEvents.length > 0
      ? foldAppendedEvents(baseFolded, appendedEvents)
      : baseFolded;
  return {
    ...prev,
    [nodeRunId]: { attempt, round, seq, items, folded },
  };
}

/** 合并节点详情接口返回的快照（通常是推送的前缀） */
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
    const entry = liveEntryFrom(snapshot.attempt, snapshot.round, incoming);
    // 主进程可能只保留前缀（seq 大于 events.length）：以快照 seq 为准，
    // 后续推送才能连续合并，否则每个事件都会因为“缺口”重新折叠整段历史。
    entry.seq = snapshot.seq;
    return { ...prev, [nodeRunId]: entry };
  }
  const seen = new Set(current.items.map((item) => item.seq));
  const missing = incoming.filter((item) => !seen.has(item.seq));
  if (missing.length === 0) {
    return snapshot.seq > current.seq
      ? { ...prev, [nodeRunId]: { ...current, seq: snapshot.seq } }
      : prev;
  }
  const entry = liveEntryFrom(snapshot.attempt, snapshot.round, [
    ...current.items,
    ...missing,
  ]);
  entry.seq = Math.max(current.seq, snapshot.seq, entry.seq);
  return { ...prev, [nodeRunId]: entry };
}
