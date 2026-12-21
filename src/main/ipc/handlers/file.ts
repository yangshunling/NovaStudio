/**
 * 项目文件读取与系统打开
 */

import { shell } from "electron";
import { stat } from "node:fs/promises";
import type { OpenFileExternalResult } from "../../../shared/types";
import {
  readEmbeddedImage,
  readProjectFile,
  resolveProjectFile,
  writeProjectFile,
} from "../../files/access";
import { setWatchDirs } from "../../files/watcher";
import { handle } from "../register";
import { errorMessage } from "../../../shared/error";
import { t } from "../../i18n";

export function registerFileHandlers(): void {
  handle("file:read", ({ projectId, relativePath }) =>
    readProjectFile(projectId, relativePath),
  );

  handle("file:write", ({ projectId, relativePath, content, expectedMtimeMs }) =>
    writeProjectFile(projectId, relativePath, content, expectedMtimeMs),
  );

  handle("file:readEmbeddedImage", ({ projectId, markdownPath, src }) =>
    readEmbeddedImage(projectId, markdownPath, src),
  );

  /** 文件面板声明需要监听的目录；主进程只监听这些目录，不做全树递归 */
  handle("workspace:watch", ({ projectId, dirs }) => setWatchDirs(projectId, dirs));

  /**
   * 删除工作区内的单个文件或文件夹。
   *
   * 路径由主进程重新解析并校验（realpath 后仍在项目根目录内），渲染层传参
   * 不作数；工作区根目录本身不可删除。文件夹按整棵子树处理，统一移入
   * 系统回收站 —— 误删时用户还能从回收站整体找回，比 unlink 递归删除安全。
   */
  handle("project:deleteFile", async ({ projectId, relativePath }) => {
    // 空路径会被解析成工作区根目录：删根目录等同清空整个工作区，直接拒绝
    if (!relativePath.trim()) {
      throw new Error(t("workspaces.errors.deleteRootForbidden"));
    }

    let fullPath: string;
    try {
      fullPath = await resolveProjectFile(projectId, relativePath);
    } catch (err) {
      // 目录树会把 Git 里已删除但尚未提交的路径画成占位行：它们没有实体
      if (errorMessage(err).includes("ENOENT")) {
        throw new Error(t("workspaces.errors.fileGone"));
      }
      throw err;
    }
    /*
     * 仅拒绝空串不足以拦住根目录：`.`、`./`、`sub/..` 以及指向根目录的
     * 符号链接都会解析到项目根目录本身，必须按 realpath 严格比较后再放行。
     */
    const rootPath = await resolveProjectFile(projectId, ".");
    if (fullPath === rootPath) {
      throw new Error(t("workspaces.errors.deleteRootForbidden"));
    }
    // realpath 已确认路径存在；stat 只用于区分「文件 / 目录」写提示文案
    const fileStat = await stat(fullPath);
    const target = fileStat.isDirectory()
      ? t("workspaces.common.folder")
      : t("workspaces.common.file");
    try {
      await shell.trashItem(fullPath);
    } catch (err) {
      throw new Error(
        t("workspaces.errors.deleteFailed", {
          target,
          error: errorMessage(err),
        }),
      );
    }
    return true;
  });

  handle(
    "file:openExternal",
    async ({ projectId, relativePath }): Promise<OpenFileExternalResult> => {
      try {
        const fullPath = await resolveProjectFile(projectId, relativePath);
        const error = await shell.openPath(fullPath);
        return error ? { ok: false, error } : { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: errorMessage(err),
        };
      }
    },
  );

  /** 在系统文件管理器中定位并选中文件；路径校验与打开 / 写入一致 */
  handle(
    "file:reveal",
    async ({ projectId, relativePath }): Promise<OpenFileExternalResult> => {
      try {
        const fullPath = await resolveProjectFile(projectId, relativePath);
        shell.showItemInFolder(fullPath);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: errorMessage(err),
        };
      }
    },
  );
}
