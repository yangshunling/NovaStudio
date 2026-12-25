/**
 * Issues 领域服务
 *
 * IPC Handler 只转发调用；校验、执行人解析、会话清理、状态流转、推送与
 * 触发执行都收在这里。状态机规则统一来自 shared/issue-policy。
 */

import type { AgentService } from "../agents/agent-service";
import type { IssueRunner } from "./runner";
import type { DbContext } from "../db/context";
import type { Emit } from "../../shared/contracts/ipc";
import {
  GENERAL_ASSISTANT_EMPLOYEE_ID,
  isGeneralAssistantEmployeeId,
  type Issue,
  type IssueComment,
  type IssueEvent,
  type IssueEventChange,
} from "../../shared/types";
import {
  canAcceptAssignment,
  canCommentIssue,
  canDeleteIssue,
  canEditIssue,
  canRetryIssue,
  canVerifyIssue,
  isIssuePickupReady,
} from "../../shared/issue-policy";
import { getProvider } from "../agents/registry";
import { removeSessionRuntime } from "../sessions/runtime";
import {
  createIssue,
  deleteIssue,
  getIssue,
  listIssues,
  updateIssue,
  updateIssueIfStatus,
} from "../db/repositories/issues";
import { listIssueEvents, deleteIssueEvents } from "../db/repositories/issue-events";
import {
  addIssueComment,
  deleteIssueComment,
  deleteIssueComments,
  listIssueComments,
} from "../db/repositories/issue-comments";
import { getDigitalEmployee } from "../db/repositories/employees";
import { getProject } from "../db/repositories/projects";
import { deleteSession } from "../db/repositories/sessions";
import { recordIssueEvent } from "./events";
import { t } from "../i18n";

export interface IssueServiceDeps {
  ctx: DbContext;
  agentService: AgentService;
  runner: IssueRunner;
  emit: Emit;
}

export interface IssueCreateInput {
  prompt: string;
  projectId: string;
  agentId: string;
  employeeId?: string | null;
}

export interface IssueUpdateInput {
  id: string;
  prompt: string;
  projectId: string;
  employeeId?: string | null;
}

export interface IssueService {
  list(): Issue[];
  /** 某个 Issue 的生命周期事件 */
  events(id: string): IssueEvent[];
  /** 某个 Issue 的评论（按时间顺序） */
  comments(id: string): IssueComment[];
  create(input: IssueCreateInput): Issue;
  /** 仅待指派可编辑；状态不符返回 null */
  update(input: IssueUpdateInput): Issue | null;
  assign(id: string, employeeId: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  retry(id: string): Promise<boolean>;
  stop(id: string): boolean;
  /** 验证通过：待处理（review）归档为已完成，此后不可再修改 */
  verify(id: string): boolean;
  /** 发表评论：执行已结束且已指派时写入评论，并自动继续执行（保留会话上下文） */
  comment(id: string, content: string): Promise<IssueComment | null>;
}

/** 清理 Issue 关联的旧会话（CLI 侧数据 + 索引行 + 运行时目录），避免孤儿 */
async function cleanupIssueSession(
  ctx: DbContext,
  service: AgentService,
  sessionId: string | null,
): Promise<void> {
  if (!sessionId) return;
  await service.releaseSession(sessionId);
  deleteSession(ctx, sessionId);
  // 会话运行时目录里可能已有图片附件，必须一起清理
  await removeSessionRuntime(sessionId);
}

export function createIssueService(deps: IssueServiceDeps): IssueService {
  const { ctx, agentService, runner, emit } = deps;

  /**
   * 解析并校验执行人：null / 空串 → 未指派；通用助手保留值直接放行；
   * 数字员工必须存在且启用，否则执行器拾取后会失败。
   * 同时给出执行人姓名快照：数字员工写入姓名兜底展示，通用助手不落快照。
   */
  function resolveAssignee(employeeId: string | null | undefined): {
    employeeId: string | null;
    employeeName: string | null;
  } {
    if (!employeeId) return { employeeId: null, employeeName: null };
    if (isGeneralAssistantEmployeeId(employeeId)) {
      return {
        employeeId: GENERAL_ASSISTANT_EMPLOYEE_ID,
        employeeName: null,
      };
    }
    const employee = getDigitalEmployee(ctx, employeeId);
    if (!employee) throw new Error(t("issues.error.employeeNotFound"));
    if (!employee.enabled) {
      throw new Error(
        t("issues.error.employeeDisabledSelect", { name: employee.name }),
      );
    }
    return { employeeId: employee.id, employeeName: employee.name };
  }

  function pushIssue(issue: Issue): void {
    emit("issues:updated", issue);
  }

  /** 执行人展示名（用于变更记录与事件）：未指派返回 null，通用助手返回品牌名 */
  function assigneeLabel(
    employeeId: string | null,
    employeeName: string | null,
  ): string | null {
    if (!employeeId) return null;
    if (isGeneralAssistantEmployeeId(employeeId)) {
      return t("groups.members.fixedName");
    }
    return employeeName ?? employeeId;
  }

  /** 推送后若 Issue 已满足执行条件，立即交给执行器 */
  function startIfReady(issue: Issue | null): Issue | null {
    if (!issue) return null;
    if (isIssuePickupReady(issue)) runner.run(issue);
    return getIssue(ctx, issue.id) ?? issue;
  }

  return {
    list() {
      return listIssues(ctx);
    },

    events(id) {
      return listIssueEvents(ctx, id);
    },

    comments(id) {
      return listIssueComments(ctx, id);
    },

    create(input) {
      const prompt = input.prompt.trim();
      if (!prompt) throw new Error(t("issues.error.promptEmpty"));
      if (!getProject(ctx, input.projectId)) {
        throw new Error(t("issues.error.projectRequired"));
      }
      if (!getProvider(input.agentId)) {
        throw new Error(t("issues.error.unknownAgent", { agentId: input.agentId }));
      }

      // 执行人选填：不指派则停留在「待指派」列；指派了则创建后立即执行
      const assignee = resolveAssignee(input.employeeId);
      const issue = createIssue(
        ctx,
        prompt,
        input.projectId,
        input.agentId,
        assignee.employeeId,
        assignee.employeeName,
      );
      recordIssueEvent(ctx, emit, {
        issueId: issue.id,
        type: "created",
        actorType: "user",
      });
      if (isIssuePickupReady(issue)) {
        recordIssueEvent(ctx, emit, {
          issueId: issue.id,
          type: "assigned",
          actorType: "user",
          payload: {
            employeeId: issue.employeeId,
            employeeName: issue.employeeName,
            previousEmployeeId: null,
            previousEmployeeName: null,
          },
        });
      }
      pushIssue(issue);
      if (isIssuePickupReady(issue)) {
        runner.run(issue);
      }
      return getIssue(ctx, issue.id) ?? issue;
    },

    update(input) {
      const prompt = input.prompt.trim();
      if (!prompt) throw new Error(t("issues.error.promptEmpty"));
      const newProject = getProject(ctx, input.projectId);
      if (!newProject) {
        throw new Error(t("issues.error.projectRequired"));
      }

      const issue = getIssue(ctx, input.id);
      if (!issue || !canEditIssue(issue)) return null;

      const assignee =
        input.employeeId !== undefined
          ? resolveAssignee(input.employeeId)
          : null;

      const changes: IssueEventChange[] = [];
      if (prompt !== issue.prompt) {
        changes.push({ field: "prompt", before: issue.prompt, after: prompt });
      }
      if (input.projectId !== issue.projectId) {
        const oldProject = getProject(ctx, issue.projectId);
        changes.push({
          field: "project",
          before: oldProject?.name ?? issue.projectId,
          after: newProject.name,
        });
      }
      if (assignee) {
        const beforeName = assigneeLabel(issue.employeeId, issue.employeeName);
        const afterName = assigneeLabel(
          assignee.employeeId,
          assignee.employeeName,
        );
        if (
          issue.employeeId !== assignee.employeeId ||
          beforeName !== afterName
        ) {
          changes.push({
            field: "employee",
            before: beforeName,
            after: afterName,
          });
        }
      }

      updateIssue(ctx, input.id, {
        prompt,
        projectId: input.projectId,
        ...(assignee
          ? {
              employeeId: assignee.employeeId,
              employeeName: assignee.employeeName,
            }
          : {}),
      });
      if (changes.length > 0) {
        recordIssueEvent(ctx, emit, {
          issueId: input.id,
          type: "updated",
          actorType: "user",
          payload: { changes },
        });
      }
      const updated = getIssue(ctx, input.id);
      if (!updated) return null;
      pushIssue(updated);
      return startIfReady(updated);
    },

    async assign(id, employeeId) {
      const issue = getIssue(ctx, id);
      if (!issue || !canAcceptAssignment(issue)) return false;
      if (!employeeId) throw new Error(t("issues.error.employeeRequired"));

      const assignee = resolveAssignee(employeeId);
      if (!assignee.employeeId) {
        throw new Error(t("issues.error.employeeRequired"));
      }

      // 失败态重新指派时清理旧会话，避免孤儿
      await cleanupIssueSession(ctx, agentService, issue.sessionId);

      const changed = updateIssueIfStatus(ctx, id, ["pending", "failed"], {
        employeeId: assignee.employeeId,
        employeeName: assignee.employeeName,
        status: "pending",
        sessionId: null,
        startedAt: null,
        completedAt: null,
        error: null,
      });
      if (!changed) return false;

      const updated = getIssue(ctx, id);
      if (updated) {
        recordIssueEvent(ctx, emit, {
          issueId: id,
          type: "assigned",
          actorType: "user",
          payload: {
            employeeId: updated.employeeId,
            employeeName: updated.employeeName,
            previousEmployeeId: issue.employeeId,
            previousEmployeeName: issue.employeeName,
          },
        });
        pushIssue(updated);
      }
      startIfReady(updated);
      return true;
    },

    async delete(id) {
      const issue = getIssue(ctx, id);
      if (!issue || !canDeleteIssue(issue)) return false;

      /*
       * Issue 会话不再出现在会话列表里，删除 Issue 时必须一并清理，
       * 否则会留下用户既看不到、也无法删除的孤儿会话与附件目录。
       */
      await cleanupIssueSession(ctx, agentService, issue.sessionId);

      // 清理期间状态可能变化（例如被重新执行）：删除前再确认一次
      const current = getIssue(ctx, id);
      if (!current || !canDeleteIssue(current)) return false;

      deleteIssue(ctx, id);
      deleteIssueEvents(ctx, id);
      deleteIssueComments(ctx, id);
      return true;
    },

    async retry(id) {
      const issue = getIssue(ctx, id);
      if (!issue || !canRetryIssue(issue)) return false;

      // 清理旧会话（CLI 侧数据 + 索引行 + 运行时目录），避免重试产生孤儿会话
      await cleanupIssueSession(ctx, agentService, issue.sessionId);

      const changed = updateIssueIfStatus(ctx, id, ["failed", "review"], {
        status: "pending",
        sessionId: null,
        startedAt: null,
        completedAt: null,
        error: null,
      });
      if (!changed) return false;

      const updated = getIssue(ctx, id);
      if (updated) {
        recordIssueEvent(ctx, emit, {
          issueId: id,
          type: "retried",
          actorType: "user",
          payload: { fromStatus: issue.status },
        });
        pushIssue(updated);
      }
      startIfReady(updated);
      return true;
    },

    stop(id) {
      return runner.stopIssue(id);
    },

    verify(id) {
      const issue = getIssue(ctx, id);
      if (!issue || !canVerifyIssue(issue)) return false;

      const changed = updateIssueIfStatus(ctx, id, ["review"], {
        status: "completed",
        error: null,
      });
      if (!changed) return false;

      recordIssueEvent(ctx, emit, {
        issueId: id,
        type: "verified",
        actorType: "user",
      });
      const updated = getIssue(ctx, id);
      if (updated) pushIssue(updated);
      return true;
    },

    async comment(id, content) {
      const text = content.trim();
      if (!text) throw new Error(t("issues.error.commentEmpty"));

      const issue = getIssue(ctx, id);
      if (!issue || !canCommentIssue(issue)) return null;

      const comment = addIssueComment(ctx, { issueId: id, content: text });

      // 评论即触发继续执行：保留 sessionId（续用原会话上下文），只重置运行态
      const changed = updateIssueIfStatus(ctx, id, ["review", "failed"], {
        status: "pending",
        startedAt: null,
        completedAt: null,
        error: null,
      });
      if (!changed) {
        // 状态已被其它操作改变：撤销评论，返回不可评论
        deleteIssueComment(ctx, comment.id);
        return null;
      }

      recordIssueEvent(ctx, emit, {
        issueId: id,
        type: "commented",
        actorType: "user",
        payload: { commentId: comment.id, comment: comment.content },
      });
      emit("issues:comment:added", comment);

      const updated = getIssue(ctx, id);
      if (updated) pushIssue(updated);
      startIfReady(updated);
      return comment;
    },
  };
}
