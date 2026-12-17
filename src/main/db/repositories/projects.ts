/**
 * 项目操作（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type { Project } from "../../../shared/types";

// ============================================================================
// 项目操作
// ============================================================================

export function listProjects(ctx: DbContext): Project[] {
  // sort_order 是用户在「工作区」页拖动后写入的手动顺序；updated_at 只作为同值时的兜底。
  const rows = ctx.prepare(
    "SELECT * FROM projects ORDER BY sort_order ASC, updated_at DESC",
  ).all() as any[];
  return rows.map(rowToProject);
}

export function getProject(ctx: DbContext, id: string): Project | null {
  const row = ctx.prepare("SELECT * FROM projects WHERE id = ?").get(id) as any;
  return row ? rowToProject(row) : null;
}

export function createProject(ctx: DbContext, name: string, cwd: string): Project {
  const id = randomUUID();
  const now = Date.now();
  // 新工作区排在最前：取当前最小 sort_order - 1，与渲染层「插入到列表头部」一致。
  const row = ctx.prepare("SELECT MIN(sort_order) AS value FROM projects").get() as {
    value: number | null;
  };
  const sortOrder = (row?.value ?? 0) - 1;
  ctx.prepare(
    "INSERT INTO projects (id, name, cwd, created_at, updated_at, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, name, cwd, now, now, sortOrder);
  return { id, name, cwd, createdAt: now, updatedAt: now };
}

/**
 * 按传入顺序重写 sort_order 并持久化，重启后仍保持该顺序。
 * 调用方应传全量工作区 id；未出现在 ids 里的行保持原值。
 */
export function reorderProjects(ctx: DbContext, ids: string[]): boolean {
  const stmt = ctx.prepare("UPDATE projects SET sort_order = ? WHERE id = ?");
  ctx.transaction(() => {
    ids.forEach((id, index) => stmt.run(index, id));
  });
  return true;
}

/**
 * 删除项目及其下所有会话（sessions/messages 经外键级联删除）。
 * CLI 侧会话文件的清理由 IPC handler 在调用本函数前完成。
 */
export function deleteProject(ctx: DbContext, id: string): void {
  // 删除会话、自动化任务与项目包在同一个事务里，保证原子性（任一失败则整体回滚）。
  // 任务不同步清理的话，轮询器之后会对着已不存在的项目反复失败。
  ctx.transaction(() => {
    ctx.prepare("DELETE FROM automation_tasks WHERE project_id = ?").run(id);
    ctx.prepare("DELETE FROM sessions WHERE project_id = ?").run(id);
    ctx.prepare("DELETE FROM projects WHERE id = ?").run(id);
  });
}

function rowToProject(row: any): Project {
  return {
    id: row.id,
    name: row.name,
    cwd: row.cwd,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

