/**
 * 群聊 @ 提及解析（纯函数）
 *
 * 主进程的协作调度与渲染层的协作链路展示共用同一套规则：
 * 只认启用成员的全名与协调者名称，按姓名长度降序匹配避免短名误命中，
 * 忽略代码块 / 行内代码里的 @，忽略 @ 当前发言者自己。
 */

import type { GroupMemberSummary } from "./types/group";
import { isEmailAt } from "./mention-text.ts";

/** 一次用户请求内最多允许连续 @ 接球 / 派活的次数，防止成员之间 ping-pong 死循环 */
export const MAX_GROUP_DISPATCHES = 8;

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

export interface ParseMentionOptions {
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
  members: readonly Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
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
      "Claude",
      "通用助手",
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

/**
 * 找出回复里只写了姓名、但没有用 @ 提及的启用成员（按出现顺序、单条内去重）。
 *
 * 仅用于协作兜底提醒：模型有时在文字里直接安排成员任务却漏写 @，
 * 宿主不据此自动分派（避免把「引用已完成工作」误判为派活），
 * 而是在协调者复核时把这些姓名作为提醒交给它判断。
 */
export function findUnmentionedMemberNames(
  text: string,
  members: readonly Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  options: Pick<ParseMentionOptions, "excludeEmployeeId"> = {},
): MentionTarget[] {
  const cleaned = stripCode(text ?? "");
  if (!cleaned) return [];

  const candidates: MentionTarget[] = [];
  const seenNames = new Set<string>();
  for (const member of members) {
    if (!member.enabled) continue;
    if (options.excludeEmployeeId === member.id) continue;
    const name = member.name.trim();
    if (!name || seenNames.has(name)) continue;
    seenNames.add(name);
    candidates.push({ employeeId: member.id, name });
  }
  if (candidates.length === 0) return [];

  candidates.sort((a, b) => b.name.length - a.name.length);
  const pattern = new RegExp(
    candidates.map((candidate) => escapeRegExp(candidate.name)).join("|"),
    "g",
  );

  const targets: MentionTarget[] = [];
  const seenTargets = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(cleaned)) !== null) {
    const previous = match.index > 0 ? cleaned[match.index - 1] : "";
    // 已经被显式 @ 的成员交给 parseMentionTargets，不算「漏 @」
    if (previous === "@" || previous === "＠") continue;
    const matchedName = match[0];
    const candidate = candidates.find((item) => item.name === matchedName);
    if (!candidate || candidate.employeeId === null) continue;
    if (seenTargets.has(candidate.employeeId)) continue;
    seenTargets.add(candidate.employeeId);
    targets.push(candidate);
  }
  return targets;
}
