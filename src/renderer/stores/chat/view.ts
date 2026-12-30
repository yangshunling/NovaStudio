import { confirmLeaveUnsaved } from "../../lib/unsaved-guard";
import type { ChatActions, ChatStoreDeps } from "./types";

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

    /*
     * 工作区面板展开态只保存在本次进程内存中，不落 localStorage：
     * 每次启动默认收起，只有用户选择工作区（或主动点开）时才展开。
     */
    setShowWorkspace: (show) => {
      set({ showWorkspace: show });
    },
  };
}
