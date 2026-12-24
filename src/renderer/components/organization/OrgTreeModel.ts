/**
 * 组织展示树模型 — 按组织结构（公司 → 部门 → 子部门 → 成员）组装
 *
 * 供左侧全员架构列表使用：展开 / 收起发生在部门节点上，成员是叶子节点。
 * 搜索时只保留命中成员以及它们所在的部门分支（部门名命中则展示整个部门）。
 */

import type {
  DigitalEmployee,
  OrgCompanySummary,
  OrgUnit,
} from "@shared/types";

export interface OrgDisplayEmployeeNode {
  kind: "employee";
  id: string;
  employee: DigitalEmployee;
  /** 直接上级姓名（悬停提示用；无上级为 null） */
  managerName: string | null;
}

export interface OrgDisplayUnitNode {
  kind: "unit";
  id: string;
  unit: OrgUnit;
  children: OrgDisplayNode[];
  /** 子树内员工总数（不受搜索过滤影响，反映部门真实规模） */
  memberCount: number;
}

export type OrgDisplayNode = OrgDisplayUnitNode | OrgDisplayEmployeeNode;

export function buildOrgDisplayTree(
  summary: OrgCompanySummary,
  query: string,
): OrgDisplayUnitNode {
  const org = summary.employees
    .filter((employee) => Boolean(employee.orgUnitId))
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt);
  const employeeById = new Map(summary.employees.map((employee) => [employee.id, employee]));
  const unitsByParent = new Map<string, OrgUnit[]>();
  for (const unit of summary.units) {
    const parent = unit.parentId ?? summary.company.id;
    const list = unitsByParent.get(parent) ?? [];
    list.push(unit);
    unitsByParent.set(parent, list);
  }

  const keyword = query.trim().toLowerCase();

  const countMemo = new Map<string, number>();
  const countMembers = (unitId: string): number => {
    const cached = countMemo.get(unitId);
    if (cached !== undefined) return cached;
    let members = org.filter((employee) => employee.orgUnitId === unitId).length;
    for (const child of unitsByParent.get(unitId) ?? []) {
      members += countMembers(child.id);
    }
    countMemo.set(unitId, members);
    return members;
  };

  const matchesEmployee = (employee: DigitalEmployee): boolean => {
    if (!keyword) return true;
    const hay = `${employee.name} ${employee.role}`.toLowerCase();
    return hay.includes(keyword);
  };

  const buildUnit = (
    unit: OrgUnit,
    includeAll: boolean,
  ): OrgDisplayUnitNode | null => {
    const selfMatched = keyword ? unit.name.toLowerCase().includes(keyword) : false;
    const all = includeAll || !keyword || selfMatched;

    const childUnits: OrgDisplayUnitNode[] = [];
    for (const childUnit of unitsByParent.get(unit.id) ?? []) {
      const node = buildUnit(childUnit, all);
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
    if (!all && children.length === 0) return null;

    return {
      kind: "unit",
      id: unit.id,
      unit,
      children,
      memberCount: countMembers(unit.id),
    };
  };

  return (
    buildUnit(summary.company, !keyword) ?? {
      kind: "unit",
      id: summary.company.id,
      unit: summary.company,
      children: [],
      memberCount: 0,
    }
  );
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

/** deptId 及其后代部门 id 集合（上级候选范围用） */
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
