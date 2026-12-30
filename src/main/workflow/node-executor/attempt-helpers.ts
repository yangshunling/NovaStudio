import type { DbContext } from "../../db/context";
import {
  getWorkflowNodeRun,
  getWorkflowRun,
  listWorkflowNodeRuns,
  updateWorkflowNodeRun,
  updateWorkflowRun,
} from "../../db/repositories/workflow-runs";
import type {
  WorkflowNodeRun,
  WorkflowNodeRunStatus,
} from "../../../shared/types";
import {
  effectiveMaxRetries,
  effectiveMaxRevisions,
} from "../../../shared/workflow-config";
import { writeText } from "../artifacts";
import { t } from "../../i18n";
import type { ActiveRun, AttemptOutcome } from "./types";

export { effectiveMaxRetries, effectiveMaxRevisions };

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

export interface FailedAttemptInput {
  error: string;
  canceled: boolean;
  sessionId: string | null;
  attemptDir: string;
  inputPath: string;
  outputPath: string;
  round: number;
  /** 本轮结束时间；缺省取当前时刻 */
  finishedAt?: number;
}

export async function failedAttempt(
  input: FailedAttemptInput,
): Promise<AttemptOutcome> {
  const { error, canceled, sessionId, attemptDir, inputPath, outputPath } =
    input;
  const round = input.round;
  const finishedAt = input.finishedAt ?? Date.now();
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
