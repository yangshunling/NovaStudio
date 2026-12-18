/**
 * 单节点执行 —— 执行尝试链路、轮次、重试结果与人工审核交互
 *
 * 从 runner 中拆出，只负责「一个节点怎么跑完」：
 * - executeNode：节点级状态机（attempt / 重试 / 跳过 / 取消）
 * - createAttemptChain / runRound / runChain：一次执行尝试内的会话复用与多轮修正
 * - reviewNodeOutput：执行后的人工审核等待与决定落库
 * - failedAttempt：失败结果文件与统一结果结构
 *
 * 不直接持有运行注册表、锁或审批门：这些由 runner 通过 NodeExecutorDeps 注入，
 * 避免 runner / node-executor 之间形成循环依赖。
 */

import { randomUUID } from "crypto";
import { join } from "path";
import { clamp } from "../../shared/math";
import { HEADLESS_PERMISSION_MODE } from "../../shared/permission";
import { getProvider } from "../agents/registry";
import { BASE_CHAT_NAME } from "../agents/chat-identity";
import type { AgentInvocationInfo, PreparedAgentRun } from "../agents/types";
import type { AgentService, RunOutcome } from "../agents/agent-service";
import type { DbContext } from "../db/context";
import { clearSessionCliRef, createSession, deleteSession, getSession, setSessionConfigDir } from "../db/repositories/sessions";
import { getSetting } from "../db/repositories/settings";
import { createWorkflowNodeAttempt, getWorkflowNodeRun, getWorkflowRun, listWorkflowNodeRuns, updateWorkflowNodeAttemptMessages, updateWorkflowNodeRun, updateWorkflowRun } from "../db/repositories/workflow-runs";
import {
  DEFAULT_SETTINGS,
  type AgentEvent,
  type DigitalEmployee,
  type SessionOptions,
  type Workflow,
  type WorkflowNode,
  type WorkflowNodeAttemptKind,
  type WorkflowNodeRun,
  type WorkflowNodeRunStatus,
  type WorkflowRunEventType,
} from "../../shared/types";
import {
  ensureDir,
  nodeArtifactDir,
  truncate,
  writeText,
} from "./artifacts";
import {
  buildExecutionReport,
  type ExecutionReportKnowledgeBase,
} from "./execution-report";
import { resolveEmployeeKnowledge } from "../knowledge/runtime";
import { resolveMemorySection } from "../memory/inject";
import type { ApprovalDecision, ApprovalMap } from "./approval-gate";
import {
  buildPrompt,
  buildRevisionPrompt,
  buildSystemPrompt,
} from "./prompts";
import { errorMessage } from "../../shared/error";
import { getMainLocale, t } from "../i18n";

/** 单节点输出交给下游时的摘要上限 */
const UPSTREAM_SUMMARY_LIMIT = 4000;
/** 重试等待基数：第 N 次重试等待 N × 2s */
const RETRY_BASE_MS = 2000;
/** 单个节点尝试保留的实时事件上限：超出后只继续推增量，不再占用内存 */
const LIVE_EVENT_LIMIT = 20_000;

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
function effectiveMaxRevisions(node: WorkflowNode): number {
  const raw = Number(node.config.maxRevisions);
  if (!Number.isFinite(raw)) return 1;
  return clamp(Math.round(raw), 0, 3);
}

class CanceledError extends Error {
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
class ApprovalTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalTimeoutError";
  }
}

export interface ActiveRun {
  id: string;
  workflow: Workflow;
  workspaceId: string;
  workspacePath: string;
  runDir: string;
  /** 运行实例标识；续跑沿用原运行的标识 */
  label: string | null;
  /** 本次运行的输入，注入每个节点的任务提示词 */
  input: string | null;
  /** 完整计划顺序：用于产物目录编号与画布展示 */
  order: WorkflowNode[];
  /** 本次实际要执行的节点（续跑时是失败节点及其下游） */
  executionOrder: WorkflowNode[];
  /** 续跑时，已在上一次执行中完成、本次直接视为 done 的节点 */
  seededDone: Set<string>;
  predecessors: Map<string, string[]>;
  employees: Map<string, DigitalEmployee>;
  /** nodeId → 本次运行的节点执行记录 */
  nodeRuns: Map<string, WorkflowNodeRun>;
  canceled: boolean;
  /** 失败停止：阻止尚未创建会话的节点继续启动 */
  stopping: boolean;
  /** 当前正在运行的节点会话；并行执行时可能有多个 */
  sessions: Set<string>;
  approvals: ApprovalMap;
  /**
   * nodeRunId → 本次尝试的原始事件（不落库）。
   * 运行记录中途打开时用它回放已产生的对话，之后的增量走推送。
   */
  live: Map<
    string,
    { attempt: number; round: number; seq: number; events: AgentEvent[] }
  >;
  /** 后台执行链（prepareRunFiles → execute）；shutdown 时等待它收尾 */
  task?: Promise<void>;
}

interface AttemptOutcome {
  ok: boolean;
  canceled?: boolean;
  /** 人工审核驳回 / 修改轮数耗尽：不套用失败重试策略 */
  rejected?: boolean;
  /** 审核等待超时：运行按中断收尾，可续跑 */
  interrupted?: boolean;
  error: string;
  /** 本结果对应的修正轮次，从 1 开始 */
  round: number;
  /** 本轮执行结束时间（不含人工审核等待） */
  finishedAt: number;
  sessionId: string | null;
  attemptDir: string;
  inputPath: string;
  outputPath: string;
  summary: string;
}

/**
 * 一次「执行尝试」的共享上下文。
 *
 * 同一 attempt 内的多轮修正必须复用：
 * - sessionId：Nova 会话（消息落库与前端事件路由）
 * - prepared：员工常驻 CLAUDE_CONFIG_DIR 与 MCP 配置
 * 这样下一轮才能靠 --resume 接上同一个 CLI 会话。
 */
interface AttemptChain {
  attempt: number;
  sessionId: string;
  prepared: PreparedAgentRun;
  warnings: string[];
  agentLabel: string;
  runtimeConfig: Record<string, string>;
  systemPrompt: string;
  knowledge: ExecutionReportKnowledgeBase[];
}

function updateStatus(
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

async function failedAttempt(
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
function restoreRunStatusAfterDecision(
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

// 提示词构建集中在 ./prompts.ts，节点执行器只负责调用。
async function delay(active: ActiveRun, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (active.canceled || active.stopping) throw new CanceledError();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export interface NodeExecutorDeps {
  service: AgentService;
  /** 数据库上下文（由运行器注入，便于脱离主进程单测） */
  ctx: DbContext;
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
  /** 写运行事件并推送渲染层（由 runner 注入，含推送前 flush） */
  emitEvent: (
    runId: string,
    nodeRunId: string | null,
    type: WorkflowRunEventType,
    payload?: Record<string, unknown>,
  ) => void;
  /** 当前执行节点使用的 Agent（由 runner 注入） */
  resolveAgentId: () => string;
  /** 等待人工审核决定（由 runner 注入审批门） */
  waitApproval: (
    active: ActiveRun,
    nodeRunId: string,
  ) => Promise<ApprovalDecision>;
}

export interface NodeExecutor {
  executeNode(
    active: ActiveRun,
    node: WorkflowNode,
  ): Promise<"succeeded" | "skipped" | "failed" | "canceled" | "interrupted">;
}

export function createNodeExecutor(deps: NodeExecutorDeps): NodeExecutor {
  const { ctx } = deps;
  async function executeNode(
    active: ActiveRun,
    node: WorkflowNode,
  ): Promise<"succeeded" | "skipped" | "failed" | "canceled" | "interrupted"> {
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
        const outcome = await runChain(active, node, employee, attempt);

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

  /**
   * 为一次执行尝试创建会话与员工运行时环境。
   *
   * 只在 attempt 开始时调用一次：人工要求修改复用同一会话与同一套配置，
   * 这样下一轮才能 --resume。员工配置使用运行开始时的快照，运行期间的
   * 编辑不会影响本次执行。
   */
  async function createAttemptChain(
    active: ActiveRun,
    node: WorkflowNode,
    employee: DigitalEmployee | null,
    attempt: number,
  ): Promise<AttemptChain> {
    const nodeRun = nodeRunOf(ctx, active, node.id);
    const agentId = deps.resolveAgentId();
    const provider = getProvider(agentId);
    if (!provider) {
      throw new Error(t("workflows.runner.agentNotFound", { agentId }));
    }

    let runtimeConfig: Record<string, string> = {};
    try {
      runtimeConfig = provider.describeRuntimeConfig?.() ?? {};
    } catch (err) {
      runtimeConfig = {
        [t("workflows.runner.configReadFailed")]: errorMessage(err),
      };
    }

    const warnings: string[] = [];
    const capabilities = provider.manifest.capabilities;
    // 通用助手没有员工档案，也就没有可注入的技能 / MCP / 知识库
    const enabledSkills = employee?.skills.filter((skill) => skill.enabled) ?? [];
    const enabledMcp =
      employee?.mcpServers.filter((server) => server.enabled) ?? [];
    if (enabledSkills.length > 0 && !capabilities.skills) {
      warnings.push(
        t("workflows.runner.skillsUnsupported", {
          agentId,
          count: enabledSkills.length,
        }),
      );
    }
    if (enabledMcp.length > 0 && !capabilities.mcp) {
      warnings.push(
        t("workflows.runner.mcpUnsupported", {
          agentId,
          count: enabledMcp.length,
        }),
      );
    }

    // 知识库属于员工能力的一部分：解析成目录清单后写进系统提示词
    const knowledge = employee
      ? await resolveEmployeeKnowledge(employee.knowledgeBases)
      : { bases: [], promptSection: "", warnings: [] };
    warnings.push(...knowledge.warnings);

    const session = createSession(ctx, 
      agentId,
      active.workspaceId,
      active.workspacePath,
      t("workflows.runner.sessionTitle", {
        workflow: active.workflow.name,
        node: node.name,
        attempt,
      }),
      null,
      "workflow",
      employee?.id ?? null,
    );
    active.sessions.add(session.id);

    const memorySection = await resolveMemorySection(
      session.id,
      employee?.id ?? null,
    );
    const systemPrompt = buildSystemPrompt(
      employee,
      knowledge.promptSection,
      memorySection,
    );

    const opts: SessionOptions = {};
    if (systemPrompt) opts.systemPrompt = systemPrompt;

    let prepared: PreparedAgentRun;
    try {
      /*
       * provider 按员工快照准备共享配置（Claude 直接同步常驻目录）。
       * 同一员工的并发同步由 employees/runtime 内部按员工串行排队。
       */
      prepared =
        (await provider.prepareRun?.({
          mode: "workflow",
          sessionId: session.id,
          cwd: active.workspacePath,
          ...(employee ? { employee } : {}),
          opts,
        })) ?? {};
    } catch (err) {
      // 准备失败：会话还没有任何消息，直接回收，避免留下隐形空会话。
      // 员工常驻目录是共享资产，不能在这里删除。
      active.sessions.delete(session.id);
      deleteSession(ctx, session.id);
      throw err;
    }

    /*
     * 会话的 CLI 文件定位依赖 config_dir：删除运行 / 历史回放都按它找。
     * 必须在启动进程前落库，否则运行结束后找不到本次的 JSONL。
     */
    setSessionConfigDir(ctx, session.id, prepared.configDir ?? null);

    warnings.push(...(prepared.warnings ?? []));
    for (const message of warnings) {
      deps.emitEvent(active.id, nodeRun.id, "log", {
        level: "warning",
        message,
        attempt,
      });
    }

    return {
      attempt,
      sessionId: session.id,
      prepared,
      warnings,
      agentLabel: t("workflows.runner.agentLabel", {
        name: provider.manifest.displayName,
        id: provider.manifest.id,
      }),
      runtimeConfig,
      systemPrompt,
      knowledge: knowledge.bases.map((base) => ({
        name: base.name,
        path: base.path,
        fileCount: base.fileCount,
      })),
    };
  }

  async function runRound(
    active: ActiveRun,
    node: WorkflowNode,
    employee: DigitalEmployee | null,
    chain: AttemptChain,
    round: number,
    kind: WorkflowNodeAttemptKind,
    feedback = "",
  ): Promise<AttemptOutcome> {
    const nodeRun = nodeRunOf(ctx, active, node.id);
    const attemptDir = nodeArtifactDir(
      active.runDir,
      node,
      active.order.findIndex((item) => item.id === node.id),
      chain.attempt,
      round,
    );
    await ensureDir(attemptDir);

    // execution.md：完整执行现场（Agent 配置 / 注入能力 / 命令行 / 提示词 / 结果）
    const inputPath = join(attemptDir, "execution.md");
    const outputPath = join(attemptDir, "result.md");
    const attemptStartedAt = Date.now();
    const timeoutSetting = Number(getSetting(ctx, "agentTimeoutMinutes"));
    const timeoutMinutes =
      Number.isFinite(timeoutSetting) && timeoutSetting > 0
        ? Math.max(1, Math.round(timeoutSetting))
        : DEFAULT_SETTINGS.agentTimeoutMinutes;
    const maxRetries = effectiveMaxRetries(node);
    const maxRevisions = effectiveMaxRevisions(node);

    const reportState: {
      invocation: AgentInvocationInfo | null;
      outcome: RunOutcome | null;
      error: string | null;
      sessionRef: string | null;
    } = {
      invocation: null,
      outcome: null,
      error: null,
      sessionRef: null,
    };
    const reportContext: {
      prompt: string;
    } = { prompt: "" };

    let reportChain: Promise<void> = Promise.resolve();
    /** 每轮都重写一份完整报告；链式写入保证最终内容是最新的 */
    const writeReport = (): void => {
      const content = buildExecutionReport(
        {
          runId: active.id,
        workflowId: active.workflow.id,
        workflowName: active.workflow.name,
        workspacePath: active.workspacePath,
        nodeId: node.id,
        nodeName: node.name,
        nodeType: node.type,
        employeeId: employee?.id ?? null,
        employeeName: employee?.name ?? null,
        employeeRole: employee?.role ?? "",
        attempt: chain.attempt,
        round,
        kind,
        maxRetries,
        maxRevisions,
        failureStrategy: node.config.failureStrategy,
        reviewMode: node.config.reviewMode,
        startedAt: attemptStartedAt,
        timeoutMinutes,
        sessionId: chain.sessionId,
        sessionRef: reportState.sessionRef,
        agentLabel: chain.agentLabel,
        runtimeConfig: chain.runtimeConfig,
        prepared: chain.prepared,
        invocation: reportState.invocation,
        knowledge: chain.knowledge,
        warnings: chain.warnings,
        systemPrompt: chain.systemPrompt,
        prompt: reportContext.prompt,
          outcome: reportState.outcome,
          error: reportState.error,
        },
        getMainLocale(),
      );
      reportChain = reportChain
        .then(() => writeText(inputPath, content))
        .catch(() => {
          // 报告写入失败不影响执行
        });
    };

    // 运行中的事件只留在内存里，供运行记录中途打开时回放
    active.live.set(nodeRun.id, {
      attempt: chain.attempt,
      round,
      seq: 0,
      events: [],
    });

    const attemptId = randomUUID();
    try {
      // 先登记本轮调用；消息边界在运行结束后回填
      createWorkflowNodeAttempt(ctx, {
        id: attemptId,
        runId: active.id,
        nodeRunId: nodeRun.id,
        attempt: chain.attempt,
        round,
        kind,
        sessionId: chain.sessionId,
        artifactDir: attemptDir,
      });
      updateWorkflowNodeRun(ctx, nodeRun.id, {
        sessionId: chain.sessionId,
        inputPath,
        // 先指向本轮路径：即使本轮失败，结果页也不会继续展示上一轮的旧结果
        outputPath,
        artifactDir: attemptDir,
        outputSummary: null,
        round,
      });
      writeReport();

      const prompt =
        kind === "revise"
          ? buildRevisionPrompt(feedback)
          : buildPrompt(active, node);
      reportContext.prompt = prompt;
      writeReport();

      // 兄弟节点已经失败停止：不要为新节点再拉起 Agent 进程
      if (active.canceled || active.stopping) {
        return failedAttempt(
          t("workflows.runner.runStopped"),
          true,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }

      const texts: string[] = [];
      const deltas: string[] = [];
      /** 运行时错误（超时 / 启动失败等）：非零退出码时要给用户具体原因 */
      let runtimeError = "";
      /** 终态错误：result 行 error_*、启动失败、超时、非零退出 */
      let fatalError = "";
      const result = await deps.service.run({
        sessionId: chain.sessionId,
        prompt,
        cwd: active.workspacePath,
        /*
         * 工作流是无人值守运行：不能等待人工授权。
         * 显式指定 bypassPermissions（而不是跟随 Agent 默认值），
         * 否则用户把默认权限调低后，需要授权的工具会被静默拒绝，
         * 节点可能显示成功但产物残缺。节点的人工卡点是审核，不是逐工具授权。
         */
        permissionMode: HEADLESS_PERMISSION_MODE,
        interactivePermissions: false,
        // 消息按本轮执行者归属；null 表示通用助手
        employeeId: employee?.id ?? null,
        opts: chain.systemPrompt ? { systemPrompt: chain.systemPrompt } : {},
        env: chain.prepared.env,
        envRemove: chain.prepared.envRemove,
        extraArgs: chain.prepared.extraArgs,
        // 用户消息一落库就记下本轮起点：运行中查看详情时也能正确切分轮次
        onUserMessage: (messageId) => {
          updateWorkflowNodeAttemptMessages(ctx, attemptId, {
            userMessageId: messageId,
          });
        },
        onInvocation: (info) => {
          reportState.invocation = info;
          writeReport();
        },
        onEvent: (event) => {
          // 实时链路：先在内存里留一份快照，再推给渲染层。
          // seq 始终递增；快照超过上限后只停止保留前缀，
          // 推送仍然连续，运行记录中途打开时按 seq 合并即可。
          const live = active.live.get(nodeRun.id);
          if (live && live.attempt === chain.attempt && live.round === round) {
            live.seq += 1;
            if (live.events.length < LIVE_EVENT_LIMIT) {
              live.events.push(event);
            }
            deps.emitAgentEvent({
              runId: active.id,
              nodeRunId: nodeRun.id,
              attempt: chain.attempt,
              round,
              seq: live.seq,
              event,
            });
          }

          if (event.type === "text") texts.push(event.content);
          else if (event.type === "text_delta") deltas.push(event.delta);
          else if (event.type === "error") {
            runtimeError = event.message;
            if (event.fatal) fatalError = event.message;
          }
        },
      });

      // 本轮消息边界：多轮共用会话时，运行详情靠它切分对话
      updateWorkflowNodeAttemptMessages(ctx, attemptId, {
        userMessageId: result.userMessageId ?? null,
        assistantMessageId: result.assistantMessageId ?? null,
      });

      reportState.outcome =
        result.exitCode !== 0
          ? {
              ...result,
              ok: false,
              error: runtimeError || result.error,
            }
          : result;
      if (active.canceled) {
        reportState.error = t("workflows.runner.runCanceled");
      }
      reportState.sessionRef =
        getSession(ctx, chain.sessionId)?.agentSessionId ?? null;
      writeReport();
      await reportChain;

      if (active.canceled) {
        return failedAttempt(
          t("workflows.runner.runCanceled"),
          true,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }
      if (result.aborted) {
        return failedAttempt(
          t("workflows.runner.runInterrupted"),
          true,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }
      if (!result.ok) {
        return failedAttempt(
          result.error ?? t("workflows.runner.agentStartFailed"),
          false,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }
      if (result.exitCode !== 0) {
        return failedAttempt(
          runtimeError ||
            t("workflows.runner.agentExitCode", { exitCode: result.exitCode }),
          false,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }
      if (result.resumeFailed) {
        // 修改轮没有接上原会话：不能把「全新上下文跑出来的内容」当成修改结果
        return failedAttempt(
          t("workflows.runner.reviseSessionLost"),
          false,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }

      /*
       * 终态错误即使已经产出部分正文，也不能算成功。
       *
       * CLI 可能在 result 行报告 error_*（max_turns / error_during_execution
       * 等）却仍以 0 退出。这类错误来自 result 行本身，代表「本轮没跑完」；
       * 若因为有部分正文就判成功，下游节点会拿到半截结果还以为是完整的。
       */
      if (fatalError) {
        return failedAttempt(
          fatalError,
          false,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }

      /*
       * 非终态错误（如 system/api_error，CLI 可能自行重试）只作为诊断：
       * 有正文时保留成功，避免把可用的部分产物直接判死。
       */
      if (runtimeError && !result.assistantText?.trim()) {
        return failedAttempt(
          runtimeError,
          false,
          chain.sessionId,
          attemptDir,
          inputPath,
          outputPath,
          round,
        );
      }

      /*
       * 结果优先取 agent-service 返回的本轮正文：
       * 它来自权威 message_end 块，能精确归属到当前轮。
       * 缺少时再退回累积的 text / delta，兼容不提供部分消息的版本。
       */
      const output =
        result.assistantText?.trim() ||
        texts.join("\n\n").trim() ||
        deltas.join("").trim() ||
        t("workflows.runner.noTextOutput");
      await writeText(outputPath, output);

      return {
        ok: true,
        error: "",
        round,
        finishedAt: Date.now(),
        sessionId: chain.sessionId,
        attemptDir,
        inputPath,
        outputPath,
        summary: truncate(output, UPSTREAM_SUMMARY_LIMIT),
      };
    } catch (err) {
      // 异常（配置投影失败、落盘失败等）也要记到节点上，
      // 而不是冒泡成「运行失败 + 节点被标记取消」这种无法排查的状态。
      // 同时清掉实时快照：错误可能发生在内层 try 之前，不会走它的 finally。
      active.live.delete(nodeRun.id);

      const message = errorMessage(err);
      reportState.error = message;
      reportState.sessionRef =
        getSession(ctx, chain.sessionId)?.agentSessionId ??
        reportState.sessionRef;
      writeReport();
      await reportChain;

      return failedAttempt(
        message,
        false,
        chain.sessionId,
        attemptDir,
        inputPath,
        outputPath,
        round,
      );
    } finally {
      // 保证报告文件在本轮结束前落盘
      await reportChain;
      active.live.delete(nodeRun.id);
    }
  }

  /**
   * 一次执行尝试的完整链路：初次执行 + 人工审核 + 要求修改。
   *
   * - 执行失败：直接返回，交给外层按失败策略处理（通常会开新 attempt）
   * - 人工审核通过：返回成功
   * - 要求修改：复用同一会话，round+1 再跑一轮
   * - 驳回 / 修改轮数耗尽：标记 rejected，外层直接终止节点
   */
  async function runChain(
    active: ActiveRun,
    node: WorkflowNode,
    employee: DigitalEmployee | null,
    attempt: number,
  ): Promise<AttemptOutcome> {
    const nodeRun = nodeRunOf(ctx, active, node.id);
    let chain: AttemptChain | null = null;
    let lastOutcome: AttemptOutcome | null = null;
    let lastFinishedAt = Date.now();

    try {
      try {
        chain = await createAttemptChain(active, node, employee, attempt);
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
        return failedAttempt(
          errorMessage(err),
          false,
          null,
          attemptDir,
          join(attemptDir, "execution.md"),
          join(attemptDir, "result.md"),
          1,
        );
      }

      let round = 1;
      let kind: WorkflowNodeAttemptKind = attempt > 1 ? "retry" : "initial";
      let feedback = "";

      while (true) {
        const outcome = await runRound(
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
        return failedAttempt(
          err.message,
          false,
          null,
          "",
          "",
          "",
          1,
          lastFinishedAt,
        );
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
  async function reviewNodeOutput(
    active: ActiveRun,
    node: WorkflowNode,
    employee: DigitalEmployee | null,
    nodeRunId: string,
    attempt: number,
    round: number,
    outcome: AttemptOutcome,
  ): Promise<ApprovalDecision> {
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
    if (decision.action === "cancel" || active.canceled) {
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

  return { executeNode };
}
