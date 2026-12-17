/**
 * 知识库 IPC
 *
 * 文件库的扫描 / 复制 / 索引都在 knowledge/catalog；本层只负责选择框、
 * 打开目录，以及把薄操作接到契约上。
 */

import { shell } from "electron";
import { t } from "../../i18n";
import {
  createKnowledgeBase,
  createKnowledgeFolder,
  deleteKnowledgeBase,
  deleteKnowledgeDocuments,
  getKnowledgeBase,
  importKnowledgeFiles,
  importKnowledgeFolders,
  listKnowledgeBases,
  listKnowledgeDocuments,
  readKnowledgeDocument,
  reorderKnowledgeBases,
  resolveDocumentPath,
  searchKnowledge,
  updateKnowledgeBase,
  writeKnowledgeDocument,
} from "../../knowledge/catalog";
import { getDbContext } from "../../db/default-context";
import { listDigitalEmployees } from "../../db/repositories/employees";
import { handle } from "../register";
import { pickPaths, revealPath } from "../nativeUi";

export function registerKnowledgeHandlers(): void {
  handle("knowledge:list", () => listKnowledgeBases());

  handle("knowledge:create", ({ name, description }) =>
    createKnowledgeBase(name, description),
  );

  handle("knowledge:update", ({ id, name, description }) =>
    updateKnowledgeBase(id, name, description),
  );

  handle("knowledge:reorder", ({ ids }) => {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new Error(t("assets.main.kb.reorderInvalid"));
    }
    return reorderKnowledgeBases(ids);
  });

  /**
   * 删除知识库前先确认没有数字员工绑着它。
   *
   * 否则这些员工在后续运行里会「悄悄失去资料」：runtime 只往日志里写一行
   * warning 就继续执行，输出质量下降但界面上看不出任何异常。
   */
  handle("knowledge:delete", async ({ id }) => {
    const asset = await getKnowledgeBase(id);
    if (!asset) return false;

    const users = listDigitalEmployees(getDbContext())
      .filter((employee) =>
        employee.knowledgeBases.some(
          (ref) => ref.assetId === asset.id || ref.assetId === id,
        ),
      );
    if (users.length > 0) {
      const names = users
        .slice(0, 3)
        .map((item) => item.name)
        .join(t("assets.main.listSep"));
      const rest =
        users.length > 3
          ? t("assets.main.andMore", { count: users.length })
          : "";
      throw new Error(
        t("assets.main.kb.employeeUsing", { names, rest }),
      );
    }

    return deleteKnowledgeBase(id, getDbContext());
  });

  handle("knowledge:listDocuments", ({ id, subPath }) =>
    listKnowledgeDocuments(id, subPath ?? ""),
  );

  handle("knowledge:createFolder", ({ id, parentPath, name }) =>
    createKnowledgeFolder(id, parentPath, name),
  );

  handle("knowledge:upload", async ({ id, parentPath }) => {
    const picked = await pickPaths({
      title: t("assets.main.kb.pickFiles"),
      properties: ["openFile", "multiSelections"],
      // 不加扩展名过滤：知识库接受任意格式，文本类文件会被索引，其余仅存储
      filters: [{ name: t("assets.main.kb.allFiles"), extensions: ["*"] }],
    });
    if (!picked) return { ok: true, uploaded: [], warnings: [] };

    return importKnowledgeFiles(id, parentPath, picked, getDbContext());
  });

  handle("knowledge:uploadFolder", async ({ id, parentPath }) => {
    const picked = await pickPaths({
      title: t("assets.main.kb.pickFolders"),
      properties: ["openDirectory", "multiSelections"],
    });
    if (!picked) return { ok: true, uploaded: [], warnings: [] };

    return importKnowledgeFolders(id, parentPath, picked, getDbContext());
  });

  handle("knowledge:deleteDocuments", ({ id, paths }) =>
    deleteKnowledgeDocuments(id, paths, getDbContext()),
  );

  handle("knowledge:search", ({ query, kbId }) =>
    searchKnowledge(query, kbId, getDbContext()),
  );

  handle("knowledge:readDocument", ({ id, relativePath }) =>
    readKnowledgeDocument(id, relativePath),
  );

  handle("knowledge:writeDocument", ({ id, relativePath, content }) =>
    writeKnowledgeDocument(id, relativePath, content, getDbContext()),
  );

  handle("knowledge:reveal", async ({ id }) => {
    const asset = await getKnowledgeBase(id);
    if (!asset) return false;
    return revealPath(asset.path);
  });

  handle("knowledge:openDocument", async ({ id, relativePath }) => {
    const target = await resolveDocumentPath(id, relativePath);
    if (!target) return false;
    return !(await shell.openPath(target));
  });
}
