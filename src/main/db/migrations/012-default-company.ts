/**
 * 012-default-company：智能组织内置默认公司
 *
 * 首次安装或升级到智能组织版本时，库里必须有一家「我的公司」作为组织根节点
 * （公司不允许删除，用户可随时在智能组织里编辑公司名称与内容）。
 * 已有公司（例如用户此前已创建并改过名）的库保持原样。
 */

import type { Migration } from "./types";

export const defaultCompanyMigration: Migration = {
  version: 12,
  name: "012-default-company",
  up(conn) {
    const existing = conn
      .prepare("SELECT 1 FROM org_units WHERE parent_id IS NULL LIMIT 1")
      .get();
    if (existing) return;
    const now = Date.now();
    conn
      .prepare(
        "INSERT INTO org_units (id, parent_id, name, created_at, updated_at) VALUES (?, NULL, ?, ?, ?)",
      )
      .run("org-root", "我的公司", now, now);
  },
};
