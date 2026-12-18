/**
 * 审批 / 取消 / 收尾与运行状态查询
 *
 * 从 createWorkflowRunner 中拆出：人工审批决定的落点、取消与收尾的落库、
 * 应用退出时的中断清理，以及活跃运行 / 互斥占位的查询入口。
 */

import { notifyActivityChanged } from "../../lifecycle/activity";
import {
  getWorkflowRun,
  listWorkflowNodeRuns,
  updateWorkflowNodeRun,
  updateWorkflowRun,
} from "../../db/repositories/workflow-runs";
import { t } from "../../i18n";
import type { AgentEvent, WorkflowRunStatus } from "../../../shared/types";
import type { ActiveRun } from "../node-executor";
import type { RunnerRuntime } from "./runtime";

export function approve(
  runtime: RunnerRuntime,
  runId: string,
  nodeRunId: string,
  action: "approve" | "reject" | "revise",
  note?: string,
): boolean {
  const active = runtime.activeRuns.get(runId);
  if (!active) return false;
  return runtime.settleApproval(active, nodeRunId, action, note);
}

export function cancel(runtime: RunnerRuntime, runId: string): boolean {
  const active = runtime.activeRuns.get(runId);
  if (!active) return false;
  active.canceled = true;
  active.stopping = true;
  runtime.abortSessions(active);
  runtime.cancelApprovals(active);
  return true;
}

export function finish(
  runtime: RunnerRuntime,
  active: ActiveRun,
  status: WorkflowRunStatus,
  error?: string,
): void {
  if (!runtime.activeRuns.has(active.id)) return;
  const finishedAt = Date.now();
  updateWorkflowRun(runtime.ctx, active.id, {
    status,
    error: error ?? null,
    finishedAt,
  });

  if (status !== "succeeded") {
    for (const nodeRun of listWorkflowNodeRuns(runtime.ctx, active.id)) {
      if (
        nodeRun.status === "pending" ||
        nodeRun.status === "running" ||
        nodeRun.status === "awaiting_approval" ||
        nodeRun.status === "retrying"
      ) {
        updateWorkflowNodeRun(runtime.ctx, nodeRun.id, {
          status: "canceled",
          finishedAt,
        });
      }
    }
  }

  runtime.emitEvent(active.id, null, "run_finished", {
    status,
    error: error ?? null,
  });
  runtime.activeRuns.delete(active.id);
  notifyActivityChanged();
  const finished = getWorkflowRun(runtime.ctx, active.id);
  if (finished) runtime.deps.onRunFinished?.(finished);
}

export function hasActiveRunForWorkflow(
  runtime: RunnerRuntime,
  workflowId: string,
): boolean {
  // 包含“正在做启动校验”的占位运行，避免启动瞬间删除工作流
  return runtime.locker.workflowBusy(workflowId);
}

export function hasActiveRunInWorkspace(
  runtime: RunnerRuntime,
  workspaceId: string,
): boolean {
  return runtime.locker.workspaceBusy(workspaceId);
}

/** 某个运行是否正在启动 / 执行 / 删除 */
export function isRunBusy(runtime: RunnerRuntime, runId: string): boolean {
  return runtime.locker.isRunBusy(runId);
}

/** 是否还有活跃工作流（含启动校验中的占位） */
export function hasActiveRuns(runtime: RunnerRuntime): boolean {
  return runtime.locker.hasActiveRuns();
}

/**
 * 活跃运行是否仍引用该员工。
 *
 * 用运行启动时的图快照判断：即使运行期间用户把节点上的员工改掉，
 * 删除操作也不能绕过这条保护、抽掉正在使用的运行时目录。
 */
export function hasActiveRunUsingEmployee(
  runtime: RunnerRuntime,
  employeeId: string,
): boolean {
  return runtime.locker.hasActiveRunUsingEmployee(employeeId);
}

/**
 * 删除期间占位。
 *
 * 在同步路径里写入维护锁 / maintenanceRuns，之后的 start / resume
 * 都会立即命中「维护中 / 忙」而拒绝，不会出现删除与启动互相穿透的窗口。
 * 工作区 / 工作流锁用引用计数，并发删除时不会提前解锁。
 */
export function withMaintenance<T>(
  runtime: RunnerRuntime,
  lock: { workspaceId?: string; workflowId?: string; runId?: string },
  fn: () => Promise<T>,
): Promise<T> {
  return runtime.locker.withMaintenance(lock, fn);
}

export function liveTranscript(
  runtime: RunnerRuntime,
  runId: string,
  nodeRunId: string,
): { attempt: number; round: number; seq: number; events: AgentEvent[] } | null {
  const entry = runtime.activeRuns.get(runId)?.live.get(nodeRunId);
  // 复制一份：调用方随后会 await 文件读取，期间事件还在追加
  return entry
    ? {
        attempt: entry.attempt,
        round: entry.round,
        seq: entry.seq,
        events: [...entry.events],
      }
    : null;
}

export async function shutdown(runtime: RunnerRuntime): Promise<void> {
  // 先置位：已经进入异步校验的 start / resume 会在下一个检查点退出
  runtime.shutdownStarted = true;
  const runs = [...runtime.activeRuns.values()];
  for (const active of runs) {
    active.canceled = true;
    active.stopping = true;
    runtime.abortSessions(active);
    runtime.cancelApprovals(active);

    const finishedAt = Date.now();
    updateWorkflowRun(runtime.ctx, active.id, {
      status: "interrupted",
      error: t("workflows.runner.appExitedInterrupted"),
      finishedAt,
    });
    // 同一会话内也要把节点状态收干净，不能只改 run 状态
    for (const nodeRun of listWorkflowNodeRuns(runtime.ctx, active.id)) {
      if (
        nodeRun.status === "pending" ||
        nodeRun.status === "running" ||
        nodeRun.status === "awaiting_approval" ||
        nodeRun.status === "retrying"
      ) {
        updateWorkflowNodeRun(runtime.ctx, nodeRun.id, {
          status: "canceled",
          finishedAt,
        });
      }
    }
    runtime.emitEvent(active.id, null, "run_finished", {
      status: "interrupted",
      error: t("workflows.runner.appExitedInterrupted"),
    });
    const finished = getWorkflowRun(runtime.ctx, active.id);
    if (finished) runtime.deps.onRunFinished?.(finished);
  }
  /*
   * 先摘掉活跃表：execute() 收尾里的 finish() 看到运行已不在表中会直接
   * 返回，避免把上面写入的 interrupted 覆盖成 canceled / 再发一次结束事件。
   */
  runtime.activeRuns.clear();
  notifyActivityChanged();

  /*
   * 但节点任务仍可能在写库（节点状态、attempt 记录、会话引用清理）。
   * 必须等它们全部收尾，否则生命周期里的数据库关闭步骤会在它们写库时
   * 把连接关掉。异常由各任务自己的 catch 处理，这里只等待。
   */
  const tasks = runs
    .map((active) => active.task)
    .filter((task): task is Promise<void> => task !== undefined);
  if (tasks.length > 0) await Promise.allSettled(tasks);
}
