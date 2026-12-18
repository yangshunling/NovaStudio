import type { AgentEvent, Message, Session } from "../../../shared/types";
import { getProvider } from "../registry";
import { getSession } from "../../db/repositories/sessions";
import type { AgentServiceContext } from "./context";
import { HISTORY_CACHE_LIMIT } from "./utils";

/** 缓存键必须区分 configDir：同一引用在隔离配置目录下指向不同文件 */
export function historyKey(session: Session): string | null {
  if (!session.agentSessionId) return null;
  return `${session.agentId}\u0000${session.configDir ?? ""}\u0000${session.agentSessionId}`;
}

/**
 * 带缓存的历史回放。
 * 先问版本号（廉价），命中即返回；未命中才真正读取，再按 provider 给的版本号入缓存。
 */
export async function readHistoryCached(
  context: AgentServiceContext,
  session: Session,
): Promise<Message[]> {
  const provider = getProvider(session.agentId);
  const ref = session.agentSessionId;
  if (!provider || !ref) return [];

  const key = historyKey(session);
  if (!key) return [];

  const historyCtx = {
    cwd: session.cwd,
    configDir: session.configDir ?? null,
  };
  const version = await provider.historyVersion(ref, historyCtx);

  if (version !== null) {
    const cached = context.historyCache.get(key);
    if (cached && cached.version === version) {
      // LRU：命中后重新插入，使其成为"最近使用"
      context.historyCache.delete(key);
      context.historyCache.set(key, cached);
      return cached.messages;
    }
  }

  const messages = await provider.readHistory(ref, historyCtx);

  if (version !== null) {
    context.historyCache.set(key, { version, messages });
    while (context.historyCache.size > HISTORY_CACHE_LIMIT) {
      const oldest = context.historyCache.keys().next().value;
      if (oldest === undefined) break;
      context.historyCache.delete(oldest);
    }
  }
  return messages;
}

/**
 * 给本地已落库的旧消息补齐 diff 行号。
 *
 * lineStarts 是后加的字段：在此之前落库的 tool_call 没有行号，而历史展示
 * 优先读数据库，于是老会话的 diff 永远拿不到行号。provider 回放能算出这些
 * 行号（Claude 会话文件里有 originalFile / structuredPatch），这里按 callId
 * 合并回去 —— 只补缺失，不覆盖已有值。
 *
 * 没有「写文件类调用缺行号」时直接返回，避免为每一次打开会话都回放。
 */
export async function backfillLineStarts(
  context: AgentServiceContext,
  session: Session,
  messages: Message[],
): Promise<Message[]> {
  const missing = messages.some((message) =>
    message.content.some(
      (event) => event.type === "tool_call" && event.kind === "write" && !event.lineStarts,
    ),
  );
  if (!missing) return messages;

  const replayed = await readHistoryCached(context, session);
  if (replayed.length === 0) return messages;

  const byCall = new Map<string, number[]>();
  for (const message of replayed) {
    for (const event of message.content) {
      if (event.type === "tool_call" && event.callId && event.lineStarts) {
        byCall.set(event.callId, event.lineStarts);
      }
    }
  }
  if (byCall.size === 0) return messages;

  for (const message of messages) {
    for (const event of message.content) {
      if (event.type !== "tool_call" || event.lineStarts || !event.callId) continue;
      const starts = byCall.get(event.callId);
      if (starts) event.lineStarts = starts;
    }
  }
  return messages;
}

/**
 * 给本地已落库的旧消息补齐子代理委派元数据。
 *
 * 旧版本把 Agent 调用当成普通 tool_call + tool_result 落库，缺少
 * subagent_status（模型、状态、结果摘要），详情也无法按 agentId 加载；
 * 旧回放还可能把 <task-notification> 当成用户气泡。这里按 provider 回放
 * 补齐状态块，并过滤掉通知气泡 —— 只补缺失，不覆盖已有状态。
 */
export async function backfillSubagents(
  context: AgentServiceContext,
  session: Session,
  messages: Message[],
): Promise<Message[]> {
  const filtered = messages.filter((message) => {
    if (message.role !== "user" || message.content.length !== 1) return true;
    const event = message.content[0];
    return !(
      event.type === "text" &&
      event.content.trim().startsWith("<task-notification>")
    );
  });

  const isSubagentCall = (event: AgentEvent): boolean =>
    event.type === "tool_call" &&
    (event.kind === "subagent" || /^(agent|task)$/i.test(event.name));

  const needsBackfill = filtered.some((message) =>
    message.content.some((event) => {
      if (!isSubagentCall(event) || event.type !== "tool_call" || !event.callId) {
        return false;
      }
      return !message.content.some(
        (item) =>
          item.type === "subagent_status" && item.callId === event.callId,
      );
    }),
  );
  if (!needsBackfill) return filtered;

  const replayed = await readHistoryCached(context, session);
  if (replayed.length === 0) return filtered;

  const statusByCall = new Map<string, AgentEvent[]>();
  const callMeta = new Map<string, { target: string }>();
  for (const message of replayed) {
    for (const event of message.content) {
      if (
        event.type === "tool_call" &&
        event.callId &&
        (event.kind === "subagent" || /^(agent|task)$/i.test(event.name))
      ) {
        callMeta.set(event.callId, { target: event.target });
      } else if (event.type === "subagent_status" && event.callId) {
        const list = statusByCall.get(event.callId) ?? [];
        list.push(event);
        statusByCall.set(event.callId, list);
      }
    }
  }
  if (statusByCall.size === 0 && callMeta.size === 0) return filtered;

  for (const message of filtered) {
    for (const event of message.content) {
      if (!isSubagentCall(event) || event.type !== "tool_call" || !event.callId) {
        continue;
      }
      const meta = callMeta.get(event.callId);
      if (meta) {
        event.kind = "subagent";
        if (!event.target && meta.target) event.target = meta.target;
      }
      const already = message.content.some(
        (item) =>
          item.type === "subagent_status" && item.callId === event.callId,
      );
      if (already) continue;
      const statuses = statusByCall.get(event.callId);
      if (statuses?.length) message.content.push(...statuses);
    }
  }
  return filtered;
}

/** 释放单个会话的 CLI 侧数据；是否清理由 provider 的能力声明决定 */
export async function dropSessionArtifacts(
  context: AgentServiceContext,
  sessionId: string,
): Promise<void> {
  const session = getSession(context.ctx, sessionId);
  if (!session) return;
  const ref = session.agentSessionId;
  if (!ref) return;

  const provider = getProvider(session.agentId);
  if (provider?.manifest.capabilities.sessionCleanup) {
    await provider.deleteSession(ref, {
      cwd: session.cwd,
      configDir: session.configDir ?? null,
    });
  }
  const key = historyKey(session);
  if (key) context.historyCache.delete(key);
}
