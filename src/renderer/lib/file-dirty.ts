/**
 * 文件编辑「未保存」登记
 *
 * 文件预览组件在编辑态有未保存草稿时登记自己的标签 id；标签栏在切换 /
 * 关闭 / 批量关闭之前统一询问一次，避免草稿随组件卸载静默丢失。
 *
 * 同一份登记也参与关窗确认：主进程询问未保存清单时，`listDirtyFileEntries()`
 * 会把文件草稿一并报上去。组件卸载后保存回调虽然没了，但草稿缓存里仍带着
 * 文件定位信息，`saveAllDirtyFiles()` 可以直接写回磁盘。
 *
 * 标签栏 / 文件树通过订阅（subscribeFileDirty + getFileDirtyVersion）感知
 * 脏状态变化，渲染未保存标记。
 */

import { errorMessage } from "@shared/error";
import { toast } from "../stores/toast";
import { openFileChangeDialog, type FileChangeAction } from "../components/files/FileChangeConfirm";
import {
  clearFileDraft,
  readFileDraft,
  writeFileDraft,
} from "./file-draft-cache";
import { ipc } from "./ipc";
import { t } from "../i18n";

interface DirtyTab {
  /** 展示用文件名 */
  name: string;
}

const dirtyTabs = new Map<string, DirtyTab>();

/** 当前挂载的编辑器能提供「保存并退出」；组件卸载后清除 */
const savers = new Map<string, () => Promise<boolean>>();

const dirtyListeners = new Set<() => void>();
let dirtyVersion = 0;

function notifyDirtyChange(): void {
  dirtyVersion += 1;
  for (const listener of dirtyListeners) listener();
}

/** 订阅脏状态变化（配合 useSyncExternalStore 使用） */
export function subscribeFileDirty(listener: () => void): () => void {
  dirtyListeners.add(listener);
  return () => {
    dirtyListeners.delete(listener);
  };
}

/** 脏状态快照版本：值变化即代表有脏标记变更 */
export function getFileDirtyVersion(): number {
  return dirtyVersion;
}

export function isFileTabDirty(tabId: string): boolean {
  return dirtyTabs.has(tabId);
}

export function canSaveFileTab(tabId: string): boolean {
  return savers.has(tabId);
}

export function setFileTabDirty(
  tabId: string,
  dirty: boolean,
  name?: string,
): void {
  const previous = dirtyTabs.get(tabId);
  if (dirty) {
    const nextName = name ?? previous?.name ?? "";
    if (previous && previous.name === nextName) return;
    dirtyTabs.set(tabId, { name: nextName });
  } else {
    if (!previous) return;
    dirtyTabs.delete(tabId);
  }
  notifyDirtyChange();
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
  const had =
    dirtyTabs.delete(tabId) ||
    savers.delete(tabId) ||
    readFileDraft(tabId) !== undefined;
  clearFileDraft(tabId);
  if (had) notifyDirtyChange();
}

/** 某个路径（或其下任意子路径）是否有未保存的文件草稿；返回命中的文件名 */
export function dirtyFileNamesUnder(
  projectId: string,
  relativePath: string,
): string[] {
  const prefix = `${relativePath}/`;
  const names: string[] = [];
  for (const tabId of dirtyTabs.keys()) {
    const meta = dirtyTabs.get(tabId);
    const cache = readFileDraft(tabId);
    if (!cache || cache.projectId !== projectId) continue;
    if (
      cache.relativePath === relativePath ||
      (cache.relativePath?.startsWith(prefix) ?? false)
    ) {
      names.push(meta?.name || cache.name || cache.relativePath || "");
    }
  }
  return names;
}

/** 清理某个路径（或其下任意子路径）的草稿与脏登记（删除文件 / 目录后调用） */
export function forgetFileTabsUnder(
  projectId: string,
  relativePath: string,
): void {
  const prefix = `${relativePath}/`;
  let changed = false;
  for (const tabId of [...dirtyTabs.keys()]) {
    const cache = readFileDraft(tabId);
    const target = cache?.relativePath;
    if (!cache || cache.projectId !== projectId || !target) continue;
    if (target === relativePath || target.startsWith(prefix)) {
      dirtyTabs.delete(tabId);
      savers.delete(tabId);
      clearFileDraft(tabId);
      changed = true;
    }
  }
  if (changed) notifyDirtyChange();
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
      label: meta.name
        ? t("workspaces.fileDirty.label", { name: meta.name })
        : t("workspaces.fileDirty.fallbackLabel"),
      canSave,
    };
  });
}

/** 保存指定的脏文件标签；返回第一项失败原因 */
export async function saveDirtyFileTabs(
  tabIds: readonly string[],
): Promise<{ ok: boolean; error: string | null }> {
  for (const tabId of tabIds) {
    if (!dirtyTabs.has(tabId)) continue;
    const saver = savers.get(tabId);
    if (saver) {
      try {
        if (!(await saver())) {
          return { ok: false, error: t("workspaces.fileDirty.saveFailed") };
        }
      } catch (err) {
        return { ok: false, error: errorMessage(err) };
      }
      continue;
    }

    const cache = readFileDraft(tabId);
    if (!cache?.projectId || !cache.relativePath) {
      return {
        ok: false,
        error: t("workspaces.fileDirty.draftExpired"),
      };
    }

    try {
      const result = await ipc.writeFile(
        cache.projectId,
        cache.relativePath,
        cache.draft,
        cache.baseMtimeMs,
      );
      if (!result.ok) return { ok: false, error: result.error };
      writeFileDraft(tabId, {
        ...cache,
        savedContent: cache.draft,
        baseMtimeMs: result.mtimeMs,
      });
      dirtyTabs.delete(tabId);
      notifyDirtyChange();
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }
  return { ok: true, error: null };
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
  const result = await saveDirtyFileTabs([...dirtyTabs.keys()]);
  if (!result.ok) return result;
  for (const tabId of [...dirtyTabs.keys()]) {
    dirtyTabs.delete(tabId);
  }
  notifyDirtyChange();
  return result;
}

/**
 * 解析未保存文件修改：有脏标签时弹出「保存并关闭 / 不保存 / 取消」三态框。
 * 返回 true 表示调用方可以继续（已保存或已明确放弃）；false 表示取消或保存失败。
 */
export async function resolveFileChanges(
  tabIds: readonly string[],
): Promise<boolean> {
  const dirty = tabIds.filter((id) => dirtyTabs.has(id));
  if (dirty.length === 0) return true;

  const tabs = dirty.map((id) => {
    const meta = dirtyTabs.get(id);
    const cache = readFileDraft(id);
    return {
      id,
      name: meta?.name || cache?.name || t("workspaces.fileDirty.untitled"),
      canSave:
        savers.has(id) || Boolean(cache?.projectId && cache?.relativePath),
    };
  });

  const action: FileChangeAction = await openFileChangeDialog(tabs);
  if (action === "cancel") return false;

  if (action === "discard") {
    for (const id of dirty) forgetFileTab(id);
    return true;
  }

  const saved = await saveDirtyFileTabs(dirty);
  if (!saved.ok) {
    toast.error(saved.error ?? t("workspaces.fileDirty.saveFailed"), 6000);
    return false;
  }
  for (const id of dirty) forgetFileTab(id);
  return true;
}

/**
 * 关闭 / 切换标签前确认是否可以继续（三态：保存 / 不保存 / 取消）。
 *
 * 传入的 id 里可能混有终端标签；终端标签从未登记，按「无改动」处理。
 * 保留旧函数名避免调用点全部改动；内部升级为三态确认。
 */
export async function confirmDiscardFileChanges(
  tabIds: readonly string[],
): Promise<boolean> {
  return resolveFileChanges(tabIds);
}
