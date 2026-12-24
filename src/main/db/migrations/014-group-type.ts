/**
 * 014-group-type：群组类型
 *
 * groups 表新增 group_type 列：
 * - company：公司群（创建时自动带入公司已归属员工）
 * - department：部门群（按部门批量选择成员）
 * - internal：内部群（自由选择成员）
 * 历史群默认归为 internal，列表据此展示类型标签。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const groupTypeMigration: Migration = {
  version: 14,
  name: "014-group-type",
  up(conn) {
    ensureColumn(conn, "groups", "group_type", "TEXT NOT NULL DEFAULT 'internal'");
  },
};
