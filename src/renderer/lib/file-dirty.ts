/**
 * 文件编辑「未保存」登记
 *
 * 文件预览组件在编辑态有未保存草稿时登记自己的标签 id；标签栏在切换 /
 * 关闭 / 批量关闭之前统一询问一次，避免草稿随组件卸载静默丢失。
 *
 * 同一份登记也参与关窗确认：主进程询问未保存清单时，`listDirtyFileEntries()`
 * 会把文件草稿一并报上去。组件卸载后保存回调虽然没了，但草稿缓存里仍带着
 * 文件定位信息，`saveAllDirtyFiles()` 可以直接写回磁盘。
 */

import { errorMessage } from "@shared/error";
import { confirmDialog } from "../stores/confirm";
import {
  clearFileDraft,
  readFileDraft,
  writeFileDraft,
} from "./file-draft-cache";
import { ipc } from "./ipc";

interface DirtyTab {
  /** 展示用文件名 */
  name: string;
}

const dirtyTabs = new Map<string, DirtyTab>();

/** 当前挂载的编辑器能提供「保存并退出」；组件卸载后清除 */
const savers = new Map<string, () => Promise<boolean>>();

export function setFileTabDirty(
  tabId: string,
  dirty: boolean,
  name?: string,
): void {
  if (dirty) {
    dirtyTabs.set(tabId, {
      name: name ?? dirtyTabs.get(tabId)?.name ?? "",
    });
  } else {
    dirtyTabs.delete(tabId);
  }
}

/** 登记 / 注销当前编辑器的保存回调；只应由挂载中的 FilePreview 调用 */
export function registerFileTabSaver(
  tabId: string,
  saver: (() => Promise<boolean>) | null,
): void {
  if (saver) savers.set(tabId, saver);
  else savers.delete(tabId);
}

/** 标签已关闭 / 修改已放弃：同时丢掉草稿、保存回调与未保存标记 */
export function forgetFileTab(tabId: string): void {
  dirtyTabs.delete(tabId);
  savers.delete(tabId);
  clearFileDraft(tabId);
}

/**
 * 关窗询问使用的文件草稿清单。
 *
 * id 加 `file:` 前缀，避免与 useUnsavedGuard 的业务 id 冲突。
 */
export function listDirtyFileEntries(): Array<{
  id: string;
  label: string;
  canSave: boolean;
}> {
  return [...dirtyTabs.entries()].map(([tabId, meta]) => {
    const cache = readFileDraft(tabId);
    // 挂载中的编辑器有保存回调；已卸载的标签靠草稿里的定位信息写回磁盘
    const canSave =
      Boolean(savers.get(tabId)) ||
      Boolean(cache?.projectId && cache.relativePath);
    return {
      id: `file:${tabId}`,
      label: meta.name ? `文件「${meta.name}」` : "文件修改",
      canSave,
    };
  });
}

/**
 * 保存全部文件草稿。
 *
 * 优先用挂载中编辑器的保存回调（会同步更新界面状态）；已卸载标签的草稿
 * 直接从缓存写回磁盘。返回第一个失败原因，主进程据此保留窗口。
 */
export async function saveAllDirtyFiles(): Promise<{
  ok: boolean;
  error: string | null;
}> {
  for (const tabId of [...dirtyTabs.keys()]) {
    const saver = savers.get(tabId);
    if (saver) {
      try {
        if (!(await saver())) return { ok: false, error: "文件保存失败" };
      } catch (err) {
        return { ok: false, error: errorMessage(err) };
      }
      dirtyTabs.delete(tabId);
      continue;
    }

    const cache = readFileDraft(tabId);
    if (!cache?.projectId || !cache.relativePath) {
      return {
        ok: false,
        error: "文件草稿已失效，请回到该文件后重试",
      };
    }

    try {
      const result = await ipc.writeFile(
        cache.projectId,
        cache.relativePath,
        cache.draft,
      );
      if (!result.ok) return { ok: false, error: result.error };
      // 保存成功后把基线推到当前草稿，避免残留草稿在下次打开时复活
      writeFileDraft(tabId, { ...cache, savedContent: cache.draft });
      dirtyTabs.delete(tabId);
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  return { ok: true, error: null };
}

/**
 * 关闭 / 切换标签前确认是否可以丢弃修改。
 *
 * 传入的 id 里可能混有终端标签；终端标签从未登记，按「无改动」处理。
 */
export async function confirmDiscardFileChanges(
  tabIds: readonly string[],
): Promise<boolean> {
  const dirty = tabIds.filter((id) => dirtyTabs.has(id));
  if (dirty.length === 0) return true;

  const discarded = await confirmDialog({
    title:
      dirty.length === 1
        ? "放弃未保存的修改？"
        : `${dirty.length} 个文件有未保存的修改`,
    message: "切换或关闭后，这些修改将丢失。",
    confirmLabel: "放弃修改",
    tone: "danger",
  });
  if (discarded) for (const id of dirty) forgetFileTab(id);
  return discarded;
}
