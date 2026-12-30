/**
 * DAG 调度主循环
 *
 * 从 createWorkflowRunner 中拆出：按前置节点终态调度就绪节点、控制并发上限、
 * 汇总失败 / 中断 / 取消结果并在收尾时中断其它并行节点。
 */

import { errorMessage } from "../../../shared/error";
import { t } from "../../i18n";
import type { WorkflowNode } from "../../../shared/types";
import { nodeRunOf, type ActiveRun } from "../node-executor";
import { finish } from "./control";
import { MAX_PARALLEL_NODES } from "./normalize";
import type { RunnerRuntime } from "./runtime";

/**
 * DAG 调度：节点在前置节点全部进入终态后启动，独立分支并行执行。
 *
 * - 汇合语义是 AND：所有直接前驱都完成后才执行；
 * - skipped 也算终态，下游继续执行（并在提示词里看到“已跳过”）；
 * - 失败策略 stop / retry 耗尽会终止整个运行，并中断其它并行节点；
 * - 并发上限 MAX_PARALLEL_NODES，避免一次拉起过多 Agent 进程。
 */
export async function execute(
  runtime: RunnerRuntime,
  active: ActiveRun,
): Promise<void> {
  const done = new Set<string>(active.seededDone);
  const remaining = new Set(active.executionOrder.map((node) => node.id));
  const running = new Map<
    string,
    Promise<{
      node: WorkflowNode;
      outcome?:
        | "succeeded"
        | "skipped"
        | "failed"
        | "canceled"
        | "interrupted";
      error?: string;
    }>
  >();
  let failedError: string | null = null;
  /** 审核超时导致的中断原因：优先于普通失败展示 */
  let interruptedError: string | null = null;

  const launch = (node: WorkflowNode) => {
    /*
     * 注意：这里不要在 promise 的 finally 里把自己从 running 删除。
     * 两个并行节点可能在同一微任务批次完成；先完成的那个如果立刻摘掉，
     * 下一个 race 就看不到它的结果，remaining 还在，会导致重复启动。
     * 由主循环处理完结果后再删除。
     */
    const task = runtime.nodeExecutor.executeNode(active, node)
      .then((outcome) => ({ node, outcome }))
      .catch((err) => ({ node, error: errorMessage(err) }));
    running.set(node.id, task);
  };

  try {
    while (remaining.size > 0 || running.size > 0) {
      if (active.canceled) break;

      if (!failedError) {
        for (const node of active.executionOrder) {
          if (running.size >= MAX_PARALLEL_NODES) break;
          if (!remaining.has(node.id) || running.has(node.id)) continue;
          const predecessors = active.predecessors.get(node.id) ?? [];
          if (!predecessors.every((id) => done.has(id))) continue;
          launch(node);
        }
      }

      if (running.size === 0) {
        if (failedError || active.canceled) break;
        // 还有节点没执行，但没有任何节点就绪：图 / 运行快照不一致
        failedError = t("workflows.runner.scheduleStuck");
        break;
      }

      const settled = await Promise.race(running.values());
      running.delete(settled.node.id);
      if (settled.error) {
        if (active.canceled) break;
        failedError = settled.error;
        break;
      }

      const outcome = settled.outcome!;
      done.add(settled.node.id);
      remaining.delete(settled.node.id);

      if (outcome === "failed") {
        failedError = nodeFailureMessage(runtime, active, settled.node);
        break;
      }
      if (outcome === "interrupted") {
        /*
         * 人工审核超时：不是失败，运行按「中断」收尾并保留产物，
         * 用户回来审核后可以从这条运行继续。
         */
        interruptedError = nodeFailureMessage(runtime, active, settled.node);
        break;
      }
      if (outcome === "canceled") {
        // executeNode 目前用抛错表达取消；这里兜底，避免误判为成功
        if (!active.canceled) failedError = t("workflows.runner.nodeCanceled");
        break;
      }
    }
  } finally {
    /*
     * 失败停止 / 取消：终止其它并行节点并等它们收尾。
     * 否则 finish 把节点标记为 canceled 之后，它们还可能继续写库。
     */
    if (failedError || interruptedError || active.canceled) {
      active.stopping = true;
      // 等待审核的节点没有子进程，必须主动结束它的 Promise
      runtime.cancelApprovals(active);
      runtime.abortSessions(active);
      await Promise.allSettled([...running.values()]);
      // 兜底：并行节点可能在第一次 cancelApprovals 之后才走到审批门，
      // 这里再清一次，确保不存在遗留的审批等待。
      runtime.cancelApprovals(active);
    }
  }

  if (active.canceled) {
    finish(runtime, active, "canceled");
    return;
  }
  if (interruptedError) {
    // 审核超时：产物已生成，保留为可续跑的中断态，而不是失败
    finish(runtime, active, "interrupted", interruptedError);
    return;
  }
  if (failedError) {
    finish(runtime, active, "failed", failedError);
    return;
  }
  finish(runtime, active, "succeeded");
}

function nodeFailureMessage(
  runtime: RunnerRuntime,
  active: ActiveRun,
  node: WorkflowNode,
): string {
  const nodeRun = nodeRunOf(runtime.ctx, active, node.id);
  return (
    nodeRun.error || t("workflows.runner.nodeFailedNamed", { name: node.name })
  );
}
