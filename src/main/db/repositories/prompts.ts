/**
 * 提示词（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type { PromptDraft, PromptItem } from "../../../shared/types";

// ============================================================================
// 提示词
// ============================================================================

/**
 * tags_json 列仍保留在表里（历史数据不丢），但界面已移除标签功能，
 * 因此不再读取，也不再写入。
 */
function rowToPrompt(row: any): PromptItem {
  return {
    id: row.id,
    title: row.title,
    content: row.content ?? "",
    favorite: row.favorite === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * 按手动顺序展示（sort_order 升序）；同一顺序值时按最近修改兜底。
 *
 * favorite 列仍保留在表里（历史数据不丢），但界面已移除收藏功能，
 * 因此不再参与排序 —— 否则旧收藏会毫无提示地钉在列表顶部。
 */
export function listPrompts(ctx: DbContext): PromptItem[] {
  const rows = ctx
    .prepare(
      "SELECT * FROM prompts ORDER BY sort_order ASC, updated_at DESC, rowid DESC",
    )
    .all() as any[];
  return rows.map(rowToPrompt);
}

function getPrompt(ctx: DbContext, id: string): PromptItem | null {
  const row = ctx.prepare("SELECT * FROM prompts WHERE id = ?").get(id) as any;
  return row ? rowToPrompt(row) : null;
}

export function createPrompt(ctx: DbContext, draft: PromptDraft): PromptItem {
  const id = randomUUID();
  const now = Date.now();
  // 新提示词排在最前：取当前最小 sort_order - 1，与渲染层插入头部一致。
  const row = ctx.prepare("SELECT MIN(sort_order) AS value FROM prompts").get() as {
    value: number | null;
  };
  const sortOrder = (row?.value ?? 0) - 1;
  ctx.prepare(
    "INSERT INTO prompts (id, title, content, favorite, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    id,
    draft.title,
    draft.content,
    draft.favorite ? 1 : 0,
    sortOrder,
    now,
    now,
  );
  return getPrompt(ctx, id)!;
}

/** 按传入顺序重写 sort_order 并持久化，重启后仍保持该顺序 */
export function reorderPrompts(ctx: DbContext, ids: string[]): boolean {
  const stmt = ctx.prepare("UPDATE prompts SET sort_order = ? WHERE id = ?");
  ctx.transaction(() => {
    ids.forEach((id, index) => stmt.run(index, id));
  });
  return true;
}

export function updatePrompt(ctx: DbContext, id: string, draft: PromptDraft): PromptItem | null {
  const info = ctx
    .prepare(
      "UPDATE prompts SET title = ?, content = ?, favorite = ?, updated_at = ? WHERE id = ?",
    )
    .run(draft.title, draft.content, draft.favorite ? 1 : 0, Date.now(), id);
  return info.changes > 0 ? getPrompt(ctx, id) : null;
}

export function deletePrompt(ctx: DbContext, id: string): boolean {
  return ctx.prepare("DELETE FROM prompts WHERE id = ?").run(id).changes > 0;
}

