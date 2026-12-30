/**
 * 运行器共享运行时
 *
 * 从 createWorkflowRunner 中提取的共享状态与底层能力：活跃运行表、
 * 互斥锁、事件写入与推送、审核门、单节点执行器、启动前置校验与收尾清理。
 * 各职责模块围绕同一个 RunnerRuntime 协作，避免彼此直接引用形成循环依赖。
 */

import { join } from "path";
import { getProvider } from "../../agents/registry";
import { defaultAgentId } from "../../agents/default-agent";
import type { DbContext } from "../../db/context";
import { appendWorkflowRunEvent } from "../../db/repositories/workflow-runs";
import type { WorkflowRunEventType } from "../../../shared/types";
import {
  createApprovalGate,
  type ApprovalDecision,
} from "../approval-gate";
import { ensureArtifactsRoot, ensureDir, writeJson } from "../artifacts";
import { t } from "../../i18n";
import { RunLocker } from "../locker";
import type { ActiveRun } from "../node-executor";
import type { WorkflowRunnerDeps } from "./types";

export interface RunnerRuntime {
  deps: WorkflowRunnerDeps;
  ctx: DbContext;
  /** 执行服务：节点执行器直接调用 service.run 等能力 */
  service: WorkflowRunnerDeps["service"];
  activeRuns: Map<string, ActiveRun>;
  /** 互斥与并发名额：reservation / maintenance 锁 / 容量检查 */
  locker: RunLocker;
  /** 应用退出后禁止再启动新运行 / 新续跑 */
  shutdownStarted: boolean;
  emitEvent: (
    runId: string,
    nodeRunId: string | null,
    type: WorkflowRunEventType,
    payload?: Record<string, unknown>,
  ) => void;
  /** 节点执行中的实时事件（推送不落库） */
  emitAgentEvent: WorkflowRunnerDeps["emitAgentEvent"];
  /** 等待人工审核决定 */
  waitApproval: (
    active: ActiveRun,
    nodeRunId: string,
  ) => Promise<ApprovalDecision>;
  resolveAgentId: () => string;
  /** 启动前置校验：执行 Agent 必须已安装。 */
  assertAgentReady: () => Promise<void>;
  /** 终止本次运行中所有正在执行的节点会话 */
  abortSessions: (active: ActiveRun) => void;
  /** 结束所有等待中的审批，让它们从 waitApproval 正常返回 */
  cancelApprovals: (active: ActiveRun) => void;
  settleApproval: (
    active: ActiveRun,
    nodeRunId: string,
    action: "approve" | "reject" | "revise",
    note?: string,
  ) => boolean;
  prepareRunFiles: (active: ActiveRun) => Promise<void>;
}

export function createRunnerRuntime(deps: WorkflowRunnerDeps): RunnerRuntime {
  const { ctx } = deps;
  const activeRuns = new Map<string, ActiveRun>();

  /** 互斥与并发名额：reservation / maintenance 锁 / 容量检查 */
  const locker = new RunLocker(ctx, () => activeRuns);

  function emitEvent(
    runId: string,
    nodeRunId: string | null,
    type: WorkflowRunEventType,
    payload: Record<string, unknown> = {},
  ): void {
    /*
     * 状态事件（node_finished / run_finished 等）立即发送，而节点 token
     * 走 16ms 批量聚合。先冲掉缓冲，否则渲染层会先看到“节点已完成”，
     * 再收到最后一批 token。
     */
    deps.flushEvents?.();
    const event = appendWorkflowRunEvent(ctx, { runId, nodeRunId, type, payload });
    deps.emit(event);
  }

  /** 人工审核门：等待 / 决定 / 超时（状态仍挂在每次运行的 approvals 上） */
  const approvalGate = createApprovalGate((runId, nodeRunId, message) => {
    emitEvent(runId, nodeRunId, "log", { level: "warning", message });
  });

  /**
   * 节点执行使用的 Agent。
   *
   * 节点未绑定员工 / 员工未指定执行器时取默认 Agent 执行器
   * （设置 defaultAgent；未设置时回退 Agent 配置列表第一个）。
   */
  function resolveAgentId(): string {
    return defaultAgentId();
  }

  /**
   * 启动前置校验：执行 Agent 必须已安装。
   *
   * Nova 不再校验自己的连接配置——各 CLI 直接使用本机配置与登录。
   */
  async function assertAgentReady(): Promise<void> {
    const agentId = resolveAgentId();
    const provider = getProvider(agentId);
    if (!provider) {
      throw new Error(t("workflows.runner.agentNotFound", { agentId }));
    }
    const status = await provider.detect().catch(() => ({ installed: false }));
    if (!status.installed) {
      throw new Error(
        t("workflows.runner.agentNotInstalled", {
          name: provider.manifest.displayName,
        }),
      );
    }
  }

  function waitApproval(
    active: ActiveRun,
    nodeRunId: string,
  ): Promise<ApprovalDecision> {
    // 运行已在取消 / 收尾：不再注册新的审批等待，直接按取消返回
    if (active.canceled || active.stopping) {
      return Promise.resolve({ action: "cancel", note: "" });
    }
    return approvalGate.wait(active.approvals, active.id, nodeRunId);
  }

  /** 终止本次运行中所有正在执行的节点会话 */
  function abortSessions(active: ActiveRun): void {
    for (const sessionId of active.sessions) {
      deps.service.abort(sessionId);
    }
  }

  /** 结束所有等待中的审批，让它们从 waitApproval 正常返回 */
  function cancelApprovals(active: ActiveRun): void {
    approvalGate.cancelAll(active.approvals);
  }

  function settleApproval(
    active: ActiveRun,
    nodeRunId: string,
    action: "approve" | "reject" | "revise",
    note?: string,
  ): boolean {
    return approvalGate.settle(active.approvals, nodeRunId, action, note);
  }

  async function prepareRunFiles(active: ActiveRun): Promise<void> {
    await ensureArtifactsRoot(active.workspacePath);
    await ensureDir(active.runDir);
    await writeJson(join(active.runDir, "run.json"), {
      id: active.id,
      workflowId: active.workflow.id,
      workflowName: active.workflow.name,
      label: active.label,
      input: active.input,
      workspacePath: active.workspacePath,
      startedAt: Date.now(),
      nodes: active.order.map((node) => ({
        id: node.id,
        name: node.name,
        employeeId: node.config.employeeId,
      })),
    });
  }

  return {
    deps,
    ctx,
    service: deps.service,
    activeRuns,
    locker,
    shutdownStarted: false,
    emitEvent,
    emitAgentEvent: deps.emitAgentEvent,
    waitApproval,
    resolveAgentId,
    assertAgentReady,
    abortSessions,
    cancelApprovals,
    settleApproval,
    prepareRunFiles,
  };
}
