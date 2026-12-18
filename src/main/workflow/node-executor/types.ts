import type { PreparedAgentRun } from "../../agents/types";
import type { AgentService } from "../../agents/agent-service";
import type { DbContext } from "../../db/context";
import type {
  AgentEvent,
  DigitalEmployee,
  Workflow,
  WorkflowNode,
  WorkflowNodeRun,
  WorkflowRunEventType,
} from "../../../shared/types";
import type { ExecutionReportKnowledgeBase } from "../execution-report";
import type { ApprovalDecision, ApprovalMap } from "../approval-gate";

/** 单节点输出交给下游时的摘要上限 */
export const UPSTREAM_SUMMARY_LIMIT = 4000;
/** 重试等待基数：第 N 次重试等待 N × 2s */
export const RETRY_BASE_MS = 2000;
/** 单个节点尝试保留的实时事件上限：超出后只继续推增量，不再占用内存 */
export const LIVE_EVENT_LIMIT = 20_000;

export interface ActiveRun {
  id: string;
  workflow: Workflow;
  workspaceId: string;
  workspacePath: string;
  runDir: string;
  /** 运行实例标识；续跑沿用原运行的标识 */
  label: string | null;
  /** 本次运行的输入，注入每个节点的任务提示词 */
  input: string | null;
  /** 完整计划顺序：用于产物目录编号与画布展示 */
  order: WorkflowNode[];
  /** 本次实际要执行的节点（续跑时是失败节点及其下游） */
  executionOrder: WorkflowNode[];
  /** 续跑时，已在上一次执行中完成、本次直接视为 done 的节点 */
  seededDone: Set<string>;
  predecessors: Map<string, string[]>;
  employees: Map<string, DigitalEmployee>;
  /** nodeId → 本次运行的节点执行记录 */
  nodeRuns: Map<string, WorkflowNodeRun>;
  canceled: boolean;
  /** 失败停止：阻止尚未创建会话的节点继续启动 */
  stopping: boolean;
  /** 当前正在运行的节点会话；并行执行时可能有多个 */
  sessions: Set<string>;
  approvals: ApprovalMap;
  /**
   * nodeRunId → 本次尝试的原始事件（不落库）。
   * 运行记录中途打开时用它回放已产生的对话，之后的增量走推送。
   */
  live: Map<
    string,
    { attempt: number; round: number; seq: number; events: AgentEvent[] }
  >;
  /** 后台执行链（prepareRunFiles → execute）；shutdown 时等待它收尾 */
  task?: Promise<void>;
}

export interface AttemptOutcome {
  ok: boolean;
  canceled?: boolean;
  /** 人工审核驳回 / 修改轮数耗尽：不套用失败重试策略 */
  rejected?: boolean;
  /** 审核等待超时：运行按中断收尾，可续跑 */
  interrupted?: boolean;
  error: string;
  /** 本结果对应的修正轮次，从 1 开始 */
  round: number;
  /** 本轮执行结束时间（不含人工审核等待） */
  finishedAt: number;
  sessionId: string | null;
  attemptDir: string;
  inputPath: string;
  outputPath: string;
  summary: string;
}

/**
 * 一次「执行尝试」的共享上下文。
 *
 * 同一 attempt 内的多轮修正必须复用：
 * - sessionId：Nova 会话（消息落库与前端事件路由）
 * - prepared：员工常驻 CLAUDE_CONFIG_DIR 与 MCP 配置
 * 这样下一轮才能靠 --resume 接上同一个 CLI 会话。
 */
export interface AttemptChain {
  attempt: number;
  sessionId: string;
  prepared: PreparedAgentRun;
  warnings: string[];
  agentLabel: string;
  runtimeConfig: Record<string, string>;
  systemPrompt: string;
  knowledge: ExecutionReportKnowledgeBase[];
}

export interface NodeExecutorDeps {
  service: AgentService;
  /** 数据库上下文（由运行器注入，便于脱离主进程单测） */
  ctx: DbContext;
  /**
   * 节点执行中的实时事件。
   * 只推送、不落库：事件量按 token 计，落库会把运行事件表撑爆；
   * 运行结束后以 messages 表里的完整消息为准。
   */
  emitAgentEvent: (payload: {
    runId: string;
    nodeRunId: string;
    attempt: number;
    round: number;
    seq: number;
    event: AgentEvent;
  }) => void;
  /** 写运行事件并推送渲染层（由 runner 注入，含推送前 flush） */
  emitEvent: (
    runId: string,
    nodeRunId: string | null,
    type: WorkflowRunEventType,
    payload?: Record<string, unknown>,
  ) => void;
  /** 当前执行节点使用的 Agent（由 runner 注入） */
  resolveAgentId: () => string;
  /** 等待人工审核决定（由 runner 注入审批门） */
  waitApproval: (
    active: ActiveRun,
    nodeRunId: string,
  ) => Promise<ApprovalDecision>;
}

export interface NodeExecutor {
  executeNode(
    active: ActiveRun,
    node: WorkflowNode,
  ): Promise<"succeeded" | "skipped" | "failed" | "canceled" | "interrupted">;
}
