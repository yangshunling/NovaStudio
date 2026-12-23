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

/** 树中全部部门节点的 id（用于「全部展开 / 全部收起」等） */
export function collectUnitIds(node: OrgDisplayNode): string[] {
  if (node.kind !== "unit") return [];
  return [node.id, ...node.children.flatMap((child) => collectUnitIds(child))];
}
