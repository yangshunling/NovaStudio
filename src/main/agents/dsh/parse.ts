/**
 * DeepSeek Harness headless --json 流解码
 *
 * 每行一个 JSON 对象（见 @deepseek-ai/dsh-headless json-stream）：
 *   session / status(turn_start | step_start | step_end | turn_end) /
 *   thinking / text / tool_call / tool_result / final / error
 *
 * 与 Claude 的差异：
 * - text / thinking 来自「提交后的 assistant 消息」整块下发，没有逐 token 增量；
 * - 没有控制通道（权限询问），也没有子代理转发事件；
 * - usage 逐 step 随 step_end 上报，这里在 final 处汇总成整轮用量。
 */

import type { AgentEvent, ToolKind } from "../../../shared/types";
import { TOOL_TARGET_KEYS, readStringField } from "../../../shared/tool-input";

/** dsh 工具名 → 展示分类（dsh 的 read / write / edit / grep / glob / pwsh / subagent…） */
const KIND_BY_TOOL: Record<string, ToolKind> = {
  read: "read",
  read_image: "read",
  write: "write",
  edit: "write",
  apply_patch: "write",
  glob: "search",
  grep: "search",
  web_search: "search",
  web_fetch: "search",
  bash: "exec",
  pwsh: "exec",
  subagent: "subagent",
  subagent_fork: "subagent",
};

export interface DshDecodedLine {
  sessionId: string | null;
  event: AgentEvent | AgentEvent[] | null;
}

interface UsageTotals {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
}

interface UsageState {
  totals: UsageTotals;
  seen: boolean;
}

function describeDshTool(
  name: string,
  input: unknown,
): { kind: ToolKind; target: string } {
  const kind = KIND_BY_TOOL[name.toLowerCase()] ?? "other";
  if (!input || typeof input !== "object") return { kind, target: "" };
  const record = input as Record<string, unknown>;
  if (kind === "subagent") {
    return {
      kind,
      target: readStringField(record, ["description", "agent", "name", "prompt"]).slice(0, 200),
    };
  }
  return { kind, target: readStringField(record, TOOL_TARGET_KEYS) };
}

/** tool_result.error 的持久化形状是 { name, code, reason? }；按可读文本还原 */
function formatToolError(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const parts = [record.name, record.code, record.reason].filter(
      (part): part is string => typeof part === "string" && part.length > 0,
    );
    if (parts.length > 0) return parts.join(": ");
    try {
      return JSON.stringify(error);
    } catch {
      return "";
    }
  }
  return "";
}

/** turn_end reason → 失败说明；completed 返回 null（成功） */
function failureMessage(reason: unknown): string | null {
  if (!reason || typeof reason !== "object") {
    // 没有终态 reason（无完成轮次）由退出码兜底，不在这里编造错误
    return null;
  }
  const kind = (reason as { kind?: unknown }).kind;
  if (kind === "completed") return null;
  const error = (reason as { error?: unknown }).error;
  if (
    error &&
    typeof error === "object" &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    return (error as { message: string }).message;
  }
  return `DeepSeek Harness 本轮未成功完成（${typeof kind === "string" ? kind : "unknown"}）`;
}

function accumulateStepUsage(state: UsageState, raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const usage = raw as Record<string, unknown>;
  const num = (value: unknown): number =>
    typeof value === "number" && Number.isFinite(value) ? value : 0;
  state.totals.inputTokens += num(usage.inputTokens);
  state.totals.outputTokens += num(usage.outputTokens);
  // step 用量字段：cacheReadTokens / cacheWriteTokens（对应宿主 cache read / creation）
  state.totals.cacheReadInputTokens += num(usage.cacheReadTokens);
  state.totals.cacheCreationInputTokens += num(usage.cacheWriteTokens);
  state.seen = true;
}

/** 每次运行新建解码器：记住本次运行内 callId → 工具名，并累计整轮用量 */
export function createStreamDecoder(): (line: string) => DshDecodedLine | null {
  const callNames = new Map<string, string>();
  const usageState: UsageState = {
    totals: {
      inputTokens: 0,
      outputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 0,
    },
    seen: false,
  };

  return (line: string): DshDecodedLine | null => {
    let obj: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      obj = parsed as Record<string, unknown>;
    } catch {
      return null; // 非 JSON 行（CLI 诊断等）忽略
    }

    switch (obj.type) {
      case "session":
        return {
          sessionId: typeof obj.sessionId === "string" ? obj.sessionId : null,
          event: null,
        };
      case "status":
        if (obj.phase === "step_end") accumulateStepUsage(usageState, obj.usage);
        return null;
      case "thinking": {
        const text = typeof obj.text === "string" ? obj.text : "";
        return text ? { sessionId: null, event: { type: "thinking", content: text } } : null;
      }
      case "text": {
        const text = typeof obj.text === "string" ? obj.text : "";
        return text ? { sessionId: null, event: { type: "text", content: text } } : null;
      }
      case "tool_call": {
        const callId = typeof obj.callId === "string" ? obj.callId : undefined;
        const name = typeof obj.tool === "string" && obj.tool ? obj.tool : "tool";
        if (callId) callNames.set(callId, name);
        const display = describeDshTool(name, obj.input);
        return {
          sessionId: null,
          event: {
            type: "tool_call",
            ...(callId ? { callId } : {}),
            name,
            input: obj.input ?? {},
            kind: display.kind,
            target: display.target,
          },
        };
      }
      case "tool_result": {
        const callId = typeof obj.callId === "string" ? obj.callId : undefined;
        const name = (callId && callNames.get(callId)) || "tool";
        const result = typeof obj.result === "string" ? obj.result : "";
        const extra = formatToolError(obj.error);
        const output = extra ? (result ? `${result}\n${extra}` : extra) : result;
        return {
          sessionId: null,
          event: {
            type: "tool_result",
            ...(callId ? { callId } : {}),
            name,
            output,
            isError: obj.status === "error",
          },
        };
      }
      case "final": {
        const events: AgentEvent[] = [];
        if (usageState.seen) {
          events.push({ type: "usage", ...usageState.totals });
        }
        const message = failureMessage(obj.reason);
        if (message) events.push({ type: "error", message, fatal: true });
        return events.length > 0 ? { sessionId: null, event: events } : null;
      }
      case "error": {
        const message =
          typeof obj.message === "string" && obj.message
            ? obj.message
            : "DeepSeek Harness 执行失败";
        return { sessionId: null, event: { type: "error", message, fatal: true } };
      }
      default:
        return null;
    }
  };
}
