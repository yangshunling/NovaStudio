import type { Message } from "@shared/types";

/**
 * 消息窗口按「渲染成本」而不是条数来定。
 *
 * 只限制条数并不能限制成本：实测本地库中最长的会话有 40 条消息、
 * 正文合计 143 万字符，其中单条就有 32 万字符。按条数挂载 120 条时，
 * 打开会话会把全部正文一次性交给 Markdown 解析（约 1.6ms/KB），
 * 直接卡住一两秒。这里同时限制正文长度与事件数：
 * - 正文按字符计；
 * - 每个事件（工具调用 / 结果）折算固定权重，避免几百张工具卡片撑爆 DOM。
 */
const INITIAL_TEXT_BUDGET = 120_000;
const LOAD_EARLIER_BUDGET = 80_000;
/** 单次最多展开多少条（防止大量短消息一次挂太多） */
const LOAD_EARLIER_STEP = 40;
/** 首次最多挂载多少条 */
const INITIAL_MESSAGE_WINDOW = 120;
/** 单个事件折算的正文权重 */
const EVENT_WEIGHT = 120;

/** 估算一条消息的渲染成本 */
function messageWeight(message: Message): number {
  let chars = 0;
  for (const event of message.content) {
    if (event.type === "text" || event.type === "thinking") {
      chars += event.content.length;
    } else if (event.type === "tool_result") {
      // 工具输出可能很大；未展开时虽被截断展示，仍按原文长度折算成本
      chars += event.output.length;
    } else if (event.type === "tool_call") {
      // 写文件 / 编辑类工具卡片可能带行级 diff，按固定权重估算
      chars += event.kind === "write" ? 2_000 : EVENT_WEIGHT * 2;
    } else if (event.type === "subagent_event") {
      const inner = event.event;
      if (inner.type === "text" || inner.type === "thinking") {
        chars += inner.content.length;
      } else {
        chars += EVENT_WEIGHT;
      }
    }
  }
  return chars + message.content.length * EVENT_WEIGHT;
}

/**
 * 最近的窗口起点：从末尾往前累加，直到超出预算。
 * 最后一条消息无论多大都要包含，否则打开会话会是一片空白。
 */
export function windowStartFor(messages: readonly Message[]): number {
  let weight = 0;
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const next = messageWeight(messages[i]);
    if (
      count > 0 &&
      (count >= INITIAL_MESSAGE_WINDOW || weight + next > INITIAL_TEXT_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, messages.length - count);
}

/** 「载入更早」：从当前窗口继续往前，直到用完本次预算 */
export function earlierStartFor(messages: readonly Message[], start: number): number {
  let weight = 0;
  let count = 0;
  let index = start - 1;
  for (; index >= 0; index -= 1) {
    const next = messageWeight(messages[index]);
    if (
      count > 0 &&
      (count >= LOAD_EARLIER_STEP || weight + next > LOAD_EARLIER_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, index + 1);
}
