/**
 * 待办事项（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type { TodoDraft, TodoItem, TodoPriority } from "../../../shared/types";

// ============================================================================
// 待办事项
// ============================================================================

function rowToTodo(row: any): TodoItem {
  let tags: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.tags_json);
    if (Array.isArray(parsed)) {
      tags = parsed.filter((tag): tag is string => typeof tag === "string");
    }
  } catch {
    // 损坏的标签按空数组处理，不影响条目本身
  }
  const priority: TodoPriority =
    row.priority === "high" || row.priority === "low" ? row.priority : "normal";
  return {
    id: row.id,
    title: row.title,
    note: row.note ?? "",
    priority,
    dueAt: row.due_at ?? null,
    tags,
    done: row.done === 1,
    completedAt: row.completed_at ?? null,
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listTodos(ctx: DbContext): TodoItem[] {
  const rows = ctx
    .prepare("SELECT * FROM todos ORDER BY sort_order ASC, created_at DESC")
    .all() as any[];
  return rows.map(rowToTodo);
}

function getTodo(ctx: DbContext, id: string): TodoItem | null {
  const row = ctx.prepare("SELECT * FROM todos WHERE id = ?").get(id) as any;
  return row ? rowToTodo(row) : null;
}

export function createTodo(ctx: DbContext, draft: TodoDraft): TodoItem {
  const id = randomUUID();
  const now = Date.now();
  // 新条目排在最前面：取全局最小 sort_order 再减一。
  // 分组展示时，各组的相对顺序仍由各自的 sort_order 决定。
  const min = ctx.prepare("SELECT MIN(sort_order) AS value FROM todos").get() as {
    value: number | null;
  };
  const sortOrder = (min.value ?? 0) - 1;

  ctx.prepare(
    "INSERT INTO todos (id, title, note, priority, due_at, tags_json, done, completed_at, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?)",
  ).run(
    id,
    draft.title,
    draft.note,
    draft.priority,
    draft.dueAt,
    JSON.stringify(draft.tags),
    sortOrder,
    now,
    now,
  );
  return getTodo(ctx, id)!;
}

export function updateTodo(ctx: DbContext, id: string, draft: TodoDraft): TodoItem | null {
  const info = ctx
    .prepare(
      "UPDATE todos SET title = ?, note = ?, priority = ?, due_at = ?, tags_json = ?, updated_at = ? WHERE id = ?",
    )
    .run(
      draft.title,
      draft.note,
      draft.priority,
      draft.dueAt,
      JSON.stringify(draft.tags),
      Date.now(),
      id,
    );
  return info.changes > 0 ? getTodo(ctx, id) : null;
}

/** 只切换完成状态，不要求前端回传整份草稿 */
export function setTodoDone(ctx: DbContext, id: string, done: boolean): TodoItem | null {
  const info = ctx
    .prepare(
      "UPDATE todos SET done = ?, completed_at = ?, updated_at = ? WHERE id = ?",
    )
    .run(done ? 1 : 0, done ? Date.now() : null, Date.now(), id);
  return info.changes > 0 ? getTodo(ctx, id) : null;
}

export function deleteTodo(ctx: DbContext, id: string): boolean {
  return ctx.prepare("DELETE FROM todos WHERE id = ?").run(id).changes > 0;
}

export function clearCompletedTodos(ctx: DbContext): number {
  return ctx.prepare("DELETE FROM todos WHERE done = 1").run().changes;
}

/**
 * 按传入顺序重写 sort_order。
 * 调用方只传同一分组内的 id，组与组之间的排序值互不影响。
 */
export function reorderTodos(ctx: DbContext, ids: string[]): boolean {
  const now = Date.now();
  const stmt = ctx.prepare("UPDATE todos SET sort_order = ?, updated_at = ? WHERE id = ?");
  ctx.transaction(() => {
    ids.forEach((id, index) => stmt.run(index, now, id));
  });
  return true;
}

export function countPendingTodos(ctx: DbContext): number {
  const row = ctx
    .prepare("SELECT COUNT(*) AS value FROM todos WHERE done = 0")
    .get() as { value: number };
  return row.value;
}

