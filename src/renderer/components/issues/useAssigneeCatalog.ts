/**
 * 可选执行人目录 — Issues 指派弹框与创建 / 编辑弹框共用
 *
 * 汇总数字员工与组织架构：内部员工（已归属组织）排在前面，
 * 外部员工紧随其后，并给出「组织节点 id → 名称」映射用于展示所属部门。
 */

import { useEffect, useMemo } from "react";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useOrgStore } from "../../stores/org";

export function useAssigneeCatalog() {
  const { employees } = useEmployeesCatalog();
  const orgSummary = useOrgStore((s) => s.summary);
  const loadOrg = useOrgStore((s) => s.load);

  useEffect(() => {
    void loadOrg();
  }, [loadOrg]);

  /** 组织节点 id → 名称（含公司根节点），用于展示内部员工的归属部门 */
  const unitNameById = useMemo(() => {
    const map = new Map<string, string>();
    if (!orgSummary) return map;
    if (orgSummary.company) map.set(orgSummary.company.id, orgSummary.company.name);
    for (const unit of orgSummary.units) map.set(unit.id, unit.name);
    return map;
  }, [orgSummary]);

  /** 内部员工（已归属组织）排在前面，外部员工紧随其后，保证全员可见 */
  const sortedEmployees = useMemo(() => {
    return [...employees].sort((a, b) => {
      const aInternal = a.orgUnitId !== null ? 0 : 1;
      const bInternal = b.orgUnitId !== null ? 0 : 1;
      if (aInternal !== bInternal) return aInternal - bInternal;
      return a.name.localeCompare(b.name);
    });
  }, [employees]);

  return { employees, sortedEmployees, unitNameById };
}
