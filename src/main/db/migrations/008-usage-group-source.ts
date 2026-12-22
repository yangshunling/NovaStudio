/**
 * 008-usage-group-source：数字团队用量独立来源
 *
 * 用量账本新增 source = 'group'。此前群聊会话的运行记录被归入 'chat'，
 * 这里按 sessions.source 回填历史行，让统计页能看到数字团队的真实消耗。
 */

import type { Migration } from "./types";

export const usageGroupSourceMigration: Migration = {
  version: 8,
  name: "008-usage-group-source",
  up(conn) {
    conn.exec(`
      UPDATE usage_events
      SET source = 'group'
      WHERE source = 'chat'
        AND session_id IN (SELECT id FROM sessions WHERE source = 'group');
    `);
  },
};
