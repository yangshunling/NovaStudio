/**
 * 021-session-effort：会话级推理档位
 *
 * 输入框工具栏可按会话覆盖推理档位（low / medium / high / xhigh / max）。
 * NULL 表示跟随 Agent 配置的默认档位（settings.json 的 effortLevel）。
 */

import type { Migration } from "./types";

export const sessionEffortMigration: Migration = {
  version: 21,
  name: "021-session-effort",
  up(conn) {
    conn.exec(`
      ALTER TABLE sessions ADD COLUMN effort_level TEXT;
    `);
  },
};
