/**
 * 工作流运行器对外类型
 *
 * 从 runner 中拆出，供入口与装配层引用，避免与内部实现互相引用。
 */

import type { AgentService } from "../../agents/agent-service";
import type { DbContext } from "../../db/context";
import type {
  AgentEvent,
  WorkflowRun,
  WorkflowRunEvent,
  WorkflowRunSource,
} from "../../../shared/types";

export interface WorkflowRunner {
  /** 启动前会先做 Agent 安装 / 连接配置校验，因此是异步的 */
  start(
    workflowId: string,
    options?: {
      source?: WorkflowRunSource;
      triggerId?: string | null;
      /** 实例标识；不传时按来源与时间自动生成 */
      label?: string;
      /** 本次运行的输入，注入节点提示词 */
      input?: string;
      /** 重跑来源运行 id：由主进程生成带「重跑」后缀的实例标识 */
      rerunOf?: string;
    },
  ): Promise<WorkflowRun>;
  /**
   * 从失败节点（或其下游）继续执行同一个运行。
   * 未指定 nodeRunId 时自动选择第一个失败 / 已取消的节点。
   */
  resume(runId: string, nodeRunId?: string): Promise<WorkflowRun>;
  cancel(runId: string): boolean;
  approve(
    runId: string,
    nodeRunId: string,
    action: "approve" | "reject" | "revise",
    note?: string,
  ): boolean;
  /** 删除工作流 / 工作区前检查是否有活跃运行 */
  hasActiveRunForWorkflow(workflowId: string): boolean;
  hasActiveRunInWorkspace(workspaceId: string): boolean;
  /**
   * 是否有活跃运行仍在用该员工的运行时目录。
   *
   * 员工目录现在是聊天与工作流共享的常驻资产：运行期间删除员工会
   * 直接抽掉正在使用的 CLAUDE_CONFIG_DIR，必须在删除入口先拦住。
   */
  hasActiveRunUsingEmployee(employeeId: string): boolean;
  /** 某个运行是否正在启动 / 执行 / 删除（含异步校验期间的占位） */
  isRunBusy(runId: string): boolean;
  /** 是否还有活跃工作流（供窗口后台节流开关判断） */
  hasActiveRuns(): boolean;
  /**
   * 删除运行 / 工作流 / 工作区期间占位。
   *
   * 与 start / resume 共用同一套互斥判断：fn 执行期间，命中相同
   * workspace / workflow 的启动会被拒绝，命中 runId 的续跑也会被拒绝。
   * 必须在没有任何 await 的同步路径里调用，否则仍存在竞争窗口。
   */
  withMaintenance<T>(
    lock: { workspaceId?: string; workflowId?: string; runId?: string },
    fn: () => Promise<T>,
  ): Promise<T>;
  /** 运行中节点的实时事件快照；节点不在运行时返回 null */
  liveTranscript(
    runId: string,
    nodeRunId: string,
  ): { attempt: number; round: number; seq: number; events: AgentEvent[] } | null;
  /** 中断全部运行并等待节点任务收尾（应用退出时调用，必须在关库前 await） */
  shutdown(): Promise<void>;
}

export interface WorkflowRunnerDeps {
  service: AgentService;
  /** 数据库上下文（由装配层注入，便于脱离主进程单测） */
  ctx: DbContext;
  emit: (event: WorkflowRunEvent) => void;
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
  /**
   * 冲掉推送层缓冲区里尚未发送的流式事件。
   *
   * 节点 token 走批量聚合（16ms 一批），而运行状态事件（run_finished 等）
   * 是立即发送的。收尾前不冲缓冲，渲染层可能先收到「已完成」再收到最后一批 token。
   */
  flushEvents?: () => void;
  /**
   * 运行收尾回调（成功 / 失败 / 中断）。
   * 触发器调度器用它把运行结果回写到触发器，避免只看到“已触发”却不知道结果。
   */
  onRunFinished?: (run: WorkflowRun) => void;
}
