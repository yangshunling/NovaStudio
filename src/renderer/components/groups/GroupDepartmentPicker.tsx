/**
 * 按部门添加成员（新建「部门群」时使用）
 *
 * 展示公司下的部门树（缩进平铺），勾选部门即把该部门及其下级部门中
 * 已启用的员工加入已选成员；取消勾选则移除同一批员工。已选成员也可以
 * 在下方头像墙里继续手动增减。
 */

import { useMemo } from "react";
import { Building2, Users } from "lucide-react";
import type { DigitalEmployee, OrgSummary, OrgUnit } from "@shared/types";
import { useT } from "../../i18n";
import { FieldLabel } from "../ui/Field";
import { Checkbox } from "../ui/Checkbox";
import { Spinner } from "../ui/Spinner";

export function GroupDepartmentPicker({
  summary,
  companiesLoading,
  employees,
  selectedIds,
  onAdd,
  onRemove,
}: {
  summary: OrgSummary | null;
  companiesLoading: boolean;
  /** 全部员工（内部只取已启用且已归属组织的） */
  employees: readonly DigitalEmployee[];
  selectedIds: ReadonlySet<string>;
  onAdd: (employeeIds: string[]) => void;
  onRemove: (employeeIds: string[]) => void;
}) {
  const t = useT();

  const { rows, membersByUnit } = useMemo(() => {
    const company = summary?.company ?? null;
    if (!company) {
      return { rows: [], membersByUnit: new Map<string, string[]>() };
    }
    const childrenByParent = new Map<string, OrgUnit[]>();
    for (const unit of summary!.units) {
      const parent = unit.parentId ?? company.id;
      const list = childrenByParent.get(parent) ?? [];
      list.push(unit);
      childrenByParent.set(parent, list);
    }

    const placed = employees.filter(
      (employee) => employee.enabled && employee.orgUnitId,
    );
    const ownByUnit = new Map<string, string[]>();
    for (const employee of placed) {
      const unitId = employee.orgUnitId!;
      const list = ownByUnit.get(unitId) ?? [];
      list.push(employee.id);
      ownByUnit.set(unitId, list);
    }

    const flat: Array<{ unit: OrgUnit; depth: number }> = [];
    const subtreeMembers = new Map<string, string[]>();
    const visit = (unitId: string, depth: number): string[] => {
      const ids = [...(ownByUnit.get(unitId) ?? [])];
      for (const child of childrenByParent.get(unitId) ?? []) {
        flat.push({ unit: child, depth });
        ids.push(...visit(child.id, depth + 1));
      }
      subtreeMembers.set(unitId, ids);
      return ids;
    };
    visit(company.id, 0);

    return { rows: flat, membersByUnit: subtreeMembers };
  }, [summary, employees]);

  const isEmpty = rows.length === 0;

  return (
    <div className="space-y-2.5">
      <div className="min-w-0">
        <FieldLabel label={t("groups.create.department.label")} />
        <p className="mt-0.5 ui-type-note text-text-muted">
          {t("groups.create.department.hint")}
        </p>
      </div>
      <div className="max-h-44 overflow-y-auto rounded-xl border border-border/60 bg-surface-2/30 p-1.5">
        {companiesLoading && isEmpty ? (
          <div className="flex items-center justify-center gap-2 px-3 py-8 ui-type-note text-text-muted">
            <Spinner className="h-3.5 w-3.5" />
            {t("groups.members.loading")}
          </div>
        ) : isEmpty ? (
          <div className="flex flex-col items-center gap-1.5 px-3 py-8 text-center">
            <Users className="h-5 w-5 text-text-muted" />
            <p className="ui-type-note text-text-muted">
              {t("groups.create.department.empty")}
            </p>
          </div>
        ) : (
          <div className="flex flex-col">
            {rows.map(({ unit, depth }) => {
              const memberIds = membersByUnit.get(unit.id) ?? [];
              const selectedCount = memberIds.filter((id) =>
                selectedIds.has(id),
              ).length;
              const checked =
                memberIds.length > 0 && selectedCount === memberIds.length;
              const indeterminate = selectedCount > 0 && !checked;
              const disabled = memberIds.length === 0;
              return (
                <label
                  key={unit.id}
                  style={{ paddingLeft: `${8 + depth * 18}px` }}
                  className={`flex items-center gap-2 rounded-lg py-1.5 pr-2 transition-colors ${
                    disabled
                      ? "cursor-not-allowed opacity-55"
                      : "cursor-pointer hover:bg-surface-hover/60"
                  }`}
                >
                  <Checkbox
                    size="sm"
                    checked={checked}
                    indeterminate={indeterminate}
                    disabled={disabled}
                    onChange={() => {
                      if (checked) onRemove(memberIds);
                      else onAdd(memberIds);
                    }}
                  />
                  <Building2
                    className="h-3.5 w-3.5 shrink-0 text-text-muted"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate ui-type-note text-text">
                    {unit.name}
                  </span>
                  <span className="shrink-0 rounded-full bg-surface-hover px-2 leading-5 tabular-nums ui-type-sub text-text-muted">
                    {t("groups.create.department.count", {
                      count: memberIds.length,
                    })}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
