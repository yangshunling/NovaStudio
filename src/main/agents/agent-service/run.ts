import { appendEvent } from "../../../shared/agent-events";
import { errorMessage } from "../../../shared/error";
import { getProvider } from "../registry";
import type { RunSession } from "../types";
import { getSession } from "../../db/repositories/sessions";
import { t } from "../../i18n";
import { notifyActivityChanged } from "../../lifecycle/activity";
import type { AgentServiceContext } from "./context";
import { isBusy } from "./sessions";
import { handlePermissionControl } from "./permissions";
import { prepareRunMessages, type PrepareRunResult } from "./run-prepare";
import {
  cleanupRun,
  handleRunCompletion,
  recordRunUsage,
  type RunStreamState,
} from "./run-finalize";
import type { RunOutcome, RunParams } from "./types";
import { resolveTimeoutMs } from "./utils";

export async function run(
  context: AgentServiceContext,
  params: RunParams,
): Promise<RunOutcome> {
  const { ctx, running, preparing, runningEmployees, emit } = context;
  const {
    sessionId,
    prompt,
    images,
    contextPrompt = prompt,
    cwd,
    opts,
    env,
    extraArgs,
    onEvent,
    onInvocation,
  } = params;
  const failed = (error: string): RunOutcome => ({
    ok: false,
    exitCode: -1,
    duration: 0,
    aborted: false,
    error,
  });

  const session = getSession(ctx, sessionId);
  if (!session) return failed(t("agents.error.sessionNotFound", { sessionId }));

  // 同一会话只允许一个运行：running / preparing 表按 sessionId 存放句柄，
  // 并发进入会互相覆盖，中断 / 状态判断都会错乱。
  if (isBusy(context, sessionId)) {
    return failed(t("agents.error.sessionBusy"));
  }

  // 本轮执行器：调用方覆盖（团队员工的子 Agent 执行器）优先，缺省取会话绑定
  const agentId = params.agentId?.trim() || session.agentId;
  const provider = getProvider(agentId);
  if (!provider) return failed(t("agents.error.unknownAgent", { agentId }));

  /*
   * 同步占位：从下面的第一个 await 开始，直到 provider.start 返回把
   * 句柄写进 running 之前，这段准备窗口也必须算「会话忙」。
   */
  const gate = { canceled: false };
  preparing.set(sessionId, gate);
  runningEmployees.set(sessionId, params.employeeId ?? null);
  notifyActivityChanged();

  try {
    /*
     * 权限模式解析顺序：调用方显式覆盖 → 会话快照 → Agent 本机默认。
     * 工作流 / 自动化会话没有工具栏，落库的 permission_mode 为 NULL，
     * 因此会跟随 Agent 配置，而不是固定吃数据库默认值。
     */
    const permissionMode =
      params.permissionMode ??
      session.permissionMode ??
      provider.defaultPermissionMode?.();

    /*
     * 模型解析顺序：调用方显式覆盖 → 会话记录 → 不传。
     * 不传时由 CLI 读取本机 settings.json，保持「改全局默认影响未显式
     * 选过模型的会话」这一预期。
     *
     */
    const model = params.model?.trim() || session.model?.trim() || undefined;
    /*
     * 推理档位解析顺序与模型一致：调用方显式覆盖（如员工运行时定义）→ 会话记录 → 不传。
     * 不传时由 CLI 读取 settings.json 的 effortLevel 或模型推荐档位。
     */
    const effort = params.effort?.trim() || session.effortLevel?.trim() || undefined;

    // 能力驱动：不支持多轮的 provider 永远按新会话发起
    const canResume =
      provider.manifest.capabilities.resume && !!session.agentSessionId;
    const sessionRef = canResume ? session.agentSessionId : null;

    // 用对象持有闭包内的赋值，避免被控制流分析误判为恒 null
    const captured: { rawId: string | null } = { rawId: null };

    let prepared: PrepareRunResult;
    try {
      prepared = await prepareRunMessages(context, params, session, gate);
    } catch (err) {
      // 准备阶段（历史导入 / 图片落盘）失败也走统一失败返回，
      // 避免异常逃逸导致调用方拿不到终态、计数残留。
      return failed(errorMessage(err));
    }
    if (prepared.kind === "canceled") {
      return {
        ok: true,
        exitCode: -1,
        duration: 0,
        aborted: true,
        canceled: true,
      };
    }
    const { userMessageId, userMessagePersisted } = prepared;

    // 累积 assistant 消息的事件流（镜像渲染进程的 appendEvent 逻辑）
    const state: RunStreamState = {
      assistantContent: [],
      usage: null,
      runDurationMs: 0,
    };

    let runSession: RunSession;
    // provider.start 返回前不会收到控制帧；用 ref 让回调能拿到句柄
    const runRef: { current: RunSession | null } = { current: null };
    try {
      runSession = provider.start({
        // 上下文里用带发言者前缀的文本；落库与界面仍用原始 prompt
        prompt: contextPrompt,
        images,
        cwd,
        mode: session.source === "workflow" ? "workflow" : "chat",
        sessionRef,
        opts,
        env,
        extraArgs,
        ...(permissionMode ? { permissionMode } : {}),
        ...(model ? { model } : {}),
        ...(effort ? { effort } : {}),
        allowPermissionPrompts: params.interactivePermissions === true,
        onControl: (control) => {
          handlePermissionControl(
            context,
            sessionId,
            params.interactivePermissions,
            control,
            () => runRef.current,
          );
        },
        configDir: session.configDir ?? null,
        timeoutMs: resolveTimeoutMs(ctx),
        onEvent: (event) => {
          state.assistantContent = appendEvent(state.assistantContent, event);
          if (event.type === "usage" && event.scope !== "context") {
            state.usage = event;
          }
          // 工作流会话不出现在聊天界面，事件只交给引擎；
          // 否则渲染层的 messagesBySession 会持续堆积永远不会展示的数据。
          if (session.source !== "workflow") {
            emit("agent:event", { sessionId, event });
          }
          onEvent?.(event);
        },
        onSessionId: (rawId) => {
          captured.rawId = rawId;
        },
        onInvocation,
      });
    } catch (err) {
      // provider 在拉起进程前失败（临时文件、配置投影等）
      return {
        ...failed(errorMessage(err)),
        userMessageId,
        userMessagePersisted,
      };
    }
    runRef.current = runSession;
    running.set(sessionId, runSession);
    // 同步交接：先登记 running 再移除占位，中间没有 await，isBusy 不会出现空窗
    preparing.delete(sessionId);
    runningEmployees.set(sessionId, params.employeeId ?? null);
    notifyActivityChanged();

    try {
      const result = await runSession.done;
      try {
        return await handleRunCompletion(
          context,
          params,
          session,
          provider,
          runSession,
          captured,
          sessionRef,
          state,
          result,
          userMessageId,
          userMessagePersisted,
        );
      } catch (err) {
        return {
          ...failed(errorMessage(err)),
          userMessageId,
          userMessagePersisted,
        };
      }
    } finally {
      recordRunUsage(context, params, session, model, state);
      cleanupRun(context, sessionId, runRef);
    }
  } finally {
    // 准备阶段提前返回（取消 / 启动失败 / 抛错）时释放占位；
    // 已交接给 running 的运行由上面的内层 finally 负责清理。
    if (preparing.get(sessionId) === gate) {
      preparing.delete(sessionId);
      runningEmployees.delete(sessionId);
      notifyActivityChanged();
    }
  }
}
