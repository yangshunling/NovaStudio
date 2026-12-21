/**
 * 团队协作协议
 *
 * 通用助手（协调者）在群聊里通过「回复以 @成员姓名 开头」来派活：
 * 宿主解析这条回复得到被唤醒的成员，再把协调者原文作为该成员的指令
 * 启动下一轮；成员完成后宿主再把通用助手请回来分析并决定下一步。
 *
 * 这里只做纯函数：解析分派、拼宿主侧的交接提示词，方便单测覆盖。
 */

import type { GroupMemberSummary } from "../../shared/types";
import { GROUP_ASSISTANT_NAME } from "../agents/chat-identity.ts";

/** 一次用户请求内最多允许协调者连续派活的次数，防止死循环 */
export const MAX_GROUP_DISPATCHES = 8;

interface CoordinatorDispatch {
  employeeId: string;
  name: string;
}

/** 去掉模型偶尔加在开头的 markdown 强调 / 引用符号 */
function normalizeLeadingLine(raw: string): string {
  let line = raw.trim();
  for (let i = 0; i < 6; i += 1) {
    const next = line.replace(/^[>*_`]+\s*/, "");
    if (next === line) break;
    line = next;
  }
  return line.replace(/^＠/, "@");
}

/**
 * 从协调者回复里解析分派目标。
 *
 * 规则：首行（去空白与常见 markdown 前缀后）以 @ 开头，紧跟群内某个启用
 * 成员的全名。多个成员名互为前缀时按姓名长度降序匹配，避免短名误命中。
 * 解析不到合法成员一律返回 null（按最终答复处理）。
 */
export function parseCoordinatorDispatch(
  text: string,
  members: GroupMemberSummary[],
): CoordinatorDispatch | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? "";
  const normalized = normalizeLeadingLine(firstLine);
  if (!normalized.startsWith("@")) return null;
  const afterAt = normalized.slice(1).replace(/^[\s\u3000]+/, "");
  if (!afterAt) return null;

  const candidates = members
    .filter((member) => member.enabled)
    .map((member) => ({ member, name: member.name.trim() }))
    .filter((item) => item.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);

  for (const { member, name } of candidates) {
    if (afterAt.startsWith(name)) {
      return { employeeId: member.id, name };
    }
  }
  return null;
}

interface CoordinatorReviewInput {
  /** 刚完成工作的成员姓名 */
  memberName: string;
  /** 该成员本轮是否没有产出任何正文 */
  emptyOutput: boolean;
  /** 已完成的派活次数 */
  hop: number;
  /** 派活次数上限 */
  maxDispatches?: number;
  /** 用户最初 @ 了、但还没安排的成员姓名（按原顺序） */
  pendingMembers?: string[];
}

/**
 * 用户一条消息 @ 多位成员时，告知协调者还有哪些人尚未安排的提示。
 * 仅作提示，是否继续、按什么顺序由协调者判断。
 */
export function buildPendingMentionsHint(names: string[]): string {
  if (names.length === 0) return "";
  return `用户最初还 @ 了以下成员，尚未安排：${names.join("、")}。请结合已完成成员的产出判断是否需要继续分派给他们（可按你的判断调整顺序或改派）；全部完成或无需继续时，直接向用户总结，总结中不要出现 @ 符号。`;
}

/**
 * 成员完成后，宿主自动唤醒通用助手时附带的交接提示词。
 *
 * 通用助手据此分析成员产出，决定继续 @ 下一位还是向用户总结交付。
 */
export function buildCoordinatorReviewPrompt(input: CoordinatorReviewInput): string {
  const max = input.maxDispatches ?? MAX_GROUP_DISPATCHES;
  const lines = [
    `@${GROUP_ASSISTANT_NAME} 【协作交接】成员「${input.memberName}」${
      input.emptyOutput
        ? "本轮没有产出有效回复，请判断是重新 @ 该成员、改派其他成员，还是向用户说明情况。"
        : "已完成你上一轮分派的任务，回复见上一条消息。"
    }`,
    "请你作为协调者立刻接手，对照用户最初的目标分析该成员的产出：",
    "1. 如果还需要其他成员继续推进下一步，请让回复的第一个字符是 @，紧跟群成员清单中的完整姓名（后接一个空格），一句话说明理由并给出明确的下一步任务；",
    "2. 如果任务已经完成或无需继续，请直接向用户总结最终结果（结论、关键产物、遗留事项），总结中不要出现 @ 符号。",
  ];
  const pendingHint = buildPendingMentionsHint(input.pendingMembers ?? []);
  if (pendingHint) lines.push(pendingHint);
  if (input.hop >= max) {
    lines.push(
      `注意：本轮协作已经达到步数上限（${max} 次），请不要再 @ 任何成员，直接向用户总结当前进展与后续建议，且不要出现 @ 符号。`,
    );
  }
  return lines.join("\n");
}
