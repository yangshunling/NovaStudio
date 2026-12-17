/**
 * 003-drop-knowledge-search：移除知识库全文搜索索引
 *
 * 知识库以磁盘目录为唯一事实来源，Agent 引用只依赖目录路径；
 * 全文检索功能已下线，对应的索引表不再需要：
 * - knowledge_fts：FTS5 虚拟表（DROP 时 SQLite 会连带清理其影子表）；
 * - knowledge_documents：文档正文 / 元信息索引副本。
 */

import type { Migration } from "./types";

export const dropKnowledgeSearchMigration: Migration = {
  version: 3,
  name: "003-drop-knowledge-search",
  up(conn) {
    conn.exec(`
      DROP TABLE IF EXISTS knowledge_fts;
      DROP TABLE IF EXISTS knowledge_documents;
    `);
  },
};
