/**
 * 群聊协作链路推导（纯函数）
 *
 * 把一轮用户请求（用户消息的指派结论 + 之后的助手回复序列）重放成
 * 与主进程调度一致的链路快照：谁因为什么原因接话、实际执行顺序、
 * 以及还在等待队列里的目标。用于：
 * - 渲染层在无实时快照（历史会话 / 应用重启）时还原本轮链路；
 * - 单元测试验证展示规则与调度协议一致。
 *
 * 实时运行中的精确队列以主进程推送的 group:chain 快照为准。
 */

import type {
  GroupChainItem,
  GroupChainSnapshot,
  GroupChainSource,
} from "./types/group";
import {
  MAX_GROUP_DISPATCHES,
  parseMentionTargets,
} from "./group-mentions.ts";

export interface GroupChainHistoryAssignment {
  targetEmployeeId: string | null;
  targetEmployeeIds?: Array<string | null>;
  routedBy: "mention" | "router" | "fallback";
  mode?: "direct" | "coordinate";
}

export interface GroupChainRosterMember {
  id: string;
  name: string;
  role: string;
  enabled: boolean;
}

export interface GroupChainHistoryTurn {
  /** null 表示通用助手 */
  employeeId: string | null;
  /** 快照里的展示名 / 职位（成员被移除时仍可还原） */
  name?: string;
  role?: string;
  /** 该条回复的正文（用于解析 @ 接力） */
  text: string;
  /** 仍在流式输出中 */
  streaming?: boolean;
}

export interface GroupChainHistoryInput {
  sessionId: string;
  userMessageId?: string | null;
  roster: readonly GroupChainRosterMember[];
  assistant: { name: string; role: string };
  assignment?: GroupChainHistoryAssignment;
  turns: readonly GroupChainHistoryTurn[];
  /** 当前是否仍在运行本轮 */
  running: boolean;
  assistantNames?: readonly string[];
  maxDispatches?: number;
}

interface QueueEntry {
  employeeId: string | null;
  name: string;
  role: string;
  source: GroupChainSource;
  from: "user" | "assistant" | string;
}

export function deriveGroupChain(
  input: GroupChainHistoryInput,
): GroupChainSnapshot {
  const maxDispatches = input.maxDispatches ?? MAX_GROUP_DISPATCHES;
  const memberById = new Map(input.roster.map((member) => [member.id, member]));

  const makeEntry = (
    employeeId: string | null,
    source: GroupChainSource,
    from: QueueEntry["from"],
  ): QueueEntry => {
    if (employeeId === null) {
      return {
        employeeId: null,
        name: input.assistant.name,
        role: input.assistant.role,
        source,
        from,
      };
    }
    const member = memberById.get(employeeId);
    return {
      employeeId,
      name: member?.name ?? employeeId,
      role: member?.role ?? "",
      source,
      from,
    };
  };

  // 初始队列：用户显式 @ 的目标，或未 @ 时交给通用助手承接。
  const queue: QueueEntry[] = [];
  if (!input.assignment) {
    queue.push(makeEntry(null, "init", "user"));
  } else {
    const assignment = input.assignment;
    const targets =
      assignment.targetEmployeeIds && assignment.targetEmployeeIds.length > 0
        ? assignment.targetEmployeeIds
        : [assignment.targetEmployeeId];
    for (const target of targets) {
      if (assignment.routedBy === "mention") {
        queue.push(makeEntry(target, "user", "user"));
      } else if (target === null) {
        queue.push(makeEntry(null, "init", "user"));
      } else {
        queue.push(makeEntry(target, "dispatch", "assistant"));
      }
    }
  }

  const items: GroupChainItem[] = [];
  let hop = 0;
  let order = 0;
  /** 上一位发言者；null 表示尚未有人发言 */
  let previous: { employeeId: string | null } | null = null;

  for (const turn of input.turns) {
    const actorId = turn.employeeId;
    let entry: QueueEntry | undefined;
    if (queue.length > 0 && queue[0]!.employeeId === actorId) {
      entry = queue.shift();
    } else {
      const index = queue.findIndex((item) => item.employeeId === actorId);
      if (index >= 0) entry = queue.splice(index, 1)[0];
    }
    if (!entry) {
      // 历史记录缺失 / 手动编辑导致队列对不上时，按相邻发言者兜底推断。
      if (previous === null) {
        entry =
          actorId === null
            ? makeEntry(null, "init", "user")
            : makeEntry(actorId, "user", "user");
      } else if (previous.employeeId === null) {
        entry = makeEntry(actorId, "dispatch", "assistant");
      } else if (actorId === null) {
        entry = makeEntry(null, "review", previous.employeeId);
      } else {
        entry = makeEntry(actorId, "mention", previous.employeeId);
      }
    }

    order += 1;
    const isAssistant = actorId === null;
    items.push({
      employeeId: actorId,
      name: isAssistant ? input.assistant.name : (turn.name ?? entry.name),
      role: isAssistant ? input.assistant.role : (turn.role ?? entry.role),
      source: entry.source,
      from: entry.from,
      status: turn.streaming ? "running" : "done",
      order,
    });

    if (turn.streaming) {
      previous = { employeeId: actorId };
      break;
    }

    // 与 chat-send 相同的 @ 接力规则：只认启用成员，已在队列中的目标不重复入队。
    const mentions = parseMentionTargets(turn.text ?? "", input.roster, {
      excludeEmployeeId: actorId === null ? null : actorId,
      ...(input.assistantNames ? { assistantNames: input.assistantNames } : {}),
    });
    const queuedIds = new Set<string | null>(
      queue.map((item) => item.employeeId),
    );
    const nextEntries: QueueEntry[] = [];
    for (const target of mentions) {
      if (queuedIds.has(target.employeeId)) continue;
      queuedIds.add(target.employeeId);
      nextEntries.push(
        makeEntry(
          target.employeeId,
          actorId === null ? "dispatch" : "mention",
          actorId === null ? "assistant" : actorId,
        ),
      );
    }
    if (nextEntries.length > 0 && hop + nextEntries.length <= maxDispatches) {
      hop += nextEntries.length;
      queue.unshift(...nextEntries);
    }

    // 成员回复完毕且无排队的下一棒：自动交接通用助手复核。
    if (queue.length === 0 && actorId !== null) {
      queue.push(makeEntry(null, "review", actorId));
    }
    previous = { employeeId: actorId };
  }

  for (const entry of queue) {
    items.push({
      employeeId: entry.employeeId,
      name: entry.name,
      role: entry.role,
      source: entry.source,
      from: entry.from,
      status: "queued",
    });
  }

  const active = items.some((item) => item.status === "running");
  const state: GroupChainSnapshot["state"] = active
    ? "running"
    : input.running
      ? "running"
      : items.some((item) => item.status === "queued")
        ? "aborted"
        : "done";

  return {
    sessionId: input.sessionId,
    userMessageId: input.userMessageId ?? null,
    items,
    state,
  };
}
