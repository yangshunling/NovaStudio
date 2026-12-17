/**
 * 历史数据校正
 *
 * `sessions.message_count` 在早期版本中存在两类偏差：
 * - 运行启动失败时曾对已落库的用户消息回滚计数；
 * - 重试轮次 / 分隔提示等路径不经过 touchSession。
 *
 * 这里按 messages 表实际行数重算（只统计 user / assistant，system 分隔提示
 * 不计入消息数）。幂等：只更新与真实值不一致的行，可在每次启动时执行。
 */

import type { DbContext } from "./context";

export function repairSessionMessageCounts(ctx: DbContext): number {
  const rows = ctx
    .prepare(
      `SELECT
         s.id AS id,
         s.message_count AS currentCount,
         (
           SELECT COUNT(*) FROM messages m
           WHERE m.session_id = s.id AND m.role IN ('user', 'assistant')
         ) AS actualCount
       FROM sessions s`,
    )
    .all() as Array<{
    id: string;
    currentCount: number | null;
    actualCount: number | null;
  }>;

  const mismatched = rows.filter(
    (row) =>
      Math.max(0, Number(row.currentCount ?? 0)) !==
      Math.max(0, Number(row.actualCount ?? 0)),
  );
  if (mismatched.length === 0) return 0;

  const update = ctx.prepare(
    "UPDATE sessions SET message_count = ? WHERE id = ?",
  );
  ctx.transaction(() => {
    for (const row of mismatched) {
      update.run(Math.max(0, Number(row.actualCount ?? 0)), row.id);
    }
  });
  return mismatched.length;
}
