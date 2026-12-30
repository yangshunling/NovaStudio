import { BASE_CHAT_NAME } from "../../agents/chat-identity";
import {
  updateWorkflowNodeRun,
  updateWorkflowRun,
} from "../../db/repositories/workflow-runs";
import type {
  DigitalEmployee,
  WorkflowNode,
} from "../../../shared/types";
import type { ApprovalDecision } from "../approval-gate";
import { t } from "../../i18n";
import {
  ApprovalTimeoutError,
  CanceledError,
  effectiveMaxRevisions,
  restoreRunStatusAfterDecision,
  updateStatus,
} from "./attempt-helpers";
import type {
  ActiveRun,
  AttemptOutcome,
  NodeExecutorDeps,
} from "./types";

/**
 * 人工审核（执行后）：产物已经生成，等人工确认。
 *
 * 返回最终决定：
 * - approve：节点可以完成
 * - reject：产物不合格，终止整条运行
 * - revise：带着评审意见在同一会话里再执行一轮
 *
 * 请求修改不写最终 decision，避免被当成「已审核」；
 * 哪些轮次改过由 approval_decided 事件和 attempts 记录还原。
 */
export async function reviewNodeOutput(
  deps: NodeExecutorDeps,
  active: ActiveRun,
  node: WorkflowNode,
  employee: DigitalEmployee | null,
  nodeRunId: string,
  attempt: number,
  round: number,
  outcome: AttemptOutcome,
): Promise<ApprovalDecision> {
  const { ctx } = deps;
  /*
   * 调度层在取消 / 失败时会置 stopping 并 cancelApprovals；并行节点可能
   * 在这之后才走到这里。若不在这里刹车，会重新注册一个没人取消的审批
   * 等待，把运行卡到 30 分钟超时。
   */
  if (active.canceled || active.stopping) throw new CanceledError();
  // 产物先落库：审批界面要能直接读到结果，而不是只有一个任务描述。
  // 同时定格 finishedAt，避免把人工等待的时间算进节点耗时。
  updateStatus(ctx, nodeRunId, "awaiting_approval", {
    attempt,
    round,
    finishedAt: outcome.finishedAt,
    sessionId: outcome.sessionId,
    artifactDir: outcome.attemptDir,
    inputPath: outcome.inputPath,
    outputPath: outcome.outputPath,
    outputSummary: outcome.summary,
  });
  updateWorkflowRun(ctx, active.id, { status: "awaiting_approval" });

  const maxRevisions = effectiveMaxRevisions(node);
  const remainingRevisions = Math.max(0, maxRevisions - (round - 1));
  deps.emitEvent(active.id, nodeRunId, "approval_required", {
    nodeId: node.id,
    nodeName: node.name,
    employeeName: employee?.name ?? BASE_CHAT_NAME,
    taskDetail: node.config.taskDetail,
    attempt,
    round,
    remainingRevisions,
    outputPath: outcome.outputPath,
    summary: outcome.summary,
  });

  const decision = await deps.waitApproval(active, nodeRunId);
  if (decision.action === "cancel" || active.canceled || active.stopping) {
    throw new CanceledError();
  }
  if (decision.action === "timeout") {
    // 超时不是驳回：不写 decision，让这条运行之后还能继续执行
    throw new ApprovalTimeoutError(
      t("workflows.runner.approvalTimeout", {
        name: node.name,
        note: decision.note,
      }),
    );
  }

  deps.emitEvent(active.id, nodeRunId, "approval_decided", {
    nodeId: node.id,
    decision: decision.action,
    note: decision.note,
    attempt,
    round,
  });

  if (decision.action === "revise") {
    // 修改不是最终决定：清空 decision 字段，节点回到 running 等下一轮
    updateWorkflowNodeRun(ctx, nodeRunId, {
      decision: null,
      decisionNote: null,
      decidedAt: null,
    });
    restoreRunStatusAfterDecision(ctx, active, nodeRunId);
    return decision;
  }

  updateWorkflowNodeRun(ctx, nodeRunId, {
    decision: decision.action === "approve" ? "approved" : "rejected",
    decisionNote: decision.note || null,
    decidedAt: Date.now(),
  });
  restoreRunStatusAfterDecision(ctx, active, nodeRunId);
  return decision;
}
