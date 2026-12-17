/**
 * 运行互斥与名额控制（RunLocker）
 *
 * 职责只有一件：回答「能不能跑」以及维护占位 / 释放。
 * - 并发名额检查（按工作流 / 全局）
 * - 启动校验期间的 reservation 占位
 * - 删除工作区 / 工作流 / 运行期间的 maintenance 锁
 * - 活跃运行查询（工作区 / 工作流 / 员工 / 运行 id）
 *
 * 活跃运行表本身由 runner 持有，这里只通过构造时注入的只读访问器读取，
 * 避免与 runner 互相引用形成循环依赖。
 */

import type { DbContext } from "../db/context";
import { getWorkflow } from "../db/repositories/workflows";
import type { Workflow } from "../../shared/types";
import {
  MAX_ACTIVE_RUNS,
  MAX_ACTIVE_RUNS_PER_WORKFLOW,
} from "../../shared/workflow-run";
import { t } from "../i18n";

/**
 * 同一工作流的实例数已达上限。
 *
 * 用类型而不是错误文案判断：触发器调度器依赖这个语义决定是否排队重试，
 * 文案随时可能调整，类型不会。
 */
export class WorkflowBusyError extends Error {
  constructor(limit: number) {
    super(t("workflows.runner.busyWorkflow", { limit }));
    this.name = "WorkflowBusyError";
  }
}

/** 全局实例数已达上限：多条工作流同时运行时兜底，避免节点进程数失控 */
export class RunCapacityError extends Error {
  constructor(limit: number) {
    super(t("workflows.runner.capacityGlobal", { limit }));
    this.name = "RunCapacityError";
  }
}

/** RunLocker 只需要活跃运行的这几个字段 */
export interface LockableRun {
  workspaceId: string;
  workflow: { id: string; graph: Workflow["graph"] };
}

export interface MaintenanceLock {
  workspaceId?: string;
  workflowId?: string;
  runId?: string;
}

export class RunLocker {
  /**
   * 已通过占位检查、但仍在异步校验（Agent 安装检测）中的运行。
   *
   * start() 里 await 之后才把 activeRuns 写好，这中间存在竞争窗口：
   * 两次 start 都能看到“工作区空闲”。reservations 让占位与检查在同一帧完成。
   */
  private readonly reservations = new Map<
    string,
    { workspaceId: string; workflowId: string }
  >();
  /**
   * 正在删除的运行 id。
   *
   * resume() 的占位只存在于 reservations（key 为 runId），删除单次运行
   * 既不是启动也不是续跑，必须单独占住，否则删除与续跑仍会交错。
   */
  private readonly maintenanceRuns = new Set<string>();
  /**
   * 正在删除的工作区 / 工作流（引用计数）。
   *
   * 与 reservations 分开存放：reservations 表示「启动校验中的新运行」，
   * 会参与并发名额计算；删除是维护锁，只需阻断 start / resume，
   * 不能占用运行名额，也不能与并发删除互相提前解锁。
   */
  private readonly maintenanceWorkspaces = new Map<string, number>();
  private readonly maintenanceWorkflows = new Map<string, number>();

  constructor(
    private readonly ctx: DbContext,
    private readonly activeRuns: () => ReadonlyMap<string, LockableRun>,
  ) {}

  /** 运行级互斥：执行中、启动校验中、删除中任一成立 */
  isRunBusy(runId: string): boolean {
    return (
      this.activeRuns().has(runId) ||
      this.reservations.has(runId) ||
      this.maintenanceRuns.has(runId)
    );
  }

  hasActiveRuns(): boolean {
    return this.activeRuns().size > 0 || this.reservations.size > 0;
  }

  workspaceBusy(workspaceId: string): boolean {
    return (
      [...this.activeRuns().values()].some(
        (run) => run.workspaceId === workspaceId,
      ) ||
      [...this.reservations.values()].some(
        (run) => run.workspaceId === workspaceId,
      ) ||
      this.workspaceMaintenanceBusy(workspaceId)
    );
  }

  workflowBusy(workflowId: string): boolean {
    return (
      [...this.activeRuns().values()].some(
        (run) => run.workflow.id === workflowId,
      ) ||
      [...this.reservations.values()].some(
        (run) => run.workflowId === workflowId,
      ) ||
      this.workflowMaintenanceBusy(workflowId)
    );
  }

  /** 某工作流当前占用的实例数（含启动 / 删除占位） */
  activeRunCountForWorkflow(workflowId: string): number {
    const running = [...this.activeRuns().values()].filter(
      (run) => run.workflow.id === workflowId,
    ).length;
    const reserved = [...this.reservations.values()].filter(
      (run) => run.workflowId === workflowId,
    ).length;
    return running + reserved;
  }

  /** 全局实例数（含启动 / 删除占位） */
  activeRunCount(): number {
    return this.activeRuns().size + this.reservations.size;
  }

  /**
   * 工作区 / 工作流删除期间的维护锁。
   *
   * 正常运行的实例可以并发，但「删工作区 / 删工作流」与「启动 / 续跑
   * 实例」不能交错：后者会在目录 / 数据已经被删掉之后继续写产物。
   */
  workspaceMaintenanceBusy(workspaceId: string): boolean {
    return (this.maintenanceWorkspaces.get(workspaceId) ?? 0) > 0;
  }

  workflowMaintenanceBusy(workflowId: string): boolean {
    return (this.maintenanceWorkflows.get(workflowId) ?? 0) > 0;
  }

  /**
   * 启动 / 续跑前的准入检查：维护中或并发名额不足时抛出对应错误。
   *
   * 检查顺序与原有逻辑保持一致：先维护锁，再工作流名额，最后全局名额。
   */
  assertCanStart(workspaceId: string, workflowId: string): void {
    if (this.workspaceMaintenanceBusy(workspaceId)) {
      throw new Error(t("workflows.runner.workspaceDeleting"));
    }
    if (this.workflowMaintenanceBusy(workflowId)) {
      throw new Error(t("workflows.runner.workflowDeleting"));
    }
    if (
      this.activeRunCountForWorkflow(workflowId) >= MAX_ACTIVE_RUNS_PER_WORKFLOW
    ) {
      throw new WorkflowBusyError(MAX_ACTIVE_RUNS_PER_WORKFLOW);
    }
    if (this.activeRunCount() >= MAX_ACTIVE_RUNS) {
      throw new RunCapacityError(MAX_ACTIVE_RUNS);
    }
  }

  /** 同步占位：await 期间并发计数已包含本次启动，不会超额 */
  reserve(runId: string, workspaceId: string, workflowId: string): void {
    this.reservations.set(runId, { workspaceId, workflowId });
  }

  /** 释放启动校验期间的占位 */
  releaseReservation(runId: string): void {
    this.reservations.delete(runId);
  }

  /**
   * 活跃运行是否仍引用该员工。
   *
   * 用运行启动时的图快照判断：即使运行期间用户把节点上的员工改掉，
   * 删除操作也不能绕过这条保护、抽掉正在使用的运行时目录。
   */
  hasActiveRunUsingEmployee(employeeId: string): boolean {
    const uses = (graph: Workflow["graph"]): boolean =>
      graph.nodes.some((node) => node.config.employeeId === employeeId);

    for (const run of this.activeRuns().values()) {
      if (uses(run.workflow.graph)) return true;
    }
    // 启动校验中的占位还没有挂到 activeRuns，退回当前工作流定义判断
    for (const reservation of this.reservations.values()) {
      const workflow = getWorkflow(this.ctx, reservation.workflowId);
      if (workflow && uses(workflow.graph)) return true;
    }
    return false;
  }

  /**
   * 删除期间占位。
   *
   * 在同步路径里写入维护锁 / maintenanceRuns，之后的 start / resume
   * 都会立即命中「维护中 / 忙」而拒绝，不会出现删除与启动互相穿透的窗口。
   * 工作区 / 工作流锁用引用计数，并发删除时不会提前解锁。
   */
  withMaintenance<T>(lock: MaintenanceLock, fn: () => Promise<T>): Promise<T> {
    const retain = (map: Map<string, number>, id: string) => {
      map.set(id, (map.get(id) ?? 0) + 1);
    };
    const release = (map: Map<string, number>, id: string) => {
      const next = (map.get(id) ?? 0) - 1;
      if (next > 0) map.set(id, next);
      else map.delete(id);
    };

    if (lock.workspaceId) retain(this.maintenanceWorkspaces, lock.workspaceId);
    if (lock.workflowId) retain(this.maintenanceWorkflows, lock.workflowId);
    if (lock.runId) this.maintenanceRuns.add(lock.runId);

    const releaseLocks = () => {
      if (lock.workspaceId) {
        release(this.maintenanceWorkspaces, lock.workspaceId);
      }
      if (lock.workflowId) {
        release(this.maintenanceWorkflows, lock.workflowId);
      }
      if (lock.runId) this.maintenanceRuns.delete(lock.runId);
    };

    let task: Promise<T>;
    try {
      task = Promise.resolve(fn());
    } catch (err) {
      // fn 同步抛错时也要释放维护锁，否则该工作区 / 工作流会永久处于删除中
      releaseLocks();
      return Promise.reject(err);
    }
    return task.finally(releaseLocks);
  }
}
