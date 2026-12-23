// ============================================================================
// 智能组织（公司 + 部门树 + 汇报线）
// ============================================================================

import type { DigitalEmployee } from "./employee";

/**
 * 组织节点。
 *
 * 单根树：`parentId === null` 的唯一节点就是公司本身，其余节点是部门 / 小组。
 * 员工通过 `orgUnitId` 归属到某个节点（根节点表示「公司总部」），通过
 * `managerId` 指向直接上级形成汇报线。
 */
export interface OrgUnit {
  id: string;
  /** 父节点 id；null 表示公司根节点 */
  parentId: string | null;
  name: string;
  createdAt: number;
  updatedAt: number;
}

/** 智能组织视图的完整快照：公司、部门列表与全部员工 */
export interface OrgSummary {
  /** 公司根节点（parentId = null）；尚未创建公司时为 null */
  company: OrgUnit | null;
  /** 全部部门 / 小组节点（不含根节点），按创建时间升序 */
  units: OrgUnit[];
  /** 全部数字员工（含待归属员工），员工记录里带 orgUnitId / managerId */
  employees: DigitalEmployee[];
}

/** 已创建公司的智能组织快照（渲染层在 company 非空时使用） */
export type OrgCompanySummary = OrgSummary & { company: OrgUnit };

/** 调整员工归属与上级的入参 */
export interface OrgPlacementInput {
  employeeId: string;
  /** 所属组织节点 id；null 表示移出组织架构（待归属） */
  orgUnitId: string | null;
  /** 直接上级员工 id；null 表示无上级（顶层） */
  managerId: string | null;
}
