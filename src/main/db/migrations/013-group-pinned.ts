/**
 * 013-group-pinned：群组置顶
 *
 * groups 表新增 pinned_at 列：NULL 表示未置顶，非空为置顶时间戳。
 * 只影响群列表顺序，不修改 updated_at，避免置顶把群算作「刚刚活跃」。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const groupPinnedMigration: Migration = {
  version: 13,
  name: "013-group-pinned",
  up(conn) {
    ensureColumn(conn, "groups", "pinned_at", "INTEGER");
  },
};
