/**
 * 运行器装配
 *
 * 创建共享运行时，把各职责模块的能力组装成对外的 WorkflowRunner。
 */

import {
  approve,
  cancel,
  hasActiveRunForWorkflow,
  hasActiveRunInWorkspace,
  hasActiveRunUsingEmployee,
  hasActiveRuns,
  isRunBusy,
  liveTranscript,
  shutdown,
  withMaintenance,
} from "./control";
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
    hasActiveRunForWorkflow: (workflowId) =>
      hasActiveRunForWorkflow(runtime, workflowId),
    hasActiveRunInWorkspace: (workspaceId) =>
      hasActiveRunInWorkspace(runtime, workspaceId),
    hasActiveRunUsingEmployee: (employeeId) =>
      hasActiveRunUsingEmployee(runtime, employeeId),
    isRunBusy: (runId) => isRunBusy(runtime, runId),
    hasActiveRuns: () => hasActiveRuns(runtime),
    withMaintenance<T>(
      lock: { workspaceId?: string; workflowId?: string; runId?: string },
      fn: () => Promise<T>,
    ): Promise<T> {
      return withMaintenance(runtime, lock, fn);
    },
    liveTranscript: (runId, nodeRunId) =>
      liveTranscript(runtime, runId, nodeRunId),
    shutdown: () => shutdown(runtime),
  };
}
