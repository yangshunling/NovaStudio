/**
 * 会话页 — 左侧扁平会话列表 + 右侧会话详情
 *
 * 会话不再按项目分组展示：新建会话即进入空白对话，需要读写本地文件时
 * 在输入框旁绑定项目（工作目录）。项目选择从「创建会话的前置步骤」
 * 变成「会话的可选上下文」，与主流 AI 客户端的心智保持一致。
 *
 * 会话列表始终完整展示、不随窗口宽度折叠；窄屏适配由全局侧栏自动收起
 * 为图标栏与工作区面板转为覆盖层承担（见 Sidebar / WorkspaceDock）。
 */

import { CenterPane } from "./CenterPane";
import { SessionListPanel } from "./SessionListPanel";
import { GroupListPanel } from "../groups/GroupListPanel";
import { GroupEmptyCenter } from "../groups/GroupEmptyCenter";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";

export function SessionsView() {
  const viewMode = useChatStore((s) => s.viewMode);
  const groupsLoaded = useGroupsStore((s) => s.loaded);
  const groupCount = useGroupsStore((s) => s.groups.length);
  const isGroups = viewMode === "groups";
  /*
   * 空态只在「群列表确实加载完成且一个群都没有」时出现；
   * 不能拿「当前没选中群」当空态——重载 / 状态恢复期间群列表可能已在，
   * 但选中态尚未对齐，此时应展示对话区等待自动选中，而不是误报还没有团队。
   */
  const groupsEmpty = isGroups && groupsLoaded && groupCount === 0;

  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
      <div className="ui-page ui-page-enter relative z-10 flex min-h-0 flex-1 overflow-hidden rounded-xl">
        {isGroups ? <GroupListPanel /> : <SessionListPanel />}
        {/* 中间区域常驻挂载（终端 / 预览不丢），无群时用空态占位 */}
        <div
          className={
            groupsEmpty
              ? "hidden"
              : "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          }
        >
          <CenterPane />
        </div>
        {groupsEmpty && <GroupEmptyCenter />}
      </div>
    </div>
  );
}
