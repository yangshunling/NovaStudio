/**
 * 009-group-charter：团队章程
 *
 * groups 表新增 charter 列，保存用户为团队自定义的规则与协作约定；
 * 发送消息时注入群聊系统提示词，让所有成员自动遵守。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const groupCharterMigration: Migration = {
  version: 9,
  name: "009-group-charter",
  up(conn) {
    ensureColumn(conn, "groups", "charter", "TEXT NOT NULL DEFAULT ''");
  },
};
