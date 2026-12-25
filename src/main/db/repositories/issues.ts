/**
 * Issues 操作（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import { buildUpdate } from "../build-update";
import type { IssueStatus, Issue } from "../../../shared/types";

// ============================================================================
// Issues 操作
// ============================================================================

export function listIssues(ctx: DbContext): Issue[] {
  const rows = ctx.prepare("SELECT * FROM issues ORDER BY created_at DESC").all() as any[];
  return rows.map(rowToIssue);
}

export function getIssue(ctx: DbContext, id: string): Issue | null {
  const row = ctx.prepare("SELECT * FROM issues WHERE id = ?").get(id) as any;
  return row ? rowToIssue(row) : null;
}

/** 一次取出所有 Issues 的执行会话 id（会话列表批量判定用） */
export function listIssueSessionIds(ctx: DbContext): Set<string> {
  const rows = ctx
    .prepare(
      "SELECT DISTINCT session_id FROM issues WHERE session_id IS NOT NULL",
    )
    .all() as Array<{ session_id: string }>;
  return new Set(rows.map((row) => row.session_id));
}

/** 按执行会话反查 Issues（旧 Issue 会话在 sessions 表里 source 也是 chat） */
export function getIssueBySessionId(ctx: DbContext,
  sessionId: string,
): Issue | null {
  const row = ctx.prepare(
    "SELECT * FROM issues WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
  ).get(sessionId) as any;
  return row ? rowToIssue(row) : null;
}

/** 创建 Issue：未传执行人时停留在「待指派」列等待手动指派 */
export function createIssue(ctx: DbContext,
  prompt: string,
  projectId: string,
  agentId: string,
  employeeId: string | null = null,
  employeeName: string | null = null,
): Issue {
  const id = randomUUID();
  const now = Date.now();
  // 递增工单号：取当前最大值 + 1；与插入放在同一事务里避免并发取到重号
  const number = ctx.transaction(() => {
    const row = ctx
      .prepare("SELECT COALESCE(MAX(number), 0) + 1 AS next FROM issues")
      .get() as { next: number };
    const next = row.next;
    ctx.prepare(
      "INSERT INTO issues (id, number, prompt, project_id, agent_id, employee_id, employee_name, status, session_id, created_at, started_at, completed_at, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(id, next, prompt, projectId, agentId, employeeId, employeeName, "pending", null, now, null, null, null);
    return next;
  });
  return { id, number, prompt, projectId, agentId, employeeId, employeeName, status: "pending", sessionId: null, createdAt: now, startedAt: null, completedAt: null, error: null };
}

/** 可更新字段 → 列名 */
const ISSUE_COLUMNS: Record<string, string> = {
  prompt: "prompt",
  projectId: "project_id",
  employeeId: "employee_id",
  employeeName: "employee_name",
  status: "status",
  sessionId: "session_id",
  startedAt: "started_at",
  completedAt: "completed_at",
  error: "error",
};

type IssueUpdatableFields = Partial<
  Pick<
    Issue,
    | "prompt"
    | "projectId"
    | "employeeId"
    | "employeeName"
    | "status"
    | "sessionId"
    | "startedAt"
    | "completedAt"
    | "error"
  >
>;

export function updateIssue(ctx: DbContext, id: string, fields: IssueUpdatableFields): void {
  const update = buildUpdate(fields, ISSUE_COLUMNS);
  if (!update) return;
  ctx.prepare(
    `UPDATE issues SET ${update.set} WHERE id = ?`,
  ).run(...update.values, id);
}

/**
 * 带状态条件的更新，避免「读状态 → await 清理 → 无条件写入」期间
 * 状态被其它操作改变后仍然覆写。返回是否真的命中并更新了一行。
 */
export function updateIssueIfStatus(
  ctx: DbContext,
  id: string,
  statuses: readonly IssueStatus[],
  fields: IssueUpdatableFields,
): boolean {
  const update = buildUpdate(fields, ISSUE_COLUMNS);
  if (!update || statuses.length === 0) return false;
  const placeholders = statuses.map(() => "?").join(", ");
  const info = ctx
    .prepare(
      `UPDATE issues SET ${update.set} WHERE id = ? AND status IN (${placeholders})`,
    )
    .run(...update.values, id, ...statuses);
  return Number((info as { changes?: number }).changes ?? 0) > 0;
}

/** 删除 Issue 记录（可删除性由领域服务在清理前后校验） */
export function deleteIssue(ctx: DbContext, id: string): void {
  ctx.prepare("DELETE FROM issues WHERE id = ?").run(id);
}

/** 启动恢复用：按创建顺序取出所有已指派但尚未执行的 Issue */
export function listPendingAssignedIssues(ctx: DbContext): Issue[] {
  const rows = ctx
    .prepare(
      "SELECT * FROM issues WHERE status = 'pending' AND employee_id IS NOT NULL ORDER BY created_at ASC, rowid ASC",
    )
    .all() as any[];
  return rows.map(rowToIssue);
}

function rowToIssue(row: any): Issue {
  return {
    id: row.id,
    number: row.number ?? 0,
    prompt: row.prompt,
    projectId: row.project_id,
    agentId: row.agent_id,
    employeeId: row.employee_id ?? null,
    employeeName: row.employee_name ?? null,
    status: row.status as IssueStatus,
    sessionId: row.session_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    error: row.error,
  };
}
