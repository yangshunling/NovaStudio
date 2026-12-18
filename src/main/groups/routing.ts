/**
 * 团队发言路由
 *
 * 用户发来不带 @ 的指令时，由宿主调一次轻量的一次性生成（与标题总结同一套
 * provider.complete 能力，不开工具、不落历史、不进入 CLI 对话记录），
 * 让模型只从当前群内已启用的成员里挑最合适的一位；判断不出来一律回退
 * 给通用助手。
 */

import type { DbContext } from "../db/context";
import type { GroupMemberSummary, Session } from "../../shared/types";
import { resolveCompletionProvider } from "../agents/complete";
import { readSessionMessages } from "../db/repositories/sessions";
import { BASE_CHAT_NAME } from "../agents/chat-identity";
import { t } from "../i18n";

/** 路由判断超时：超时按未命中处理，不拖慢用户消息 */
export const GROUP_ROUTE_TIMEOUT_MS = 20_000;
const MAX_CONTEXT_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 600;
const MAX_CONTEXT_CHARS = 6000;
const MAX_INSTRUCTION_CHARS = 4000;

export const GROUP_ROUTE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    assigneeId: { type: ["string", "null"] },
    reason: { type: "string", maxLength: 80 },
  },
  required: ["assigneeId", "reason"],
  additionalProperties: false,
};

export interface RouteDecision {
  targetEmployeeId: string | null;
  routedBy: "router" | "fallback";
  reason?: string;
}

interface TextEvent {
  type: string;
  content?: unknown;
}

/** 从消息事件流里取纯文本（忽略思考、工具调用、图片等） */
function textOfMessage(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return (content as TextEvent[])
    .filter(
      (event): event is TextEvent & { content: string } =>
        event?.type === "text" && typeof event.content === "string",
    )
    .map((event) => event.content)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 最近几轮群聊上下文（只取正文，截断后送给路由模型） */
export function buildRecentDialogue(
  ctx: DbContext,
  session: Session,
  members: GroupMemberSummary[],
): string {
  const messages = readSessionMessages(ctx, session.id) ?? [];
  const names = new Map(members.map((member) => [member.id, member.name]));
  const lines: string[] = [];
  for (let i = messages.length - 1; i >= 0 && lines.length < MAX_CONTEXT_MESSAGES; i -= 1) {
    const message = messages[i];
    if (message.role !== "user" && message.role !== "assistant") continue;
    const text = textOfMessage(message.content);
    if (!text) continue;
    const speaker =
      message.role === "user"
        ? "用户"
        : message.employeeId
          ? (names.get(message.employeeId) ?? "某位成员")
          : BASE_CHAT_NAME;
    lines.push(`${speaker}：${truncate(text, MAX_MESSAGE_CHARS)}`);
  }
  // 从尾部向前累加预算，保证最近的对话优先保留
  const kept: string[] = [];
  let total = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const next = total + lines[i].length;
    if (kept.length > 0 && next > MAX_CONTEXT_CHARS) break;
    kept.push(lines[i]);
    total = next;
  }
  return kept.reverse().join("\n");
}

export function buildRoutingPrompt(input: {
  groupName: string;
  candidates: GroupMemberSummary[];
  dialogue: string;
  instruction: string;
  imageCount: number;
}): string {
  const roster = input.candidates
    .map((member) => {
      const role = member.role ? `（${member.role}）` : "";
      const desc = truncate(member.description.replace(/\s+/g, " ").trim(), 120);
      return `- id=${member.id} ${member.name}${role}${desc ? `：${desc}` : ""}`;
    })
    .join("\n");
  const instruction =
    input.instruction.trim() ||
    "（用户只发送了图片，没有文字说明）";
  const withImages =
    input.imageCount > 0
      ? `${truncate(instruction, MAX_INSTRUCTION_CHARS)}（附带 ${input.imageCount} 张图片）`
      : truncate(instruction, MAX_INSTRUCTION_CHARS);

  return [
    `你是「${input.groupName}」AI 团队的协调者（通用助手）。请判断用户这条最新指令最适合交给群里哪一位成员处理。`,
    "",
    "【群内可选成员】",
    roster,
    "",
    "【最近对话】",
    input.dialogue || "（暂无历史对话）",
    "",
    "【当前指令】",
    withImages,
    "",
    "【判断规则】",
    "1. 只在明显最适合某一位成员时选择他；闲聊、泛泛提问、跨多人职责、信息不足时一律返回 null。",
    "2. 只能从上面的可选成员里选，assigneeId 必须是清单里的 id 原样照抄，不能编造。",
    "3. 如果当前指令是在追问某位成员刚交付的内容，优先继续交给同一位成员。",
    "4. reason 用一句不超过 40 字的中文说明为什么交给此人。",
    "5. 只输出符合 schema 的 JSON：{\"assigneeId\": \"<id 或 null>\", \"reason\": \"...\"}。",
  ].join("\n");
}

function parseDecision(
  raw: string,
  candidates: GroupMemberSummary[],
): { assigneeId: string | null; reason?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // 兜底：截取第一个 JSON 对象
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return { assigneeId: null };
    try {
      parsed = JSON.parse(raw.slice(start, end + 1));
    } catch {
      return { assigneeId: null };
    }
  }
  if (!parsed || typeof parsed !== "object") return { assigneeId: null };
  const record = parsed as Record<string, unknown>;
  const rawId = typeof record.assigneeId === "string" ? record.assigneeId.trim() : null;
  const reason = typeof record.reason === "string" ? record.reason.trim().slice(0, 80) : "";
  const valid = rawId ? candidates.some((member) => member.id === rawId) : false;
  return {
    assigneeId: valid ? rawId : null,
    ...(reason ? { reason } : {}),
  };
}

export interface RouteInstructionInput {
  ctx: DbContext;
  session: Session;
  groupName: string;
  members: GroupMemberSummary[];
  instruction: string;
  imageCount: number;
  signal: AbortSignal;
  timeoutMs?: number;
}

/**
 * 调用路由模型给出指派结论。
 *
 * - 任何失败（未配置一次性生成 / 超时 / 返回非法）都回退为通用助手；
 * - 调用方取消（signal.aborted）时原样抛出，由调用方走取消流程。
 */
export async function routeInstruction(
  input: RouteInstructionInput,
): Promise<RouteDecision> {
  const candidates = input.members.filter((member) => member.enabled);
  const fallback = (reason?: string): RouteDecision => ({
    targetEmployeeId: null,
    routedBy: "fallback",
    ...(reason ? { reason } : {}),
  });

  if (candidates.length === 0) return fallback();
  const instruction = input.instruction.trim();
  // 纯图片消息没有可判断的文本：直接交给通用助手
  if (!instruction) return fallback();

  let provider: ReturnType<typeof resolveCompletionProvider>;
  try {
    provider = resolveCompletionProvider(t("groups.routing.purpose"));
  } catch (err) {
    console.warn("[groups] 路由能力不可用，回退通用助手：", err);
    return fallback();
  }

  const prompt = buildRoutingPrompt({
    groupName: input.groupName,
    candidates,
    dialogue: buildRecentDialogue(input.ctx, input.session, input.members),
    instruction,
    imageCount: input.imageCount,
  });

  try {
    const raw = await provider.complete({
      prompt,
      cwd: input.session.cwd,
      timeoutMs: input.timeoutMs ?? GROUP_ROUTE_TIMEOUT_MS,
      signal: input.signal,
      jsonSchema: GROUP_ROUTE_SCHEMA,
    });
    const decision = parseDecision(raw, candidates);
    if (!decision.assigneeId) return fallback(decision.reason);
    return {
      targetEmployeeId: decision.assigneeId,
      routedBy: "router",
      ...(decision.reason ? { reason: decision.reason } : {}),
    };
  } catch (err) {
    if (input.signal.aborted) throw err;
    console.warn("[groups] 路由判断失败，回退通用助手：", err);
    return fallback();
  }
}
