/**
 * 视图与会话同步：
 * - 进入「数字团队」时选中当前 / 第一个群（群会话成为当前会话）；
 * - 离开团队页时若还停在群会话，恢复之前的普通会话（或新会话态）；
 * - 群列表已就绪但仍没有选中的群会话（页面重载、HMR 重置 store 等）时自动补齐，
 *   保证左侧列表与右侧对话区始终一致。
 */

import { useEffect } from "react";
import { useChatStore } from "../stores/chat";
import { useGroupsStore } from "../stores/groups";

export function useGroupViewSync(): void {
  const viewMode = useChatStore((s) => s.viewMode);
  /** 当前会话是否是群会话（群选中态唯一判据） */
  const activeGroupSessionId = useChatStore((s) => {
    const current = s.sessions.find((item) => item.id === s.currentSessionId);
    return current?.source === "group" ? current.id : null;
  });
  const groupsLoaded = useGroupsStore((s) => s.loaded);
  const groupCount = useGroupsStore((s) => s.groups.length);

  useEffect(() => {
    // 智能组织视图自己管理公司会话选中态：进入时不要触发离开群聊的恢复逻辑
    if (viewMode === "organization") return;
    if (viewMode !== "groups") {
      void useGroupsStore.getState().leaveGroupsView();
      return;
    }
    const { loaded, groups } = useGroupsStore.getState();
    const needsAlign =
      !loaded || (groups.length > 0 && !activeGroupSessionId);
    if (needsAlign) {
      void useGroupsStore.getState().enterGroupsView();
      return;
    }
    // 列表已就绪且没有群：不应再保留旧的群会话选中态
    if (groups.length === 0 && activeGroupSessionId) {
      useChatStore.setState({ currentSessionId: null, currentProjectId: null });
    }
  }, [viewMode, activeGroupSessionId, groupsLoaded, groupCount]);
}
