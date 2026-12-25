/**
 * 执行人候选项 — 新建 / 编辑弹框与指派浮层共用
 *
 * 统一顺序与过滤：可选「暂不指派」→ 通用助手 → 已启用的数字员工
 * （内部员工在前，外部员工随后；附带所属部门与职位）。停用员工不进入候选项。
 */

import { useMemo } from "react";
import { UserRound } from "lucide-react";
import type { ComboboxOption } from "../ui/Combobox";
import { AssistantIcon } from "../ui/MessageAvatar";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { GROUP_ASSISTANT } from "../../lib/default-assistant";
import { GENERAL_ASSISTANT_EMPLOYEE_ID } from "@shared/types";
import { useT } from "../../i18n";
import { useAssigneeCatalog } from "./useAssigneeCatalog";

export function useAssigneeOptions({
  includeUnassigned = false,
}: {
  /** 新建 / 编辑弹框展示「暂不指派」；单独指派浮层不展示 */
  includeUnassigned?: boolean;
} = {}): ComboboxOption[] {
  const t = useT();
  const { sortedEmployees, unitNameById } = useAssigneeCatalog();

  return useMemo(() => {
    const options: ComboboxOption[] = [];
    if (includeUnassigned) {
      options.push({
        value: "",
        label: t("issues.create.assigneeNone"),
        description: t("issues.create.assigneeNoneHint"),
        icon: <UserRound className="h-4 w-4 shrink-0 text-text-muted" />,
      });
    }
    options.push({
      value: GENERAL_ASSISTANT_EMPLOYEE_ID,
      label: GROUP_ASSISTANT.name,
      description: GROUP_ASSISTANT.role,
      icon: <AssistantIcon size={18} />,
    });
    for (const employee of sortedEmployees) {
      if (!employee.enabled) continue;
      const unitName = employee.orgUnitId
        ? unitNameById.get(employee.orgUnitId)
        : undefined;
      options.push({
        value: employee.id,
        label: employee.name,
        description: [unitName, employee.role].filter(Boolean).join(" · "),
        icon: <EmployeeAvatar employee={employee} size={18} />,
      });
    }
    return options;
  }, [includeUnassigned, sortedEmployees, unitNameById, t]);
}
