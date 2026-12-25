import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAcceptAssignment,
  canAssignIssue,
  canCommentIssue,
  canDeleteIssue,
  canEditIssue,
  canReassignIssue,
  canRetryIssue,
  canStopIssue,
  canVerifyIssue,
  canViewIssueDetail,
  isIssuePickupReady,
  isIssueTerminalStatus,
  issueColumnOf,
} from "../src/shared/issue-policy.ts";

const base = {
  status: "pending" as const,
  employeeId: null as string | null,
  sessionId: null as string | null,
};

test("待指派：可编辑 / 可首次指派 / 不可重试 / 不可停止 / 可删除", () => {
  const issue = base;
  assert.equal(canEditIssue(issue), true);
  assert.equal(canAssignIssue(issue), true);
  assert.equal(canAcceptAssignment(issue), true);
  assert.equal(canReassignIssue(issue), false);
  assert.equal(canRetryIssue(issue), false);
  assert.equal(canStopIssue(issue), false);
  assert.equal(canDeleteIssue(issue), true);
  assert.equal(isIssuePickupReady(issue), false);
  assert.equal(issueColumnOf(issue), "pending");
});

test("已指派待执行：可被拾取，不允许再编辑，仍不能重试 / 停止", () => {
  const issue = { ...base, employeeId: "emp-1" };
  assert.equal(canEditIssue(issue), false);
  assert.equal(canAssignIssue(issue), false);
  assert.equal(canAcceptAssignment(issue), true);
  assert.equal(isIssuePickupReady(issue), true);
  assert.equal(canDeleteIssue(issue), true);
});

test("执行中：仅可停止与查看详情，不可删除 / 编辑 / 指派 / 重试", () => {
  const issue = { ...base, status: "running" as const, employeeId: "emp-1" };
  assert.equal(canStopIssue(issue), true);
  assert.equal(canDeleteIssue(issue), false);
  assert.equal(canEditIssue(issue), false);
  assert.equal(canAcceptAssignment(issue), false);
  assert.equal(canRetryIssue(issue), false);
  assert.equal(canViewIssueDetail(issue), false);
  assert.equal(canViewIssueDetail({ ...issue, sessionId: "s1" }), true);
  assert.equal(isIssueTerminalStatus(issue.status), false);
  assert.equal(issueColumnOf(issue), "running");
});

test("失败：可重新指派 / 重试 / 删除 / 查看详情，不可编辑 / 首次指派 / 停止", () => {
  const issue = { ...base, status: "failed" as const, employeeId: "emp-1" };
  assert.equal(canReassignIssue(issue), true);
  assert.equal(canAssignIssue(issue), false);
  assert.equal(canAcceptAssignment(issue), true);
  assert.equal(canRetryIssue(issue), true);
  assert.equal(canDeleteIssue(issue), true);
  assert.equal(canEditIssue(issue), false);
  assert.equal(canStopIssue(issue), false);
  assert.equal(canViewIssueDetail(issue), true);
  assert.equal(isIssueTerminalStatus(issue.status), true);
  assert.equal(issueColumnOf(issue), "attention");
  assert.equal(canCommentIssue(issue), true);
  assert.equal(canCommentIssue({ ...issue, employeeId: null }), false);
});

test("待处理（执行完成待验证）：可评论 / 可重新执行 / 可验证通过 / 可删除，不可重新指派", () => {
  const issue = { ...base, status: "review" as const, employeeId: "emp-1" };
  assert.equal(canVerifyIssue(issue), true);
  assert.equal(canCommentIssue(issue), true);
  assert.equal(canRetryIssue(issue), true);
  assert.equal(canReassignIssue(issue), false);
  assert.equal(canAcceptAssignment(issue), false);
  assert.equal(canEditIssue(issue), false);
  assert.equal(canStopIssue(issue), false);
  assert.equal(canDeleteIssue(issue), true);
  assert.equal(canViewIssueDetail(issue), true);
  assert.equal(isIssueTerminalStatus(issue.status), true);
  assert.equal(issueColumnOf(issue), "attention");
});

test("已完成（验证通过归档）：只读但可删除，不可再修改 / 重试 / 评论", () => {
  const issue = { ...base, status: "completed" as const, employeeId: "emp-1" };
  assert.equal(canReassignIssue(issue), false);
  assert.equal(canAcceptAssignment(issue), false);
  assert.equal(canAssignIssue(issue), false);
  assert.equal(canRetryIssue(issue), false);
  assert.equal(canDeleteIssue(issue), true);
  assert.equal(canEditIssue(issue), false);
  assert.equal(canStopIssue(issue), false);
  assert.equal(canVerifyIssue(issue), false);
  assert.equal(canViewIssueDetail(issue), true);
  assert.equal(isIssueTerminalStatus(issue.status), true);
  assert.equal(issueColumnOf(issue), "completed");
  assert.equal(canCommentIssue(issue), false);
  assert.equal(canCommentIssue({ ...issue, status: "running" }), false);
  assert.equal(canCommentIssue({ ...issue, status: "pending" }), false);
});
