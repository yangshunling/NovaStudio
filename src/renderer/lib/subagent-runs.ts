/**
 * 子代理委派分组
 *
 * 把消息事件流里同一个 assistant 轮次内的 Agent / Task 工具调用
 * （以及随后的 tool_result、subagent_status、subagent_event）收拢成一组，
 * 供「主会话 → 多个子代理」的可视化委派视图渲染。
 *
 * 只做事件消费，不认识具体 CLI 协议；所有信息来自 provider 归一化后的事件。
 */

import type { AgentEvent, SubagentStatus } from "@shared/types";

/** 一组委派里的单个子代理运行 */
export interface SubagentRun {
  callId?: string;
  name: string;
  /** 任务标题（Agent 工具的 description，缺省退回 target / 类型） */
  description: string;
  subagentType?: string;
  prompt?: string;
  input: unknown;
  agentId?: string;
  model?: string;
  status: SubagentStatus;
  startedAt?: number;
  durationMs?: number;
  result?: string;
  isError?: boolean;
  /** 子代理内部事件（实时转发或详情接口加载后填充） */
  transcript: AgentEvent[];
}

export interface ToolGroupItem {
  kind: "tool";
  call: Extract<AgentEvent, { type: "tool_call" }>;
  result: Extract<AgentEvent, { type: "tool_result" }> | null;
}

export interface StandaloneResultItem {
  kind: "result";
  ev: Extract<AgentEvent, { type: "tool_result" }>;
}

export interface PlainEventItem {
  kind: "event";
  ev: AgentEvent;
}

export interface SubagentGroupItem {
  kind: "subagents";
  runs: SubagentRun[];
}

export type RenderItem =
  | ToolGroupItem
  | StandaloneResultItem
  | PlainEventItem
  | SubagentGroupItem;

/** 是否为委派类工具调用（kind 由 provider 判定，旧数据按工具名兜底） */
export function isSubagentCall(
  call: Extract<AgentEvent, { type: "tool_call" }>,
): boolean {
  return call.kind === "subagent" || /^(agent|task)$/i.test(call.name);
}

/** 异步委派回执自带的内部元数据文本：不应展示为执行结果 */
export function isAsyncLaunchOutput(output: string): boolean {
  return /^Async agent launched successfully/i.test(output.trim());
}

function readString(input: unknown, keys: readonly string[]): string | undefined {
  if (!input || typeof input !== "object") return undefined;
  const record = input as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

/** 把 assistant 消息的事件数组配对成渲染项（子代理调用收拢成一组） */
export function groupAssistantEvents(events: AgentEvent[]): RenderItem[] {
  const items: RenderItem[] = [];
  let currentGroup: SubagentRun[] | null = null;
  /** 当前打开的委派组：callId → run */
  const openRuns = new Map<string, SubagentRun>();
  /** 跨组的全局索引：延迟到达的状态 / 详情事件仍能归到原委派 */
  const allRunsByCall = new Map<string, SubagentRun>();
  const allRunsByAgent = new Map<string, SubagentRun>();
  const allRuns: SubagentRun[] = [];

  const flushGroup = () => {
    currentGroup = null;
    openRuns.clear();
  };

  const findRun = (callId?: string, agentId?: string): SubagentRun | undefined => {
    if (callId && allRunsByCall.has(callId)) return allRunsByCall.get(callId);
    if (agentId && allRunsByAgent.has(agentId)) return allRunsByAgent.get(agentId);
    return undefined;
  };

  const createRun = (
    call: Extract<AgentEvent, { type: "tool_call" }>,
  ): SubagentRun => {
    if (call.callId && openRuns.has(call.callId)) {
      return openRuns.get(call.callId)!;
    }
    const host = (call.input && typeof call.input === "object"
      ? call.input
      : {}) as Record<string, unknown>;
    const subagentType = readString(host, [
      "subagent_type",
      "subagentType",
      "agentType",
      "agent_type",
    ]);
    const description =
      call.target ||
      readString(host, ["description", "title"]) ||
      subagentType ||
      call.name;
    const run: SubagentRun = {
      callId: call.callId,
      name: call.name,
      description,
      subagentType,
      prompt: readString(host, ["prompt", "task", "instruction"]),
      input: call.input,
      status: "running",
      transcript: [],
    };
    if (call.callId) allRunsByCall.set(call.callId, run);
    allRuns.push(run);

    if (!currentGroup) {
      currentGroup = [];
      items.push({ kind: "subagents", runs: currentGroup });
    }
    currentGroup.push(run);
    if (call.callId) openRuns.set(call.callId, run);
    return run;
  };

  for (const ev of events) {
    if (ev.type === "tool_call" && isSubagentCall(ev)) {
      createRun(ev);
      continue;
    }

    if (ev.type === "subagent_status") {
      const run = findRun(ev.callId, ev.agentId);
      if (!run) continue;
      if (ev.callId && !allRunsByCall.has(ev.callId)) allRunsByCall.set(ev.callId, run);
      if (ev.agentId) allRunsByAgent.set(ev.agentId, run);
      // 运行中的初始状态不覆盖已经拿到的终态（通知可能先于某些补发事件）
      if (run.status === "running" || ev.status !== "running") {
        run.status = ev.status;
      }
      if (!run.agentId && ev.agentId) run.agentId = ev.agentId;
      if (!run.subagentType && ev.subagentType) run.subagentType = ev.subagentType;
      if (!run.description || run.description === run.name) {
        if (ev.description) run.description = ev.description;
      } else if (
        ev.description &&
        /^(agent|task)$/i.test(run.description)
      ) {
        run.description = ev.description;
      }
      if (!run.model && ev.model) run.model = ev.model;
      if (ev.startedAt !== undefined) run.startedAt = ev.startedAt;
      if (ev.durationMs !== undefined) run.durationMs = ev.durationMs;
      if (ev.result !== undefined) run.result = ev.result;
      if (ev.status === "failed") run.isError = true;
      continue;
    }

    if (ev.type === "subagent_event") {
      const run = findRun(ev.callId);
      if (!run) continue;
      run.transcript.push(ev.event);
      continue;
    }

    if (ev.type === "tool_result" && ev.callId && allRunsByCall.has(ev.callId)) {
      const run = allRunsByCall.get(ev.callId)!;
      run.isError = !!ev.isError;
      // 旧数据没有 subagent_status 事件，异步回执文本里带着 agentId，可据此懒加载详情
      if (!run.agentId) {
        const agentId = ev.output.match(/agentId:\s*([A-Za-z0-9_-]+)/)?.[1];
        if (agentId) run.agentId = agentId;
      }
      if (!isAsyncLaunchOutput(ev.output)) {
        if (ev.output.trim()) run.result = ev.output;
        // 同步子代理：工具回执到达即结束；异步回执保持 running 等待任务通知
        if (run.status === "running") {
          run.status = ev.isError ? "failed" : "completed";
        }
      }
      continue;
    }

    if (ev.type === "tool_call") {
      flushGroup();
      items.push({ kind: "tool", call: ev, result: null });
      continue;
    }

    if (ev.type === "tool_result") {
      // 只配对非子代理的工具调用
      let matched = false;
      for (let j = items.length - 1; j >= 0; j -= 1) {
        const it = items[j];
        if (it.kind !== "tool" || it.result) continue;
        const sameCall =
          ev.callId && it.call.callId
            ? ev.callId === it.call.callId
            : it.call.name === ev.name;
        if (!sameCall) continue;
        it.result = ev;
        matched = true;
        break;
      }
      if (!matched) items.push({ kind: "result", ev });
      continue;
    }

    if (ev.type === "usage" || ev.type === "done" || ev.type === "message_end") {
      // 旁路元数据不打断委派分组
      if (ev.type === "message_end") {
        flushGroup();
        for (const block of ev.blocks) {
          for (const item of groupAssistantEvents([block])) {
            items.push(item);
          }
        }
      }
      continue;
    }

    // 思考 / 正文 / 错误等会切分委派组
    flushGroup();
    items.push({ kind: "event", ev });
  }

  // 给还没有 agentId 的回执补上：状态事件可能只带 callId / 只带 agentId
  for (const run of allRuns) {
    if (run.agentId) allRunsByAgent.set(run.agentId, run);
  }

  return items;
}

/** 取出消息里所有子代理调用对应的 callId（供 parts 转换跳过原始工具卡片） */
export function subagentCallIds(events: AgentEvent[]): Set<string> {
  const ids = new Set<string>();
  for (const item of groupAssistantEvents(events)) {
    if (item.kind !== "subagents") continue;
    for (const run of item.runs) {
      if (run.callId) ids.add(run.callId);
    }
  }
  return ids;
}

/** 渲染层展示用的结果预览：取第一段非空正文，截断到合理长度 */
export function subagentPreview(run: SubagentRun): string {
  const raw = run.result ?? run.prompt ?? "";
  const first = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!first) return run.description;
  return first.length > 160 ? `${first.slice(0, 160)}…` : first;
}
