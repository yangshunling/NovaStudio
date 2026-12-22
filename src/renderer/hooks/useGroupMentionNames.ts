/**
 * 群聊正文高亮 @成员 用的姓名清单。
 *
 * 包含群聊固定成员（通用助手）与当前群全部成员；非群聊返回 undefined。
 * 助手消息与用户消息共用，保证两侧提及标签的匹配口径一致。
 */

import { useMemo } from "react";
import { GROUP_ASSISTANT } from "../lib/default-assistant";
import { useGroupsStore } from "../stores/groups";

export function useGroupMentionNames(
  isGroupChat: boolean,
  groupId: string | null,
): readonly string[] | undefined {
  const groupMembers = useGroupsStore((s) =>
    groupId
      ? (s.groups.find((group) => group.id === groupId)?.members ?? null)
      : null,
  );

  return useMemo(() => {
    if (!isGroupChat) return undefined;
    const names = new Set<string>([GROUP_ASSISTANT.name]);
    for (const item of groupMembers ?? []) {
      const name = item.name.trim();
      if (name) names.add(name);
    }
    return [...names];
  }, [isGroupChat, groupMembers]);
}
