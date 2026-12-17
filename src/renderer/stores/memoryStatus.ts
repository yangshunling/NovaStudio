/**
 * 记忆自动归档状态
 *
 * 主进程推送 memory:archiveStatus，侧栏「记忆管理」与记忆管理页共用同一份状态。
 */

import { create } from "zustand";

/** 提示至少展示这么久，避免归档瞬间完成 / 立即失败导致图标一闪而过看不见 */
const MIN_VISIBLE_MS = 500;

interface MemoryStatusState {
  /** 是否有会话正在构建记忆（关键词命中后的模型归纳阶段） */
  building: boolean;
  setBuilding: (building: boolean) => void;
}

let buildingSince = 0;
let clearTimer: ReturnType<typeof setTimeout> | null = null;

export const useMemoryStatusStore = create<MemoryStatusState>((set, get) => ({
  building: false,
  setBuilding: (building) => {
    if (building) {
      if (clearTimer) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      if (!get().building) buildingSince = Date.now();
      set({ building: true });
      return;
    }
    const elapsed = get().building ? Date.now() - buildingSince : MIN_VISIBLE_MS;
    const remaining = MIN_VISIBLE_MS - elapsed;
    if (remaining > 0) {
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = setTimeout(() => {
        clearTimer = null;
        set({ building: false });
      }, remaining);
      return;
    }
    set({ building: false });
  },
}));
