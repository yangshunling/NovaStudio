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
  /** 当前正在归档的会话数（building=false 时为 0） */
  activeSessions: number;
  setBuilding: (building: boolean, activeSessions?: number) => void;
}

let buildingSince = 0;
let clearTimer: ReturnType<typeof setTimeout> | null = null;

export const useMemoryStatusStore = create<MemoryStatusState>((set, get) => ({
  building: false,
  activeSessions: 0,
  setBuilding: (building, activeSessions = 0) => {
    if (building) {
      if (clearTimer) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      if (!get().building) buildingSince = Date.now();
      set({ building: true, activeSessions: Math.max(1, activeSessions) });
      return;
    }
    const elapsed = get().building ? Date.now() - buildingSince : MIN_VISIBLE_MS;
    const remaining = MIN_VISIBLE_MS - elapsed;
    if (remaining > 0) {
      if (clearTimer) clearTimeout(clearTimer);
      set({ activeSessions: 0 });
      clearTimer = setTimeout(() => {
        clearTimer = null;
        set({ building: false, activeSessions: 0 });
      }, remaining);
      return;
    }
    set({ building: false, activeSessions: 0 });
  },
}));
