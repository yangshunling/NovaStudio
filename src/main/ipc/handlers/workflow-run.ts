/**
 * 工作流运行 IPC
 *
 * 启动 / 查询 / 取消 / 人工审核 / 打开产物目录。
 * 运行状态与事件都已在引擎里落库，这里只做查询与转发。
 */

import { shell } from "electron";
import { getDbContext } from "../../db/default-context";
import { getWorkflowNodeRun, getWorkflowRun, listActiveWorkflowRuns, listWorkflowNodeRuns, listWorkflowRuns, listWorkflowRunsByWorkspace } from "../../db/repositories/workflow-runs";
import type { AgentService } from "../../agents/agent-service";
import type { WorkflowRunner } from "../../workflow/runner";
import { deleteRunData } from "../../workflow/cleanup";
import { readTextFile, readWorkflowNodeDetail } from "../../workflow/node-detail";
import { resolveInsideReal } from "../../utils/paths";
import { handle } from "../register";
import { revealPath } from "../nativeUi";
import { t } from "../../i18n";

export function registerWorkflowRunHandlers(
  service: AgentService,
  runner: WorkflowRunner,
): void {
  handle("workflow:run:start", ({ workflowId, label, input, rerunOf }) =>
    runner.start(workflowId, { label, input, rerunOf }),
  );

  handle("workflow:run:get", ({ runId }) => {
    const run = getWorkflowRun(getDbContext(), runId);
    if (!run) return null;
    return {
      run,
      nodes: listWorkflowNodeRuns(getDbContext(), runId),
    };
  });

  handle("workflow:run:list", ({ workflowId }) =>
    listWorkflowRuns(getDbContext(), workflowId),
  );

  handle("workflow:run:listByWorkspace", ({ workspaceId }) =>
    listWorkflowRunsByWorkspace(getDbContext(), workspaceId),
  );

  handle("workflow:run:listActive", () => listActiveWorkflowRuns(getDbContext()));

  handle("workflow:run:resume", ({ runId, nodeRunId }) =>
    runner.resume(runId, nodeRunId),
  );

  handle("workflow:run:delete", async ({ runId }) => {
    const run = getWorkflowRun(getDbContext(), runId);
    if (!run) return false;
    if (run.status === "running" || run.status === "awaiting_approval") {
      throw new Error(t("workflows.ipc.runBusyStopFirst"));
    }
    /*
     * 状态字段在「续跑校验」完成前仍是 failed/interrupted。这里必须再查
     * 运行器占位，否则删除会与正在启动的续跑交错（表被删、进程还在写）。
     * 占位与删除在同一同步路径完成，之后 resume 会立即被拒绝。
     */
    if (runner.isRunBusy(runId)) {
      throw new Error(t("workflows.ipc.runStartingOrDeleting"));
    }
    return runner.withMaintenance({ runId }, () =>
      deleteRunData(runId, { service, ctx: getDbContext() }),
    );
  });

  handle("workflow:run:cancel", ({ runId }) => runner.cancel(runId));

  handle("workflow:run:approve", ({ runId, nodeRunId, action, note }) =>
    runner.approve(runId, nodeRunId, action, note),
  );

  handle("workflow:run:nodeDetail", ({ runId, nodeRunId }) =>
    readWorkflowNodeDetail({
      ctx: getDbContext(),
      runner,
      runId,
      nodeRunId,
    }),
  );

  handle("workflow:run:openNodeArtifacts", async ({ runId, nodeRunId }) => {
    const nodeRun = getWorkflowNodeRun(getDbContext(), nodeRunId);
    if (!nodeRun || nodeRun.runId !== runId || !nodeRun.artifactDir) return false;
    return revealPath(nodeRun.artifactDir);
  });

  /** 在应用内读取产物文件（限定在节点产物目录内） */
  handle(
    "workflow:run:readNodeFile",
    async ({ runId, nodeRunId, relativePath }) => {
      const nodeRun = getWorkflowNodeRun(getDbContext(), nodeRunId);
      if (!nodeRun || nodeRun.runId !== runId || !nodeRun.artifactDir) {
        return null;
      }
      const target = await resolveInsideReal(nodeRun.artifactDir, relativePath);
      if (!target) return null;
      const text = await readTextFile(target);
      return text || null;
    },
  );

  /** 打开节点产物目录里的单个文件；拒绝跳出产物目录的路径 */
  handle(
    "workflow:run:openNodeFile",
    async ({ runId, nodeRunId, relativePath }) => {
      const nodeRun = getWorkflowNodeRun(getDbContext(), nodeRunId);
      if (!nodeRun || nodeRun.runId !== runId || !nodeRun.artifactDir) {
        return false;
      }
      const target = await resolveInsideReal(nodeRun.artifactDir, relativePath);
      if (!target) return false;
      const error = await shell.openPath(target);
      return !error;
    },
  );
}
