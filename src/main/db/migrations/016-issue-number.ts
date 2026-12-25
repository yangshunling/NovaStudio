/**
 * 016-issue-number：Issue 增加递增编号
 *
 * 每条 Issue 分配一个从 1 开始递增的编号，卡片与详情以 `#N` 展示，作为工单号。
 * 历史数据按创建时间顺序回填；新建 Issue 时取当前最大值 + 1。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const issueNumberMigration: Migration = {
  version: 16,
  name: "016-issue-number",
  up(conn) {
    ensureColumn(conn, "issues", "number", "INTEGER");
    conn.exec(`
      UPDATE issues
      SET number = (
        SELECT rn FROM (
          SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC, rowid ASC) AS rn
          FROM issues
        )
        WHERE id = issues.id
      )
      WHERE number IS NULL;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_issues_number ON issues (number);
    `);
  },
};
