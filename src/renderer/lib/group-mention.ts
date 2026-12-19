/**
 * 群聊输入框里的 @ 指派解析
 *
 * 在群聊中输入 `@某成员` 表示这条指令直接交给该成员处理；
 * `@通用助手` 表示强制由通用助手回答；没有 @ 则返回 undefined，交给自动路由。
 * 一条消息可以 @ 多位成员：按正文出现顺序去重返回，由宿主串行安排执行。
 */

import type { GroupMemberSummary } from "@shared/types";

export interface MentionCandidate {
  id: string | null;
  name: string;
}

/**
 * 从输入正文里解析全部 @ 指派目标（按出现顺序、按目标去重）。
 *
 * - 匹配 `@姓名`；同一位置名字按长度从长到短尝试，避免短名抢先命中长名前缀；
 * - `@` 前一个字符不能是邮箱本地部分字符（与输入触发规则一致）；
 * - `null` 表示通用助手；
 * - 返回 undefined 表示没有 @ 指派（走自动路由）。
 */
export function resolveGroupMentions(
  text: string,
  members: Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  assistantName: string,
): Array<string | null> | undefined {
  const body = text ?? "";
  if (!body.includes("@")) return undefined;

  const candidates: MentionCandidate[] = members
    .filter((member) => member.enabled && member.name.trim())
    .map((member) => ({ id: member.id, name: member.name.trim() }));
  candidates.push({ id: null, name: assistantName.trim() });
  const sorted = candidates
    .filter((candidate) => candidate.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);

  const targets: Array<string | null> = [];
  const seen = new Set<string | null>();
  let index = 0;
  while (index < body.length) {
    if (body[index] !== "@") {
      index += 1;
      continue;
    }
    const before = index > 0 ? body[index - 1] : "";
    // 邮箱等场景（a@b.com）不当作 @ 指派
    if (before && /[A-Za-z0-9._%+\-@]/.test(before)) {
      index += 1;
      continue;
    }
    const match = sorted.find((candidate) =>
      body.startsWith(`@${candidate.name}`, index),
    );
    if (!match) {
      index += 1;
      continue;
    }
    if (!seen.has(match.id)) {
      seen.add(match.id);
      targets.push(match.id);
    }
    index += match.name.length + 1;
  }
  return targets.length > 0 ? targets : undefined;
}

/** 兼容旧调用：只取第一条 @ 指派目标 */
export function resolveGroupMention(
  text: string,
  members: Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  assistantName: string,
): string | null | undefined {
  const targets = resolveGroupMentions(text, members, assistantName);
  return targets ? targets[0] : undefined;
}
