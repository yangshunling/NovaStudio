/**
 * WorkspacePanel 的默认容器
 *
 * 把对话 / 文件查看器 store 绑定为面板的普通 props，保持应用内既有行为。
 * 面板本身不依赖任何 store，可脱离容器单独渲染或测试。
 */

import { memo } from "react";
import { useChatStore } from "../../stores/chat";
import { useFileViewerStore } from "../../stores/fileViewer";
import { WorkspacePanel, type WorkspacePanelProps } from "./WorkspacePanel";

export type WorkspacePanelContainerProps = Omit<
  WorkspacePanelProps,
  | "chatProjectId"
  | "onShowWorkspaceChange"
  | "activeTabId"
  | "openFile"
  | "activateTab"
  | "fileTabs"
  | "closeTabs"
>;

export const WorkspacePanelContainer = memo(function WorkspacePanelContainer({
  project: projectProp,
  ...rest
}: WorkspacePanelContainerProps) {
  const storeProject = useChatStore(
    (s) => s.projects.find((p) => p.id === s.currentProjectId) ?? null,
  );
  const setShowWorkspace = useChatStore((s) => s.setShowWorkspace);
  const activeTabId = useFileViewerStore((s) => s.activeTabId);
  const fileTabs = useFileViewerStore((s) => s.tabs);
  const openFile = useFileViewerStore((s) => s.openFile);
  const activateTab = useFileViewerStore((s) => s.activateTab);
  const closeTabs = useFileViewerStore((s) => s.closeTabs);

  return (
    <WorkspacePanel
      {...rest}
      project={projectProp === undefined ? storeProject : projectProp}
      chatProjectId={storeProject?.id ?? ""}
      onShowWorkspaceChange={setShowWorkspace}
      activeTabId={activeTabId}
      fileTabs={fileTabs}
      openFile={openFile}
      activateTab={activateTab}
      closeTabs={closeTabs}
    />
  );
});
