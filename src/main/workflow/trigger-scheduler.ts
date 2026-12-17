/**
 * 工作流触发器调度器
 *
 * 每 15 秒扫一次启用的触发器，到点后启动它绑定的工作流。
 *
 * 约定：
 * - 触发时间只按本机时间解释；应用重启后一律「从现在重新计算下一次」，
 *   不补跑关闭期间错过的时刻 —— 否则开机瞬间可能突然连跑好几次。
 * - 先推进下次触发时间、再启动工作流：即使启动过程抛错，也不会在同一分钟
 *   被重复触发。
 * - 运行器按「每个工作流的实例数 / 全局实例数」限制并发；没有名额时进入
 *   待启动队列，等下一个轮询周期重试；超过 30 分钟仍未空出则放弃本次触发。
 * - 单个工作流自身已在运行时，直接跳过本次触发，不排队补跑（定时任务不
 *   需要同一时刻再叠一个相同实例）。
 */

import type { DbContext } from "../db/context";
import { getWorkflowTrigger, listWorkflowIdsForTrigger, listWorkflowTriggers, updateWorkflowTriggerRuntime } from "../db/repositories/triggers";
import { getWorkflow } from "../db/repositories/workflows";
import { nextTriggerFireAt } from "../../shared/trigger-schedule";
import type { WorkflowTrigger } from "../../shared/types";
import {
  RunCapacityError,
  WorkflowBusyError,
  type WorkflowRunner,
} from "./runner";
import { errorMessage } from "../../shared/error";
import { t } from "../i18n";

/** 扫描周期（毫秒） */
const POLL_INTERVAL_MS = 15_000;
/** 工作区 / 全局名额被占用时最多排队等待多久（毫秒）：30 分钟 */
const MAX_BUSY_WAIT_MS = 30 * 60_000;

export interface TriggerScheduler {
  /** 启动轮询；重复调用无副作用 */
  start(): void;
  /** 停止轮询（应用退出时调用） */
  stop(): void;
}

interface TriggerSchedulerDeps {
  runner: WorkflowRunner;
  /** 数据库上下文（由装配层注入，便于脱离主进程单测） */
  ctx: DbContext;
  /** 状态变化推送给渲染进程；窗口未就绪时由 push 层静默丢弃 */
  emit: (trigger: WorkflowTrigger) => void;
}

interface PendingWorkflow {
  triggerId: string;
  workflowId: string;
  /** 等待运行名额的截止时间；超过后放弃本次触发并记录错误 */
  deadlineAt: number;
}

/** 队列键：同一工作流可被多个触发器同时触发，按触发器 + 工作流分别排队 */
function pendingKey(triggerId: string, workflowId: string): string {
  return `${triggerId}\u0000${workflowId}`;
}

export function createTriggerScheduler(
  deps: TriggerSchedulerDeps,
): TriggerScheduler {
  const { ctx } = deps;
  let timer: NodeJS.Timeout | null = null;
  let ticking = false;
  /** 已停止：退出时正在进行的 drain 不能再启动新的工作流 */
  let stopped = false;
  /** `triggerId\0workflowId` → 等待启动的工作流 */
  const pending = new Map<string, PendingWorkflow>();

  /** 写入运行状态并推送，返回最新记录 */
  function patchRuntime(
    trigger: WorkflowTrigger,
    patch: { lastFiredAt?: number; nextFireAt?: number | null },
  ): void {
    const updated = updateWorkflowTriggerRuntime(ctx, trigger.id, patch);
    if (updated) deps.emit(updated);
  }

  /**
   * 到点触发：先推进时间，再把绑定的工作流放进队列。
   * 同步完成，保证同一轮扫描里不会被再次判定为到点。
   */
  function fire(trigger: WorkflowTrigger, now: number): void {
    patchRuntime(trigger, {
      lastFiredAt: now,
      nextFireAt: nextTriggerFireAt(trigger.schedule, now),
    });

    for (const workflowId of listWorkflowIdsForTrigger(ctx, trigger.id)) {
      // 该工作流自己正在跑：本次跳过，不排队补跑
      if (deps.runner.hasActiveRunForWorkflow(workflowId)) continue;
      const key = pendingKey(trigger.id, workflowId);
      if (!pending.has(key)) {
        pending.set(key, {
          triggerId: trigger.id,
          workflowId,
          deadlineAt: now + MAX_BUSY_WAIT_MS,
        });
      }
    }
  }

  /**
   * 尝试启动队列里的工作流。
   * 运行器是异步校验 Agent 安装的，逐个 await 启动，
   * 避免同一工作区的两条工作流同时通过「空闲」检查。
   *
   * attempted 记录本轮 tick 已尝试过的队列项：同一轮里先 drain 旧队列、
   * 扫描新触发后再 drain 一次，避免无容量项在一次 tick 内被重复尝试两次。
   */
  async function drain(attempted: Set<string>): Promise<void> {
    if (pending.size === 0) return;

    for (const [key, item] of [...pending]) {
      // 应用已退出 / 调度器已停止：不再领取新的启动任务
      if (stopped) return;
      if (attempted.has(key)) continue;
      if (!pending.has(key)) continue;
      attempted.add(key);

      /*
       * 排队期间状态可能已经变化：触发器被停用 / 解绑、工作流被删除。
       * 这些情况下不能再“补跑”，否则用户明明已经关掉了定时任务，
       * 工作区一空下来它却自己启动了。
       */
      const trigger = getWorkflowTrigger(ctx, item.triggerId);
      const stillBound = trigger
        ? listWorkflowIdsForTrigger(ctx, item.triggerId).includes(item.workflowId)
        : false;
      if (!trigger?.enabled || !stillBound || !getWorkflow(ctx, item.workflowId)) {
        pending.delete(key);
        continue;
      }

      try {
        await deps.runner.start(item.workflowId, {
          source: "trigger",
          triggerId: item.triggerId,
        });
        pending.delete(key);

        // 成功启动后清掉上一次的失败原因，触发器卡片会立刻恢复
        const cleared = updateWorkflowTriggerRuntime(ctx, item.triggerId, {
          lastError: null,
        });
        if (cleared) deps.emit(cleared);
      } catch (err) {
        const message = errorMessage(err);
        // 用错误类型判断，不依赖文案：文案调整不应改变排队语义
        const noCapacity =
          err instanceof WorkflowBusyError || err instanceof RunCapacityError;

        if (noCapacity) {
          // 按截止时间判断超时，而不是按 drain 调用次数：
          // 同一 tick 两次 drain 不会再让等待时长凭空减半
          if (Date.now() < item.deadlineAt) continue;
          console.error(
            `[trigger] 工作流 ${item.workflowId} 等待运行名额超时，本次触发已放弃`,
          );
          const updated = updateWorkflowTriggerRuntime(ctx, item.triggerId, {
            lastError: t("workflows.trigger.busyTimeout", {
              minutes: Math.round(MAX_BUSY_WAIT_MS / 60_000),
              message,
            }),
          });
          if (updated) deps.emit(updated);
        } else {
          console.error(
            `[trigger] 触发器 ${item.triggerId} 启动工作流 ${item.workflowId} 失败：${message}`,
          );
          // 图校验失败 / 工作流被删 / Agent 未安装等：记到触发器上，页面可见
          const updated = updateWorkflowTriggerRuntime(ctx, item.triggerId, {
            lastError: message,
          });
          if (updated) deps.emit(updated);
        }
        pending.delete(key);
      }
    }
  }

  async function tick(): Promise<void> {
    if (stopped || ticking) return;
    ticking = true;
    try {
      const attempted = new Set<string>();
      // 先把上一轮排队的工作流送出去（工作区可能已经空闲）
      await drain(attempted);

      const now = Date.now();
      for (const trigger of listWorkflowTriggers(ctx)) {
        if (!trigger.enabled) continue;

        // 旧数据 / 异常退出可能缺下次时间：补一个，不补跑
        if (trigger.nextFireAt === null) {
          patchRuntime(trigger, {
            nextFireAt: nextTriggerFireAt(trigger.schedule, now),
          });
          continue;
        }

        if (trigger.nextFireAt > now) continue;
        fire(trigger, now);
      }

      await drain(attempted);
    } finally {
      ticking = false;
    }
  }

  return {
    start(): void {
      if (timer) return;
      stopped = false;

      // 重启后从「现在」重新计算，不追补关闭期间错过的时刻
      const now = Date.now();
      for (const trigger of listWorkflowTriggers(ctx)) {
        const next = trigger.enabled
          ? nextTriggerFireAt(trigger.schedule, now)
          : null;
        if (next !== trigger.nextFireAt) {
          patchRuntime(trigger, { nextFireAt: next });
        }
      }

      const arm = () => {
        timer = setTimeout(() => {
          void tick()
            // 单轮扫描失败不能让整个调度器停摆（例如数据库短暂繁忙）
            .catch((err) => {
              console.error(`[trigger] 扫描触发器失败：${String(err)}`);
            })
            .finally(() => {
              if (timer) arm();
            });
        }, POLL_INTERVAL_MS);
      };
      arm();
    },

    stop(): void {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      pending.clear();
    },
  };
}
