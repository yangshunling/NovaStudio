/**
 * 原生对话框 IPC
 */

import { readdir, realpath, stat } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { handle } from "../register";
import { getDbContext } from "../../db/default-context";
import { getProject } from "../../db/repositories/projects";
import { resolveInsideReal } from "../../utils/paths";
import { isIgnoredName } from "../../files/ignore";
import { pickPaths } from "../nativeUi";
import type { FileEntry } from "@shared/types";
import { t } from "../../i18n";

const MAX_ENTRIES = 200;

export function registerDialogHandlers(): void {
  handle("dialog:pickDirectory", async () => {
    const picked = await pickPaths({
      properties: ["openDirectory"],
      title: t("workspaces.dialog.pickDirectory"),
    });
    return picked?.[0] ?? null;
  });

  /*
   * 引用工作区外的文件。
   *
   * 只返回用户在本机文件选择框里明确选中的路径，不接受渲染层传入的
   * 任意路径——`project:listFiles` 的越界校验仍然只允许工作区内部。
   */
  handle("dialog:pickFiles", async () =>
    pickPaths({
      properties: ["openFile", "multiSelections"],
      title: t("workspaces.dialog.pickExternalFiles"),
    }),
  );

  handle(
    "project:listFiles",
    async ({ projectId, subPath }) => {
      const project = getProject(getDbContext(), projectId);
      if (!project?.cwd) return [];

      let cwd: string;
      try {
        cwd = await realpath(project.cwd);
      } catch {
        return [];
      }

      // subPath 只能指向项目内部：渲染层传参不作数，必须再校验一次
      const target = await resolveInsideReal(cwd, subPath ?? "");
      if (!target) return [];

      let dirents;
      try {
        // 用 Dirent 直接拿类型，普通文件 / 目录不再逐项 stat（大目录在 Windows 上开销明显）
        dirents = await readdir(target, { withFileTypes: true });
      } catch {
        return [];
      }

      const entries: FileEntry[] = [];
      for (const dirent of dirents) {
        const name = dirent.name;
        // .git / 依赖 / 构建目录 / 系统杂项文件都不进入文件树
        if (isIgnoredName(name)) continue;

        let isDirectory = dirent.isDirectory();
        if (dirent.isSymbolicLink()) {
          // 符号链接 / 目录联接需要 stat 跟随目标判断类型
          try {
            isDirectory = (await stat(resolve(target, name))).isDirectory();
          } catch {
            // 失效链接：跳过
            continue;
          }
        }

        const fullPath = resolve(target, name);
        const rel = relative(cwd, fullPath).split(sep).join("/");
        entries.push({
          name,
          relativePath: rel,
          isDirectory,
        });
        if (entries.length >= MAX_ENTRIES) break;
      }

      entries.sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      return entries;
    },
  );
}
