/**
 * 组织展示树模型 — 按组织结构（公司 → 部门 → 子部门 → 成员）组装
 *
 * 树状视图与列表视图共用这份模型：展开 / 收起发生在部门节点上，
 * 成员是叶子节点。部门聚焦时以聚焦部门为树根；搜索时只保留命中成员
 * 以及它们所在的部门分支（部门名命中则展示整个部门）。
 */

import type {
  DigitalEmployee,
  OrgCompanySummary,
  OrgSummary,
  OrgUnit,
} from "@shared/types";

export interface OrgDisplayEmployeeNode {
  kind: "employee";
  id: string;
  employee: DigitalEmployee;
  /** 直接上级姓名（展示用；无上级为 null） */
  managerName: string | null;
}

export interface OrgDisplayUnitNode {
  kind: "unit";
  id: string;
  unit: OrgUnit;
  isRoot: boolean;
  children: OrgDisplayNode[];
  /** 子树内员工总数（不受搜索过滤影响，反映部门真实规模） */
  memberCount: number;
  /** 子树内下级部门数（不含自身） */
  subUnitCount: number;
}

export type OrgDisplayNode = OrgDisplayUnitNode | OrgDisplayEmployeeNode;

export interface OrgDisplayTree {
  root: OrgDisplayUnitNode;
  memberCount: number;
  unitCount: number;
}

export function buildOrgDisplayTree(
  summary: OrgCompanySummary,
  focusUnitId: string | null,
  query: string,
): OrgDisplayTree {
  const org = summary.employees
    .filter((employee) => Boolean(employee.orgUnitId))
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt);
  const employeeById = new Map(summary.employees.map((employee) => [employee.id, employee]));
  const unitById = new Map(summary.units.map((unit) => [unit.id, unit]));
  const unitsByParent = new Map<string, OrgUnit[]>();
  for (const unit of summary.units) {
    const parent = unit.parentId ?? summary.company.id;
    const list = unitsByParent.get(parent) ?? [];
    list.push(unit);
    unitsByParent.set(parent, list);
  }

  const rootUnit =
    focusUnitId && focusUnitId !== summary.company.id
      ? (unitById.get(focusUnitId) ?? summary.company)
      : summary.company;

  const keyword = query.trim().toLowerCase();

  const statsMemo = new Map<string, { members: number; units: number }>();
  const calcStats = (unitId: string): { members: number; units: number } => {
    const cached = statsMemo.get(unitId);
    if (cached) return cached;
    let members = org.filter((employee) => employee.orgUnitId === unitId).length;
    let units = 0;
    for (const child of unitsByParent.get(unitId) ?? []) {
      units += 1;
      const childStats = calcStats(child.id);
      members += childStats.members;
      units += childStats.units;
    }
    const result = { members, units };
    statsMemo.set(unitId, result);
    return result;
  };

  const matchesEmployee = (employee: DigitalEmployee): boolean => {
    if (!keyword) return true;
    const hay = `${employee.name} ${employee.role}`.toLowerCase();
    return hay.includes(keyword);
  };

  const buildUnit = (
    unit: OrgUnit,
    isRoot: boolean,
    includeAll: boolean,
  ): OrgDisplayUnitNode | null => {
    const selfMatched = keyword ? unit.name.toLowerCase().includes(keyword) : false;
    const all = includeAll || !keyword || selfMatched;

    const childUnits: OrgDisplayUnitNode[] = [];
    for (const childUnit of unitsByParent.get(unit.id) ?? []) {
      const node = buildUnit(childUnit, false, all);
      if (node) childUnits.push(node);
    }

    const members: OrgDisplayEmployeeNode[] = org
      .filter((employee) => employee.orgUnitId === unit.id)
      .filter((employee) => all || matchesEmployee(employee))
      .map((employee) => ({
        kind: "employee" as const,
        id: `emp:${employee.id}`,
        employee,
        managerName: employee.managerId
          ? (employeeById.get(employee.managerId)?.name ?? null)
          : null,
      }));

    const children: OrgDisplayNode[] = [...childUnits, ...members];
    if (!isRoot && !all && children.length === 0) return null;

    const stats = calcStats(unit.id);
    return {
      kind: "unit",
      id: unit.id,
      unit,
      isRoot,
      children,
      memberCount: stats.members,
      subUnitCount: stats.units,
    };
  };

  const root = buildUnit(rootUnit, true, !keyword) as OrgDisplayUnitNode;
  return {
    root,
    memberCount: root.memberCount,
    unitCount: root.subUnitCount,
  };
}

// ============================================================================
// 组织领域工具：部门树 / 汇报线 / 配色与展示名
// ============================================================================

/** 部门 / 根节点的分区色（与主题分区色 token 对齐） */
const UNIT_TONES = [
  "var(--c-hue-rose)",
  "var(--c-hue-sky)",
  "var(--c-hue-teal)",
  "var(--c-hue-amber)",
  "var(--c-hue-moss)",
  "var(--c-accent)",
];

/** 组织节点对应的分区色：根节点固定琥珀色，部门按创建顺序循环取分区色 */
export function unitTone(summary: OrgCompanySummary, unitId: string | null): string {
  if (!unitId || unitId === summary.company.id) return "var(--c-hue-amber)";
  const index = summary.units.findIndex((unit) => unit.id === unitId);
  if (index < 0) return "var(--c-accent)";
  return UNIT_TONES[index % UNIT_TONES.length];
}

/** 员工所属部门的展示名：根节点显示公司名，其余显示部门名 */
export function deptLabelOf(
  summary: OrgCompanySummary,
  employee: Pick<DigitalEmployee, "orgUnitId">,
): string {
  if (!employee.orgUnitId || employee.orgUnitId === summary.company.id) {
    return summary.company.name;
  }
  const unit = summary.units.find((item) => item.id === employee.orgUnitId);
  return unit?.name ?? summary.company.name;
}

/** deptId 及其后代部门 id 集合（部门聚焦 / 上级候选范围用） */
export function descendantUnitIds(
  units: readonly OrgUnit[],
  rootId: string,
): Set<string> {
  const set = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const unit of units) {
      if (unit.parentId && set.has(unit.parentId) && !set.has(unit.id)) {
        set.add(unit.id);
        changed = true;
      }
    }
  }
  return set;
}

/** 部门及其全部下级部门的 id 集合；未选部门时返回空集合 */
export function collectUnitScope(
  summary: OrgSummary | null,
  rootId: string,
): Set<string> {
  const set = new Set<string>();
  if (!summary || !rootId) return set;
  set.add(rootId);
  const companyId = summary.company?.id ?? "";
  let changed = true;
  while (changed) {
    changed = false;
    for (const unit of summary.units) {
      const parentId = unit.parentId || companyId;
      if (set.has(parentId) && !set.has(unit.id)) {
        set.add(unit.id);
        changed = true;
      }
    }
  }
  return set;
}

/** employeeId 是否在 ancestorId 的汇报链之下（沿 managerId 向上走） */
export function isDescendant(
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

/** 员工的直属下属（已归属组织且上级是该员工） */
export function directReports(
  employees: readonly DigitalEmployee[],
  managerId: string,
): DigitalEmployee[] {
  return employees.filter(
    (employee) =>
      Boolean(employee.orgUnitId) &&
      employee.managerId === managerId &&
      employee.id !== managerId,
  );
}

/** 部门在组织树中的层级：一级部门为 1，依次递增 */
export function unitDepth(units: readonly OrgUnit[], unit: OrgUnit): number {
  let depth = 1;
  let cur: OrgUnit | undefined = unit;
  const seen = new Set<string>();
  while (cur && cur.parentId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const parent = units.find((item) => item.id === cur?.parentId);
    if (!parent || !parent.parentId) break;
    depth += 1;
    cur = parent;
  }
  return depth;
}

/** 部门从根到自身的名称路径（公司根节点不在 units 中，不包含公司名） */
export function unitPath(units: readonly OrgUnit[], unit: OrgUnit): string[] {
  const names: string[] = [];
  let cur: OrgUnit | undefined = unit;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    names.unshift(cur.name);
    cur = cur.parentId
      ? units.find((item) => item.id === cur?.parentId)
      : undefined;
  }
  return names;
}
