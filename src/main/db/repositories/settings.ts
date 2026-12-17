/**
 * 设置操作（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 */

import type { DbContext } from "../context";

// ============================================================================
// 设置操作
// ============================================================================

export function getSetting(ctx: DbContext, key: string): string | null {
  const row = ctx.prepare("SELECT value FROM settings WHERE key = ?").get(key) as any;
  return row?.value ?? null;
}

export function setSetting(ctx: DbContext, key: string, value: string): void {
  ctx.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = ?",
  ).run(key, value, value);
}

