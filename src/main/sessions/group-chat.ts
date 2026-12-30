/**
 * 群聊协作链路辅助
 *
 * 从 chat-send 中拆出的无状态构造与链路快照跟踪：
 * - 成员展示快照、协作指派提示词；
 * - 本轮每一棒（已执行 / 执行中 / 排队）的链路快照推送。
 */

import type { Emit } from "../../shared/contracts/ipc";
import type {
  DigitalEmployee,
  GroupChainItem,
  GroupChainSnapshot,
  GroupChainSource,
  GroupMemberSnapshot,
} from "../../shared/types";
import type { DispatchDirective } from "../../shared/group-mentions";
import { BASE_CHAT_NAME } from "../agents/chat-identity";

/** 当前这一棒的来源 / 上游（写入协作链路快照） */
export interface ChainTurnMeta {
  source: GroupChainSource;
  from: "user" | "assistant" | string;
  /** 上游发言实际执行顺序（order）；用户指派没有 */
  fromOrder?: number;
}

/** 排队中的下一棒（actor 与提示词由调用方维护） */
export interface GroupTurnEntry {
  actor: DigitalEmployee | null;
  prompt: string;
  chain: ChainTurnMeta;
}

/** 群聊成员展示快照：写入分派结论 / 员工回复时固化展示所需的最小信息 */
export function memberSnapshotOf(employee: DigitalEmployee): GroupMemberSnapshot {
  return {
    employeeId: employee.id,
    name: employee.name,
    role: employee.role,
  };
}

/** 把一行分派指令拼成给目标的定向提示（用宿主标记，不额外制造正文 @） */
export function buildDispatchPrompt(
  source: DigitalEmployee | null,
  coordinatorName: string,
  directive: DispatchDirective,
): string {
  const task = directive.task.trim() || "请接手并回应上一条消息。";
  const sourceLabel = source
    ? `成员「${source.name}」`
    : `协调者「${coordinatorName}」`;
  const reworkLabel = directive.target.rework ? "（返工）" : "";
  return `【协作指派】${sourceLabel}指派给「${directive.target.name}」${reworkLabel}：\n${task}`;
}

export interface GroupChainTracker {
  /** 已开始的棒数（等同于当前执行顺序） */
  readonly order: number;
  /** 开始一棒：记录为运行中并推送快照 */
  beginTurn: (actor: DigitalEmployee | null, meta: ChainTurnMeta) => void;
  /** 结束当前一棒（成功 / 失败 / 中断） */
  settle: (status: "done" | "failed" | "stopped") => void;
  /** 推送当前链路快照（含排队目标） */
  push: (state: GroupChainSnapshot["state"]) => void;
}

/**
 * 协作链路快照跟踪器：把本轮已执行 / 执行中 / 排队的每一棒推给右侧
 * 「协作链路」页签。顺序与 chat-send 调度队列保持一致。
 */
export function createGroupChainTracker(args: {
  sessionId: string;
  userMessageId: string | null;
  coordinatorName: string;
  push: Emit;
  /** 读取当前排队中的目标（sendAgent 闭包内维护） */
  getQueue: () => readonly GroupTurnEntry[];
}): GroupChainTracker {
  const actorFields = (
    member: DigitalEmployee | null,
  ): Pick<GroupChainItem, "employeeId" | "name" | "role"> =>
    member
      ? { employeeId: member.id, name: member.name, role: member.role }
      : {
          employeeId: null,
          name: args.coordinatorName,
          role: BASE_CHAT_NAME,
        };

  const push = args.push;
  const done: GroupChainItem[] = [];
  let active: GroupChainItem | null = null;
  let order = 0;

  return {
    get order() {
      return order;
    },

    beginTurn(actor, meta) {
      order += 1;
      active = {
        ...actorFields(actor),
        source: meta.source,
        from: meta.from,
        ...(meta.fromOrder !== undefined ? { fromOrder: meta.fromOrder } : {}),
        status: "running",
        order,
      };
      this.push("running");
    },

    settle(status) {
      if (!active) return;
      done.push({ ...active, status });
      active = null;
    },

    push(state) {
      const queued: GroupChainItem[] = args.getQueue().map((entry) => ({
        ...actorFields(entry.actor),
        source: entry.chain.source,
        from: entry.chain.from,
        ...(entry.chain.fromOrder !== undefined
          ? { fromOrder: entry.chain.fromOrder }
          : {}),
        status: "queued",
      }));
      push("group:chain", {
        sessionId: args.sessionId,
        userMessageId: args.userMessageId,
        items: [...done, ...(active ? [active] : []), ...queued],
        state,
      });
    },
  };
}
