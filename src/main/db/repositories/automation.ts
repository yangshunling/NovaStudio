/**
 * 自动化任务操作（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import { buildUpdate } from "../build-update";
import type { AutomationStatus, AutomationTask } from "../../../shared/types";

// ============================================================================
// 自动化任务操作
// ============================================================================

export function listAutomationTasks(ctx: DbContext): AutomationTask[] {
  const rows = ctx.prepare("SELECT * FROM automation_tasks ORDER BY created_at DESC").all() as any[];
  return rows.map(rowToAutomationTask);
}

export function getAutomationTask(ctx: DbContext, id: string): AutomationTask | null {
  const row = ctx.prepare("SELECT * FROM automation_tasks WHERE id = ?").get(id) as any;
  return row ? rowToAutomationTask(row) : null;
}

/** 一次取出所有自动化任务的执行会话 id（会话列表批量判定用） */
export function listAutomationSessionIds(ctx: DbContext): Set<string> {
  const rows = ctx
    .prepare(
      "SELECT DISTINCT session_id FROM automation_tasks WHERE session_id IS NOT NULL",
    )
    .all() as Array<{ session_id: string }>;
  return new Set(rows.map((row) => row.session_id));
}

/** 按执行会话反查自动化任务（自动化会话在 sessions 表里 source 也是 chat） */
export function getAutomationTaskBySessionId(ctx: DbContext,
  sessionId: string,
): AutomationTask | null {
  const row = ctx.prepare(
    "SELECT * FROM automation_tasks WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
  ).get(sessionId) as any;
  return row ? rowToAutomationTask(row) : null;
}

export function createAutomationTask(ctx: DbContext,
  prompt: string,
  projectId: string,
  agentId: string,
  employeeId: string | null = null,
): AutomationTask {
  const id = randomUUID();
  const now = Date.now();
  ctx.prepare(
    "INSERT INTO automation_tasks (id, prompt, project_id, agent_id, employee_id, status, session_id, created_at, started_at, completed_at, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(id, prompt, projectId, agentId, employeeId, "pending", null, now, null, null, null);
  return { id, prompt, projectId, agentId, employeeId, status: "pending", sessionId: null, createdAt: now, startedAt: null, completedAt: null, error: null };
}

/** 可更新字段 → 列名 */
const AUTOMATION_TASK_COLUMNS: Record<string, string> = {
  employeeId: "employee_id",
  status: "status",
  sessionId: "session_id",
  startedAt: "started_at",
  completedAt: "completed_at",
  error: "error",
};

export function updateAutomationTask(ctx: DbContext, id: string, fields: Partial<Omit<AutomationTask, "id" | "prompt" | "projectId" | "agentId" | "createdAt">>): void {
  const update = buildUpdate(fields, AUTOMATION_TASK_COLUMNS);
  if (!update) return;
  ctx.prepare(
    `UPDATE automation_tasks SET ${update.set} WHERE id = ?`,
  ).run(...update.values, id);
}

export function deleteAutomationTask(ctx: DbContext, id: string): void {
  ctx.prepare("DELETE FROM automation_tasks WHERE id = ?").run(id);
}

function rowToAutomationTask(row: any): AutomationTask {
  return {
    id: row.id,
    prompt: row.prompt,
    projectId: row.project_id,
    agentId: row.agent_id,
    employeeId: row.employee_id ?? null,
    status: row.status as AutomationStatus,
    sessionId: row.session_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    error: row.error,
  };
}

