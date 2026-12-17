import { confirmLeaveUnsaved } from "../../lib/unsaved-guard";
import { KEY_SHOW_WORKSPACE, readBoolean, writeBoolean } from "../../storage";
import type { ChatActions, ChatStoreDeps } from "./types";

/** 右侧工作区面板展开偏好：重启后保持上次状态 */
const SHOW_WORKSPACE_KEY = KEY_SHOW_WORKSPACE;

export function readShowWorkspacePreference(): boolean {
  return readBoolean(SHOW_WORKSPACE_KEY, false);
}

function writeShowWorkspacePreference(show: boolean): void {
  writeBoolean(SHOW_WORKSPACE_KEY, show);
}

export function createViewActions(
  deps: ChatStoreDeps,
): Pick<ChatActions, "setViewMode" | "setShowSettings" | "setShowWorkspace"> {
  const { get, set } = deps;

  return {
    setViewMode: async (mode) => {
      if (mode === get().viewMode) return;
      // 切页会卸载非常驻视图：先让所有已登记的草稿表态
      if (!(await confirmLeaveUnsaved())) return;
      set({ viewMode: mode });
    },

    setShowSettings: (show) => {
      set({ showSettings: show });
    },

    setShowWorkspace: (show) => {
      set({ showWorkspace: show });
      writeShowWorkspacePreference(show);
    },
  };
}
