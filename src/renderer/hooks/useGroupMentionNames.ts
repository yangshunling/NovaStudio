/**
 * 群聊正文高亮 @成员 用的姓名清单。
 *
 * 包含群聊协调者（通用助手，名字随团队绑定的 Agent 执行器走）与当前群全部
 * 成员；非群聊返回 undefined。助手消息与用户消息共用，保证两侧提及标签的
 * 匹配口径一致。
 */

import { useMemo } from "react";
import { groupAssistantName } from "../lib/default-assistant";
import { useChatStore } from "../stores/chat";
import { useGroupsStore } from "../stores/groups";

export function useGroupMentionNames(
  isGroupChat: boolean,
  groupId: string | null,
): readonly string[] | undefined {
  const group = useGroupsStore((s) =>
    groupId ? (s.groups.find((item) => item.id === groupId) ?? null) : null,
  );
  const agents = useChatStore((s) => s.agents);

  return useMemo(() => {
    if (!isGroupChat) return undefined;
    const names = new Set<string>([groupAssistantName(group?.agentId, agents)]);
    for (const item of group?.members ?? []) {
      const name = item.name.trim();
      if (name) names.add(name);
    }
    return [...names];
  }, [isGroupChat, group, agents]);
}
