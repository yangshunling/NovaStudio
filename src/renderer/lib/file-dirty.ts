/**
 * 文件编辑「未保存」登记
 *
 * 文件预览组件在编辑态有未保存草稿时登记自己的标签 id；标签栏在切换 /
 * 关闭 / 批量关闭之前统一询问一次，避免草稿随组件卸载静默丢失。
 *
 * 只记录状态，不持有草稿：草稿仍由 `FilePreview` 自己管理。
 */

import { confirmDialog } from "../stores/confirm";
import { clearFileDraft } from "./file-draft-cache";

const dirtyTabs = new Set<string>();

export function setFileTabDirty(tabId: string, dirty: boolean): void {
  if (dirty) dirtyTabs.add(tabId);
  else dirtyTabs.delete(tabId);
}

export function isFileTabDirty(tabId: string): boolean {
  return dirtyTabs.has(tabId);
}

/** 标签已关闭 / 修改已放弃：同时丢掉草稿与未保存标记 */
export function forgetFileTab(tabId: string): void {
  dirtyTabs.delete(tabId);
  clearFileDraft(tabId);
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
