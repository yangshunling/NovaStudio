import type { AgentEvent } from "../../../shared/types";
import { DEFAULT_SETTINGS } from "../../../shared/types";
import type { DbContext } from "../../db/context";
import { getSetting } from "../../db/repositories/settings";

/** 历史缓存容量上限（超出后淘汰最久未使用的条目） */
export const HISTORY_CACHE_LIMIT = 32;

/** 退出时等待运行收尾的上限：超时后仍然退出，避免应用关不掉 */
export const SHUTDOWN_TIMEOUT_MS = 5000;

/** 单次运行超时（毫秒）：来自设置里的分钟数，非法值回退默认 */
export function resolveTimeoutMs(ctx: DbContext): number {
  const raw = getSetting(ctx, "agentTimeoutMinutes");
  const minutes = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return DEFAULT_SETTINGS.agentTimeoutMinutes * 60_000;
  }
  // 向下取整会把 0.5 分钟变成 0ms（立即超时）；这里至少保留 1 分钟
  return Math.max(1, Math.round(minutes)) * 60_000;
}

/**
 * 取事件流里最后一段非空正文。
 *
 * message_end 已在 appendEvent 里收敛成普通 text 块，因此这里直接倒序找 text。
 * 工作流多轮共用同一个会话时，返回值只代表「本轮」的最终正文。
 */
export function lastAssistantText(content: AgentEvent[]): string {
  for (let i = content.length - 1; i >= 0; i -= 1) {
    const event = content[i];
    if (event.type !== "text") continue;
    const text = event.content.trim();
    if (text) return text;
  }
  return "";
}

/**
 * 运行异常收尾时，把仍处于 running 的子代理标记为 stopped。
 *
 * 正常收到 task_notification 的子代理会有终态；用户中断 / 超时 / 进程异常退出时
 * CLI 可能来不及发通知，如果不补，历史里委派卡片会永远停在“进行中”。
 */
export function markRunningSubagentsStopped(content: AgentEvent[]): AgentEvent[] {
  const latestStatus = new Map<
    string,
    Extract<AgentEvent, { type: "subagent_status" }>
  >();
  const calls = new Map<string, boolean>();

  for (const event of content) {
    if (
      event.type === "tool_call" &&
      event.callId &&
      (event.kind === "subagent" || /^(agent|task)$/i.test(event.name))
    ) {
      if (!calls.has(event.callId)) calls.set(event.callId, false);
    } else if (
      event.type === "tool_result" &&
      event.callId &&
      calls.has(event.callId)
    ) {
      calls.set(event.callId, true);
    } else if (event.type === "subagent_status") {
      const key =
        event.callId ?? (event.agentId ? `agent:${event.agentId}` : undefined);
      if (key) latestStatus.set(key, event);
    }
  }

  const updates: AgentEvent[] = [];
  const coveredCalls = new Set<string>();
  for (const event of latestStatus.values()) {
    if (event.callId) coveredCalls.add(event.callId);
    if (event.status !== "running") continue;
    updates.push({
      type: "subagent_status",
      ...(event.callId ? { callId: event.callId } : {}),
      ...(event.agentId ? { agentId: event.agentId } : {}),
      status: "stopped",
      ...(event.subagentType ? { subagentType: event.subagentType } : {}),
      ...(event.description ? { description: event.description } : {}),
      ...(event.model ? { model: event.model } : {}),
    });
  }
  for (const [callId, hasResult] of calls) {
    if (coveredCalls.has(callId) || hasResult) continue;
    updates.push({ type: "subagent_status", callId, status: "stopped" });
  }
  return updates;
}
