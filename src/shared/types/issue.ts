// ============================================================================
// Issues
// ============================================================================

export type IssueStatus =
  | "pending"
  | "running"
  /** 执行完成但尚未验证通过：进入「待处理」列，可评论继续修改或验证通过归档 */
  | "review"
  | "completed"
  | "failed";

/**
 * 指派给「通用助手（Claude）」时写入 `employee_id` 的保留值。
 *
 * Issues 的 `employeeId` 有三种语义：
 * - `null`：待指派（不会被执行）
 * - 普通 UUID：指派的数字员工
 * - 本保留值：通用助手，使用 Agent 全局配置执行（会话与运行记录不绑定数字员工）
 */
export const GENERAL_ASSISTANT_EMPLOYEE_ID = "general-assistant";

/** 是否为通用助手（兼容 `null` / `undefined`，便于调用方直接传入） */
export function isGeneralAssistantEmployeeId(
  employeeId: string | null | undefined,
): boolean {
  return employeeId === GENERAL_ASSISTANT_EMPLOYEE_ID;
}

/**
 * Issues — 用户录入自然语言指令，绑定项目与 Agent，创建后处于待指派；
 * 指派数字员工或通用助手后由主进程轮询器拾取、创建会话、调 Agent 执行。
 * 执行详情通过 sessionId 关联的会话消息查看。
 */
export interface Issue {
  id: string;
  /** 递增编号（从 1 开始），界面以 `#N` 展示，作为工单号 */
  number: number;
  prompt: string;
  projectId: string;
  agentId: string;
  /**
   * 指派的执行人；见 {@link GENERAL_ASSISTANT_EMPLOYEE_ID}。
   * `null` 表示尚未指派，不会被执行；保留值表示通用助手（Claude）。
   */
  employeeId: string | null;
  /**
   * 执行人姓名快照（仅数字员工写入；通用助手由保留值按当前语言渲染，不落快照）。
   * 只用于员工被删除 / 改名后的历史展示兜底，不参与调度与身份判断。
   */
  employeeName: string | null;
  status: IssueStatus;
  /** 执行时创建的会话 ID，用于查看执行详情 */
  sessionId: string | null;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  error: string | null;
}

// ============================================================================
// Issue 生命周期事件
// ============================================================================

/** Issue 全生命周期事件类型：创建 → 修改 / 指派 → 执行 → 完成 / 失败 / 停止 → 重试 */
export type IssueEventType =
  | "created"
  | "updated"
  | "assigned"
  | "started"
  | "completed"
  | "failed"
  | "stopped"
  | "retried"
  | "commented"
  | "verified";

/** 事件发起方：用户操作 / 系统兜底 / 数字员工或通用助手 */
export type IssueEventActorType = "user" | "system" | "employee";

/** 编辑 Issue 时的字段变更记录（用于还原修改过程） */
export interface IssueEventChange {
  field: "prompt" | "project" | "employee";
  /** null 表示原值为空 / 未指派 */
  before: string | null;
  after: string | null;
}

export interface IssueEventPayload {
  /** 编辑事件：逐字段变更 */
  changes?: IssueEventChange[];
  /** 指派事件：本次执行人 */
  employeeId?: string | null;
  employeeName?: string | null;
  /** 指派 / 重新指派前的执行人 */
  previousEmployeeId?: string | null;
  previousEmployeeName?: string | null;
  /** 失败 / 停止原因 */
  error?: string;
  reason?: "runtime" | "exitCode" | "aborted" | "appExited" | "projectDeleting";
  exitCode?: number;
  durationMs?: number;
  sessionId?: string;
  /** 重试事件：重试前的状态 */
  fromStatus?: IssueStatus;
  /** 评论事件：评论 id 与正文 */
  commentId?: string;
  comment?: string;
  /** 评论触发的继续执行：本次消费的评论 id 列表 */
  commentIds?: string[];
}

/** Issue 生命周期中的一条记录（只追加，不修改） */
export interface IssueEvent {
  /** 全局递增序号，用于稳定排序 */
  seq: number;
  id: string;
  issueId: string;
  type: IssueEventType;
  actorType: IssueEventActorType;
  /** 员工 id 或通用助手保留值；用户 / 系统为 null */
  actorId: string | null;
  /** 执行人姓名快照（系统 / 用户为 null） */
  actorName: string | null;
  payload: IssueEventPayload;
  createdAt: number;
}

/** Issue 评论：用户在执行完成后补充修改意见，会触发基于同一会话上下文的继续执行 */
export interface IssueComment {
  id: string;
  issueId: string;
  authorType: "user";
  authorName: string | null;
  content: string;
  createdAt: number;
}
