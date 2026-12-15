/**
 * 动态 UPDATE 语句构造
 *
 * repository 的局部更新都是同一套：
 *   if (patch.xxx !== undefined) { sets.push("xxx = ?"); values.push(...) }
 *
 * 把「字段 → 列名」映射集中成一张表，避免每加一个字段就手写一组
 * if / push；未传的字段保持原值（undefined 表示不更新，null 表示写入 NULL）。
 */
export interface UpdateStatement {
  /** `status = ?, error = ?` */
  set: string;
  values: unknown[];
}

export function buildUpdate(
  patch: object,
  columns: Record<string, string>,
): UpdateStatement | null {
  const source = patch as Record<string, unknown>;
  const sets: string[] = [];
  const values: unknown[] = [];

  for (const [key, column] of Object.entries(columns)) {
    const value = source[key];
    if (value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value);
  }

  return sets.length > 0 ? { set: sets.join(", "), values } : null;
}
