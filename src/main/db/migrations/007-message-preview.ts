/**
 * 007-message-preview：消息正文摘要列
 *
 * 会话列表 / 群列表只需要每条消息的简短文本摘要；从 content_json 现解析
 * 意味着每次都要读取并 JSON.parse 可能很大的完整事件流（含工具输出）。
 * 落库时顺手写入摘要，列表查询只读这一列；历史旧行该列为 NULL，读取时
 * 回退解析 content_json，兼容不破坏。
 */

import { ensureColumn } from "./helpers";
import type { Migration } from "./types";

export const messagePreviewMigration: Migration = {
  version: 7,
  name: "007-message-preview",
  up(conn) {
    ensureColumn(conn, "messages", "preview_text", "TEXT");
  },
};
