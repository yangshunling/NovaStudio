/**
 * 数字员工档案保存编排
 *
 * 员工记录同时包含档案字段（人设 / 能力绑定）与组织归属字段（置位在员工档案行上，
 * 便于列表直接读取）。归属字段的合法性由 org/service 统一校验：
 * 这里只负责档案字段与基础校验，归属变更统一委托 applyEmployeePlacement，
 * 保证员工页与智能组织页走同一套成环校验与下属释放逻辑。
 */

import type { DbContext } from "../db/context";
import type { DigitalEmployee, DigitalEmployeeDraft } from "../../shared/types";
import { isEffortLevel } from "../../shared/effort";
import {
  createDigitalEmployee,
  getDigitalEmployee,
  updateDigitalEmployee,
} from "../db/repositories/employees";
import { applyEmployeePlacement } from "../org/service";
import { sanitizeSkillKey } from "./assets";
import { t } from "../i18n";

/** 主进程侧的最低校验：UI 之外也可能直接调用 IPC */
function normalizeDraft(draft: DigitalEmployeeDraft): DigitalEmployeeDraft {
  const name = draft.name.trim();
  if (!name) throw new Error(t("assets.main.emp.nameEmpty"));
  if (name.length > 60)
    throw new Error(t("assets.main.emp.nameTooLong"));
  // 技能引用键会被拼进员工 home 的目录名，入口即拒绝路径越界字符
  for (const skill of draft.skills ?? []) {
    const raw = skill.assetId || skill.name || "";
    if (!sanitizeSkillKey(raw)) {
      throw new Error(
        t("assets.main.emp.badSkillRef", {
          name: skill.name || raw || t("assets.main.emp.unnamed"),
        }),
      );
    }
  }
  // 运行时定义：空串表示跟随默认；未知推理档位直接清空（不传对应开关）
  const effort = (draft.reasoningEffort ?? "").trim();
  return {
    ...draft,
    name,
    agentId: (draft.agentId ?? "").trim(),
    model: (draft.model ?? "").trim(),
    reasoningEffort: isEffortLevel(effort) ? effort : "",
  };
}

/** 新建员工：先落档案（归属置空），再经 org/service 校验并写入归属 */
export function createEmployee(
  ctx: DbContext,
  draft: DigitalEmployeeDraft,
): DigitalEmployee {
  const next = normalizeDraft(draft);
  return ctx.transaction(() => {
    const created = createDigitalEmployee(ctx, {
      ...next,
      orgUnitId: null,
      managerId: null,
    });
    applyEmployeePlacement(ctx, {
      employeeId: created.id,
      orgUnitId: next.orgUnitId ?? null,
      managerId: next.managerId ?? null,
    });
    return getDigitalEmployee(ctx, created.id)!;
  });
}

/**
 * 更新员工：档案字段与归属字段分开写入。
 * 归属未变化时不重复校验；归属变化时在事务内校验并写入，失败则整单回滚。
 */
export function updateEmployee(
  ctx: DbContext,
  id: string,
  draft: DigitalEmployeeDraft,
): DigitalEmployee | null {
  const current = getDigitalEmployee(ctx, id);
  if (!current) return null;
  const next = normalizeDraft(draft);
  const orgUnitId = next.orgUnitId ?? null;
  const managerId = next.managerId ?? null;
  const placementChanged =
    orgUnitId !== current.orgUnitId || managerId !== current.managerId;
  return ctx.transaction(() => {
    // 档案更新保留数据库里的当前归属，归属只由 applyEmployeePlacement 写
    const updated = updateDigitalEmployee(ctx, id, {
      ...next,
      orgUnitId: current.orgUnitId,
      managerId: current.managerId,
    });
    if (!updated) return null;
    if (placementChanged) {
      applyEmployeePlacement(ctx, { employeeId: id, orgUnitId, managerId });
    }
    return getDigitalEmployee(ctx, id);
  });
}
