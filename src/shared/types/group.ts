// ============================================================================
// 团队（群组协作）
// ============================================================================

import type { Session } from "./session";

/** 群成员的展示摘要（来自数字员工表） */
export interface GroupMemberSummary {
  id: string;
  name: string;
  role: string;
  description: string;
  avatar: string | null;
  /** 停用员工保留在成员里展示，但不参与路由与 @ 选择 */
  enabled: boolean;
}

/**
 * 群聊成员展示快照：写入分派结论 / 员工回复时固化。
 *
 * 姓名与职位是展示所需的最小信息（不拷头像，避免把 data URL 重复写进
 * 每条消息）。员工被移出群、被删除，或渲染层员工目录暂不可用时，历史
 * 仍能按快照还原「当时是谁」。
 */
export interface GroupMemberSnapshot {
  employeeId: string;
  name: string;
  role: string;
}

/** 路由 / 提及落在用户消息上的指派结论 */
export interface GroupAssignmentMeta {
  /** 实际接手的人；null 表示通用助手 */
  targetEmployeeId: string | null;
  /** 指派对象的展示快照；null 表示通用助手 */
  targetSnapshot?: GroupMemberSnapshot | null;
  /**
   * 用户一条消息里 @ 了多位成员时的完整目标顺序（含 null = 通用助手）；
   * 单目标时可省略。重试该轮按这份列表重放。
   */
  targetEmployeeIds?: Array<string | null>;
  /** mention：@ 指定；router：路由判断命中；fallback：未命中或失败，通用助手兜底 */
  routedBy: "mention" | "router" | "fallback";
  /**
   * 本轮路由模式（群聊）：
   * - direct：用户只 @ 了成员，宿主按顺序让成员直接回答，协调者不参与；
   * - coordinate：未 @ 或 @ 了通用助手，由协调者计划、分派与汇总。
   */
  mode?: "direct" | "coordinate";
  /** 路由给出的一句话理由 */
  reason?: string;
}

/** 群事件（成员加入 / 移出）：只用于界面展示，不送入 CLI */
interface GroupEventMeta {
  type: "member_added" | "member_removed";
  employeeId: string;
}

/**
 * 通用助手在群聊里的分派消息（渲染层派生的合成消息，不落库）。
 * - routing：正在判断交给谁；
 * - assigned：已指派，显示为「@成员 + 理由」的助手消息；
 * - processing：路由未命中，通用助手正在自己处理。
 */
export interface GroupDelegationMeta {
  state: "routing" | "assigned" | "processing";
  targetEmployeeId: string | null;
  /** 指派对象快照（来自用户消息 meta，目录不可用时仍可显示姓名） */
  targetSnapshot?: GroupMemberSnapshot | null;
  reason?: string;
}

export interface MessageMeta {
  groupAssignment?: GroupAssignmentMeta;
  groupEvent?: GroupEventMeta;
  /** 群聊员工回复的发言者快照（写入 assistant 消息时固化） */
  groupActor?: GroupMemberSnapshot;
  /** 仅渲染层合成的分派消息使用，不写入数据库 */
  groupDelegation?: GroupDelegationMeta;
}

// ============================================================================
// 协作链路（群聊一轮请求内的执行路径可视化）
// ============================================================================

/**
 * 一棒发言的来源：
 * - init：用户未 @ 任何人，交给通用助手（协调者）分析分派；
 * - user：用户直接 @ 指定；
 * - dispatch：通用助手 @ 分派；
 * - mention：成员回复里 @ 接力；
 * - review：成员回复里没有 @，自动交接通用助手复核。
 */
export type GroupChainSource = "init" | "user" | "dispatch" | "mention" | "review";

export type GroupChainItemStatus =
  | "running"
  | "done"
  | "queued"
  | "failed"
  | "stopped";

/** 协作链路里的一棒（某位发言者的一次发言） */
export interface GroupChainItem {
  /** null 表示通用助手（协调者） */
  employeeId: string | null;
  name: string;
  role: string;
  source: GroupChainSource;
  /** 上游：user = 用户；assistant = 通用助手；其他为数字员工 id */
  from: "user" | "assistant" | string;
  /** 上游发言的实际执行顺序（order）；用户指派没有。用于链路树精确挂载父节点 */
  fromOrder?: number;
  status: GroupChainItemStatus;
  /** 实际执行顺序（从 1 开始）；仅已执行 / 执行中的项有值 */
  order?: number;
}

/** 群聊当前一轮请求的协作链路快照 */
export interface GroupChainSnapshot {
  sessionId: string;
  /** 本轮用户消息 id（未知时为 null） */
  userMessageId: string | null;
  /** 已执行 + 执行中 + 等待队列，按执行顺序排列 */
  items: GroupChainItem[];
  /** 本轮整体状态 */
  state: "running" | "done" | "aborted" | "failed";
}

/** 群组类型：公司群 / 部门群 / 内部群 */
export type GroupType = "company" | "department" | "internal";

/** 持久化的群记录（不含成员与会话） */
export interface Group {
  id: string;
  name: string;
  agentId: string;
  /** 团队章程：用户自定义的团队规则，会注入群聊系统提示词 */
  charter: string;
  /** 群组类型：公司群 / 部门群 / 内部群 */
  groupType: GroupType;
  /** 置顶时间；null 表示未置顶。只影响列表顺序，不改 updatedAt */
  pinnedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** 群列表与详情共用的完整视图 */
export interface GroupSummary {
  id: string;
  name: string;
  agentId: string;
  /** 团队章程：用户自定义的团队规则，空串表示未设置 */
  charter: string;
  /** 群组类型：公司群 / 部门群 / 内部群 */
  groupType: GroupType;
  /** 置顶时间；null 表示未置顶。只影响列表顺序，不改 updatedAt */
  pinnedAt: number | null;
  /** 群对应的共享会话 */
  session: Session;
  /** 成员（不含固定在场的通用助手） */
  members: GroupMemberSummary[];
  /** 最后一条消息的正文摘要，供群列表展示 */
  lastMessage: string | null;
  createdAt: number;
  updatedAt: number;
}
