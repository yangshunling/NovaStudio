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
  GroupChainItemStatus,
  GroupChainSnapshot,
  GroupChainSource,
} from "./types/group";
import {
  MAX_GROUP_TURNS,
  MAX_MEMBER_REWORKS,
  parseDispatchDirectives,
  type DispatchDirective,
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
  /** 该条回复的正文（用于解析行首分派块） */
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
  maxTurns?: number;
}

interface QueueEntry {
  employeeId: string | null;
  name: string;
  role: string;
  source: GroupChainSource;
  from: "user" | "assistant" | string;
  fromOrder?: number;
}

/** 排队目标的来源元信息（主进程执行队列与历史重放共用） */
export interface GroupQueueBase {
  employeeId: string | null;
  source: GroupChainSource;
  from: "user" | "assistant" | string;
  fromOrder?: number;
}

export interface GroupTurnStepInput {
  /** 本棒发言者；null 表示协调者（通用助手） */
  actorId: string | null;
  /** 本棒回复正文 */
  text: string;
  roster: readonly Pick<GroupChainRosterMember, "id" | "name" | "enabled">[];
  assistantNames?: readonly string[];
  /** 当前排队中的目标（只读，FIFO） */
  queue: readonly GroupQueueBase[];
  /** 已发言过的成员 id */
  spokenIds: ReadonlySet<string>;
  /** 各成员已返工次数（命中返工时会原地累加） */
  reworkCounts: Map<string, number>;
  /** 本棒在整轮里的执行顺序（从 1 开始） */
  order: number;
  /** 本轮协作总轮次预算 */
  roundBudget: number;
  /** 用户显式 @ 成员的直接问答：结束后不自动请协调者复核 */
  directUserMention: boolean;
}

export interface GroupTurnStepResult {
  /** 实际接受的分派指令（已按发言者角色裁剪并过滤无效目标） */
  directives: DispatchDirective[];
  /** 目标已在队列中：调用方更新该条目的待执行指令，不重复入队 */
  updates: Array<{ index: number; directive: DispatchDirective }>;
  /** 新入队的目标（FIFO 追加） */
  appended: Array<{ entry: GroupQueueBase; directive: DispatchDirective }>;
  /** 队列已空且需要请协调者复核 */
  needsReview: boolean;
}

/**
 * 一棒发言结束后，按统一规则推进协作队列。
 *
 * 主进程实时调度与渲染层历史链路重放共用这一份规则：
 * - 只解析回复开头连续的分派块，正文里的 @ 只当作提及；
 * - 协调者可一次分派多位成员，成员最多直接转交一位；
 * - 已发言成员只有显式【返工】且未超过返工上限才能再被分派；
 * - 已在队列中的目标更新待执行指令，不插队、不丢弃；
 * - 为最终总结预留 1 轮预算；
 * - 成员回复完毕且无排队目标时（非直接问答）自动请协调者复核。
 */
export function applyGroupTurnStep(
  input: GroupTurnStepInput,
): GroupTurnStepResult {
  const isAssistant = input.actorId === null;
  const allDirectives = parseDispatchDirectives(input.text, input.roster, {
    excludeEmployeeId: input.actorId,
    ...(input.assistantNames ? { assistantNames: input.assistantNames } : {}),
  });
  let directives = allDirectives;
  if (!isAssistant) {
    const firstMemberDirective = allDirectives.find(
      (directive) => directive.target.employeeId !== null,
    );
    directives = firstMemberDirective ? [firstMemberDirective] : [];
  }

  const queueIndexById = new Map<string | null, number>();
  input.queue.forEach((item, index) => {
    queueIndexById.set(item.employeeId, index);
  });
  let availableNew = Math.max(
    0,
    input.roundBudget - 1 - input.order - input.queue.length,
  );
  const updates: GroupTurnStepResult["updates"] = [];
  const appended: GroupTurnStepResult["appended"] = [];

  for (const directive of directives) {
    const targetId = directive.target.employeeId;
    if (targetId !== null) {
      const member = input.roster.find((item) => item.id === targetId);
      if (!member || !member.enabled) continue;
    }
    const existingIndex = queueIndexById.get(targetId);
    if (existingIndex !== undefined) {
      updates.push({ index: existingIndex, directive });
      continue;
    }
    let needsRework = false;
    if (targetId !== null && input.spokenIds.has(targetId)) {
      if (!directive.target.rework) continue;
      const used = input.reworkCounts.get(targetId) ?? 0;
      if (used >= MAX_MEMBER_REWORKS) continue;
      needsRework = true;
    }
    if (availableNew <= 0) continue;
    availableNew -= 1;
    if (needsRework && targetId !== null) {
      input.reworkCounts.set(
        targetId,
        (input.reworkCounts.get(targetId) ?? 0) + 1,
      );
    }
    const entry: GroupQueueBase = {
      employeeId: targetId,
      source: isAssistant ? "dispatch" : "mention",
      from: isAssistant ? "assistant" : (input.actorId as string),
      fromOrder: input.order,
    };
    appended.push({ entry, directive });
    queueIndexById.set(targetId, input.queue.length + appended.length - 1);
  }

  const queueEmpty = input.queue.length === 0 && appended.length === 0;
  const needsReview =
    !input.directUserMention &&
    queueEmpty &&
    input.actorId !== null &&
    input.order < input.roundBudget;

  return { directives, updates, appended, needsReview };
}

export function deriveGroupChain(
  input: GroupChainHistoryInput,
): GroupChainSnapshot {
  const maxTurns = input.maxTurns ?? MAX_GROUP_TURNS;
  const memberById = new Map(input.roster.map((member) => [member.id, member]));

  const makeEntry = (
    employeeId: string | null,
    source: GroupChainSource,
    from: QueueEntry["from"],
    fromOrder?: number,
  ): QueueEntry => {
    if (employeeId === null) {
      return {
        employeeId: null,
        name: input.assistant.name,
        role: input.assistant.role,
        source,
        from,
        ...(fromOrder !== undefined ? { fromOrder } : {}),
      };
    }
    const member = memberById.get(employeeId);
    return {
      employeeId,
      name: member?.name ?? employeeId,
      role: member?.role ?? "",
      source,
      from,
      ...(fromOrder !== undefined ? { fromOrder } : {}),
    };
  };

  // 初始队列：用户显式 @ 的目标，或未 @ 时交给通用助手承接。
  const queue: QueueEntry[] = [];
  /** 用户显式 @ 成员（未 @ 通用助手）：直接问答，成员末尾不再自动交接协调者复核 */
  let directUserMention = false;
  if (!input.assignment) {
    queue.push(makeEntry(null, "init", "user"));
  } else {
    const assignment = input.assignment;
    const targets =
      assignment.targetEmployeeIds && assignment.targetEmployeeIds.length > 0
        ? assignment.targetEmployeeIds
        : [assignment.targetEmployeeId];
    directUserMention =
      assignment.routedBy === "mention" &&
      (assignment.mode ??
        (targets.every((target) => target !== null) ? "direct" : "coordinate")) ===
        "direct";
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
  const roundBudget = Math.max(maxTurns, queue.length + 1);

  const items: GroupChainItem[] = [];
  let order = 0;
  /** 上一位发言者；null 表示尚未有人发言 */
  let previous: { employeeId: string | null; order: number } | null = null;
  const spokenIds = new Set<string>();
  const reworkCounts = new Map<string, number>();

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
        entry = makeEntry(actorId, "dispatch", "assistant", previous.order);
      } else if (actorId === null) {
        entry = makeEntry(null, "review", previous.employeeId, previous.order);
      } else {
        entry = makeEntry(actorId, "mention", previous.employeeId, previous.order);
      }
    }

    order += 1;
    if (actorId !== null) spokenIds.add(actorId);
    const isAssistant = actorId === null;
    items.push({
      employeeId: actorId,
      name: isAssistant ? input.assistant.name : (turn.name ?? entry.name),
      role: isAssistant ? input.assistant.role : (turn.role ?? entry.role),
      source: entry.source,
      from: entry.from,
      ...(entry.fromOrder !== undefined ? { fromOrder: entry.fromOrder } : {}),
      status: turn.streaming ? "running" : "done",
      order,
    });

    if (turn.streaming) {
      previous = { employeeId: actorId, order };
      break;
    }

    // 与主进程调度共用同一份分派推进规则（applyGroupTurnStep）
    const step = applyGroupTurnStep({
      actorId,
      text: turn.text ?? "",
      roster: input.roster,
      ...(input.assistantNames ? { assistantNames: input.assistantNames } : {}),
      queue,
      spokenIds,
      reworkCounts,
      order,
      roundBudget,
      directUserMention,
    });
    for (const { entry: queued } of step.appended) {
      queue.push(
        makeEntry(
          queued.employeeId,
          queued.source,
          queued.from,
          queued.fromOrder,
        ),
      );
    }
    if (step.needsReview && actorId !== null) {
      queue.push(makeEntry(null, "review", actorId, order));
    }
    previous = { employeeId: actorId, order };
  }

  for (const entry of queue) {
    items.push({
      employeeId: entry.employeeId,
      name: entry.name,
      role: entry.role,
      source: entry.source,
      from: entry.from,
      ...(entry.fromOrder !== undefined ? { fromOrder: entry.fromOrder } : {}),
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

// ============================================================================
// 协作链路树：每一棒独立成节点
// ============================================================================

export interface GroupChainTreeNode {
  /** 节点唯一键：已执行 / 执行中的棒用 order，排队中的用序号，同一成员多次发言各自独立 */
  key: string;
  employeeId: string | null;
  name: string;
  role: string;
  status: GroupChainItemStatus;
  /** 实际执行顺序（从 1 开始）；排队中的节点没有 */
  order?: number;
  /** 排队序号（仅 queued 节点） */
  queueIndex?: number;
  source: GroupChainSource;
  from: string;
  parentKey: string | null;
  children: GroupChainTreeNode[];
}

/**
 * 把扁平的链路快照组装成树。
 *
 * 关键点：每一棒发言都是一个独立节点（A @ B、B @ A 得到 A → B → A 三个节点），
 * 不再按 employeeId 合并，否则同一成员多次发言会互相覆盖、看不到过程。
 * 父子关系优先按 `fromOrder` 精确定位到「发起这一棒的那次发言」；
 * 旧快照没有 `fromOrder` 时退回按 `from` 取该成员最近一次已执行发言。
 */
export function buildGroupChainTree(
  snapshot: GroupChainSnapshot,
  assistant: { name: string; role: string },
): GroupChainTreeNode[] {
  const nodes: GroupChainTreeNode[] = [];
  const byOrder = new Map<number, GroupChainTreeNode>();
  /** 每位发言者（null 为通用助手）最近一次已执行 / 执行中的节点（兼容旧快照） */
  const latestExecuted = new Map<string | null, GroupChainTreeNode>();
  let queueCounter = 0;

  for (const [index, item] of snapshot.items.entries()) {
    const isAssistant = item.employeeId === null;
    const executed = item.order !== undefined;
    const key = executed ? `turn-${item.order}` : `queued-${index}`;
    let queueIndex: number | undefined;
    if (item.status === "queued") {
      queueCounter += 1;
      queueIndex = queueCounter;
    }

    let parentKey: string | null = null;
    if (item.from === "user") {
      parentKey = null;
    } else if (item.fromOrder !== undefined) {
      const parent = byOrder.get(item.fromOrder);
      parentKey = parent && parent.key !== key ? parent.key : null;
    } else if (item.from === "assistant") {
      parentKey = latestExecuted.get(null)?.key ?? null;
    } else {
      const parent = latestExecuted.get(item.from);
      parentKey = parent && parent.key !== key ? parent.key : null;
    }

    const node: GroupChainTreeNode = {
      key,
      employeeId: item.employeeId,
      name: isAssistant ? assistant.name : item.name,
      role: isAssistant ? assistant.role : item.role,
      status: item.status,
      ...(item.order !== undefined ? { order: item.order } : {}),
      ...(queueIndex !== undefined ? { queueIndex } : {}),
      source: item.source,
      from: item.from,
      parentKey,
      children: [],
    };
    nodes.push(node);
    if (executed) {
      byOrder.set(item.order as number, node);
      latestExecuted.set(item.employeeId, node);
    }
  }

  const byKey = new Map(nodes.map((node) => [node.key, node]));
  const roots: GroupChainTreeNode[] = [];
  for (const node of nodes) {
    if (node.parentKey === null) {
      roots.push(node);
    } else {
      byKey.get(node.parentKey)?.children.push(node);
    }
  }
  return roots;
}
