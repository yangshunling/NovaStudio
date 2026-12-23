/**
 * 智能组织节点（org_units）操作（SQLite repository）
 *
 * 单根树：唯一 parent_id IS NULL 的节点是公司根节点，其余为部门 / 小组。
 * 只包含该领域的 SQL 与行映射；成环校验、删除约束等业务规则在 org/service。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type { DigitalEmployee, OrgUnit } from "../../../shared/types";
import { listDigitalEmployees } from "./employees";

function rowToOrgUnit(row: any): OrgUnit {
  return {
    id: row.id,
    parentId: row.parent_id ?? null,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** 全部组织节点（含根节点），按创建时间升序 */
export function listOrgUnits(ctx: DbContext): OrgUnit[] {
  const rows = ctx
    .prepare("SELECT * FROM org_units ORDER BY created_at ASC, rowid ASC")
    .all() as any[];
  return rows.map(rowToOrgUnit);
}

export function getOrgUnit(ctx: DbContext, id: string): OrgUnit | null {
  const row = ctx.prepare("SELECT * FROM org_units WHERE id = ?").get(id) as any;
  return row ? rowToOrgUnit(row) : null;
}

/**
 * 取公司根节点（parent_id IS NULL）。
 * 公司由用户主动创建；尚未创建时返回 null，由界面引导创建公司。
 */
export function getCompany(ctx: DbContext): OrgUnit | null {
  const row = ctx
    .prepare(
      "SELECT * FROM org_units WHERE parent_id IS NULL ORDER BY created_at ASC, rowid ASC LIMIT 1",
    )
    .get() as any;
  return row ? rowToOrgUnit(row) : null;
}

/** 新建公司根节点（调用方保证当前还没有公司） */
export function createCompanyRow(ctx: DbContext, name: string): OrgUnit {
  const id = randomUUID();
  const now = Date.now();
  ctx
    .prepare(
      "INSERT INTO org_units (id, parent_id, name, created_at, updated_at) VALUES (?, NULL, ?, ?, ?)",
    )
    .run(id, name, now, now);
  return { id, parentId: null, name, createdAt: now, updatedAt: now };
}

export function createOrgUnit(
  ctx: DbContext,
  input: { name: string; parentId: string },
): OrgUnit {
  const id = randomUUID();
  const now = Date.now();
  ctx
    .prepare(
      "INSERT INTO org_units (id, parent_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(id, input.parentId, input.name, now, now);
  return { id, parentId: input.parentId, name: input.name, createdAt: now, updatedAt: now };
}

export function updateOrgUnitName(
  ctx: DbContext,
  id: string,
  name: string,
): void {
  ctx
    .prepare("UPDATE org_units SET name = ?, updated_at = ? WHERE id = ?")
    .run(name, Date.now(), id);
}

export function updateOrgUnitParent(
  ctx: DbContext,
  id: string,
  parentId: string,
): void {
  ctx
    .prepare("UPDATE org_units SET parent_id = ?, updated_at = ? WHERE id = ?")
    .run(parentId, Date.now(), id);
}

export function deleteOrgUnit(ctx: DbContext, id: string): void {
  ctx.prepare("DELETE FROM org_units WHERE id = ?").run(id);
}


/** 直接子节点数量（删除前校验） */
export function countChildUnits(ctx: DbContext, parentId: string): number {
  const row = ctx
    .prepare("SELECT COUNT(*) AS n FROM org_units WHERE parent_id = ?")
    .get(parentId) as { n: number } | undefined;
  return Number(row?.n ?? 0);
}

/** 取全部已归属组织的员工（架构图与公司会话成员的同源集合） */
export function listOrgEmployees(ctx: DbContext): DigitalEmployee[] {
  return listDigitalEmployees(ctx).filter((employee) =>
    Boolean(employee.orgUnitId),
  );
}

/** employeeId 是否位于 ancestorId 的汇报链之下（沿 managerId 向上走） */
export function isDescendantOf(
  employees: readonly DigitalEmployee[],
  employeeId: string,
  ancestorId: string,
): boolean {
  const map = new Map(employees.map((employee) => [employee.id, employee]));
  const seen = new Set<string>();
  let cur = map.get(employeeId);
  while (cur && cur.managerId && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.managerId === ancestorId) return true;
    cur = map.get(cur.managerId);
  }
  return false;
}
