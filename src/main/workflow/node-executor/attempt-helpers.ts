import { clamp } from "../../../shared/math";
import type { DbContext } from "../../db/context";
import {
  getWorkflowNodeRun,
  getWorkflowRun,
  listWorkflowNodeRuns,
  updateWorkflowNodeRun,
  updateWorkflowRun,
} from "../../db/repositories/workflow-runs";
import type {
  WorkflowNode,
  WorkflowNodeRun,
  WorkflowNodeRunStatus,
} from "../../../shared/types";
import { writeText } from "../artifacts";
import { t } from "../../i18n";
import type { ActiveRun, AttemptOutcome } from "./types";

/**
 * 节点实际生效的自动重试次数。
 * 数据可能来自旧版本或外部导入，不能信任 UI 的 1-5 限制。
 */
export function effectiveMaxRetries(node: WorkflowNode): number {
  if (node.config.failureStrategy !== "retry") return 0;
  const raw = Number(node.config.maxRetries);
  if (!Number.isFinite(raw)) return 1;
  return clamp(Math.round(raw), 1, 5);
}

/**
 * 人工审核允许的「要求修改」轮数。
 * 旧数据没有该字段时默认 1 轮；范围 0-3，0 表示只能通过 / 驳回。
 */
export function effectiveMaxRevisions(node: WorkflowNode): number {
  const raw = Number(node.config.maxRevisions);
  if (!Number.isFinite(raw)) return 1;
  return clamp(Math.round(raw), 0, 3);
}

export class CanceledError extends Error {
  constructor() {
    super(t("workflows.runner.runCanceled"));
    this.name = "CanceledError";
  }
}

/**
 * 等待人工审核超时。
 *
 * 必须与 CanceledError / 普通失败区分开：运行应记为 interrupted（可续跑），
 * 而不是写成「人工驳回」——那会让 resume 永久拒绝这条运行。
 */
export class ApprovalTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalTimeoutError";
  }
}

export function updateStatus(
  ctx: DbContext,
  nodeRunId: string,
  status: WorkflowNodeRunStatus,
  extra: Parameters<typeof updateWorkflowNodeRun>[2] = {},
): void {
  updateWorkflowNodeRun(ctx, nodeRunId, { status, ...extra });
}

export function nodeRunOf(
  ctx: DbContext,
  active: ActiveRun,
  nodeId: string,
): WorkflowNodeRun {
  const current = getWorkflowNodeRun(ctx, active.nodeRuns.get(nodeId)!.id);
  if (!current) {
    throw new Error(t("workflows.runner.nodeRunNotFound", { nodeId }));
  }
  active.nodeRuns.set(nodeId, current);
  return current;
}

export async function failedAttempt(
  error: string,
  canceled: boolean,
  sessionId: string | null,
  attemptDir: string,
  inputPath: string,
  outputPath: string,
  round: number,
  finishedAt = Date.now(),
): Promise<AttemptOutcome> {
  // 失败也留一份结果文件：用户点开产物目录能看到失败原因，
  // 而不是只有一个空目录或空文件
  if (outputPath) {
    await writeText(
      outputPath,
      t("workflows.runner.executionFailed", { error }),
    ).catch(() => {});
  }
  return {
    ok: false,
    canceled,
    error,
    round,
    finishedAt,
    sessionId,
    attemptDir,
    inputPath,
    outputPath,
    summary: "",
  };
}

/**
 * 并行分支可能还有别的节点在等审核：run 状态不能简单切回 running。
 * 运行可能已被取消 / 终止，也不能被一次迟到的审批回翻。
 */
export function restoreRunStatusAfterDecision(
  ctx: DbContext,
  active: ActiveRun,
  nodeRunId: string,
): void {
  const stillAwaiting =
    active.approvals.size > 0 ||
    listWorkflowNodeRuns(ctx, active.id)
      .some(
        (item) => item.id !== nodeRunId && item.status === "awaiting_approval",
      );
  if (stillAwaiting) {
    updateWorkflowRun(ctx, active.id, { status: "awaiting_approval" });
    return;
  }
  const run = getWorkflowRun(ctx, active.id);
  if (run?.status === "awaiting_approval") {
    updateWorkflowRun(ctx, active.id, { status: "running" });
  }
}

// 提示词构建集中在 ../prompts.ts，节点执行器只负责调用。
export async function delay(active: ActiveRun, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (active.canceled || active.stopping) throw new CanceledError();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
