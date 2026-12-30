/**
 * 文件编辑「未保存」与草稿缓存统一注册表
 *
 * 每个标签 id 只有一条记录：是否脏、展示名、当前挂载编辑器的保存回调、
 * 以及编辑草稿（供标签切换 / 组件卸载后恢复与关窗时写回磁盘）。
 * 清理与保存都通过同一份记录完成，不再分别维护多张表导致残留。
 *
 * 同一份登记也参与关窗确认：主进程询问未保存清单时，`listDirtyFileEntries()`
 * 会把文件草稿一并报上去；组件卸载后保存回调虽然没了，但草稿里仍带着
 * 文件定位信息，`saveAllDirtyFiles()` 可以直接写回磁盘。
 *
 * 标签栏 / 文件树通过订阅（subscribeFileDirty + getFileDirtyVersion）感知
 * 脏状态变化，渲染未保存标记。
 */

import { errorMessage } from "@shared/error";
import { toast } from "../stores/toast";
import { openFileChangeDialog, type FileChangeAction } from "../components/files/FileChangeConfirm";
import { ipc } from "./ipc";
import { t } from "../i18n";

export interface FileDraftCache {
  /** 当前编辑内容（LF 行尾） */
  draft: string;
  /** 最近一次读取 / 保存的内容，用于判断草稿是否仍基于同一版本 */
  savedContent: string;
  editing: boolean;
  /** 草稿所属文件；组件卸载后关窗确认仍能直接写回磁盘 */
  projectId?: string;
  relativePath?: string;
  /** 展示用文件名（关窗确认框里的「文件「xxx」」） */
  name?: string;
  /** 读取 / 上次保存时的 mtime，用于保存时的外部变更基线检测 */
  baseMtimeMs?: number;
}

interface FileTabRecord {
  dirty: boolean;
  /** 展示用文件名 */
  name: string;
  /** 当前挂载的编辑器能提供「保存并退出」；组件卸载后清除 */
  saver?: () => Promise<boolean>;
  /** 编辑草稿缓存（与脏登记共用同一记录） */
  draft?: FileDraftCache;
}

const tabs = new Map<string, FileTabRecord>();

const dirtyListeners = new Set<() => void>();
let dirtyVersion = 0;

function notifyDirtyChange(): void {
  dirtyVersion += 1;
  for (const listener of dirtyListeners) listener();
}

/** 记录已无任何字段时移除，避免残留空条目 */
function cleanupRecord(tabId: string): void {
  const record = tabs.get(tabId);
  if (!record) return;
  if (!record.dirty && !record.saver && !record.draft) {
    tabs.delete(tabId);
  }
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
  return tabs.get(tabId)?.dirty === true;
}

export function setFileTabDirty(
  tabId: string,
  dirty: boolean,
  name?: string,
): void {
  const previous = tabs.get(tabId);
  if (dirty) {
    const nextName = name ?? previous?.name ?? "";
    if (previous?.dirty && previous.name === nextName) return;
    tabs.set(tabId, {
      ...(previous ?? { dirty: false, name: "" }),
      dirty: true,
      name: nextName,
    });
  } else {
    if (!previous?.dirty) return;
    tabs.set(tabId, { ...previous, dirty: false });
    cleanupRecord(tabId);
  }
  notifyDirtyChange();
}

/** 登记 / 注销当前编辑器的保存回调；只应由挂载中的 FilePreview 调用 */
export function registerFileTabSaver(
  tabId: string,
  saver: (() => Promise<boolean>) | null,
): void {
  const previous = tabs.get(tabId);
  if (saver) {
    tabs.set(tabId, {
      ...(previous ?? { dirty: false, name: "" }),
      saver,
    });
    return;
  }
  if (!previous?.saver) return;
  tabs.set(tabId, { ...previous, saver: undefined });
  cleanupRecord(tabId);
}

/** 读取某个标签的编辑草稿 */
export function readFileDraft(tabId: string): FileDraftCache | undefined {
  return tabs.get(tabId)?.draft;
}

/** 写入 / 更新某个标签的编辑草稿 */
export function writeFileDraft(tabId: string, draft: FileDraftCache): void {
  const previous = tabs.get(tabId);
  tabs.set(tabId, {
    ...(previous ?? { dirty: false, name: "" }),
    draft,
  });
}

/** 清除某个标签的编辑草稿（不影响脏标记与保存回调） */
export function clearFileDraft(tabId: string): void {
  const previous = tabs.get(tabId);
  if (!previous?.draft) return;
  tabs.set(tabId, { ...previous, draft: undefined });
  cleanupRecord(tabId);
}

/** 标签已关闭 / 修改已放弃：同时丢掉草稿、保存回调与未保存标记 */
export function forgetFileTab(tabId: string): void {
  const record = tabs.get(tabId);
  tabs.delete(tabId);
  if (record && (record.dirty || record.saver || record.draft)) {
    notifyDirtyChange();
  }
}

/** 某个路径（或其下任意子路径）是否有未保存的文件草稿；返回命中的文件名 */
export function dirtyFileNamesUnder(
  projectId: string,
  relativePath: string,
): string[] {
  const prefix = `${relativePath}/`;
  const names: string[] = [];
  for (const record of tabs.values()) {
    if (!record.dirty || !record.draft) continue;
    const draft = record.draft;
    if (draft.projectId !== projectId) continue;
    if (
      draft.relativePath === relativePath ||
      (draft.relativePath?.startsWith(prefix) ?? false)
    ) {
      names.push(record.name || draft.name || draft.relativePath || "");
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
  for (const [tabId, record] of [...tabs.entries()]) {
    const draft = record.draft;
    const target = draft?.relativePath;
    if (!draft || draft.projectId !== projectId || !target) continue;
    if (target === relativePath || target.startsWith(prefix)) {
      tabs.delete(tabId);
      changed = true;
    }
  }
  if (changed) notifyDirtyChange();
}

/**
 * 关窗询问使用的文件草稿清单。
 * id 加 `file:` 前缀，避免与 useUnsavedGuard 的业务 id 冲突。
 */
export function listDirtyFileEntries(): Array<{
  id: string;
  label: string;
  canSave: boolean;
}> {
  const out: Array<{ id: string; label: string; canSave: boolean }> = [];
  for (const [tabId, record] of tabs.entries()) {
    if (!record.dirty) continue;
    const canSave =
      Boolean(record.saver) ||
      Boolean(record.draft?.projectId && record.draft?.relativePath);
    out.push({
      id: `file:${tabId}`,
      label: record.name
        ? t("workspaces.fileDirty.label", { name: record.name })
        : t("workspaces.fileDirty.fallbackLabel"),
      canSave,
    });
  }
  return out;
}

/** 保存指定的脏文件标签；返回第一项失败原因 */
async function saveDirtyFileTabs(
  tabIds: readonly string[],
): Promise<{ ok: boolean; error: string | null }> {
  for (const tabId of tabIds) {
    const record = tabs.get(tabId);
    if (!record?.dirty) continue;
    if (record.saver) {
      try {
        if (!(await record.saver())) {
          return { ok: false, error: t("workspaces.fileDirty.saveFailed") };
        }
      } catch (err) {
        return { ok: false, error: errorMessage(err) };
      }
      continue;
    }

    const draft = record.draft;
    if (!draft?.projectId || !draft.relativePath) {
      return {
        ok: false,
        error: t("workspaces.fileDirty.draftExpired"),
      };
    }

    try {
      const result = await ipc.writeFile(
        draft.projectId,
        draft.relativePath,
        draft.draft,
        draft.baseMtimeMs,
      );
      if (!result.ok) return { ok: false, error: result.error };
      const current = tabs.get(tabId);
      if (current) {
        tabs.set(tabId, {
          ...current,
          dirty: false,
          draft: {
            ...draft,
            savedContent: draft.draft,
            baseMtimeMs: result.mtimeMs,
          },
        });
        cleanupRecord(tabId);
      }
      notifyDirtyChange();
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }
  return { ok: true, error: null };
}

/**
 * 保存全部文件草稿。
 * 优先用挂载中编辑器的保存回调（会同步更新界面状态）；已卸载标签的草稿
 * 直接从缓存写回磁盘。返回第一个失败原因，主进程据此保留窗口。
 */
export async function saveAllDirtyFiles(): Promise<{
  ok: boolean;
  error: string | null;
}> {
  const dirtyIds = [...tabs.entries()]
    .filter(([, record]) => record.dirty)
    .map(([tabId]) => tabId);
  const result = await saveDirtyFileTabs(dirtyIds);
  if (!result.ok) return result;
  for (const tabId of dirtyIds) {
    const record = tabs.get(tabId);
    if (record?.dirty) {
      tabs.set(tabId, { ...record, dirty: false });
      cleanupRecord(tabId);
    }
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
  const dirty = tabIds.filter((id) => tabs.get(id)?.dirty === true);
  if (dirty.length === 0) return true;

  const entries = dirty.map((id) => {
    const record = tabs.get(id);
    const draft = record?.draft;
    return {
      id,
      name: record?.name || draft?.name || t("workspaces.fileDirty.untitled"),
      canSave:
        Boolean(record?.saver) ||
        Boolean(draft?.projectId && draft?.relativePath),
    };
  });

  const action: FileChangeAction = await openFileChangeDialog(entries);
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
