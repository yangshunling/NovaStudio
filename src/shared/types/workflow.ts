// ============================================================================
// 工作流
// ============================================================================

/** 画布节点类型：开始 / 结束 / 数字员工执行节点 */
export type WorkflowNodeType = "start" | "end" | "employee";

/**
 * 节点失败策略（仅作用于「执行失败」）：
 * - stop  失败停止：该节点失败后立即终止整个工作流
 * - skip  自动跳过：标记为跳过，继续执行下游节点（下游拿到空输出）
 * - retry 自动重试：按 maxRetries 重试，仍失败则终止整个工作流
 *
 * 人工审核驳回不走这里的策略：它意味着产物本身不合格，
 * 一律立即终止整条运行，且该运行不允许续跑。
 */
export type WorkflowFailureStrategy = "stop" | "skip" | "retry";

/**
 * 审核门禁：
 * - auto   自动通过：节点执行完成后直接视为通过
 * - manual 人工审核：节点执行完成后暂停，等人工确认产物
 *
 * 门禁作用于「执行后」：数字员工先跑完，产物落库并展示给审核人。
 * 通过则节点完成并继续下游；
 * 「要求修改」会在同一个会话里带着评审意见继续执行，受 maxRevisions 限制；
 * 驳回立即终止整条运行且不能重试。
 * 等待超时（默认 30 分钟）按「中断」处理，保留产物，运行可续跑。
 */
export type WorkflowReviewMode = "auto" | "manual";

export interface WorkflowNodeConfig {
  /**
   * 绑定的数字员工 id；仅 employee 节点使用。
   * null / 空表示不绑定员工，由「通用助手」按 Agent 全局配置执行。
   */
  employeeId: string | null;
  /** 任务详情：节点执行时交给执行人（通用助手 / 数字员工）的完整指令 */
  taskDetail: string;
  failureStrategy: WorkflowFailureStrategy;
  /** 自动重试次数（不含首次执行），仅在 retry 策略下生效，范围 1-5 */
  maxRetries: number;
  /**
   * 人工审核最多允许「要求修改」的轮数。
   * 0 表示不允许修改；范围 0-3。仅 reviewMode=manual 时生效。
   */
  maxRevisions: number;
  reviewMode: WorkflowReviewMode;
}

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  name: string;
  position: { x: number; y: number };
  config: WorkflowNodeConfig;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

/** 可编辑字段；新建与更新共用 */
export interface WorkflowDraft {
  /** 所属工作区（复用项目的 id）：工作流只在某个根目录下存在 */
  workspaceId: string;
  name: string;
  description: string;
  graph: WorkflowGraph;
}

/** 持久化后的工作流 */
export interface Workflow extends WorkflowDraft {
  id: string;
  createdAt: number;
  updatedAt: number;
}
