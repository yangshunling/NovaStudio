/**
 * 工作流相关 IPC：列表 / 详情 / 新建 / 更新 / 删除
 *
 * 本层只做 CRUD 接线，画布数据（节点 / 连线）作为整份 JSON 存取，
 * 解析与校验责任在渲染进程，避免主进程理解 UI 布局细节。
 */

import type { AgentService } from "../../agents/agent-service";
import { getDbContext } from "../../db/default-context";
import { getProject } from "../../db/repositories/projects";
import { createWorkflow, getWorkflow, listWorkflows, updateWorkflow } from "../../db/repositories/workflows";
import { deleteWorkflowData } from "../../workflow/cleanup";
import type { WorkflowRunner } from "../../workflow/runner";
import { handle } from "../register";
import { t } from "../../i18n";

export function registerWorkflowHandlers(
  service: AgentService,
  runner: WorkflowRunner,
): void {
  handle("workflows:list", () => listWorkflows(getDbContext()));

  handle("workflows:create", ({ draft }) => {
    if (!draft.name.trim()) throw new Error(t("workflows.ipc.nameRequired"));
    if (!getProject(getDbContext(), draft.workspaceId)) {
      throw new Error(t("workflows.ipc.workspaceRequired"));
    }
    return createWorkflow(getDbContext(), draft);
  });

  handle("workflows:update", ({ id, draft }) => {
    if (!draft.name.trim()) throw new Error(t("workflows.ipc.nameRequired"));
    return updateWorkflow(getDbContext(), id, draft);
  });

  handle("workflows:delete", async ({ id }) => {
    if (runner.hasActiveRunForWorkflow(id)) {
      throw new Error(t("workflows.ipc.workflowRunning"));
    }
    const workflow = getWorkflow(getDbContext(), id);
    if (!workflow) return false;

    // 运行记录、节点会话、产物目录、配置副本一并删除。
    // 占住工作区与工作流，防止清理期间被触发器 / 另一页面重新启动。
    await runner.withMaintenance(
      { workspaceId: workflow.workspaceId, workflowId: workflow.id },
      () =>
        deleteWorkflowData(workflow, { service, ctx: getDbContext() }),
    );
    return true;
  });
}
