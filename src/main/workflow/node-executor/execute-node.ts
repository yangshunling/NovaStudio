import { updateWorkflowNodeRun } from "../../db/repositories/workflow-runs";
import type { WorkflowNode } from "../../../shared/types";
import { t } from "../../i18n";
import { errorMessage } from "../../../shared/error";
import { runChain } from "./chain-runner";
import {
  CanceledError,
  delay,
  effectiveMaxRetries,
  failedAttempt,
  nodeRunOf,
  updateStatus,
} from "./attempt-helpers";
import {
  RETRY_BASE_MS,
  type ActiveRun,
  type AttemptOutcome,
  type NodeExecutorDeps,
} from "./types";

export async function executeNode(
  deps: NodeExecutorDeps,
  active: ActiveRun,
  node: WorkflowNode,
): Promise<"succeeded" | "skipped" | "failed" | "canceled" | "interrupted"> {
  const { ctx } = deps;
  // employee 为 null 表示节点使用通用助手，按 Agent 全局配置执行
  const employee = node.config.employeeId
    ? (active.employees.get(node.config.employeeId) ?? null)
    : null;
  if (node.config.employeeId && !employee) {
    throw new Error(
          t("workflows.runner.employeeMissing", { name: node.name }),
        );
  }

  const initial = nodeRunOf(ctx, active, node.id);
  updateStatus(ctx, initial.id, "running", {
    startedAt: Date.now(),
    error: null,
    round: 1,
  });
  deps.emitEvent(active.id, initial.id, "node_status", {
    nodeId: node.id,
    nodeName: node.name,
    status: "running",
    round: 1,
  });

  const maxRetries = effectiveMaxRetries(node);
  let attempt = initial.attempt || 1;
  /**
   * 本次执行内的重试次数。
   *
   * attempt 是运行记录里的累计编号（续跑会从历史最大 attempt 继续递增），
   * 不能直接拿它和 maxRetries 比较 —— 否则续跑后 attempt 恒大于配置值，
   * 一次都不会重试。重试预算按「本次执行」重新计数。
   */
  let retriesUsed = 0;
  let lastError = "";

  while (true) {
    if (active.canceled || active.stopping) throw new CanceledError();

    if (!lastError) {
      // 重试时以本轮实际开始时间为准：否则 startedAt 会一直停在首轮，
      // 把等待重试的时间也算进节点耗时
      const attemptStartedAt = Date.now();
      updateStatus(ctx, initial.id, "running", {
        attempt,
        round: 1,
        startedAt: attemptStartedAt,
        finishedAt: null,
        error: null,
      });
      deps.emitEvent(active.id, initial.id, "node_status", {
        nodeId: node.id,
        nodeName: node.name,
        status: "running",
        attempt,
        round: 1,
      });

      // 一次「执行尝试」包含初次执行与后续的人工要求修改；
      // 执行失败重试才会开新的 attempt / 新会话。
      let outcome: AttemptOutcome;
      try {
        outcome = await runChain(deps, active, node, employee, attempt);
      } catch (err) {
        if (err instanceof CanceledError) throw err;
        // 建目录 / 快照准备等异常同样走节点失败流程，触发重试 / 跳过策略
        const current = nodeRunOf(ctx, active, node.id);
        outcome = await failedAttempt(
          errorMessage(err),
          false,
          current.sessionId ?? null,
          current.artifactDir ?? "",
          current.inputPath ?? "",
          current.outputPath ?? "",
          current.round || 1,
        );
      }

      if (outcome.ok) {
        updateStatus(ctx, initial.id, "succeeded", {
          attempt,
          round: outcome.round,
          startedAt: attemptStartedAt,
          finishedAt: outcome.finishedAt,
          error: null,
          sessionId: outcome.sessionId,
          artifactDir: outcome.attemptDir,
          inputPath: outcome.inputPath,
          outputPath: outcome.outputPath,
          outputSummary: outcome.summary,
        });
        deps.emitEvent(active.id, initial.id, "node_finished", {
          nodeId: node.id,
          nodeName: node.name,
          status: "succeeded",
          attempt,
          round: outcome.round,
          sessionId: outcome.sessionId,
          outputPath: outcome.outputPath,
        });
        return "succeeded";
      }

      if (outcome.interrupted) {
        /*
         * 没人来审核：按「中断」收尾，节点置为 canceled 而不是 failed。
         * 这样运行记录仍可续跑，用户回来确认后不会被迫从头重跑。
         */
        updateStatus(ctx, initial.id, "canceled", {
          attempt,
          round: outcome.round,
          finishedAt: outcome.finishedAt,
          error: outcome.error,
          sessionId: outcome.sessionId,
          artifactDir: outcome.attemptDir,
          inputPath: outcome.inputPath,
          outputPath: outcome.outputPath,
          outputSummary: outcome.summary,
        });
        deps.emitEvent(active.id, initial.id, "node_finished", {
          nodeId: node.id,
          nodeName: node.name,
          status: "canceled",
          attempt,
          round: outcome.round,
          error: outcome.error,
        });
        return "interrupted";
      }

      if (outcome.rejected) {
        // 人工驳回 / 修改轮数耗尽：直接终止整条运行，不走失败重试策略
        updateStatus(ctx, initial.id, "failed", {
          attempt,
          round: outcome.round,
          finishedAt: outcome.finishedAt,
          error: outcome.error,
          sessionId: outcome.sessionId,
          artifactDir: outcome.attemptDir,
          inputPath: outcome.inputPath,
          outputPath: outcome.outputPath,
          outputSummary: outcome.summary,
        });
        deps.emitEvent(active.id, initial.id, "node_finished", {
          nodeId: node.id,
          nodeName: node.name,
          status: "failed",
          attempt,
          round: outcome.round,
          error: outcome.error,
        });
        return "failed";
      }

      if (outcome.canceled) throw new CanceledError();
      lastError = outcome.error || t("workflows.runner.nodeFailed");
    }

    // ---- 失败处理 ----
    updateStatus(ctx, initial.id, "failed", {
      attempt,
      round: nodeRunOf(ctx, active, node.id).round,
      error: lastError,
    });

    // 执行失败按重试策略处理；人工驳回 / 修改耗尽在上面已直接终止
    if (retriesUsed < maxRetries) {
      retriesUsed += 1;
      updateStatus(ctx, initial.id, "retrying", {
        attempt,
        round: nodeRunOf(ctx, active, node.id).round,
        error: lastError,
      });
      deps.emitEvent(active.id, initial.id, "node_retry", {
        nodeId: node.id,
        nodeName: node.name,
        attempt,
        round: nodeRunOf(ctx, active, node.id).round,
        maxRetries,
        error: lastError,
      });
      // 退避按「本次执行的第几次重试」计算，而不是累计 attempt
      await delay(active, RETRY_BASE_MS * retriesUsed);
      attempt += 1;
      // 必须清空上一轮错误，否则下一轮会跳过执行（只重试等待、不真正运行）
      lastError = "";
      updateWorkflowNodeRun(ctx, initial.id, { attempt, round: 1, error: null });
      continue;
    }

    const finishedAt = Date.now();
    if (node.config.failureStrategy === "skip") {
      updateStatus(ctx, initial.id, "skipped", {
        attempt,
        round: nodeRunOf(ctx, active, node.id).round,
        finishedAt,
        error: lastError,
      });
      deps.emitEvent(active.id, initial.id, "node_finished", {
        nodeId: node.id,
        nodeName: node.name,
        status: "skipped",
        attempt,
        round: nodeRunOf(ctx, active, node.id).round,
        error: lastError,
      });
      return "skipped";
    }

    updateStatus(ctx, initial.id, "failed", {
      attempt,
      round: nodeRunOf(ctx, active, node.id).round,
      finishedAt,
      error: lastError,
    });
    deps.emitEvent(active.id, initial.id, "node_finished", {
      nodeId: node.id,
      nodeName: node.name,
      status: "failed",
      attempt,
      round: nodeRunOf(ctx, active, node.id).round,
      error: lastError,
    });
    return "failed";
  }
}
