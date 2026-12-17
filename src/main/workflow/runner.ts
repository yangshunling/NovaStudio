/**
 * 工作流运行引擎（P0）
 *
 * 模型：工作流是编排器，每个节点是一次独立的数字员工执行。
 * - DAG 调度：节点在前置节点全部进入终态后启动，独立分支并行执行
 *   （并发上限 MAX_PARALLEL_NODES，汇合语义为 AND）
 * - 每节点独立会话；上下文只通过上游节点的输出摘要传递
 * - Claude 节点共用员工的常驻 CLAUDE_CONFIG_DIR（与聊天同一套环境），
 *   MCP 走该员工目录下的 mcp.json
 * - 会话 JSONL 只在同一 attempt 的多轮修正期间需要；attempt 结束后删除，
 *   运行详情统一从 messages 表回放
 *
 * 运行状态全部落库，事件同时推送渲染层；渲染层断线后可重新拉取回放。
 *
 * 本文件保留运行入口与公共 API（start / resume / cancel / approve / shutdown）；
 * 互斥与容量控制见 ./locker.ts，单节点执行链路见 ./node-executor.ts。
 */

import { randomUUID } from "crypto";
import { existsSync } from "fs";
import { join } from "path";
import { getProvider, listProviders } from "../agents/registry";
import { notifyActivityChanged } from "../lifecycle/activity";
import type { AgentService } from "../agents/agent-service";
import type { DbContext } from "../db/context";
import { listDigitalEmployees } from "../db/repositories/employees";
import { getProject } from "../db/repositories/projects";
import { appendWorkflowRunEvent, createWorkflowNodeRun, createWorkflowRun, getWorkflowRun, listWorkflowNodeAttempts, listWorkflowNodeRuns, updateWorkflowNodeRun, updateWorkflowRun } from "../db/repositories/workflow-runs";
import { getWorkflow } from "../db/repositories/workflows";
import {
  type AgentEvent,
  type WorkflowNode,
  type WorkflowRun,
  type WorkflowRunEvent,
  type WorkflowRunEventType,
  type WorkflowRunSource,
  type WorkflowRunStatus,
} from "../../shared/types";
import {
  createRunArtifactDir,
  ensureArtifactsRoot,
  ensureDir,
  writeJson,
} from "./artifacts";
import {
  GraphValidationError,
  validateGraph,
} from "../../shared/workflow-graph";
import { createApprovalGate, type ApprovalDecision } from "./approval-gate";
import { errorMessage } from "../../shared/error";
import { getMainLocale, t } from "../i18n";
import { RunLocker } from "./locker";
import {
  createNodeExecutor,
  effectiveMaxRetries,
  nodeRunOf,
  type ActiveRun,
} from "./node-executor";

export { RunCapacityError, WorkflowBusyError } from "./locker";

/** 单次运行输入的落库上限：防止把整篇文档塞进运行记录 */
const RUN_INPUT_LIMIT = 20_000;
/** 运行实例标识上限 */
const RUN_LABEL_LIMIT = 120;

/** 同一工作流内并行执行的节点数上限。每个节点都是一个独立的 Agent 进程。 */
const MAX_PARALLEL_NODES = 3;


/**
 * 运行实例标识。
 *
 * 用户没填时按来源与时间生成，保证运行列表里至少能区分「哪一次」。
 * 显式传入的标识也要截断，避免被超长文本撑坏列表。
 */
function normalizeRunLabel(
  label: string | undefined,
  source: WorkflowRunSource,
): string {
  const trimmed = label?.trim();
  if (trimmed) return trimmed.slice(0, RUN_LABEL_LIMIT);
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const prefix =
    source === "trigger"
      ? t("workflows.runner.labelTrigger")
      : t("workflows.runner.labelManual");
  return `${prefix} · ${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
}

/** 运行输入：空串等价于没有输入，避免提示词里出现空段落 */
function normalizeRunInput(input: string | undefined): string | null {
  const trimmed = input?.trim();
  return trimmed ? trimmed.slice(0, RUN_INPUT_LIMIT) : null;
}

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

interface WorkflowRunnerDeps {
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

export function createWorkflowRunner(deps: WorkflowRunnerDeps): WorkflowRunner {
  const { ctx } = deps;
  const activeRuns = new Map<string, ActiveRun>();

  /** 互斥与并发名额：reservation / maintenance 锁 / 容量检查 */
  const locker = new RunLocker(ctx, () => activeRuns);

  /** 应用退出后禁止再启动新运行 / 新续跑 */
  let shutdownStarted = false;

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

  /** 单节点执行器：状态机 / 尝试链路 / 审核交互，依赖通过回调注入 */
  const nodeExecutor = createNodeExecutor({
    service: deps.service,
    ctx,
    emitAgentEvent: deps.emitAgentEvent,
    emitEvent,
    resolveAgentId,
    waitApproval,
  });

  // ==========================================================================
  // 启动
  // ==========================================================================

  async function start(
    workflowId: string,
    options: {
      source?: WorkflowRunSource;
      triggerId?: string | null;
      label?: string;
      input?: string;
    } = {},
  ): Promise<WorkflowRun> {
    if (shutdownStarted) {
      throw new Error(t("workflows.runner.shutdownStart"));
    }
    const workflow = getWorkflow(ctx, workflowId);
    if (!workflow) throw new Error(t("workflows.runner.workflowNotFound"));
    const source = options.source ?? "manual";
    const label = normalizeRunLabel(options.label, source);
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
      await assertAgentReady();
      // 校验期间应用可能已开始退出：不能再挂一条新的运行
      if (shutdownStarted) {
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
          throw new Error(err.issues.join("\n"));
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
        input,
        createdAt: now,
      });
      runCreated = true;
      updateWorkflowRun(ctx, runId, { startedAt: now });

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
          agentId: resolveAgentId(),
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

      emitEvent(runId, null, "run_started", {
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
        emitEvent(runId, null, "log", {
          level: "warning",
          message,
          source: "graph",
        });
      }

      const run = getWorkflowRun(ctx, runId)!;

      const task = prepareRunFiles(active).then(() => execute(active)).catch((err) => {
        finish(active, "failed", errorMessage(err));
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
      if (runCreated) failStartupRun(runId, errorMessage(err));
      throw err;
    } finally {
      locker.releaseReservation(runId);
    }
  }

  /** 启动阶段失败后的收尾：运行记录置为失败，未执行的节点标记取消 */
  function failStartupRun(runId: string, error: string): void {
    try {
      const finishedAt = Date.now();
      updateWorkflowRun(ctx, runId, {
        status: "failed",
        error,
        finishedAt,
      });
      for (const nodeRun of listWorkflowNodeRuns(ctx, runId)) {
        if (nodeRun.status === "pending" || nodeRun.status === "running") {
          updateWorkflowNodeRun(ctx, nodeRun.id, {
            status: "canceled",
            finishedAt,
          });
        }
      }
      emitEvent(runId, null, "run_finished", { status: "failed", error });
      const finished = getWorkflowRun(ctx, runId);
      if (finished) deps.onRunFinished?.(finished);
    } catch {
      // 收尾失败（例如数据库已关闭）不能掩盖真正的启动错误
    }
  }

  /**
   * 节点执行使用的 Agent。
   *
   * 当前只有 Claude 一个 provider，节点不再单独选择 Agent。
   * 注册表按 manifest.order 排序，将来新增 provider 时这里需要恢复节点级选择。
   */
  function resolveAgentId(): string {
    const provider = listProviders()[0];
    if (!provider) {
      throw new Error(t("workflows.runner.noAgentRegistered"));
    }
    return provider.manifest.id;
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

  /**
   * 续跑：在同一个运行里，从指定节点（默认第一个失败节点）重新执行
   * 该节点及其全部下游。上游节点保留原有输出，下游直接复用。
   */
  async function resume(
    runId: string,
    nodeRunId?: string,
  ): Promise<WorkflowRun> {
    if (shutdownStarted) {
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
      await assertAgentReady();
      if (shutdownStarted) {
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

      emitEvent(runId, null, "run_started", {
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
        emitEvent(runId, null, "log", {
          level: "warning",
          message,
          source: "graph",
        });
      }

      const activeRun = active;
      const task = prepareRunFiles(activeRun)
        .then(() => execute(activeRun))
        .catch((err) => finish(activeRun, "failed", errorMessage(err)));
      activeRun.task = task;
      void task;

      return getWorkflowRun(ctx, runId)!;
    } catch (err) {
      if (active) finish(active, "failed", errorMessage(err));
      throw err;
    } finally {
      locker.releaseReservation(runId);
    }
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

  // ==========================================================================
  // 主循环
  // ==========================================================================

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

  /**
   * DAG 调度：节点在前置节点全部进入终态后启动，独立分支并行执行。
   *
   * - 汇合语义是 AND：所有直接前驱都完成后才执行；
   * - skipped 也算终态，下游继续执行（并在提示词里看到“已跳过”）；
   * - 失败策略 stop / retry 耗尽会终止整个运行，并中断其它并行节点；
   * - 并发上限 MAX_PARALLEL_NODES，避免一次拉起过多 Agent 进程。
   */
  async function execute(active: ActiveRun): Promise<void> {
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
      const task = nodeExecutor.executeNode(active, node)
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
          failedError = nodeFailureMessage(active, settled.node);
          break;
        }
        if (outcome === "interrupted") {
          /*
           * 人工审核超时：不是失败，运行按「中断」收尾并保留产物，
           * 用户回来审核后可以从这条运行继续。
           */
          interruptedError = nodeFailureMessage(active, settled.node);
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
        cancelApprovals(active);
        abortSessions(active);
        await Promise.allSettled([...running.values()]);
      }
    }

    if (active.canceled) {
      finish(active, "canceled");
      return;
    }
    if (interruptedError) {
      // 审核超时：产物已生成，保留为可续跑的中断态，而不是失败
      finish(active, "interrupted", interruptedError);
      return;
    }
    if (failedError) {
      finish(active, "failed", failedError);
      return;
    }
    finish(active, "succeeded");
  }

  // ==========================================================================
  // 审批 / 取消 / 收尾
  // ==========================================================================

  function waitApproval(
    active: ActiveRun,
    nodeRunId: string,
  ): Promise<ApprovalDecision> {
    return approvalGate.wait(active.approvals, active.id, nodeRunId);
  }

  function approve(
    runId: string,
    nodeRunId: string,
    action: "approve" | "reject" | "revise",
    note?: string,
  ): boolean {
    const active = activeRuns.get(runId);
    if (!active) return false;
    return approvalGate.settle(active.approvals, nodeRunId, action, note);
  }

  function cancel(runId: string): boolean {
    const active = activeRuns.get(runId);
    if (!active) return false;
    active.canceled = true;
    active.stopping = true;
    abortSessions(active);
    cancelApprovals(active);
    return true;
  }

  function finish(
    active: ActiveRun,
    status: WorkflowRunStatus,
    error?: string,
  ): void {
    if (!activeRuns.has(active.id)) return;
    const finishedAt = Date.now();
    updateWorkflowRun(ctx, active.id, {
      status,
      error: error ?? null,
      finishedAt,
    });

    if (status !== "succeeded") {
      for (const nodeRun of listWorkflowNodeRuns(ctx, active.id)) {
        if (
          nodeRun.status === "pending" ||
          nodeRun.status === "running" ||
          nodeRun.status === "awaiting_approval" ||
          nodeRun.status === "retrying"
        ) {
          updateWorkflowNodeRun(ctx, nodeRun.id, {
            status: "canceled",
            finishedAt,
          });
        }
      }
    }

    emitEvent(active.id, null, "run_finished", {
      status,
      error: error ?? null,
    });
    activeRuns.delete(active.id);
    notifyActivityChanged();
    const finished = getWorkflowRun(ctx, active.id);
    if (finished) deps.onRunFinished?.(finished);
  }

  function nodeFailureMessage(active: ActiveRun, node: WorkflowNode): string {
    const nodeRun = nodeRunOf(ctx, active, node.id);
    return (
      nodeRun.error || t("workflows.runner.nodeFailedNamed", { name: node.name })
    );
  }

  function hasActiveRunForWorkflow(workflowId: string): boolean {
    // 包含“正在做启动校验”的占位运行，避免启动瞬间删除工作流
    return locker.workflowBusy(workflowId);
  }

  function hasActiveRunInWorkspace(workspaceId: string): boolean {
    return locker.workspaceBusy(workspaceId);
  }

  /** 某个运行是否正在启动 / 执行 / 删除 */
  function isRunBusy(runId: string): boolean {
    return locker.isRunBusy(runId);
  }

  /** 是否还有活跃工作流（含启动校验中的占位） */
  function hasActiveRuns(): boolean {
    return locker.hasActiveRuns();
  }

  /**
   * 活跃运行是否仍引用该员工。
   *
   * 用运行启动时的图快照判断：即使运行期间用户把节点上的员工改掉，
   * 删除操作也不能绕过这条保护、抽掉正在使用的运行时目录。
   */
  function hasActiveRunUsingEmployee(employeeId: string): boolean {
    return locker.hasActiveRunUsingEmployee(employeeId);
  }

  /**
   * 删除期间占位。
   *
   * 在同步路径里写入维护锁 / maintenanceRuns，之后的 start / resume
   * 都会立即命中「维护中 / 忙」而拒绝，不会出现删除与启动互相穿透的窗口。
   * 工作区 / 工作流锁用引用计数，并发删除时不会提前解锁。
   */
  function withMaintenance<T>(
    lock: { workspaceId?: string; workflowId?: string; runId?: string },
    fn: () => Promise<T>,
  ): Promise<T> {
    return locker.withMaintenance(lock, fn);
  }

  function liveTranscript(
    runId: string,
    nodeRunId: string,
  ): { attempt: number; round: number; seq: number; events: AgentEvent[] } | null {
    const entry = activeRuns.get(runId)?.live.get(nodeRunId);
    // 复制一份：调用方随后会 await 文件读取，期间事件还在追加
    return entry
      ? {
          attempt: entry.attempt,
          round: entry.round,
          seq: entry.seq,
          events: [...entry.events],
        }
      : null;
  }

  async function shutdown(): Promise<void> {
    // 先置位：已经进入异步校验的 start / resume 会在下一个检查点退出
    shutdownStarted = true;
    const runs = [...activeRuns.values()];
    for (const active of runs) {
      active.canceled = true;
      active.stopping = true;
      abortSessions(active);
      cancelApprovals(active);

      const finishedAt = Date.now();
      updateWorkflowRun(ctx, active.id, {
        status: "interrupted",
        error: t("workflows.runner.appExitedInterrupted"),
        finishedAt,
      });
      // 同一会话内也要把节点状态收干净，不能只改 run 状态
      for (const nodeRun of listWorkflowNodeRuns(ctx, active.id)) {
        if (
          nodeRun.status === "pending" ||
          nodeRun.status === "running" ||
          nodeRun.status === "awaiting_approval" ||
          nodeRun.status === "retrying"
        ) {
          updateWorkflowNodeRun(ctx, nodeRun.id, {
            status: "canceled",
            finishedAt,
          });
        }
      }
      emitEvent(active.id, null, "run_finished", {
        status: "interrupted",
        error: t("workflows.runner.appExitedInterrupted"),
      });
      const finished = getWorkflowRun(ctx, active.id);
      if (finished) deps.onRunFinished?.(finished);
    }
    /*
     * 先摘掉活跃表：execute() 收尾里的 finish() 看到运行已不在表中会直接
     * 返回，避免把上面写入的 interrupted 覆盖成 canceled / 再发一次结束事件。
     */
    activeRuns.clear();
    notifyActivityChanged();

    /*
     * 但节点任务仍可能在写库（节点状态、attempt 记录、会话引用清理）。
     * 必须等它们全部收尾，否则生命周期里的数据库关闭步骤会在它们写库时
     * 把连接关掉。异常由各任务自己的 catch 处理，这里只等待。
     */
    const tasks = runs
      .map((active) => active.task)
      .filter((task): task is Promise<void> => task !== undefined);
    if (tasks.length > 0) await Promise.allSettled(tasks);
  }

  return {
    start,
    resume,
    cancel,
    approve,
    hasActiveRunForWorkflow,
    hasActiveRunInWorkspace,
    hasActiveRunUsingEmployee,
    isRunBusy,
    hasActiveRuns,
    withMaintenance,
    liveTranscript,
    shutdown,
  };
}
