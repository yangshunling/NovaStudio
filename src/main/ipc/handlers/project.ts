/**
 * 项目相关 IPC：列表 / 创建 / 删除
 */

import { existsSync, statSync } from "fs";
import type { AgentService } from "../../agents/agent-service";
import { getDbContext } from "../../db/default-context";
import { listIssues, updateIssue } from "../../db/repositories/issues";
import { recordIssueEvent } from "../../issues/events";
import { push } from "../push";
import { createProject, getProject, listProjects, reorderProjects } from "../../db/repositories/projects";
import { readGitStatus } from "../../git/status";
import { deleteWorkspaceData } from "../../workflow/cleanup";
import type { WorkflowRunner } from "../../workflow/runner";
import { handle } from "../register";
import { revealPath } from "../nativeUi";
import { t } from "../../i18n";
import { normalizePathForCompare } from "../../utils/paths";

export function registerProjectHandlers(
  service: AgentService,
  runner: WorkflowRunner,
): void {
  handle("project:list", () => listProjects(getDbContext()));

  handle("project:create", ({ name, cwd }) => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error(t("workspaces.errors.projectNameEmpty"));
    if (!cwd || !existsSync(cwd) || !statSync(cwd).isDirectory()) {
      throw new Error(t("workspaces.errors.projectDirInvalid"));
    }

    const duplicate = listProjects(getDbContext()).find(
      (project) =>
        normalizePathForCompare(project.cwd) === normalizePathForCompare(cwd),
    );
    if (duplicate) {
      throw new Error(
        t("workspaces.errors.projectDuplicateDir", { name: duplicate.name }),
      );
    }

    return createProject(getDbContext(), trimmed, cwd);
  });

  handle("project:reorder", ({ ids }) => {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new Error(t("workspaces.errors.projectReorderInvalid"));
    }
    return reorderProjects(getDbContext(), ids);
  });

  handle("project:delete", async ({ id }) => {
    if (runner.hasActiveRunInWorkspace(id)) {
      throw new Error(t("workspaces.errors.projectActiveRuns"));
    }

    /*
     * 工作区删除前把尚未执行的 pending Issue 置为失败，避免清理期间
     * 其它入口又为这个工作区创建新会话（随后被级联删除）。
     * 必须在第一个 await 之前完成。
     */
    const ctx = getDbContext();
    const cancelledError = t("workspaces.errors.projectDeletingTaskCancelled");
    const now = Date.now();
    for (const task of listIssues(ctx)) {
      if (task.projectId !== id || task.status !== "pending") continue;
      updateIssue(ctx, task.id, {
        status: "failed",
        error: cancelledError,
        completedAt: now,
      });
      recordIssueEvent(ctx, push, {
        issueId: task.id,
        type: "failed",
        actorType: "system",
        payload: { error: cancelledError, reason: "projectDeleting" },
      });
    }

    // 工作区 = 项目：会话、工作流、运行记录、产物、配置副本一起清理。
    // 清理期间占住工作区，避免触发器 / 另一个页面在此刻启动工作流。
    await runner.withMaintenance({ workspaceId: id }, () =>
      deleteWorkspaceData(id, { service, ctx: getDbContext() }),
    );
    return true;
  });

  handle("project:reveal", async ({ id }) => {
    const project = getProject(getDbContext(), id);
    if (!project) return false;
    return revealPath(project.cwd);
  });

  handle("project:gitStatus", ({ projectId }) => {
    const project = getProject(getDbContext(), projectId);
    if (!project?.cwd) {
      return { available: false, branch: null, files: [] };
    }
    return readGitStatus(project.cwd);
  });

}
