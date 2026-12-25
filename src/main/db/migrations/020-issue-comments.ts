/**
 * 020-issue-comments：Issue 评论表
 *
 * 用户在 Issue 执行结束后发表评论，要求数字员工基于上下文重新修改。
 * 评论添加后 Issue 回到 pending 并立即继续执行；`consumed_at` 标记评论已被
 * 某次继续执行消费，避免应用重启后重复触发。
 */

import type { Migration } from "./types";

export const issueCommentsMigration: Migration = {
  version: 20,
  name: "020-issue-comments",
  up(conn) {
    conn.exec(`
      CREATE TABLE IF NOT EXISTS issue_comments (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        author_type TEXT NOT NULL DEFAULT 'user',
        author_name TEXT,
        content TEXT NOT NULL,
        consumed_at INTEGER,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_issue_comments_issue
        ON issue_comments (issue_id, created_at);
    `);
  },
};
