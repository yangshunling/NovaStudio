/**
 * 006-plain-chat-default-answerer：普通会话回归默认回答者
 *
 * 多员工协作已收口到「数字团队」（群聊），普通会话固定由默认回答者处理：
 * - 清掉普通会话残留的 employee_id 绑定；
 * - 清掉普通会话历史消息上的员工归属。
 * 群聊、自动化、工作流会话不受影响。
 */

import type { Migration } from "./types";

export const plainChatDefaultAnswererMigration: Migration = {
  version: 6,
  name: "006-plain-chat-default-answerer",
  up(conn) {
    conn.exec(`
      UPDATE messages
      SET employee_id = NULL
      WHERE session_id IN (SELECT id FROM sessions WHERE source = 'chat');

      UPDATE sessions
      SET employee_id = NULL
      WHERE source = 'chat';
    `);
  },
};
