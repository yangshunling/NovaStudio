/**
 * 视图与会话同步：
 * - 进入「数字团队」时选中当前 / 第一个群（群会话成为当前会话）；
 * - 离开团队页时若还停在群会话，恢复之前的普通会话（或新会话态）；
 * - 群列表已就绪但仍没有选中的群会话（页面重载、HMR 重置 store 等）时自动补齐，
 *   保证左侧列表与右侧对话区始终一致。
 */

import { useLayoutEffect, useRef } from "react";
import { useChatStore } from "../stores/chat";
import { useFileViewerStore } from "../stores/fileViewer";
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
  const previousViewModeRef = useRef(viewMode);

  /*
   * 必须用 useLayoutEffect：离开「数字团队」时恢复普通会话要与 viewMode
   * 切换落在同一帧。若放在 useEffect（绘制之后），首帧会先按 chat 视图
   * 渲染左侧会话列表、中间却仍是群会话（标题 / 消息 / 工作区都还是群），
   * 下一帧再切回普通会话，肉眼就是「切过去闪一下」。
   * leaveGroupsView 内部的 selectSession 在首个 await 之前就同步写好
   * currentSessionId，因此布局阶段就能把选中态对齐，首帧即为最终画面。
   */
  useLayoutEffect(() => {
    const previousViewMode = previousViewModeRef.current;
    previousViewModeRef.current = viewMode;
    if (viewMode !== "groups") {
      if (previousViewMode === "groups" && viewMode === "chat") {
        // 群聊里打开的文件 / 终端标签随切回会话页一起收起，避免首帧闪出群工作区内容
        useFileViewerStore.getState().activateTab(null);
      }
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
