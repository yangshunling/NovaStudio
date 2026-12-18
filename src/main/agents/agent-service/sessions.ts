import type { Session } from "../../../shared/types";
import {
  getSession,
  hasSessionMessages,
  listSessionIdsByProject,
  readSessionMessages,
  readSessionMessagesPage,
} from "../../db/repositories/sessions";
import { t } from "../../i18n";
import type { AgentServiceContext } from "./context";
import {
  backfillLineStarts,
  backfillSubagents,
  dropSessionArtifacts,
  readHistoryCached,
} from "./history";
import { clearSessionPermissions } from "./permissions";
import { SHUTDOWN_TIMEOUT_MS } from "./utils";

export function isBusy(context: AgentServiceContext, sessionId: string): boolean {
  return context.running.has(sessionId) || context.preparing.has(sessionId);
}

export function hasRunningSessions(context: AgentServiceContext): boolean {
  return context.running.size > 0 || context.preparing.size > 0;
}

export function isEmployeeInUse(
  context: AgentServiceContext,
  employeeId: string,
): boolean {
  for (const id of context.runningEmployees.values()) {
    if (id === employeeId) return true;
  }
  return false;
}

/**
 * 等待某个会话的运行完全收尾（含消息落库）。
 *
 * run() 在写库完成后才从 running 表移除记录，因此这里是可靠的同步点。
 * 超时后仍继续清理：极端情况下宁可清理失败，也不能让删除操作永远挂起。
 */
export async function waitForIdle(
  context: AgentServiceContext,
  sessionId: string,
  timeoutMs = 5000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (isBusy(context, sessionId) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (isBusy(context, sessionId)) {
    console.warn(`[agent] 会话 ${sessionId} 未在 ${timeoutMs}ms 内结束，继续清理`);
  }
}

/** 请求中断某会话：准备阶段置取消标记，运行阶段直接 abort 进程 */
export function requestAbort(
  context: AgentServiceContext,
  sessionId: string,
): boolean {
  const gate = context.preparing.get(sessionId);
  if (gate) {
    gate.canceled = true;
    return true;
  }
  const runSession = context.running.get(sessionId);
  if (!runSession) return false;
  // 中断前先清掉待授权询问：进程即将被杀，界面不应继续等待
  clearSessionPermissions(
    context,
    sessionId,
    "aborted",
    t("agents.permission.runAborted"),
  );
  // 不在此处移除表项：由 run() 的 finally 统一清理，
  // 这样 run() 才能读到 runSession.aborted 来判断是否被中断
  runSession.abort();
  return true;
}

export async function getSessionWithHistory(
  context: AgentServiceContext,
  sessionId: string,
): Promise<Session | null> {
  const session = getSession(context.ctx, sessionId);
  if (!session) return null;

  // 优先从数据库读取持久化的完整事件流（含工具调用、思考等）。
  // 新会话在 run() 里已落库；老会话（升级前创建的）无 DB 数据，
  // 回退到 provider 从 CLI 侧回放（仅文本，不含工具调用细节）。
  const persisted = readSessionMessages(context.ctx, sessionId);
  if (persisted) {
    const withLines = await backfillLineStarts(context, session, persisted);
    return { ...session, messages: await backfillSubagents(context, session, withLines) };
  }
  return { ...session, messages: await readHistoryCached(context, session) };
}

export async function getSessionPage(
  context: AgentServiceContext,
  sessionId: string,
  input: { limit: number; beforeTimestamp?: number; beforeMessageId?: string },
): Promise<Session | null> {
  const session = getSession(context.ctx, sessionId);
  if (!session) return null;

  const persisted = readSessionMessagesPage(context.ctx, sessionId, input);
  if (persisted) {
    const withLines = await backfillLineStarts(context, session, persisted.messages);
    return {
      ...session,
      messages: await backfillSubagents(context, session, withLines),
      hasMoreMessages: persisted.hasMore,
    };
  }

  // 本地已有消息但这一页为空：说明更早的消息已经取完，不要再回放 CLI 历史
  if (hasSessionMessages(context.ctx, sessionId)) {
    return { ...session, messages: [], hasMoreMessages: false };
  }

  // 升级前的老会话没有本地消息：从 provider 回放后按游标切片
  const all = await readHistoryCached(context, session);
  const filtered =
    input.beforeTimestamp === undefined
      ? all
      : all.filter((message) => message.timestamp < input.beforeTimestamp!);
  const page = filtered.slice(-Math.max(1, Math.min(500, input.limit)));
  return {
    ...session,
    messages: page,
    hasMoreMessages: filtered.length > page.length,
  };
}

export async function releaseSession(
  context: AgentServiceContext,
  sessionId: string,
): Promise<void> {
  requestAbort(context, sessionId);
  await waitForIdle(context, sessionId);
  await dropSessionArtifacts(context, sessionId);
}

export async function releaseProject(
  context: AgentServiceContext,
  projectId: string,
): Promise<void> {
  const sessionIds = listSessionIdsByProject(context.ctx, projectId);
  for (const sessionId of sessionIds) requestAbort(context, sessionId);
  await Promise.all(sessionIds.map((sessionId) => waitForIdle(context, sessionId)));
  await Promise.all(
    sessionIds.map((sessionId) => dropSessionArtifacts(context, sessionId)),
  );
}

export async function shutdown(context: AgentServiceContext): Promise<void> {
  // 准备阶段的运行还没有进程句柄，置取消标记后它们会在下一个检查点退出
  for (const gate of context.preparing.values()) gate.canceled = true;
  for (const runSession of context.running.values()) runSession.abort();

  /*
   * 不能只等 RunSession.done：run() 在 done 之后还要写 messages /
   * 更新会话引用，真正完成收尾才会从 running 表移除；准备阶段占位
   * 也必须等它退出。这里以两表都变空为准，并设置上限，避免异常进程
   * 让应用永远退不掉。
   */
  const deadline = Date.now() + SHUTDOWN_TIMEOUT_MS;
  while (
    (context.running.size > 0 || context.preparing.size > 0) &&
    Date.now() < deadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const pending = context.running.size + context.preparing.size;
  if (pending > 0) {
    console.warn(
      `[agent] 退出时仍有 ${pending} 个会话未在 ${SHUTDOWN_TIMEOUT_MS}ms 内收尾，继续退出`,
    );
  }
}
