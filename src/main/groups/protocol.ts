/**
 * 团队协作协议
 *
 * 统一触发规则：群里任何一位发言者（用户、通用助手或数字员工）的回复里
 * 只要明确 @ 了某位启用成员（或通用助手），宿主就直接让被 @ 的人接话，
 * 不需要协调者中转；只有整条回复里没有任何可识别的 @ 时，才把通用助手
 * （协调者）请出来分析并决定下一步或向用户总结。
 *
 * 这里只做纯函数：解析 @ 目标、拼宿主侧的交接提示词，方便单测覆盖。
 */

import type { GroupMemberSummary } from "../../shared/types";
import { isEmailAt } from "../../shared/mention-text.ts";
import {
  BASE_CHAT_NAME,
  GROUP_ASSISTANT_NAME,
} from "../agents/chat-identity.ts";

/** 一次用户请求内最多允许连续 @ 接球 / 派活的次数，防止成员之间 ping-pong 死循环 */
export const MAX_GROUP_DISPATCHES = 8;

/**
 * 智能组织（公司会话）单次请求的步数上限。
 * 层级链式委派（多级领导 + 多下属 + 逐级回报）比扁平群聊长得多，
 * 单独放宽但仍保留上限防止死循环。
 */
export const ORG_MAX_DISPATCHES = 24;

/** 一次 @ 解析命中的目标：employeeId 为 null 表示通用助手（协调者） */
export interface MentionTarget {
  employeeId: string | null;
  name: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 去掉代码块与行内代码：其中的 @ 不算交接信号 */
function stripCode(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ");
}

interface ParseMentionOptions {
  /** 协调者可用名称（默认 Claude / 通用助手） */
  assistantNames?: readonly string[];
  /**
   * 当前发言者：成员传其 id（忽略自我 @），协调者传 null（忽略 @自己）；
   * 不传表示不做排除。
   */
  excludeEmployeeId?: string | null;
}

/**
 * 从任意一条群消息里解析显式 @ 目标（按出现顺序、单条内去重）。
 *
 * - 只认启用成员的全名与协调者名称，按姓名长度降序匹配避免短名误命中；
 * - 忽略代码块 / 行内代码里的 @；
 * - 忽略 @ 当前发言者自己，避免自循环。
 */
export function parseMentionTargets(
  text: string,
  members: GroupMemberSummary[],
  options: ParseMentionOptions = {},
): MentionTarget[] {
  const cleaned = stripCode(text ?? "");
  if (!cleaned) return [];

  const candidates: MentionTarget[] = [];
  const seenNames = new Set<string>();
  const pushCandidate = (candidate: MentionTarget): void => {
    const name = candidate.name.trim();
    if (!name || seenNames.has(name)) return;
    seenNames.add(name);
    candidates.push({ ...candidate, name });
  };

  for (const member of members) {
    if (!member.enabled) continue;
    if (options.excludeEmployeeId === member.id) continue;
    pushCandidate({ employeeId: member.id, name: member.name });
  }
  // 协调者自己发言时不把自己当作被 @ 目标
  if (options.excludeEmployeeId !== null) {
    const assistantNames = options.assistantNames ?? [
      GROUP_ASSISTANT_NAME,
      BASE_CHAT_NAME,
    ];
    for (const name of assistantNames) {
      pushCandidate({ employeeId: null, name });
    }
  }
  if (candidates.length === 0) return [];

  candidates.sort((a, b) => b.name.length - a.name.length);
  const pattern = new RegExp(
    `[@＠](?:${candidates.map((c) => escapeRegExp(c.name)).join("|")})`,
    "g",
  );

  const targets: MentionTarget[] = [];
  const seenTargets = new Set<string | null>();
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(cleaned)) !== null) {
    // 邮箱地址里的 @（如 a@b.com）不算提及；bug@小美、1.@小美 仍正常命中
    if (isEmailAt(cleaned, match.index)) continue;
    const matchedName = match[0].slice(1);
    const candidate = candidates.find((item) => item.name === matchedName);
    if (!candidate) continue;
    if (seenTargets.has(candidate.employeeId)) continue;
    seenTargets.add(candidate.employeeId);
    targets.push(candidate);
  }
  return targets;
}

interface CoordinatorReviewInput {
  /** 刚完成工作的成员姓名 */
  memberName: string;
  /** 该成员本轮是否没有产出任何正文 */
  emptyOutput: boolean;
  /** 已发生的连续 @ 接球 / 派活次数 */
  hop: number;
  /** 派活次数上限 */
  maxDispatches?: number;
}

/**
 * 成员回复里没有任何 @ 时，宿主自动唤醒通用助手时附带的交接提示词。
 *
 * 通用助手据此分析成员产出，决定继续 @ 下一位还是向用户总结交付。
 */
export function buildCoordinatorReviewPrompt(input: CoordinatorReviewInput): string {
  const max = input.maxDispatches ?? MAX_GROUP_DISPATCHES;
  const lines = [
    `@${GROUP_ASSISTANT_NAME} 【协作交接】成员「${input.memberName}」${
      input.emptyOutput
        ? "本轮没有产出有效回复，请判断是重新 @ 该成员、改派其他成员，还是向用户说明情况。"
        : "的回复里没有 @ 其他成员，本轮发言告一段落，回复见上一条消息。"
    }`,
    "请你作为协调者立刻接手，对照用户最初的目标分析该成员的产出：",
    "1. 如果还需要其他成员继续推进下一步，请让回复的第一个字符是 @，紧跟群成员清单中的完整姓名（后接一个空格），一句话说明理由并给出明确的下一步任务；",
    "2. 如果任务已经完成或无需继续，请直接向用户总结最终结果（结论、关键产物、遗留事项），总结中不要出现 @ 符号。",
  ];
  if (input.hop >= max) {
    lines.push(
      `注意：本轮协作已经达到步数上限（${max} 次），请不要再 @ 任何成员，直接向用户总结当前进展与后续建议，且不要出现 @ 符号。`,
    );
  }
  return lines.join("\n");
}

interface OrgReportPromptInput {
  /** 刚完成工作的直接下属姓名 */
  subordinateName: string;
  /** 当前发言的上级姓名 */
  managerName: string;
  /** 下属本轮是否没有产出正文 */
  emptyOutput: boolean;
}

/**
 * 智能组织：直接下属完成后，宿主唤醒其上级时附带的「下属汇报」提示词。
 * 上级决定继续委派、自己接手还是收尾；完成后无需 @，系统会自动继续向上回传。
 */
export function buildSubordinateReportPrompt(input: OrgReportPromptInput): string {
  const lines = [
    `@${input.managerName} 【下属汇报】你的直接下属「${input.subordinateName}」${
      input.emptyOutput
        ? "本轮没有产出有效回复，请判断是重新委派、自己接手，还是向你的上级说明情况。"
        : "已完成你安排的工作，回复见上一条消息。"
    }`,
    "请你作为上级立刻接手，对照任务目标审阅该下属的产出：",
    "1. 还需要继续推进或拆解下一步时，请以 @直接下属姓名 开头继续委派（只能 @ 你的直接下属），一句话说明任务；",
    "2. 确认已完成或无需补充时，直接输出你的结论即可，不需要 @ 任何人——系统会自动把你的结果回传给委派给你的上级或协调者。",
  ];
  return lines.join("\n");
}

interface OrgCompletePromptInput {
  /** 刚完成/交还的成员姓名 */
  memberName: string;
  emptyOutput: boolean;
}

/**
 * 智能组织：组织成员（顶层领导或协调者直接分派的成员）完成后无 @ 可回传时，
 * 唤醒协调者收尾；有直接下属的视为团队汇总完成。
 */
export function buildOrgCompletePrompt(input: OrgCompletePromptInput): string {
  const lines = [
    `@${GROUP_ASSISTANT_NAME} 【组织协作交接】成员「${input.memberName}」${
      input.emptyOutput
        ? "本轮没有产出有效回复，请判断是否需要重新分派或向用户说明情况。"
        : "已结束本轮工作，回复见上一条消息。"
    }`,
    "请你作为协调者对照用户最初的目标，结合已完成的产出向用户输出最终总结（结论、关键产物、遗留事项）；",
    "如果仍确实需要某位成员继续处理，可以 @ 该成员姓名 继续安排；否则直接输出总结，总结中不要出现 @ 符号。",
  ];
  return lines.join("\n");
}
