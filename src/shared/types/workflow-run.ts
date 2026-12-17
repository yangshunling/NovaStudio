// ============================================================================
// 工作流运行
// ============================================================================

import type { AgentEvent } from "./agent-events";
import type { Message } from "./session";
import type { WorkflowGraph, WorkflowNodeType } from "./workflow";

export type WorkflowRunStatus =
  | "running"
  | "awaiting_approval"
  | "succeeded"
  | "failed"
  | "canceled"
  | "interrupted";

/** 运行来源：手动触发 / 定时触发器 */
export type WorkflowRunSource = "manual" | "trigger";

export type WorkflowNodeRunStatus =
  | "pending"
  | "running"
  | "awaiting_approval"
  | "retrying"
  | "succeeded"
  | "failed"
  | "skipped"
  | "canceled";

export interface WorkflowRun {
  id: string;
  workflowId: string;
  workspaceId: string;
  workflowName: string;
  workspacePath: string;
  /** 运行时的工作流图快照；运行中改工作流不影响本次执行 */
  graph: WorkflowGraph;
  /** 产物根目录（工作区下 .novastudio/workflows/<workflowId>/<run>） */
  artifactDir: string;
  status: WorkflowRunStatus;
  /** 手动运行 / 触发器运行 */
  source: WorkflowRunSource;
  /** 触发器运行对应的触发器 id；手动运行为 null */
  triggerId: string | null;
  /**
   * 运行实例标识。
   *
   * 同一套工作流可以反复运行；运行列表靠它区分“这次处理的是哪一单”。
   * 旧数据没有该字段时为 null，展示上退回运行 id。
   */
  label: string | null;
  /** 本次运行的输入（需求号 / 客户号 / 任务描述等），注入节点提示词 */
  input: string | null;
  error: string | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface WorkflowNodeRun {
  id: string;
  runId: string;
  nodeId: string;
  nodeName: string;
  nodeType: WorkflowNodeType;
  employeeId: string | null;
  employeeName: string | null;
  agentId: string | null;
  status: WorkflowNodeRunStatus;
  /** 当前（或最后一次）尝试序号，从 1 开始 */
  attempt: number;
  /** 当前（或最后一次）尝试内的修正轮次，从 1 开始 */
  round: number;
  maxRetries: number;
  sessionId: string | null;
  artifactDir: string | null;
  inputPath: string | null;
  outputPath: string | null;
  outputSummary: string | null;
  error: string | null;
  decision: "approved" | "rejected" | null;
  /** 审核备注：通过可以留空，驳回建议填写原因，供下游与历史查看 */
  decisionNote: string | null;
  decidedAt: number | null;
  startedAt: number | null;
  finishedAt: number | null;
}

export type WorkflowRunEventType =
  | "run_started"
  | "node_status"
  | "node_retry"
  | "approval_required"
  | "approval_decided"
  | "node_finished"
  | "run_finished"
  | "log";

export interface WorkflowRunEvent {
  seq: number;
  runId: string;
  nodeRunId: string | null;
  type: WorkflowRunEventType;
  payload: Record<string, unknown>;
  createdAt: number;
}

/**
 * 运行详情：run + 节点状态。
 *
 * 事件日志不在详情里返回：实时更新由 workflow:run:event 推送驱动，
 * 页面只需要 run / nodes，携带全量事件会让长运行的每次刷新都变成全表读取。
 */
export interface WorkflowRunDetail {
  run: WorkflowRun;
  nodes: WorkflowNodeRun[];
}

/** 节点产物目录里的单个文件 */
export interface WorkflowArtifactFile {
  name: string;
  relativePath: string;
  size: number;
}

/** 一次节点调用的来源：初次执行 / 执行失败重试 / 人工要求修改 */
export type WorkflowNodeAttemptKind = "initial" | "retry" | "revise";

/**
 * 单次尝试的完整对话（user 指令 + assistant 的思考 / 工具调用 / 文本）。
 *
 * 人工要求修改会复用同一个 Nova 会话，因此同一 attempt 下可能有多个 round；
 * messages 只包含本轮产生的消息，避免把整条会话重复展示。
 */
interface WorkflowNodeAttemptDetail {
  /** 执行尝试序号，从 1 开始 */
  attempt: number;
  /** 该尝试内的轮次，从 1 开始；round > 1 表示人工要求修改 */
  round: number;
  kind: WorkflowNodeAttemptKind;
  sessionId: string | null;
  messages: Message[];
}

/**
 * 运行中节点的实时事件快照。
 *
 * 主进程在节点执行期间保留原始事件（不落库），供运行记录中途打开时回放；
 * 后续事件通过 `workflow:run:agentEvent` 推送，按 seq 合并。
 */
export interface WorkflowNodeLiveTranscript {
  /** 执行尝试序号，从 1 开始 */
  attempt: number;
  /** 该尝试内的轮次，从 1 开始 */
  round: number;
  /** 已产生的事件数；events[seq - 1] 对应该序号 */
  seq: number;
  events: AgentEvent[];
}

/**
 * 单个节点的执行详情。
 *
 * execution / result 是落盘的两份文本；attempts 是每次尝试的完整对话，
 * 用于在运行记录里还原 Claude 的完整执行链路。
 * mcp.json 含环境变量，不对外暴露。
 */
/** 节点运行过程中值得展示的告警 / 重试 / 审批事件 */
interface WorkflowNodeNotice {
  type: string;
  /** info / warning / error */
  level: string;
  message: string;
  createdAt: number;
}

export interface WorkflowNodeRunDetail {
  /** 本次执行的完整现场（Agent 配置 / 注入能力 / 命令行 / 提示词 / 结果） */
  execution: string;
  /** Agent 最终返回 */
  result: string;
  /** 告警 / 重试 / 审批等运行提示 */
  notices: WorkflowNodeNotice[];
  files: WorkflowArtifactFile[];
  /** 按尝试顺序排列的对话；旧记录或尚未开始执行时为空 */
  attempts: WorkflowNodeAttemptDetail[];
  /** 节点正在执行时的实时事件快照；不在运行时为 null */
  live: WorkflowNodeLiveTranscript | null;
}
