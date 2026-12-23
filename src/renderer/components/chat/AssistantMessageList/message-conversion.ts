import type { ThreadMessageLike } from "@assistant-ui/react";
import type {
  AgentEvent,
  GroupDelegationMeta,
  Message,
  ToolResultImage,
} from "@shared/types";
import { formatJson } from "../../../lib/utils";
import { imageSrc } from "../../../lib/attachment";
import {
  groupAssistantEvents,
  isSubagentCall,
  type SubagentRun,
} from "../../../lib/subagent-runs";

/** 模块级空实现：保持 assistant-ui store 对象的引用稳定 */
export const NOOP_ON_NEW = async (): Promise<void> => {};

/** 合成分派消息缓存：同一条用户消息 + 同一种状态复用同一个对象，避免流式期间重建 */
const delegationCache = new WeakMap<object, Map<string, Message>>();

export function delegationMessage(
  userMessage: Message,
  delegation: GroupDelegationMeta,
): Message {
  const key = `${delegation.state}:${delegation.targetEmployeeId ?? ""}:${delegation.targetSnapshot?.name ?? ""}:${delegation.reason ?? ""}`;
  let byState = delegationCache.get(userMessage);
  if (!byState) {
    byState = new Map();
    delegationCache.set(userMessage, byState);
  }
  const cached = byState.get(key);
  if (cached) return cached;
  const message: Message = {
    id: `delegation:${userMessage.id}:${delegation.state}`,
    role: "assistant",
    content: [],
    timestamp: userMessage.timestamp,
    employeeId: null,
    meta: { groupDelegation: delegation },
  };
  byState.set(key, message);
  return message;
}

export function toThreadMessage(message: Message, streaming: boolean): ThreadMessageLike {
  if (message.role === "system") {
    // 宿主写入的分隔提示：不是 Agent 回复，渲染成时间线上的分界线
    return {
      id: message.id,
      role: "system",
      createdAt: new Date(message.timestamp),
      content: textFromEvents(message.content),
    };
  }

  if (message.role === "user") {
    return {
      id: message.id,
      role: "user",
      createdAt: new Date(message.timestamp),
      content: userContentParts(message.content),
    };
  }

  /*
   * 群聊分派消息：内容由 AssistantMessage 按 groupDelegation 渲染，
   * 不携带正文 part，也不显示复制 / 重新生成操作。
   */
  if (message.meta?.groupDelegation) {
    return {
      id: message.id,
      role: "assistant",
      createdAt: new Date(message.timestamp),
      status: { type: "complete", reason: "stop" },
      content: [],
      metadata: {
        custom: {
          employeeId: null,
          groupDelegation: message.meta.groupDelegation,
        },
      },
    };
  }

  return {
    id: message.id,
    role: "assistant",
    createdAt: new Date(message.timestamp),
    status: streaming
      ? { type: "running" }
      : { type: "complete", reason: "stop" },
    content: assistantParts(message),
    /*
     * 回答者随消息一起带进 assistant-ui 的展示层。
     * 只有「确实记录过」才写这个键：undefined 要留给渲染时回退到会话绑定，
     * 直接写成 null 会被误读成「当时就没用员工」。
     */
    ...(message.employeeId !== undefined ||
    message.meta?.groupActor ||
    message.meta?.groupHandoff
      ? {
          metadata: {
            custom: {
              ...(message.employeeId !== undefined
                ? { employeeId: message.employeeId }
                : {}),
              ...(message.meta?.groupActor
                ? { groupActor: message.meta.groupActor }
                : {}),
              ...(message.meta?.groupHandoff
                ? { groupHandoff: message.meta.groupHandoff }
                : {}),
            },
          },
        }
      : {}),
  };
}

/*
 * 事件 → part 对象缓存。
 *
 * 流式期间每条 delta 都让最后一条消息的 content 数组换新，assistant-ui 会
 * 重新调用 convertMessage；但此前的 text / tool_call 事件对象本身没变。
 * 按事件对象缓存 part，已完成的块在后续刷新里保持同一引用，卡片与文本块
 * 不会因为外层重建而被连带重渲染。
 */
const simplePartCache = new WeakMap<object, any>();
const toolResultCache = new WeakMap<
  object,
  { output: string; isError?: boolean; images?: ToolResultImage[] }
>();
const toolCallPartCache = new WeakMap<
  object,
  { base: any; linked: WeakMap<object, any> }
>();
const partSourceEvent = new WeakMap<object, object>();

function getSimplePart(event: object, build: () => any): any {
  const cached = simplePartCache.get(event);
  if (cached) return cached;
  const part = build();
  simplePartCache.set(event, part);
  return part;
}

function getToolResult(event: {
  type: "tool_result";
  output: string;
  isError?: boolean;
  images?: ToolResultImage[];
}): { output: string; isError?: boolean; images?: ToolResultImage[] } {
  const cached = toolResultCache.get(event);
  if (cached) return cached;
  const result = {
    output: event.output,
    isError: event.isError,
    images: event.images,
  };
  toolResultCache.set(event, result);
  return result;
}

function attachToolResult(part: any, result: object, isError?: boolean): any {
  const source = partSourceEvent.get(part);
  const cache = source ? toolCallPartCache.get(source) : undefined;
  if (!cache) return { ...part, result, isError: !!isError };
  const cached = cache.linked.get(result);
  if (cached) return cached;
  const linked = { ...part, result, isError: !!isError };
  cache.linked.set(result, linked);
  return linked;
}

function assistantParts(
  message: Message,
): Extract<ThreadMessageLike["content"], readonly unknown[]> {
  const parts: any[] = [];

  /*
   * 历史消息修复：旧版解码在并行工具调用时可能把同一个 callId 的
   * tool_call 记录两次，而 tool_result 只有一份。顺序配对只能关掉其中
   * 一个，另一份会永久停在“进行中”。这里按 callId 收集已有结果，
   * 最后把仍未配对的同名调用一并补上结果（重复的那份也视为完成）。
   */
  const resultsByCall = new Map<
    string,
    { output: string; isError?: boolean; images?: ToolResultImage[] }
  >();
  for (const event of message.content) {
    if (event.type === "tool_result" && event.callId && !resultsByCall.has(event.callId)) {
      resultsByCall.set(event.callId, getToolResult(event));
    }
  }

  /*
   * 子代理委派：把 Agent / Task 调用与它的回执、状态、内部事件收拢成
   * 一个 novaSubagents data part，由 SubagentGroup 渲染成可视化工作流。
   */
  const subagentCallIdSet = new Set<string>();
  const subagentGroups = new Map<string, SubagentRun[]>();
  for (const item of groupAssistantEvents(message.content)) {
    if (item.kind !== "subagents") continue;
    const firstCallId = item.runs[0]?.callId;
    for (const run of item.runs) {
      if (run.callId) subagentCallIdSet.add(run.callId);
    }
    if (firstCallId) subagentGroups.set(firstCallId, item.runs);
  }

  for (const event of message.content) {
    if (event.type === "subagent_status" || event.type === "subagent_event") {
      continue;
    }
    switch (event.type) {
      case "thinking":
        parts.push(
          getSimplePart(event, () => ({
            type: "reasoning",
            id: `${message.id}-reason-${parts.length}`,
            text: event.content,
          })),
        );
        break;
      case "text":
        parts.push(
          getSimplePart(event, () => ({
            type: "text",
            id: `${message.id}-text-${parts.length}`,
            text: event.content,
          })),
        );
        break;
      case "tool_call": {
        if (
          (event.callId && subagentCallIdSet.has(event.callId)) ||
          isSubagentCall(event)
        ) {
          const runs = event.callId ? subagentGroups.get(event.callId) : undefined;
          if (runs) {
            parts.push({
              type: "data",
              name: "novaSubagents",
              data: { runs },
            });
          }
          break;
        }
        let cache = toolCallPartCache.get(event);
        if (!cache) {
          const base = {
            type: "tool-call",
            toolCallId: event.callId ?? `${message.id}-tool-${parts.length}`,
            toolName: event.name,
            args: asJSONObject(event.input),
            argsText: formatJson(event.input),
            providerMetadata: {
              nova: {
                kind: event.kind,
                target: event.target,
                lineStarts: event.lineStarts,
              },
            },
          };
          cache = { base, linked: new WeakMap() };
          toolCallPartCache.set(event, cache);
          partSourceEvent.set(base, event);
        }
        parts.push(cache.base);
        break;
      }
      case "tool_result": {
        if (event.callId && subagentCallIdSet.has(event.callId)) break;
        const index = findOpenTool(parts, event.name, event.callId);
        const result = getToolResult(event);
        if (index >= 0) {
          parts[index] = attachToolResult(parts[index], result, event.isError);
        } else {
          parts.push(
            getSimplePart(event, () => ({
              type: "tool-call",
              toolCallId: `${message.id}-tool-${parts.length}`,
              toolName: event.name,
              args: {},
              result,
              isError: !!event.isError,
            })),
          );
        }
        break;
      }
      case "error":
        parts.push(
          getSimplePart(event, () => ({
            type: "data",
            name: "novaError",
            data: { message: event.message },
          })),
        );
        break;
      case "warning":
        parts.push(
          getSimplePart(event, () => ({
            type: "data",
            name: "novaWarning",
            data: { message: event.message },
          })),
        );
        break;
      case "message_end":
        parts.push(...assistantParts({ ...message, content: event.blocks }));
        break;
      default:
        break;
    }
  }

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part?.type !== "tool-call" || part.result !== undefined) continue;
    const result = resultsByCall.get(part.toolCallId);
    if (result) parts[i] = attachToolResult(part, result, result.isError);
  }

  return parts;
}

function findOpenTool(parts: any[], name: string, callId?: string): number {
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const part = parts[i];
    if (
      part?.type === "tool-call" &&
      part.result === undefined &&
      (callId ? part.toolCallId === callId : part.toolName === name)
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * 用户消息 → assistant-ui parts。
 * 图片转成 data URL；纯图片消息没有 text part，避免气泡里多出一行空白。
 */
function userContentParts(
  events: AgentEvent[],
): Extract<ThreadMessageLike["content"], readonly unknown[]> {
  const parts: any[] = [];
  for (const event of events) {
    if (event.type === "text") {
      if (event.content) parts.push({ type: "text", text: event.content });
    } else if (event.type === "image") {
      const src = imageSrc(event);
      if (src) parts.push({ type: "image", image: src });
    } else if (event.type === "reference") {
      parts.push({
        type: "data",
        name: "novaReference",
        data: {
          kind: event.kind,
          name: event.name,
          detail: event.detail,
        },
      });
    }
  }
  return parts;
}

function textFromEvents(events: AgentEvent[]): string {
  return events
    .filter((event): event is Extract<AgentEvent, { type: "text" }> => event.type === "text")
    .map((event) => event.content)
    .join("");
}

function asJSONObject(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : { value: input };
}
