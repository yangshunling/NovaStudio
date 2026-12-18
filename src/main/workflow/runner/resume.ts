/**
 * 工作流运行续跑
 *
 * 从 createWorkflowRunner 中拆出：在同一个运行里从目标节点及其下游重新执行，
 * 并把未成功完成的上游补进执行集合，避免汇合节点拿到取消态的上游。
 */

import { existsSync } from "fs";
import { notifyActivityChanged } from "../../lifecycle/activity";
import { listDigitalEmployees } from "../../db/repositories/employees";
import { getProject } from "../../db/repositories/projects";
import {
  getWorkflowRun,
  listWorkflowNodeAttempts,
  listWorkflowNodeRuns,
  updateWorkflowNodeRun,
  updateWorkflowRun,
} from "../../db/repositories/workflow-runs";
import { getWorkflow } from "../../db/repositories/workflows";
import { validateGraph } from "../../../shared/workflow-graph";
import { errorMessage } from "../../../shared/error";
import { getMainLocale, t } from "../../i18n";
import type { WorkflowRun } from "../../../shared/types";
import type { ActiveRun } from "../node-executor";
import { finish } from "./control";
import type { RunnerRuntime } from "./runtime";
import { execute } from "./schedule";

/**
 * 续跑：在同一个运行里，从指定节点（默认第一个失败节点）重新执行
 * 该节点及其全部下游。上游节点保留原有输出，下游直接复用。
 */
export async function resume(
  runtime: RunnerRuntime,
  runId: string,
  nodeRunId?: string,
): Promise<WorkflowRun> {
  const { ctx, locker, activeRuns } = runtime;
  if (runtime.shutdownStarted) {
    throw new Error(t("workflows.runner.shutdownResume"));
  }
  const run = getWorkflowRun(ctx, runId);
  if (!run) throw new Error(t("workflows.runner.runNotFound"));
  // 执行中 / 启动校验中 / 删除中的运行都不允许再次续跑
  if (locker.isRunBusy(runId)) {
    throw new Error(t("workflows.runner.runBusyOrDeleting"));
  }
  if (run.status === "running" || run.status === "awaiting_approval") {
    throw new Error(t("workflows.runner.runBusyWait"));
  }

  const workflow = getWorkflow(ctx, run.workflowId);
  if (!workflow) throw new Error(t("workflows.runner.workflowNotFound"));
  const workspace = getProject(ctx, run.workspaceId);
  if (!workspace?.cwd || !existsSync(workspace.cwd)) {
    throw new Error(
      t("workflows.runner.workspaceDirMissing", {
        path: workspace?.cwd || t("workflows.runner.emptyPath"),
      }),
    );
  }
  locker.assertCanStart(workspace.id, workflow.id);

  const nodeRuns = listWorkflowNodeRuns(ctx, runId);
  // 人工审核驳回意味着产物本身不合格，重跑没有意义：整条运行就此终止
  const rejectedNode = nodeRuns.find((item) => item.decision === "rejected");
  if (rejectedNode) {
    throw new Error(
      t("workflows.runner.rejectedCannotResume", {
        name: rejectedNode.nodeName,
      }),
    );
  }
  const target = nodeRunId
    ? nodeRuns.find((item) => item.id === nodeRunId)
    : (nodeRuns.find((item) => item.status === "failed") ??
      nodeRuns.find(
        (item) => item.status === "canceled" || item.status === "skipped",
      ));
  if (!target) throw new Error(t("workflows.runner.noResumableNode"));
  if (target.nodeType !== "employee") {
    throw new Error(t("workflows.runner.resumeFromEmployeeOnly"));
  }

  locker.reserve(runId, workspace.id, workflow.id);

  let active: ActiveRun | null = null;
  try {
    await runtime.assertAgentReady();
    if (runtime.shutdownStarted) {
      throw new Error(t("workflows.runner.shutdownResume"));
    }

    const employees = new Map(
      listDigitalEmployees(ctx).map((employee) => [employee.id, employee]),
    );
    const validated = validateGraph(run.graph, employees, getMainLocale());

    // target 及其全部下游
    const outgoing = new Map<string, string[]>();
    for (const node of run.graph.nodes) outgoing.set(node.id, []);
    for (const edge of run.graph.edges) {
      outgoing.get(edge.source)?.push(edge.target);
    }
    const descendants = new Set<string>();
    const stack = [target.nodeId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (descendants.has(id)) continue;
      descendants.add(id);
      for (const next of outgoing.get(id) ?? []) stack.push(next);
    }

    /*
     * 除了目标节点及其下游，还要把「没有成功完成的上游」补进执行集合。
     * 例如并行分支 A/B 汇合到 C，A 失败导致 B 被取消；从 A 续跑时，
     * B 也必须重跑，否则 C 会拿到一个 canceled 的上游。
     */
    const executionIds = new Set(descendants);
    const queue = [...descendants];
    const statusByNode = new Map(
      nodeRuns.map((item) => [item.nodeId, item.status] as const),
    );
    while (queue.length > 0) {
      const id = queue.shift()!;
      for (const predecessorId of validated.predecessors.get(id) ?? []) {
        if (executionIds.has(predecessorId)) continue;
        const status = statusByNode.get(predecessorId);
        if (status === "succeeded" || status === "skipped") continue;
        executionIds.add(predecessorId);
        queue.push(predecessorId);
      }
    }

    const executionOrder = validated.order.filter((node) =>
      executionIds.has(node.id),
    );
    if (executionOrder.length === 0) {
      throw new Error(t("workflows.runner.noDownstreamNodes"));
    }
    const seededDone = new Set(
      validated.order
        .filter((node) => !executionIds.has(node.id))
        .map((node) => node.id),
    );

    // 重置本次要执行的节点；历次尝试记录保留在 workflow_node_attempts
    for (const node of executionOrder) {
      const nodeRun = nodeRuns.find((item) => item.nodeId === node.id);
      if (!nodeRun) continue;
      const attempts = listWorkflowNodeAttempts(ctx, nodeRun.id);
      const nextAttempt =
        Math.max(0, ...attempts.map((attempt) => attempt.attempt)) + 1;
      updateWorkflowNodeRun(ctx, nodeRun.id, {
        status: "pending",
        attempt: nextAttempt,
        round: 1,
        sessionId: null,
        artifactDir: null,
        inputPath: null,
        outputPath: null,
        outputSummary: null,
        error: null,
        decision: null,
        decisionNote: null,
        decidedAt: null,
        startedAt: null,
        finishedAt: null,
      });
    }

    // 先取好节点快照，再切 run 状态：避免状态已变 running 但 active 未挂上
    const refreshedNodeRuns = new Map(
      listWorkflowNodeRuns(ctx, runId)
        .map((nodeRun) => [nodeRun.nodeId, nodeRun] as const),
    );

    updateWorkflowRun(ctx, runId, {
      status: "running",
      error: null,
      startedAt: Date.now(),
      finishedAt: null,
    });

    active = {
      id: runId,
      workflow: { ...workflow, graph: run.graph },
      workspaceId: workspace.id,
      workspacePath: workspace.cwd,
      runDir: run.artifactDir,
      label: run.label,
      input: run.input,
      order: validated.order,
      executionOrder,
      seededDone,
      predecessors: validated.predecessors,
      employees,
      nodeRuns: refreshedNodeRuns,
      canceled: false,
      stopping: false,
      sessions: new Set(),
      approvals: new Map(),
      live: new Map(),
    };
    activeRuns.set(runId, active);
    notifyActivityChanged();

    runtime.emitEvent(runId, null, "run_started", {
      workflowId: workflow.id,
      workflowName: workflow.name,
      label: run.label,
      hasInput: Boolean(run.input),
      workspacePath: workspace.cwd,
      artifactDir: run.artifactDir,
      nodeCount: executionOrder.length,
      resumed: true,
      fromNodeId: target.nodeId,
      fromNodeName: target.nodeName,
    });
    for (const message of validated.warnings) {
      runtime.emitEvent(runId, null, "log", {
        level: "warning",
        message,
        source: "graph",
      });
    }

    const activeRun = active;
    const task = runtime.prepareRunFiles(activeRun)
      .then(() => execute(runtime, activeRun))
      .catch((err) => finish(runtime, activeRun, "failed", errorMessage(err)));
    activeRun.task = task;
    void task;

    return getWorkflowRun(ctx, runId)!;
  } catch (err) {
    if (active) finish(runtime, active, "failed", errorMessage(err));
    throw err;
  } finally {
    locker.releaseReservation(runId);
  }
}
