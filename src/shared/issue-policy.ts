/**
 * Issues 领域规则（主进程与渲染进程共用）
 *
 * 状态流转、可执行能力与列归属的唯一来源：卡片、页面、主进程 Service、
 * 执行器都调用这里，避免「已完成能不能改」这类规则在各层各写一遍。
 *
 * 生命周期：
 *   pending（待指派）→ running（执行中）→ review（待处理：执行完成待验证）
 *   → completed（验证通过并归档，不可再修改）
 *   失败 / 停止进入 failed（同样位于待处理列），可重试 / 重新指派 / 评论续跑；
 *   review 可评论续跑，或验证通过归档。
 */

import type { Issue, IssueStatus } from "./types";

/** Issues 当前固定使用的 Agent（仅支持 Claude） */
export const ISSUE_AGENT_ID = "claude";

/** 看板列：待指派 / 执行中 / 待处理（review + failed） / 已完成 */
export type IssueColumn = "pending" | "running" | "attention" | "completed";

type IssueStateLike = Pick<Issue, "status">;
type IssueAssigneeLike = Pick<Issue, "status" | "employeeId">;
type IssueDetailLike = Pick<Issue, "status" | "sessionId">;

/** 编辑：仅「待指派」（pending 且未指派）可编辑 */
export function canEditIssue(issue: IssueAssigneeLike): boolean {
  return issue.status === "pending" && !issue.employeeId;
}

/** 首次指派：仅待指派 Issue */
export function canAssignIssue(issue: IssueAssigneeLike): boolean {
  return issue.status === "pending" && !issue.employeeId;
}

/** 重新指派：仅失败态可换执行人 */
export function canReassignIssue(issue: IssueStateLike): boolean {
  return issue.status === "failed";
}

/** 指派接口可接受的状态：待指派首次指派 / 失败后重新指派 */
export function canAcceptAssignment(issue: IssueStateLike): boolean {
  return issue.status === "pending" || issue.status === "failed";
}

/** 重试 / 重新执行：失败态与待处理（待验证）可重新执行；已完成归档不可再执行 */
export function canRetryIssue(issue: IssueStateLike): boolean {
  return issue.status === "failed" || issue.status === "review";
}

/** 停止：仅执行中 */
export function canStopIssue(issue: IssueStateLike): boolean {
  return issue.status === "running";
}

/** 删除：仅运行中不可删除；已完成任务也允许删除 */
export function canDeleteIssue(issue: IssueStateLike): boolean {
  return issue.status !== "running";
}

/** 详情：执行中且已建会话，或已进入待处理 / 已完成 */
export function canViewIssueDetail(issue: IssueDetailLike): boolean {
  return (
    issue.status === "completed" ||
    issue.status === "failed" ||
    issue.status === "review" ||
    (issue.status === "running" && !!issue.sessionId)
  );
}

/** 是否满足执行条件：待执行且已指派执行人（通用助手保留值也算已指派） */
export function isIssuePickupReady(issue: IssueAssigneeLike): boolean {
  return issue.status === "pending" && issue.employeeId !== null;
}

/** 终态：完成 / 失败 / 待验证（不再处于排队或执行中） */
export function isIssueTerminalStatus(status: IssueStatus): boolean {
  return status === "completed" || status === "failed" || status === "review";
}

/** 评论：执行结束（待处理 / 失败）且存在执行人时允许，评论后自动继续执行 */
export function canCommentIssue(
  issue: Pick<Issue, "status" | "employeeId">,
): boolean {
  return (
    (issue.status === "review" || issue.status === "failed") &&
    issue.employeeId !== null
  );
}

/** 验证通过：仅待处理（执行完成待验证）可归档为已完成 */
export function canVerifyIssue(issue: IssueStateLike): boolean {
  return issue.status === "review";
}

/** 看板列归属：失败与待验证都进入「待处理」列 */
export function issueColumnOf(issue: IssueAssigneeLike): IssueColumn {
  if (issue.status === "failed" || issue.status === "review") {
    return "attention";
  }
  return issue.status;
}
