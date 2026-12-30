/**
 * 运行器装配
 *
 * 创建共享运行时，把各职责模块的能力组装成对外的 WorkflowRunner。
 * 互斥 / 容量查询直接暴露 locker 能力，不再经过中间转发函数。
 */

import { approve, cancel, liveTranscript, shutdown } from "./control";
import { resume } from "./resume";
import { createRunnerRuntime } from "./runtime";
import { start } from "./start";
import type { WorkflowRunner, WorkflowRunnerDeps } from "./types";

export function createWorkflowRunner(deps: WorkflowRunnerDeps): WorkflowRunner {
  const runtime = createRunnerRuntime(deps);
  return {
    start: (workflowId, options) => start(runtime, workflowId, options),
    resume: (runId, nodeRunId) => resume(runtime, runId, nodeRunId),
    cancel: (runId) => cancel(runtime, runId),
    approve: (runId, nodeRunId, action, note) =>
      approve(runtime, runId, nodeRunId, action, note),
    // 包含“正在做启动校验”的占位运行，避免启动瞬间删除工作流
    hasActiveRunForWorkflow: (workflowId) =>
      runtime.locker.workflowBusy(workflowId),
    hasActiveRunInWorkspace: (workspaceId) =>
      runtime.locker.workspaceBusy(workspaceId),
    hasActiveRunUsingEmployee: (employeeId) =>
      runtime.locker.hasActiveRunUsingEmployee(employeeId),
    isRunBusy: (runId) => runtime.locker.isRunBusy(runId),
    hasActiveRuns: () => runtime.locker.hasActiveRuns(),
    withMaintenance: (lock, fn) => runtime.locker.withMaintenance(lock, fn),
    liveTranscript: (runId, nodeRunId) =>
      liveTranscript(runtime, runId, nodeRunId),
    shutdown: () => shutdown(runtime),
  };
}
