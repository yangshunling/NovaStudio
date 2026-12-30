import { join } from "path";
import { clearSessionCliRef } from "../../db/repositories/sessions";
import { updateWorkflowNodeRun } from "../../db/repositories/workflow-runs";
import type {
  DigitalEmployee,
  WorkflowNode,
  WorkflowNodeAttemptKind,
} from "../../../shared/types";
import { ensureDir, nodeArtifactDir } from "../artifacts";
import { errorMessage } from "../../../shared/error";
import { t } from "../../i18n";
import { createAttemptChain } from "./attempt-chain";
import {
  ApprovalTimeoutError,
  effectiveMaxRevisions,
  failedAttempt,
  nodeRunOf,
  updateStatus,
} from "./attempt-helpers";
import { reviewNodeOutput } from "./review";
import { runRound } from "./round-runner";
import type {
  ActiveRun,
  AttemptChain,
  AttemptOutcome,
  NodeExecutorDeps,
} from "./types";

/**
 * 一次执行尝试的完整链路：初次执行 + 人工审核 + 要求修改。
 *
 * - 执行失败：直接返回，交给外层按失败策略处理（通常会开新 attempt）
 * - 人工审核通过：返回成功
 * - 要求修改：复用同一会话，round+1 再跑一轮
 * - 驳回 / 修改轮数耗尽：标记 rejected，外层直接终止节点
 */
export async function runChain(
  deps: NodeExecutorDeps,
  active: ActiveRun,
  node: WorkflowNode,
  employee: DigitalEmployee | null,
  attempt: number,
): Promise<AttemptOutcome> {
  const { ctx } = deps;
  const nodeRun = nodeRunOf(ctx, active, node.id);
  let chain: AttemptChain | null = null;
  let lastOutcome: AttemptOutcome | null = null;
  let lastFinishedAt = Date.now();

  try {
    try {
      chain = await createAttemptChain(deps, active, node, employee, attempt);
    } catch (err) {
      // 投影 / 会话创建失败：仍然按节点失败处理，让失败策略生效
      const attemptDir = nodeArtifactDir(
        active.runDir,
        node,
        active.order.findIndex((item) => item.id === node.id),
        attempt,
        1,
      );
      await ensureDir(attemptDir);
      return failedAttempt({
        error: errorMessage(err),
        canceled: false,
        sessionId: null,
        attemptDir,
        inputPath: join(attemptDir, "execution.md"),
        outputPath: join(attemptDir, "result.md"),
        round: 1,
      });
    }

    let round = 1;
    let kind: WorkflowNodeAttemptKind = attempt > 1 ? "retry" : "initial";
    let feedback = "";

    while (true) {
      const outcome = await runRound(
        deps,
        active,
        node,
        employee,
        chain,
        round,
        kind,
        feedback,
      );
      lastOutcome = outcome;
      lastFinishedAt = outcome.finishedAt;

      if (!outcome.ok) return outcome;
      if (node.config.reviewMode !== "manual") return outcome;

      const decision = await reviewNodeOutput(
        deps,
        active,
        node,
        employee,
        nodeRun.id,
        attempt,
        round,
        outcome,
      );

      if (decision.action === "approve") return outcome;

      if (decision.action === "reject") {
        const reason = decision.note
          ? t("workflows.runner.rejectedWithNote", { note: decision.note })
          : t("workflows.runner.rejected");
        deps.emitEvent(active.id, nodeRun.id, "log", {
          level: "warning",
          message: t("workflows.runner.reasonTerminated", { reason }),
          attempt,
          round,
        });
        return {
          ...outcome,
          ok: false,
          rejected: true,
          error: reason,
          finishedAt: lastFinishedAt,
        };
      }

      // ---- 要求修改：复用同一会话与配置目录，开始下一轮 ----
      const maxRevisions = effectiveMaxRevisions(node);
      if (round - 1 >= maxRevisions) {
        const reason = t("workflows.runner.maxRevisionsTerminated", {
          maxRevisions,
        });
        // 与人工驳回一致：终止后不允许再通过「继续运行」绕过轮数限制
        updateWorkflowNodeRun(ctx, nodeRun.id, {
          decision: "rejected",
          decisionNote: t("workflows.runner.maxRevisionsReached", {
            maxRevisions,
          }),
          decidedAt: Date.now(),
        });
        deps.emitEvent(active.id, nodeRun.id, "log", {
          level: "warning",
          message: reason,
          attempt,
          round,
        });
        return {
          ...outcome,
          ok: false,
          rejected: true,
          error: reason,
          finishedAt: lastFinishedAt,
        };
      }

      round += 1;
      kind = "revise";
      feedback = decision.note;
      updateWorkflowNodeRun(ctx, nodeRun.id, {
        attempt,
        round,
        error: null,
        finishedAt: null,
      });
      updateStatus(ctx, nodeRun.id, "running", {
        attempt,
        round,
        startedAt: Date.now(),
        finishedAt: null,
        error: null,
      });
      deps.emitEvent(active.id, nodeRun.id, "node_status", {
        nodeId: node.id,
        nodeName: node.name,
        status: "running",
        attempt,
        round,
      });
    }
  } catch (err) {
    if (err instanceof ApprovalTimeoutError) {
      // 没人审核：按中断处理，保留产物，运行可续跑
      if (lastOutcome) {
        return {
          ...lastOutcome,
          ok: false,
          interrupted: true,
          error: err.message,
          finishedAt: lastOutcome.finishedAt,
        };
      }
      return failedAttempt({
        error: err.message,
        canceled: false,
        sessionId: null,
        attemptDir: "",
        inputPath: "",
        outputPath: "",
        round: 1,
        finishedAt: lastFinishedAt,
      });
    }
    throw err;
  } finally {
    if (chain) {
      active.sessions.delete(chain.sessionId);
      /*
       * 工作流不保留 CLI 会话文件：运行详情统一从 messages 表回放，
       * JSONL 只在同一 attempt 的多轮修正期间用于 --resume。
       * 这里删除本次会话的 CLI 文件；员工常驻目录本身继续保留。
       * releaseSession 会等进程真正退出后再删，避免 Windows 文件占用。
       */
      try {
        await deps.service.releaseSession(chain.sessionId);
        clearSessionCliRef(ctx, chain.sessionId);
      } catch {
        // 退出竞态下清理失败不影响节点结果；残留引用由启动清理兜底
      }
    }
  }
}
