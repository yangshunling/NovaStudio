/**
 * 智能组织业务编排
 *
 * 公司 = org_units 的根节点；部门 / 小组挂在下面。员工通过 orgUnitId 归属
 * 组织、通过 managerId 指向直接上级形成汇报线。
 */

import type { DbContext } from "../db/context";
import {
  listDigitalEmployees,
  releaseEmployeeReports,
  updateEmployeePlacement,
  getDigitalEmployee,
} from "../db/repositories/employees";
import {
  countChildUnits,
  createCompanyRow,
  createOrgUnit as createOrgUnitRow,
  deleteOrgUnit as deleteOrgUnitRow,
  getCompany,
  getOrgUnit,
  isDescendantOf,
  listOrgUnits,
  updateOrgUnitName,
  updateOrgUnitParent,
} from "../db/repositories/org";
import type {
  DigitalEmployee,
  OrgPlacementInput,
  OrgSummary,
} from "../../shared/types";
import { t } from "../i18n";

const MAX_ORG_NAME = 60;

function normalizeOrgName(raw: string): string {
  const name = (raw ?? "").trim();
  if (!name) throw new Error(t("org.error.nameEmpty"));
  if (name.length > MAX_ORG_NAME) throw new Error(t("org.error.nameTooLong"));
  return name;
}

/** 智能组织视图完整快照；尚未创建公司时 company 为 null */
export function getOrgSummary(ctx: DbContext): OrgSummary {
  const employees = listDigitalEmployees(ctx);
  const company = getCompany(ctx);
  if (!company) {
    return { company: null, units: [], employees };
  }
  const units = listOrgUnits(ctx).filter((unit) => unit.id !== company.id);
  return { company, units, employees };
}

/** 创建公司：单公司模型，已存在公司时拒绝重复创建 */
export function createCompany(ctx: DbContext, rawName: string): OrgSummary {
  if (getCompany(ctx)) throw new Error(t("org.error.companyExists"));
  const name = normalizeOrgName(rawName);
  createCompanyRow(ctx, name);
  return getOrgSummary(ctx);
}

/** 新建部门 / 小组：parentId 可为根节点或任意已存在节点 */
export function createOrgUnit(
  ctx: DbContext,
  input: { name: string; parentId: string },
): OrgSummary {
  const name = normalizeOrgName(input.name);
  const parent = getOrgUnit(ctx, input.parentId);
  if (!parent) throw new Error(t("org.error.unitNotFound"));
  createOrgUnitRow(ctx, { name, parentId: parent.id });
  return getOrgSummary(ctx);
}

/** unitId 是否位于 ancestorId 的部门子树之下（沿 parentId 向上走） */
function isUnitDescendantOf(
  units: readonly { id: string; parentId: string | null }[],
  unitId: string,
  ancestorId: string,
): boolean {
  const map = new Map(units.map((unit) => [unit.id, unit]));
  const seen = new Set<string>();
  let cur = map.get(unitId);
  while (cur && cur.parentId && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.parentId === ancestorId) return true;
    cur = map.get(cur.parentId);
  }
  return false;
}

/**
 * 编辑部门：修改名称与上级组织。
 * 不能选择自己或自己的子部门作为上级（防止部门树成环）；
 * 公司根节点改名走 updateCompany。
 */
export function updateOrgUnit(
  ctx: DbContext,
  input: { id: string; name: string; parentId: string },
): OrgSummary {
  const name = normalizeOrgName(input.name);
  const unit = getOrgUnit(ctx, input.id);
  if (!unit) throw new Error(t("org.error.unitNotFound"));
  if (unit.parentId === null) throw new Error(t("org.error.rootCannotMove"));
  const parent = getOrgUnit(ctx, input.parentId);
  if (!parent) throw new Error(t("org.error.unitNotFound"));
  if (parent.id === unit.id) throw new Error(t("org.error.unitParentCycle"));
  if (isUnitDescendantOf(listOrgUnits(ctx), parent.id, unit.id)) {
    throw new Error(t("org.error.unitParentCycle"));
  }
  ctx.transaction(() => {
    updateOrgUnitName(ctx, unit.id, name);
    if (parent.id !== unit.parentId) {
      updateOrgUnitParent(ctx, unit.id, parent.id);
    }
  });
  return getOrgSummary(ctx);
}

/** 删除部门：根节点、仍有子部门或仍有员工归属的节点都不允许直接删除 */
export function deleteOrgUnit(ctx: DbContext, id: string): OrgSummary {
  const unit = getOrgUnit(ctx, id);
  if (!unit) throw new Error(t("org.error.unitNotFound"));
  if (unit.parentId === null) throw new Error(t("org.error.rootCannotDelete"));
  if (countChildUnits(ctx, unit.id) > 0) {
    throw new Error(t("org.error.unitHasChildren"));
  }
  const hasMembers = listDigitalEmployees(ctx).some(
    (employee) => employee.orgUnitId === unit.id,
  );
  if (hasMembers) throw new Error(t("org.error.unitHasMembers"));
  deleteOrgUnitRow(ctx, unit.id);
  return getOrgSummary(ctx);
}

/** 公司改名；公司不允许删除 */
export function updateCompany(ctx: DbContext, rawName: string): OrgSummary {
  const company = getCompany(ctx);
  if (!company) throw new Error(t("org.error.companyMissing"));
  const name = normalizeOrgName(rawName);
  updateOrgUnitName(ctx, company.id, name);
  return getOrgSummary(ctx);
}

/**
 * 校验员工的归属与汇报线是否合法（不落库）。
 *
 * 规则：
 * - 员工必须存在，orgUnitId 非空时对应部门必须存在；
 * - orgUnitId = null（移出组织）时不能设置上级；
 * - 上级必须存在、已归属组织；不能是自己，也不能是自己的下属（沿 manager
 *   链检测成环）。
 */
export function validateEmployeePlacement(
  ctx: DbContext,
  input: OrgPlacementInput,
): {
  employee: DigitalEmployee;
  orgUnitId: string | null;
  managerId: string | null;
} {
  const employee = getDigitalEmployee(ctx, input.employeeId);
  if (!employee) throw new Error(t("org.error.employeeNotFound"));

  const orgUnitId = input.orgUnitId || null;
  const managerId = input.managerId || null;

  if (orgUnitId) {
    const unit = getOrgUnit(ctx, orgUnitId);
    if (!unit) throw new Error(t("org.error.unitNotFound"));
  }
  if (!orgUnitId && managerId) {
    throw new Error(t("org.error.managerRequiresUnit"));
  }
  if (managerId) {
    const manager = getDigitalEmployee(ctx, managerId);
    if (!manager) throw new Error(t("org.error.managerNotFound"));
    if (!manager.orgUnitId) throw new Error(t("org.error.managerNotInOrg"));
    if (manager.id === employee.id) throw new Error(t("org.error.managerCycle"));
    if (isDescendantOf(listDigitalEmployees(ctx), manager.id, employee.id)) {
      throw new Error(t("org.error.managerCycle"));
    }
  }
  return { employee, orgUnitId, managerId };
}

/**
 * 校验并写入员工的所属组织与直接上级。
 *
 * 归属字段（orgUnitId / managerId）只允许经由这里落库：员工页保存与组织页
 * 调整共用同一套校验；移出组织时同时解除其直接下属的上级关系（避免出现
 * 「上级不在组织里」的悬挂汇报线）。
 * 调用方如需与档案更新保持原子性，可在外层包裹 ctx.transaction。
 */
export function applyEmployeePlacement(
  ctx: DbContext,
  input: OrgPlacementInput,
): void {
  const { employee, orgUnitId, managerId } = validateEmployeePlacement(ctx, input);
  if (!orgUnitId) {
    releaseEmployeeReports(ctx, employee.id);
  }
  updateEmployeePlacement(ctx, employee.id, orgUnitId, managerId);
}

/** 调整员工的所属组织与直接上级，返回最新组织快照 */
export function placeEmployee(
  ctx: DbContext,
  input: OrgPlacementInput,
): OrgSummary {
  ctx.transaction(() => applyEmployeePlacement(ctx, input));
  return getOrgSummary(ctx);
}

/** 员工删除前解除其直接下属的汇报线（避免悬挂上级） */
export function detachEmployeeReports(ctx: DbContext, employeeId: string): void {
  releaseEmployeeReports(ctx, employeeId);
}
