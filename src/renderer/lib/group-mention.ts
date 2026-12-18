/**
 * 群聊输入框里的 @ 指派解析
 *
 * 在群聊中输入 `@某成员` 表示这条指令直接交给该成员处理；
 * `@通用助手` 表示强制由通用助手回答；没有 @ 则返回 undefined，交给自动路由。
 */

import type { GroupMemberSummary } from "@shared/types";

export interface MentionCandidate {
  id: string | null;
  name: string;
}

/**
 * 从输入正文里解析第一条 @ 指派的成员。
 *
 * - 匹配 `@姓名`，名字按长度从长到短尝试，避免短名抢先命中长名前缀；
 * - `@` 前一个字符不能是邮箱本地部分字符（与输入触发规则一致）；
 * - 返回 undefined 表示没有 @ 指派（走自动路由）。
 */
export function resolveGroupMention(
  text: string,
  members: Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  assistantName: string,
): string | null | undefined {
  const body = text ?? "";
  if (!body.includes("@")) return undefined;

  const candidates: MentionCandidate[] = members
    .filter((member) => member.enabled && member.name.trim())
    .map((member) => ({ id: member.id, name: member.name.trim() }));
  candidates.push({ id: null, name: assistantName });
  candidates.sort((a, b) => b.name.length - a.name.length);

  let best: { id: string | null; index: number } | null = null;
  for (const candidate of candidates) {
    const token = `@${candidate.name}`;
    let from = 0;
    while (from <= body.length - token.length) {
      const index = body.indexOf(token, from);
      if (index < 0) break;
      const before = index > 0 ? body[index - 1] : "";
      // 邮箱等场景（a@b.com）不当作 @ 指派
      if (before && /[A-Za-z0-9._%+\-@]/.test(before)) {
        from = index + 1;
        continue;
      }
      if (!best || index < best.index) best = { id: candidate.id, index };
      break;
    }
  }
  return best ? best.id : undefined;
}
