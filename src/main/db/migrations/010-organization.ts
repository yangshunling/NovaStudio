/**
 * 010-organization：智能组织（公司 + 部门树 + 汇报线）
 *
 * - org_units：组织节点树；唯一 parent_id IS NULL 的根节点就是公司本身，
 *   其余节点是部门 / 小组；
 * - digital_employees.org_unit_id：所属组织节点（NULL = 待归属员工）；
 * - digital_employees.manager_id：直接上级员工 id（NULL = 顶层）；
 * - groups.org_id：非空表示这是公司组织会话（公司全员群），一个公司根节点
 *   只对应一个组织群（部分唯一索引）；普通数字团队的 org_id 保持 NULL；
 * - 不自动创建公司：由用户在智能组织页引导下创建，现有员工 / 群 / 会话均不改动。
 *
 * 不建外键，删除 / 成环校验由业务层负责（与 employee_id 现有风格一致）。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const organizationMigration: Migration = {
  version: 10,
  name: "010-organization",
  up(conn) {
    conn.exec(`
      CREATE TABLE IF NOT EXISTS org_units (
        id TEXT PRIMARY KEY,
        parent_id TEXT,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    ensureColumn(conn, "digital_employees", "org_unit_id", "TEXT");
    ensureColumn(conn, "digital_employees", "manager_id", "TEXT");
    ensureColumn(conn, "groups", "org_id", "TEXT");
    conn.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_org
        ON groups (org_id) WHERE org_id IS NOT NULL;
    `);
  },
};
