import { randomUUID } from "crypto";
import { join } from "path";
import { HEADLESS_PERMISSION_MODE } from "../../../shared/permission";
import type { AgentInvocationInfo } from "../../agents/types";
import type { RunOutcome } from "../../agents/agent-service";
import { getSession } from "../../db/repositories/sessions";
import { getSetting } from "../../db/repositories/settings";
import {
  createWorkflowNodeAttempt,
  updateWorkflowNodeAttemptMessages,
  updateWorkflowNodeRun,
} from "../../db/repositories/workflow-runs";
import {
  DEFAULT_SETTINGS,
  type DigitalEmployee,
  type WorkflowNode,
  type WorkflowNodeAttemptKind,
} from "../../../shared/types";
import {
  ensureDir,
  nodeArtifactDir,
  truncate,
  writeText,
} from "../artifacts";
import { buildExecutionReport } from "../execution-report";
import { buildPrompt, buildRevisionPrompt } from "../prompts";
import { errorMessage } from "../../../shared/error";
import { getMainLocale, t } from "../../i18n";
import {
  effectiveMaxRetries,
  effectiveMaxRevisions,
  failedAttempt,
  nodeRunOf,
} from "./attempt-helpers";
import {
  LIVE_EVENT_LIMIT,
  UPSTREAM_SUMMARY_LIMIT,
  type ActiveRun,
  type AttemptChain,
  type AttemptOutcome,
  type NodeExecutorDeps,
} from "./types";

export async function runRound(
  deps: NodeExecutorDeps,
  active: ActiveRun,
  node: WorkflowNode,
  employee: DigitalEmployee | null,
  chain: AttemptChain,
  round: number,
  kind: WorkflowNodeAttemptKind,
  feedback = "",
): Promise<AttemptOutcome> {
  const { ctx } = deps;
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
      // 数字员工运行时定义：模型 / 推理档位跟随员工（空则沿用会话 / Agent 默认）
      ...(employee?.model?.trim() ? { model: employee.model.trim() } : {}),
      ...(employee?.reasoningEffort?.trim()
        ? { effort: employee.reasoningEffort.trim() }
        : {}),
      opts: chain.systemPrompt ? { systemPrompt: chain.systemPrompt } : {},
      env: chain.prepared.env,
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
