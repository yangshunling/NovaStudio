/**
 * 004-groups：AI 团队（群组协作）
 *
 * - groups：群本身（名称 + 使用的 Agent）；
 * - group_members：群成员（数字员工 id，通用助手不入表）；
 * - sessions.group_id：一个群对应一条会话（source = 'group'）；
 * - messages.meta_json：用户消息上的指派结论 / 群事件等宿主侧元信息。
 *
 * 与现有风格一致：employee_id 不建外键，员工删除时由业务层清理。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const groupsMigration: Migration = {
  version: 4,
  name: "004-groups",
  up(conn) {
    conn.exec(`
      CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS group_members (
        group_id TEXT NOT NULL,
        employee_id TEXT NOT NULL,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (group_id, employee_id),
        FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
      );
    `);
    ensureColumn(conn, "sessions", "group_id", "TEXT");
    ensureColumn(conn, "messages", "meta_json", "TEXT");
    conn.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_group
        ON sessions (group_id) WHERE group_id IS NOT NULL;
    `);
  },
};
