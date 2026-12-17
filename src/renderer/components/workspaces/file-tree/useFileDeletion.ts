/**
 * 文件树「删除文件 / 文件夹」公共编排
 *
 * 工作区页 FilesTab 与右侧 WorkspacePanel 共用同一套删除流程：
 * 检查未保存草稿 → 二次确认 → 调用主进程移入回收站 → 清理树缓存 / 草稿登记 /
 * 预览标签 → 提示成功。两处仅未保存提示的措辞与标签状态管理方式不同，
 * 通过参数注入。
 */

import { useCallback } from "react";
import type { FileEntry } from "@shared/types";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import {
  dirtyFileNamesUnder,
  forgetFileTabsUnder,
} from "../../../lib/file-dirty";
import { confirmDialog } from "../../../stores/confirm";
import { toast } from "../../../stores/toast";
import { useT } from "../../../i18n";

/** 删除操作所属工作区（Project 的最小结构） */
export interface FileDeletionOwner {
  id: string;
}

/** 预览标签的最小结构：用于定位指向被删文件 / 目录的标签 */
export interface FileDeletionTab {
  id: string;
  projectId: string;
  relativePath: string;
}

export interface UseFileDeletionOptions {
  /** 删除成功后从目录树缓存中摘除节点 */
  removeEntryFromTree: (entry: FileEntry) => void;
  /** 未保存草稿提示文案：工作区页与侧栏使用不同措辞 */
  dirtyNoteKey:
    | "workspaces.files.deleteDirtyNote"
    | "workspaces.files.deleteDirtyNotePanel";
  /** 当前打开的预览标签；只关闭属于 owner.id 且位于被删路径下的标签 */
  fileTabs: readonly FileDeletionTab[];
  /** 当前活动的预览标签 id */
  activeTabId: string | null;
  /** 批量关闭预览标签（仅更新标签列表） */
  closeTabs?: (ids: string[]) => void;
  /** 切换活动预览标签；关闭当前活动标签时由本 hook 计算后继 */
  activateTab?: (id: string | null) => void;
}

/**
 * 返回 `deleteFile(entry, owner)`：删除文件 / 文件夹（移入系统回收站）。
 *
 * 删除前必须二次确认；成功后先本地摘除该行（监听事件随后触发的重拉是幂等的），
 * 并清理指向它的预览标签，避免留下打不开的页签。
 */
export function useFileDeletion({
  removeEntryFromTree,
  dirtyNoteKey,
  fileTabs,
  activeTabId,
  closeTabs,
  activateTab,
}: UseFileDeletionOptions): (
  entry: FileEntry,
  owner: FileDeletionOwner,
) => Promise<void> {
  const t = useT();

  return useCallback(
    async (entry: FileEntry, owner: FileDeletionOwner) => {
      const target = entry.isDirectory
        ? t("workspaces.common.folder")
        : t("workspaces.common.file");
      const dirtyNames = dirtyFileNamesUnder(owner.id, entry.relativePath);
      const dirtyList = dirtyNames
        .slice(0, 3)
        .map((name) => t("workspaces.files.deleteDirtyName", { name }))
        .join(t("common.joiner"));
      const dirty = dirtyNames.length > 0
        ? t(dirtyNoteKey, {
            names:
              dirtyList +
              (dirtyNames.length > 3
                ? t("workspaces.files.deleteMoreSuffix")
                : ""),
          })
        : "";
      const confirmed = await confirmDialog({
        title: t("workspaces.files.deleteTitle", {
          target,
          name: entry.name,
        }),
        message: t("workspaces.files.deleteMessage", {
          path: entry.relativePath,
          target: entry.isDirectory
            ? t("workspaces.files.deleteDirContents")
            : t("workspaces.common.file"),
          dirty,
        }),
        confirmLabel: t("common.delete"),
        tone: "danger",
      });
      if (!confirmed) return;

      try {
        await ipc.deleteProjectFile(owner.id, entry.relativePath);
      } catch (err) {
        toast.error(toMessage(err), 5000);
        return;
      }

      // 已删除文件的未保存草稿与脏登记一并清理
      forgetFileTabsUnder(owner.id, entry.relativePath);
      removeEntryFromTree(entry);

      /** 自身与全部后代（文件树路径统一以 / 分隔） */
      const prefix = `${entry.relativePath}/`;
      const isUnder = (path: string) =>
        path === entry.relativePath || path.startsWith(prefix);

      // 该文件 / 该目录下的预览标签统一关掉
      const closing = fileTabs
        .filter((tab) => tab.projectId === owner.id && isUnder(tab.relativePath))
        .map((tab) => tab.id);
      if (closing.length > 0 && closeTabs) {
        const wasActive = activeTabId !== null && closing.includes(activeTabId);
        closeTabs(closing);
        if (wasActive) {
          const closingSet = new Set(closing);
          const remaining = fileTabs.filter((tab) => !closingSet.has(tab.id));
          activateTab?.(remaining[remaining.length - 1]?.id ?? null);
        }
      }

      toast.success(t("workspaces.files.deleted", { name: entry.name }), 4000);
    },
    [
      t,
      dirtyNoteKey,
      fileTabs,
      activeTabId,
      closeTabs,
      activateTab,
      removeEntryFromTree,
    ],
  );
}
