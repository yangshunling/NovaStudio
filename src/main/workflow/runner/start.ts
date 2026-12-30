/**
 * 工作流运行启动
 *
 * 从 createWorkflowRunner 中拆出：校验、员工快照、图校验、运行记录与
 * 节点记录落库、挂载活跃运行并启动后台执行链。
 */

import { randomUUID } from "crypto";
import { existsSync } from "fs";
import { notifyActivityChanged } from "../../lifecycle/activity";
import { listDigitalEmployees } from "../../db/repositories/employees";
import { getProject } from "../../db/repositories/projects";
import {
  createWorkflowNodeRun,
  createWorkflowRun,
  getWorkflowRun,
  getWorkflowRunLabelBase,
  listWorkflowNodeRuns,
  updateWorkflowNodeRun,
  updateWorkflowRun,
} from "../../db/repositories/workflow-runs";
import { getWorkflow } from "../../db/repositories/workflows";
import {
  GraphValidationError,
  validateGraph,
} from "../../../shared/workflow-graph";
import { errorMessage } from "../../../shared/error";
import { getMainLocale, t } from "../../i18n";
import { createRunArtifactDir } from "../artifacts";
import { effectiveMaxRetries, type ActiveRun } from "../node-executor";
import type { WorkflowRun, WorkflowRunSource } from "../../../shared/types";
import { finish } from "./control";
import { normalizeRunInput, normalizeRunLabel } from "./normalize";
import type { RunnerRuntime } from "./runtime";
import { execute } from "./schedule";

export async function start(
  runtime: RunnerRuntime,
  workflowId: string,
  options: {
    source?: WorkflowRunSource;
    triggerId?: string | null;
    label?: string;
    input?: string;
    /** 重跑来源运行 id：主进程据此生成带后缀的实例标识并继承基础标识 */
    rerunOf?: string;
  } = {},
): Promise<WorkflowRun> {
  const { ctx, locker, activeRuns } = runtime;
  if (runtime.shutdownStarted) {
    throw new Error(t("workflows.runner.shutdownStart"));
  }
  const workflow = getWorkflow(ctx, workflowId);
  if (!workflow) throw new Error(t("workflows.runner.workflowNotFound"));
  const source = options.source ?? "manual";
  const rerunBase =
    options.rerunOf !== undefined
      ? getWorkflowRunLabelBase(ctx, options.rerunOf)
      : undefined;
  const { label, labelBase } = normalizeRunLabel(
    options.label,
    source,
    options.rerunOf !== undefined ? { baseLabel: rerunBase ?? null } : undefined,
  );
  const input = normalizeRunInput(options.input);

  const workspace = getProject(ctx, workflow.workspaceId);
  if (!workspace) {
    throw new Error(t("workflows.runner.workspaceMissingForWorkflow"));
  }
  if (!workspace.cwd || !existsSync(workspace.cwd)) {
    throw new Error(
      t("workflows.runner.workspaceDirMissing", {
        path: workspace.cwd || t("workflows.runner.emptyPath"),
      }),
    );
  }
  locker.assertCanStart(workspace.id, workflow.id);

  const runId = randomUUID();
  // 同步占位：后面的 await 期间，并发计数已包含本次启动，不会超额
  locker.reserve(runId, workspace.id, workflow.id);

  let runCreated = false;
  let activeAttached = false;
  try {
    // 先确认执行 Agent 已安装，再创建运行记录；
    // 否则用户会看到一条注定失败的运行记录，排查成本更高。
    await runtime.assertAgentReady();
    // 校验期间应用可能已开始退出：不能再挂一条新的运行
    if (runtime.shutdownStarted) {
      throw new Error(t("workflows.runner.shutdownStart"));
    }

    /*
     * 员工快照必须放在最后一个 await 之后：
     * 从这里到节点记录创建完成为止不再让出事件循环，
     * 校验过的员工就不可能在校验与写入之间被删除。
     */
    const employees = new Map(
      listDigitalEmployees(ctx).map((employee) => [employee.id, employee]),
    );

    let validated;
    try {
      validated = validateGraph(workflow.graph, employees, getMainLocale());
    } catch (err) {
      if (err instanceof GraphValidationError) {
        throw new Error(err.message);
      }
      throw err;
    }

    const runDir = createRunArtifactDir(workspace.cwd, workflow.id, runId);
    const now = Date.now();
    createWorkflowRun(ctx, {
      id: runId,
      workflowId: workflow.id,
      workspaceId: workspace.id,
      workflowName: workflow.name,
      workspacePath: workspace.cwd,
      graph: workflow.graph,
      artifactDir: runDir,
      status: "running",
      source,
      triggerId: options.triggerId ?? null,
      label,
      labelBase,
      input,
      startedAt: now,
      createdAt: now,
    });
    runCreated = true;

    for (const node of validated.order) {
      // employeeId 为空表示通用助手：节点运行记录不绑定员工
      const employee = node.config.employeeId
        ? employees.get(node.config.employeeId)
        : undefined;
      if (node.config.employeeId && !employee) {
        throw new Error(
          t("workflows.runner.employeeMissing", { name: node.name }),
        );
      }
      createWorkflowNodeRun(ctx, {
        id: randomUUID(),
        runId,
        nodeId: node.id,
        nodeName: node.name,
        nodeType: node.type,
        employeeId: employee?.id ?? null,
        employeeName: employee?.name ?? null,
        agentId: runtime.resolveAgentId(),
        status: "pending",
        attempt: 1,
        maxRetries: effectiveMaxRetries(node),
      });
    }

    const active: ActiveRun = {
      id: runId,
      workflow,
      workspaceId: workspace.id,
      workspacePath: workspace.cwd,
      runDir,
      label,
      input,
      order: validated.order,
      executionOrder: validated.order,
      seededDone: new Set(),
      predecessors: validated.predecessors,
      employees,
      nodeRuns: new Map(
        listWorkflowNodeRuns(ctx, runId)
          .map((nodeRun) => [nodeRun.nodeId, nodeRun] as const),
      ),
      canceled: false,
      stopping: false,
      sessions: new Set(),
      approvals: new Map(),
      live: new Map(),
    };
    activeRuns.set(runId, active);
    notifyActivityChanged();
    activeAttached = true;

    runtime.emitEvent(runId, null, "run_started", {
      workflowId: workflow.id,
      workflowName: workflow.name,
      label,
      hasInput: input !== null,
      workspacePath: workspace.cwd,
      artifactDir: runDir,
      nodeCount: validated.order.length,
    });

    // 图校验的警告不阻断运行，但必须留下记录：分支串行、空任务详情等
    for (const message of validated.warnings) {
      runtime.emitEvent(runId, null, "log", {
        level: "warning",
        message,
        source: "graph",
      });
    }

    const run = getWorkflowRun(ctx, runId)!;

    const task = runtime.prepareRunFiles(active).then(() => execute(runtime, active)).catch((err) => {
      finish(runtime, active, "failed", errorMessage(err));
    });
    active.task = task;
    void task;

    return run;
  } catch (err) {
    // 运行记录已经创建、但启动流程失败：必须落一个终态，
    // 否则这条记录会永远停在“运行中”。
    if (activeAttached) {
      activeRuns.delete(runId);
      notifyActivityChanged();
    }
    if (runCreated) failStartupRun(runtime, runId, errorMessage(err));
    throw err;
  } finally {
    locker.releaseReservation(runId);
  }
}

/** 启动阶段失败后的收尾：运行记录置为失败，未执行的节点标记取消 */
function failStartupRun(runtime: RunnerRuntime, runId: string, error: string): void {
  try {
    const finishedAt = Date.now();
    updateWorkflowRun(runtime.ctx, runId, {
      status: "failed",
      error,
      finishedAt,
    });
    for (const nodeRun of listWorkflowNodeRuns(runtime.ctx, runId)) {
      if (nodeRun.status === "pending" || nodeRun.status === "running") {
        updateWorkflowNodeRun(runtime.ctx, nodeRun.id, {
          status: "canceled",
          finishedAt,
        });
      }
    }
    runtime.emitEvent(runId, null, "run_finished", { status: "failed", error });
    const finished = getWorkflowRun(runtime.ctx, runId);
    if (finished) runtime.deps.onRunFinished?.(finished);
  } catch {
    // 收尾失败（例如数据库已关闭）不能掩盖真正的启动错误
  }
}
