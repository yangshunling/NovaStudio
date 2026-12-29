import { randomUUID } from "crypto";
import type { AgentEvent, Session } from "../../../shared/types";
import { appendEvent } from "../../../shared/agent-events";
import { externalizeImageEvents } from "../../attachments/store";
import { isResumeFailure } from "../resume-error";
import type { AgentProvider, RunResult, RunSession } from "../types";
import {
  clearAgentSessionId,
  getSession,
  markSessionHistoryComplete,
  recountSessionMessages,
  saveSessionMessageAsync,
  updateAgentSessionId,
} from "../../db/repositories/sessions";
import { recordUsageEvent } from "../../db/repositories/usage";
import { normalizeUsageSource } from "../../../shared/usage";
import { t } from "../../i18n";
import { notifyActivityChanged } from "../../lifecycle/activity";
import type { AgentServiceContext } from "./context";
import { clearSessionPermissions } from "./permissions";
import { historyKey } from "./history";
import type { RunOutcome, RunParams } from "./types";
import { lastAssistantText, markRunningSubagentsStopped } from "./utils";

/** 单次运行过程中累积的事件流与用量状态 */
export interface RunStreamState {
  assistantContent: AgentEvent[];
  usage: Extract<AgentEvent, { type: "usage" }> | null;
  runDurationMs: number;
}

/**
 * 运行结束后的收尾：补子代理终态、恢复失败自愈、assistant 消息落库、
 * 会话引用规范化与成功回调。
 */
export async function handleRunCompletion(
  context: AgentServiceContext,
  params: RunParams,
  session: Session,
  provider: AgentProvider,
  runSession: RunSession,
  captured: { rawId: string | null },
  sessionRef: string | null,
  state: RunStreamState,
  result: RunResult,
  userMessageId: string,
  userMessagePersisted: boolean,
): Promise<RunOutcome> {
  const { ctx, options, emit } = context;
  const { sessionId, onEvent } = params;
  state.runDurationMs = result.duration;

  /*
   * CLI 可能在 result 行报告 error_*（is_error）却仍以 0 退出。
   * 这种情况下解析层已经发出了 fatal 错误事件，但退出码看不出来；
   * 只看 exitCode 会把失败轮次误判为成功（误弹完成通知、触发记忆归档、
   * 不补子代理终态），因此这里与工作流执行器保持同一口径。
   */
  const fatalError = state.assistantContent.find(
    (event): event is Extract<AgentEvent, { type: "error" }> =>
      event.type === "error" && event.fatal === true,
  )?.message;
  // 用户主动中断不算失败：仍按 aborted 终态返回，由调用方推 agent:aborted
  const failed =
    !runSession.aborted && (result.exitCode !== 0 || Boolean(fatalError));

  /*
   * 中断 / 超时 / 异常退出时 CLI 可能来不及发子代理结束通知；
   * 这里统一把仍在 running 的子代理补成 stopped，界面与落库状态才对得上。
   */
  if (runSession.aborted || failed) {
    for (const event of markRunningSubagentsStopped(state.assistantContent)) {
      state.assistantContent = appendEvent(state.assistantContent, event);
      if (session.source !== "workflow") {
        emit("agent:event", { sessionId, event });
      }
      onEvent?.(event);
    }
  }

  /*
   * 恢复失败自愈：--resume 指向的 CLI 会话已经不存在（文件被删、
   * cwd 变化、版本不兼容）。不能继续沿用旧引用，否则后续每次发送
   * 都会重复失败。清掉引用并告知用户，下一轮自动开启新上下文。
   *
   * 诊断文本有两个来源：line-run 收集的 stderr 尾部，以及解码层
   * 从 CLI result 行提取的错误事件。两者任一包含失效文案都要自愈，
   * 避免某些版本只把错误写进 stdout。
   */
  const errorMessages = state.assistantContent
    .filter(
      (event): event is Extract<AgentEvent, { type: "error" }> =>
        event.type === "error",
    )
    .map((event) => event.message);
  const failureText = [result.error, ...errorMessages]
    .filter(Boolean)
    .join("\n");

  const resumeFailed =
    Boolean(sessionRef) &&
    !runSession.aborted &&
    isResumeFailure(failureText);
  if (resumeFailed) {
    const previousKey = historyKey(session);
    if (previousKey) context.historyCache.delete(previousKey);
    clearAgentSessionId(ctx, sessionId);

    const warning: AgentEvent = {
      type: "warning",
      message: t("agents.warning.contextExpired"),
    };
    state.assistantContent = appendEvent(state.assistantContent, warning);
    // 工作流会话只在引擎内部使用，不往聊天界面推
    if (session.source !== "workflow") {
      emit("agent:event", { sessionId, event: warning });
    }
    onEvent?.(warning);
  }

  // 持久化 assistant 消息：无论成功/失败/中断，已累积的事件流都落库
  let assistantMessageId: string | null = null;
  if (state.assistantContent.length > 0) {
    assistantMessageId = randomUUID();
    // 工具输出图片同样落盘，DB 只留 ref
    const persistedContent = await externalizeImageEvents(
      sessionId,
      state.assistantContent,
    );
    await saveSessionMessageAsync(ctx, sessionId, {
      id: assistantMessageId,
      role: "assistant",
      content: persistedContent,
      timestamp: Date.now(),
      employeeId: params.employeeId ?? null,
      ...(params.assistantMessageMeta
        ? { meta: params.assistantMessageMeta }
        : {}),
    });
    recountSessionMessages(ctx, sessionId);
  }

  // 会话引用规范化 + 落库：语义由 provider 决定，宿主只负责存取。
  // 只要本轮已经拿到 CLI 侧的会话 id，就必须落库 —— 即便本轮被中断/超时，
  // CLI 侧会话依然存在且可恢复。否则用户随后在同一会话里追问时会话引用缺失，
  // Agent 会"失忆"（自动化任务被停止/超时后追问，就是这种表现）。
  // resume 失败时 CLI 回报的仍是那个失效的旧 id，不要把它写回数据库
  if (!resumeFailed && captured.rawId) {
    const ref = provider.normalizeSessionRef(captured.rawId, { cwd: params.cwd });
    if (ref !== session.agentSessionId) {
      const previousKey = historyKey(session);
      if (previousKey) context.historyCache.delete(previousKey);
      updateAgentSessionId(ctx, sessionId, ref);
    }
  }

  /*
   * 成功收尾的系统通知。
   * 标题可能在首条消息后由宿主改写，重新读一次再回调；
   * 工作流节点由运行器按整条运行汇报，这里跳过避免逐节点刷屏。
   */
  const source = session.source ?? "chat";
  if (!runSession.aborted && !failed && source !== "workflow") {
    try {
      options.onRunSucceeded?.({
        sessionId,
        source,
        title: getSession(ctx, sessionId)?.title ?? session.title,
        durationMs: result.duration,
      });
    } catch (err) {
      console.warn("[agent] 运行成功通知回调失败：", err);
    }
  }

  return {
    ok: !failed,
    exitCode: result.exitCode,
    duration: result.duration,
    aborted: runSession.aborted,
    ...(failed ? { error: fatalError ?? result.error ?? t("agents.error.runFailed") } : {}),
    userMessageId,
    userMessagePersisted,
    assistantMessageId: assistantMessageId ?? undefined,
    assistantText: lastAssistantText(state.assistantContent),
    resumeFailed,
  };
}

/**
 * 用量入账：失败 / 中断的轮次也可能已经产生 token，只要 CLI 回报了
 * 整轮汇总就记一笔。统计页面通过 usage:changed 就地刷新。
 * 账本写入失败不能影响运行收尾（消息落库 / 引用更新更重要）。
 */
export function recordRunUsage(
  context: AgentServiceContext,
  params: RunParams,
  session: Session,
  model: string | undefined,
  state: RunStreamState,
): void {
  const { ctx, emit } = context;
  const finalUsage = state.usage;
  if (!finalUsage) return;
  const at = Date.now();
  try {
    recordUsageEvent(ctx, {
      sessionId: params.sessionId,
      projectId: session.projectId,
      source: normalizeUsageSource(session.source),
      employeeId: params.employeeId ?? session.employeeId ?? null,
      // 本轮实际执行器：员工覆盖的优先级与会话绑定一致（见 run.ts）
      agentId: params.agentId?.trim() || session.agentId,
      model: finalUsage.model ?? model ?? session.model ?? null,
      tokens: {
        input: finalUsage.inputTokens,
        cacheRead: finalUsage.cacheReadInputTokens,
        cacheWrite: finalUsage.cacheCreationInputTokens,
        output: finalUsage.outputTokens,
        total:
          finalUsage.inputTokens +
          finalUsage.cacheReadInputTokens +
          finalUsage.cacheCreationInputTokens +
          finalUsage.outputTokens,
      },
      costUsd: finalUsage.costUsd ?? null,
      durationMs: finalUsage.durationMs ?? state.runDurationMs,
      createdAt: at,
    });
    emit("usage:changed", { at });
  } catch (err) {
    console.warn("[usage] 记录用量失败：", err);
  }
}

/** 运行收尾清理：待授权询问、running 表、会话运行标记 */
export function cleanupRun(
  context: AgentServiceContext,
  sessionId: string,
  runRef: { current: RunSession | null },
): void {
  // 运行结束（正常 / 失败 / 中断）后不应再有待授权询问
  clearSessionPermissions(context, sessionId, "run-ended");
  runRef.current = null;
  try {
    // 本地消息已经覆盖本次运行；之后再打开会话无需再向 CLI 补历史
    markSessionHistoryComplete(context.ctx, sessionId);
  } catch {
    // 应用退出时数据库可能已关闭：不能因此丢失 running 表的清理
  }
  context.running.delete(sessionId);
  context.runningEmployees.delete(sessionId);
  notifyActivityChanged();
}
