/**
 * 团队（群组）与成员操作（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；会话、工作区、模型、权限模式都挂在
 * 群对应的 sessions 行上，不在 groups 表重复存储。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type { Group, GroupMemberSummary } from "../../../shared/types";

function rowToGroup(row: any): Group {
  return {
    id: row.id,
    name: row.name,
    agentId: row.agent_id,
    charter: row.charter ?? "",
    orgId: row.org_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** 新建群记录（成员与会话由业务层在同一流程里写入） */
export function createGroupRow(
  ctx: DbContext,
  input: {
    id?: string;
    name: string;
    agentId: string;
    charter?: string;
    orgId?: string | null;
  },
): Group {
  const id = input.id ?? randomUUID();
  const now = Date.now();
  const charter = input.charter ?? "";
  const orgId = input.orgId ?? null;
  ctx
    .prepare(
      "INSERT INTO groups (id, name, agent_id, charter, org_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(id, input.name, input.agentId, charter, orgId, now, now);
  return {
    id,
    name: input.name,
    agentId: input.agentId,
    charter,
    orgId,
    createdAt: now,
    updatedAt: now,
  };
}

/** 按公司根节点查组织会话（一个组织根节点最多一个群） */
export function getGroupByOrgId(ctx: DbContext, orgId: string): Group | null {
  const row = ctx
    .prepare("SELECT * FROM groups WHERE org_id = ? LIMIT 1")
    .get(orgId) as any;
  return row ? rowToGroup(row) : null;
}

export function getGroup(ctx: DbContext, id: string): Group | null {
  const row = ctx.prepare("SELECT * FROM groups WHERE id = ?").get(id) as any;
  return row ? rowToGroup(row) : null;
}

export function listGroupRows(ctx: DbContext): Group[] {
  const rows = ctx.prepare("SELECT * FROM groups").all() as any[];
  return rows.map(rowToGroup);
}

/** 更新群名称 / 团队章程（仅更新传入的字段） */
export function updateGroupRow(
  ctx: DbContext,
  id: string,
  patch: { name?: string; charter?: string },
): void {
  const now = Date.now();
  ctx.transaction(() => {
    if (patch.name !== undefined) {
      ctx
        .prepare("UPDATE groups SET name = ?, updated_at = ? WHERE id = ?")
        .run(patch.name, now, id);
      // 会话标题与群名保持一致；改名不算活跃，不更新会话的 updated_at
      ctx
        .prepare("UPDATE sessions SET title = ? WHERE group_id = ?")
        .run(patch.name, id);
    }
    if (patch.charter !== undefined) {
      ctx
        .prepare("UPDATE groups SET charter = ?, updated_at = ? WHERE id = ?")
        .run(patch.charter, now, id);
    }
  });
}

export function renameGroupRow(ctx: DbContext, id: string, name: string): void {
  updateGroupRow(ctx, id, { name });
}

function touchGroupRow(ctx: DbContext, id: string): void {
  ctx.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(Date.now(), id);
}

export function deleteGroupRow(ctx: DbContext, id: string): void {
  ctx.prepare("DELETE FROM groups WHERE id = ?").run(id);
}

/**
 * 把一批员工加入群；已存在的成员忽略。
 * 返回真正新增的员工 id（调用方据此写群事件）。
 */
export function addGroupMembers(
  ctx: DbContext,
  groupId: string,
  employeeIds: string[],
): string[] {
  const existing = new Set(listGroupMemberIds(ctx, groupId));
  const fresh = [...new Set(employeeIds)].filter((id) => !existing.has(id));
  if (fresh.length === 0) return [];
  const now = Date.now();
  const insert = ctx.prepare(
    "INSERT OR IGNORE INTO group_members (group_id, employee_id, added_at) VALUES (?, ?, ?)",
  );
  ctx.transaction(() => {
    for (const employeeId of fresh) insert.run(groupId, employeeId, now);
    ctx.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });
  return fresh;
}

/** 移出成员；返回是否确实移除了 */
export function removeGroupMember(
  ctx: DbContext,
  groupId: string,
  employeeId: string,
): boolean {
  const result = ctx
    .prepare("DELETE FROM group_members WHERE group_id = ? AND employee_id = ?")
    .run(groupId, employeeId);
  const changed = Number((result as { changes?: number }).changes ?? 0) > 0;
  if (changed) touchGroupRow(ctx, groupId);
  return changed;
}

export function listGroupMemberIds(ctx: DbContext, groupId: string): string[] {
  const rows = ctx
    .prepare("SELECT employee_id FROM group_members WHERE group_id = ? ORDER BY added_at ASC, rowid ASC")
    .all(groupId) as Array<{ employee_id: string }>;
  return rows.map((row) => row.employee_id);
}

export function isGroupMember(
  ctx: DbContext,
  groupId: string,
  employeeId: string,
): boolean {
  const group = getGroup(ctx, groupId);
  if (group?.orgId) {
    return Boolean(
      ctx
        .prepare(
          "SELECT 1 FROM digital_employees WHERE id = ? AND org_unit_id IS NOT NULL LIMIT 1",
        )
        .get(employeeId),
    );
  }
  return Boolean(
    ctx
      .prepare("SELECT 1 FROM group_members WHERE group_id = ? AND employee_id = ? LIMIT 1")
      .get(groupId, employeeId),
  );
}

/** 组织会话的成员：所有已归属组织的数字员工（与架构图同源） */
function listOrgMembers(ctx: DbContext): GroupMemberSummary[] {
  const rows = ctx
    .prepare(
      `SELECT e.id AS id, e.name AS name, e.role AS role, e.description AS description,
              e.avatar AS avatar, e.enabled AS enabled
       FROM digital_employees e
       WHERE e.org_unit_id IS NOT NULL
       ORDER BY e.created_at ASC, e.rowid ASC`,
    )
    .all() as any[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    role: row.role ?? "",
    description: row.description ?? "",
    avatar: row.avatar ?? null,
    enabled: Boolean(row.enabled),
  }));
}

/**
 * 列出群成员（JOIN 数字员工档案）。
 * 已删除的员工自然不在结果里；停用员工保留并带 enabled = false。
 * 组织会话的成员不存 group_members，直接从员工的组织归属派生。
 */
export function listGroupMembers(
  ctx: DbContext,
  groupId: string,
): GroupMemberSummary[] {
  const group = getGroup(ctx, groupId);
  if (group?.orgId) return listOrgMembers(ctx);
  const rows = ctx
    .prepare(
      `SELECT e.id AS id, e.name AS name, e.role AS role, e.description AS description,
              e.avatar AS avatar, e.enabled AS enabled
       FROM group_members m
       JOIN digital_employees e ON e.id = m.employee_id
       WHERE m.group_id = ?
       ORDER BY m.added_at ASC, m.rowid ASC`,
    )
    .all(groupId) as any[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    role: row.role ?? "",
    description: row.description ?? "",
    avatar: row.avatar ?? null,
    enabled: Boolean(row.enabled),
  }));
}

/** 批量取多个群的成员（群列表一次查询，避免逐群 N+1） */
export function listGroupMembersByGroupIds(
  ctx: DbContext,
  groupIds: readonly string[],
): Map<string, GroupMemberSummary[]> {
  const result = new Map<string, GroupMemberSummary[]>();
  if (groupIds.length === 0) return result;
  const placeholders = groupIds.map(() => "?").join(",");
  const orgGroupRows = ctx
    .prepare(
      `SELECT id FROM groups WHERE org_id IS NOT NULL AND id IN (${placeholders})`,
    )
    .all(...groupIds) as Array<{ id: string }>;
  const orgGroupIds = new Set(orgGroupRows.map((row) => row.id));
  if (orgGroupIds.size > 0) {
    const orgMembers = listOrgMembers(ctx);
    for (const id of orgGroupIds) result.set(id, orgMembers);
  }
  const normalIds = groupIds.filter((id) => !orgGroupIds.has(id));
  if (normalIds.length === 0) return result;
  const normalPlaceholders = normalIds.map(() => "?").join(",");
  const rows = ctx
    .prepare(
      `SELECT m.group_id AS group_id, e.id AS id, e.name AS name, e.role AS role,
              e.description AS description, e.avatar AS avatar, e.enabled AS enabled
       FROM group_members m
       JOIN digital_employees e ON e.id = m.employee_id
       WHERE m.group_id IN (${normalPlaceholders})
       ORDER BY m.group_id ASC, m.added_at ASC, m.rowid ASC`,
    )
    .all(...normalIds) as any[];
  for (const row of rows) {
    const list = result.get(row.group_id) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      role: row.role ?? "",
      description: row.description ?? "",
      avatar: row.avatar ?? null,
      enabled: Boolean(row.enabled),
    });
    result.set(row.group_id, list);
  }
  return result;
}

/** 员工被删除时，把它从所有群里移除 */
export function removeEmployeeFromGroups(ctx: DbContext, employeeId: string): number {
  const result = ctx
    .prepare("DELETE FROM group_members WHERE employee_id = ?")
    .run(employeeId);
  return Number((result as { changes?: number }).changes ?? 0);
}

/** 工作区被删除时，清理绑定到该工作区的群（会话稍后由 deleteProject 级联删除） */
export function deleteGroupsByProject(ctx: DbContext, projectId: string): void {
  ctx
    .prepare(
      `DELETE FROM groups WHERE id IN (
         SELECT group_id FROM sessions WHERE project_id = ? AND group_id IS NOT NULL
       )`,
    )
    .run(projectId);
}
