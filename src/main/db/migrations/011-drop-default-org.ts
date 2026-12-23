/**
 * 011-drop-default-org：清理早期 010 自动创建的默认公司根节点
 *
 * 现在公司由用户在智能组织页主动创建，不再自动生成「我的公司」。
 * 早期构建的 010 会在全新库写入一条默认根节点；这里只删除「从未使用过」的
 * 那条（名称仍为「我的公司」、没有子部门 / 归属员工 / 组织会话），
 * 用户已改名或已有数据的根节点保持原样。
 */

import type { Migration } from "./types";

export const dropDefaultOrgMigration: Migration = {
  version: 11,
  name: "011-drop-default-org",
  up(conn) {
    const root = conn
      .prepare(
        "SELECT id FROM org_units WHERE parent_id IS NULL AND name = ? LIMIT 1",
      )
      .get("我的公司") as { id: string } | undefined;
    if (!root) return;
    const hasChild = conn
      .prepare("SELECT 1 FROM org_units WHERE parent_id = ? LIMIT 1")
      .get(root.id);
    const hasMember = conn
      .prepare("SELECT 1 FROM digital_employees WHERE org_unit_id = ? LIMIT 1")
      .get(root.id);
    const hasGroup = conn
      .prepare("SELECT 1 FROM groups WHERE org_id = ? LIMIT 1")
      .get(root.id);
    if (!hasChild && !hasMember && !hasGroup) {
      conn.prepare("DELETE FROM org_units WHERE id = ?").run(root.id);
    }
  },
};
