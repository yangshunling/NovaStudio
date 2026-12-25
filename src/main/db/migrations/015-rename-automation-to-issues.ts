/**
 * 015-rename-automation-to-issues：自动化任务统一改名为 Issues
 *
 * 功能从「自动化任务」升级为 Issues 概念，历史数据一并迁移：
 * - automation_tasks 表改名 issues，反查索引同步重建；
 * - sessions / usage_events 的来源值 automation 改为 issue；
 * - 设置项里的自动化调度配置已删除，清理历史遗留的对应键。
 */

import type { Migration } from "./types";

export const renameIssuesMigration: Migration = {
  version: 15,
  name: "015-rename-automation-to-issues",
  up(conn) {
    conn.exec(`
      ALTER TABLE automation_tasks RENAME TO issues;
      DROP INDEX IF EXISTS idx_automation_tasks_session;
      CREATE INDEX IF NOT EXISTS idx_issues_session ON issues (session_id);

      UPDATE sessions SET source = 'issue' WHERE source = 'automation';
      UPDATE usage_events SET source = 'issue' WHERE source = 'automation';

      DELETE FROM settings WHERE key IN (
        'automationConcurrency',
        'automationPollIntervalSec',
        'issueConcurrency',
        'issuePollIntervalSec'
      );
    `);
  },
};
