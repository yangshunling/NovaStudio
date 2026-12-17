/**
 * 迁移辅助函数
 *
 * 保留原有 ensureColumn / backfillSortOrder 能力，供基线迁移和后续增量迁移复用。
 */

import type { DbConnection } from "./types";

/**
 * 幂等补列。
 *
 * 发版后的库不能靠「版本不一致就重建」来加字段——那会把用户数据整体丢掉。
 * 新字段统一走这里：已存在则跳过，不存在才 ALTER。
 */
export function ensureColumn(
  conn: DbConnection,
  table: string,
  column: string,
  definition: string,
): void {
  const columns = conn
    .prepare(`PRAGMA table_info(${table})`)
    .all() as Array<{ name: string }>;
  if (columns.some((item) => item.name === column)) return;
  conn.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/**
 * 为手动排序补一次初始序号。
 *
 * 旧库补列后所有行都是 0，排序会退化成插入顺序；首次迁移按传入排序表达式
 * 还原升级前的展示顺序。用 settings 标记保证只执行一次（sort_order = 0
 * 本身也可能是合法的排序结果，不能靠列值判断是否已迁移）。
 */
export function backfillSortOrder(
  conn: DbConnection,
  table: "projects" | "prompts",
  migrationKey: string,
  orderBy = "updated_at DESC",
): void {
  const migrated = conn
    .prepare("SELECT 1 FROM settings WHERE key = ?")
    .get(migrationKey);
  if (migrated) return;

  const rows = conn
    .prepare(`SELECT id FROM ${table} ORDER BY ${orderBy}`)
    .all() as Array<{ id: string }>;
  const updateSort = conn.prepare(
    `UPDATE ${table} SET sort_order = ? WHERE id = ?`,
  );
  conn.transaction(() => {
    rows.forEach((row, index) => updateSort.run(index, row.id));
  });
  conn
    .prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, '1')")
    .run(migrationKey);
}
