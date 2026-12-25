/**
 * 019-issue-events：Issue 生命周期事件表
 *
 * 只追加记录 Issue 从创建到完成的完整链路：创建 / 修改 / 指派 / 开始执行 /
 * 完成 / 失败 / 停止 / 重试。每条记录携带时间、操作方与结构化 payload，
 * 供详情抽屉的时间线还原「谁在什么时候改了什么」。
 *
 * 历史 Issue 无法还原中间修改过程，这里按现有时间字段回填最小链路：
 * created（created_at）→ started（started_at）→ completed / failed（completed_at）。
 */

import type { Migration } from "./types";

/** 与 shared/types/issue.ts 的 GENERAL_ASSISTANT_EMPLOYEE_ID 保持一致 */
const GENERAL_ASSISTANT_EMPLOYEE_ID = "general-assistant";
const ASSISTANT_NAME = "Claude";

export const issueEventsMigration: Migration = {
  version: 19,
  name: "019-issue-events",
  up(conn) {
    conn.exec(`
      CREATE TABLE IF NOT EXISTS issue_events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        issue_id TEXT NOT NULL,
        type TEXT NOT NULL,
        actor_type TEXT NOT NULL,
        actor_id TEXT,
        actor_name TEXT,
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_issue_events_issue
        ON issue_events (issue_id, seq);
    `);

    const issues = conn
      .prepare("SELECT * FROM issues ORDER BY created_at ASC, rowid ASC")
      .all() as Array<Record<string, any>>;
    const insert = conn.prepare(
      `INSERT INTO issue_events
        (id, issue_id, type, actor_type, actor_id, actor_name, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const actorNameOf = (issue: Record<string, any>): string | null =>
      issue.employee_name ??
      (issue.employee_id === GENERAL_ASSISTANT_EMPLOYEE_ID
        ? ASSISTANT_NAME
        : null);

    for (const issue of issues) {
      insert.run(
        `legacy-${issue.id}-created`,
        issue.id,
        "created",
        "user",
        null,
        null,
        "{}",
        issue.created_at,
      );

      if (issue.started_at) {
        insert.run(
          `legacy-${issue.id}-started`,
          issue.id,
          "started",
          issue.employee_id ? "employee" : "system",
          issue.employee_id ?? null,
          actorNameOf(issue),
          JSON.stringify(issue.session_id ? { sessionId: issue.session_id } : {}),
          issue.started_at,
        );
      }

      if (issue.completed_at) {
        if (issue.status === "completed") {
          insert.run(
            `legacy-${issue.id}-completed`,
            issue.id,
            "completed",
            issue.employee_id ? "employee" : "system",
            issue.employee_id ?? null,
            actorNameOf(issue),
            "{}",
            issue.completed_at,
          );
        } else if (issue.status === "failed") {
          insert.run(
            `legacy-${issue.id}-failed`,
            issue.id,
            "failed",
            issue.employee_id ? "employee" : "system",
            issue.employee_id ?? null,
            actorNameOf(issue),
            JSON.stringify(issue.error ? { error: issue.error } : {}),
            issue.completed_at,
          );
        }
      }
    }
  },
};
