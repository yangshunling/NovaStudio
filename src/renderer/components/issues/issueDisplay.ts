/**
 * Issues 展示辅助 — 卡片与详情共用
 *
 * 把「执行人解析（实时员工优先、姓名快照兜底）」与「状态点映射」从组件里
 * 抽出来，避免卡片和详情各自维护一套判断。
 */

import {
  isGeneralAssistantEmployeeId,
  type DigitalEmployee,
  type Issue,
  type IssueStatus,
} from "@shared/types";
import { GROUP_ASSISTANT } from "../../lib/default-assistant";
import type { StatusDotStatus } from "../ui/StatusDot";

export interface IssueAssigneeDisplay {
  /** 是否通用助手（Claude） */
  isAssistant: boolean;
  /** 可渲染的头像 / 名称对象：实时员工优先，缺失时回退姓名快照（无头像） */
  employee: Pick<DigitalEmployee, "name" | "avatar"> | null;
  /** 展示名称：通用助手取当前语言名称；数字员工取实时名或快照名 */
  name: string | null;
}

/** 解析 Issue 的执行人展示信息 */
export function resolveIssueAssignee(
  issue: Pick<Issue, "employeeId" | "employeeName">,
  employees: readonly DigitalEmployee[],
): IssueAssigneeDisplay {
  const isAssistant = isGeneralAssistantEmployeeId(issue.employeeId);
  const liveEmployee =
    issue.employeeId && !isAssistant
      ? (employees.find((item) => item.id === issue.employeeId) ?? null)
      : null;
  const employee = isAssistant
    ? null
    : (liveEmployee ??
      (issue.employeeName
        ? { name: issue.employeeName, avatar: null }
        : null));
  return {
    isAssistant,
    employee,
    name: isAssistant ? GROUP_ASSISTANT.name : (employee?.name ?? null),
  };
}

/** Issue 状态 → 顶部状态点语义 */
export function issueStatusDotStatus(status: IssueStatus): StatusDotStatus {
  switch (status) {
    case "running":
      return "streaming";
    case "review":
      return "warning";
    case "completed":
      return "success";
    case "failed":
      return "error";
    default:
      return "faint";
  }
}
