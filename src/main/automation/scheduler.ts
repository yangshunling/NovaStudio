/**
 * 自动化任务轮询执行器
 *
 * 定时检查 pending 任务，按「并发上限」并行拾取执行（默认 3，可在设置-通用里改），
 * 有空位就继续拾取，直到没有 pending 任务或跑满并发。
 *
 * 执行流程：确认执行人 → 创建会话 → 准备运行时 → 记录用户消息 →
 * AgentService.run → 按退出码更新任务状态。
 * 复用对话基础设施，因此事件天然按 sessionId 路由，详情页可实时查看。
 *
 * 关键约定：任务一旦被拾取就必须离开 running —— 成功 → completed，
 * 失败 / 超时 / 启动失败 / 用户停止 → failed。failed 会停留在「执行中」列，
 * 等待用户手动重试；只有 pending 会被自动拾取，因此不会无限重跑。
 * 只有这样才能避免卡片在「执行中」列无限转圈又无法处理。
 *
 * 状态全部收在 createScheduler 的闭包里（与 createAgentService 同一风格），
 * 不用模块级变量 —— 生命周期由调用方通过 start / stop 掌握。
 */

import type { AutomationTask, DigitalEmployee } from "../../shared/types";
import { HEADLESS_PERMISSION_MODE } from "../../shared/permission";
import { errorMessage } from "../../shared/error";
import type { Emit } from "../../shared/contracts/ipc";
import type { AgentService } from "../agents/agent-service";
import { BASE_CHAT_NAME } from "../agents/chat-identity";
import { prepareSessionChatRun } from "../sessions/runtime";
import type { DbContext } from "../db/context";
import { getAutomationTask, listAutomationTasks, updateAutomationTask } from "../db/repositories/automation";
import { getDigitalEmployee } from "../db/repositories/employees";
import { getProject } from "../db/repositories/projects";
import { createSession, setSessionConfigDir, touchSession } from "../db/repositories/sessions";
import { getSetting } from "../db/repositories/settings";
import { t } from "../i18n";

/**
 * 调度器的对外出口，由装配层注入。
 *
 * 与 AgentService 保持一致：本模块不感知 Electron / IPC，注入后可以脱离
 * 窗口单测。flushEvents 单独给一份，是因为任务结束前必须把批量聚合的
 * 流式事件冲掉，否则「完成」会先于最后几条事件到达渲染层。
 */
interface SchedulerTransport {
  emit: Emit;
  flushEvents: () => void;
}

/** 轮询周期的兜底值（毫秒）：设置缺失或非法时使用 */
const DEFAULT_POLL_INTERVAL_MS = 30000;
/** 轮询周期的硬下限（毫秒）：防止设置过短造成性能损耗 */
const MIN_POLL_INTERVAL_MS = 5000;
/** 并发上限的兜底值：设置缺失或非法时使用 */
const DEFAULT_CONCURRENCY = 3;
/** 并发上限的硬上限：防止设置被写入异常值时把机器打爆 */
const MAX_CONCURRENCY = 10;
/** 用户手动停止时写入的错误信息（与执行失败区分开） */
function stoppedError(): string {
  return t("automation.error.stopped");
}

export interface AutomationScheduler {
  /** 启动轮询；重复调用无副作用 */
  start(): void;
  /** 停止轮询并清理定时器（应用退出时调用） */
  stop(): void;
  /** 手动停止一个执行中的任务；返回是否命中（未命中说明任务不在执行中） */
  stopTask(taskId: string): boolean;
  /** 立即执行一次拾取（手动重试后调用，省去等待下一个轮询周期） */
  kick(): void;
}

/** 读取轮询周期：来自设置（秒），非法值回退默认，并夹在硬下限内 */
function pollIntervalMs(ctx: DbContext): number {
  const raw = getSetting(ctx, "automationPollIntervalSec");
  const sec = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(sec) || sec < 1) return DEFAULT_POLL_INTERVAL_MS;
  return Math.max(Math.floor(sec) * 1000, MIN_POLL_INTERVAL_MS);
}

/** 读取并发上限：来自设置，非法值回退默认，并夹在硬上限内 */
function concurrencyLimit(ctx: DbContext): number {
  const raw = getSetting(ctx, "automationConcurrency");
  const n = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_CONCURRENCY;
  return Math.min(Math.floor(n), MAX_CONCURRENCY);
}

/** 基于给定 AgentService 与出口创建一个轮询执行器 */
export function createScheduler(
  agentService: AgentService,
  transport: SchedulerTransport,
  ctx: DbContext,
): AutomationScheduler {
  const { emit, flushEvents } = transport;
  let timer: NodeJS.Timeout | null = null;
  let ticking = false;
  /** 正在执行的任务 id（并发上限据此计算剩余空位） */
  const running = new Set<string>();
  /** 已被用户请求停止的任务 id —— 防止 run 结束后覆写用户已看到的停止状态 */
  const stopping = new Set<string>();
  /** 调度器已停止（应用退出）：不再拾取新任务，准备中的任务也不再启动 Agent */
  let stopped = false;

  /** 更新任务状态并推送变更 */
  function patchTask(
    id: string,
    patch: Parameters<typeof updateAutomationTask>[2],
  ): void {
    updateAutomationTask(ctx, id, patch);
    const task = getAutomationTask(ctx, id);
    if (task) emit("automation:updated", task);
  }

  /**
   * 清理上一个进程遗留的 running 任务。
   * 子进程随应用退出一同结束，所以启动瞬间不可能真的有任务在跑；
   * 不清理的话这些任务会永远停在「执行中」列转圈（既跑不了也停不下来）。
   */
  function recoverStuckTasks(): void {
    for (const task of listAutomationTasks(ctx)) {
      if (task.status !== "running") continue;
      patchTask(task.id, {
        status: "failed",
        error: t("automation.error.appExited"),
        completedAt: Date.now(),
      });
    }
  }

  function tick(): void {
    if (ticking || stopped) return;
    ticking = true;
    try {
      const slots = concurrencyLimit(ctx) - running.size;
      if (slots <= 0) return;

      // listAutomationTasks 是倒序（最新在前），最早的 pending 在末尾，故反转
      const pending = listAutomationTasks(ctx)
        .filter((t) => t.status === "pending")
        .reverse();

      for (const task of pending.slice(0, slots)) void runTask(task);
    } finally {
      ticking = false;
    }
  }

  /** 认领任务并执行：负责运行集的进出与异常兜底（runTask 同步登记，避免重入重复拾取） */
  async function runTask(task: AutomationTask): Promise<void> {
    running.add(task.id);
    try {
      await execute(task);
    } catch (err) {
      // 用户已停止 / 应用退出：状态已由 stopTask 写入或交给下次启动恢复，
      // 不能被异常收尾覆写
      if (!stopping.has(task.id)) {
        // 任何未预期的异常都必须落到 failed，绝不能把任务留在 running。
        // 应用退出时数据库可能已关闭，收尾失败只记录日志。
        try {
          patchTask(task.id, {
            status: "failed",
            error: String(err),
            completedAt: Date.now(),
          });
        } catch {
          console.warn("[automation] 任务收尾失败：", err);
        }
      }
    } finally {
      running.delete(task.id);
      stopping.delete(task.id);
    }
  }

  async function execute(task: AutomationTask): Promise<void> {
    if (stopped || stopping.has(task.id)) return;
    patchTask(task.id, { status: "running", startedAt: Date.now() });

    const project = getProject(ctx, task.projectId);
    if (!project) throw new Error(t("automation.error.projectNotFound"));

    const cwd = agentService.resolveCwd(project.cwd, getSetting(ctx, "defaultCwd"));

    /*
     * 执行人：任务创建时已校验过，但员工可能在排队期间被停用 / 删除，
     * 运行前必须再确认一次，否则会按不存在的员工静默降级。
     */
    let employee: DigitalEmployee | null = null;
    if (task.employeeId) {
      const found = getDigitalEmployee(ctx, task.employeeId);
      if (!found) throw new Error(t("automation.error.employeeMissing"));
      if (!found.enabled) {
        throw new Error(
          t("automation.error.employeeDisabled", { name: found.name }),
        );
      }
      employee = found;
    }

    /*
     * 创建会话（复用对话基础设施），并让详情抽屉能立刻看到原始指令。
     * 来源必须标成 automation：它只服务任务详情，不能出现在会话列表里
     * （listSessions 只取 source = 'chat'）。
     */
    const session = createSession(ctx, 
      task.agentId,
      task.projectId,
      cwd,
      task.prompt.slice(0, 40),
      null,
      "automation",
      employee?.id ?? null,
    );
    patchTask(task.id, { sessionId: session.id });
    touchSession(ctx, session.id, { countDelta: 1 });

    // 与聊天一致：按执行人物化运行时（配置目录 / MCP / 技能 / 系统提示词）
    let run: Awaited<ReturnType<typeof prepareSessionChatRun>>;
    try {
      run = await prepareSessionChatRun(session, employee);
    } catch (err) {
           throw new Error(
        t("automation.error.runtimePrepareFailed", {
          error: errorMessage(err),
        }),
      );
    }
    if (run.configDir) setSessionConfigDir(ctx, session.id, run.configDir);
    if (run.warnings.length > 0) {
      console.warn(
        `[automation] 会话运行时警告：\n${run.warnings.join("\n")}`,
      );
    }

    /*
     * 准备阶段可能持续数秒，期间用户点了停止或应用开始退出：
     * 此时还没有启动 Agent 进程，直接放弃本轮（撤回准备阶段记的消息计数），
     * 绝不能继续调用 agentService.run 浪费一次完整的模型调用。
     */
    if (stopped || stopping.has(task.id)) {
      try {
        touchSession(ctx, session.id, { countDelta: -1 });
      } catch {
        // 退出竞态下数据库可能已关闭，忽略
      }
      return;
    }

    /*
     * 发言者前缀只加在送入 CLI 的上下文里（与聊天入口一致）：
     * 落库与详情页仍是用户原始指令，模型则能明确本次由谁执行。
     */
    const speaker = employee?.name ?? BASE_CHAT_NAME;
    const contextPrompt = task.prompt.startsWith(`@${speaker}`)
      ? task.prompt
      : task.prompt.trim()
        ? `@${speaker} ${task.prompt}`
        : `@${speaker}`;

    const outcome = await agentService.run({
      sessionId: session.id,
      prompt: task.prompt,
      contextPrompt,
      cwd,
      /*
       * 自动化任务无人值守：不等待人工授权，并显式使用 bypassPermissions，
       * 避免 Agent 默认权限调低后工具被静默拒绝、任务「成功」但结果残缺。
       */
      permissionMode: HEADLESS_PERMISSION_MODE,
      interactivePermissions: false,
      employeeId: employee?.id ?? null,
      shouldCancel: () => stopped || stopping.has(task.id),
      ...(run.env ? { env: run.env } : {}),
      ...(run.envRemove ? { envRemove: run.envRemove } : {}),
      extraArgs: run.extraArgs,
      ...(run.systemPrompt
        ? { opts: { systemPrompt: run.systemPrompt } }
        : {}),
    });
    flushEvents();

    // 用户已手动停止：状态在 stopTask 里已落库，这里不再覆写
    if (stopping.has(task.id)) return;

       if (!outcome.ok) {
      throw new Error(outcome.error ?? t("automation.error.runFailed"));
    }

    // 被动中断（非用户发起）同样属于失败，不能留在 running
    if (outcome.aborted) {
      patchTask(task.id, {
        status: "failed",
        error: stoppedError(),
        completedAt: Date.now(),
      });
      return;
    }

    touchSession(ctx, session.id, { countDelta: 1 });
    emit("agent:done", {
      sessionId: session.id,
      exitCode: outcome.exitCode,
      duration: outcome.duration,
    });

    patchTask(
      task.id,
      outcome.exitCode === 0
        ? { status: "completed", completedAt: Date.now() }
 : {
            status: "failed",
            error: t("automation.error.exitCode", { code: outcome.exitCode }),
            completedAt: Date.now(),
          },
    );
  }

  return {
    start(): void {
      if (timer) return;
      stopped = false;
      // 首次启动：先收拾上一个进程留下的 running 任务，再开始轮询
      recoverStuckTasks();
      // 用 setTimeout 逐次重新武装，使轮询周期设置在下一周期即生效
      const arm = () => {
        timer = setTimeout(() => {
          /*
           * 单次轮询异常不能让调度器永久停摆：tick 会访问 DB / Agent 进程，
           * 任一失败都必须记录后继续武装下一轮（否则一次瞬时错误会让所有
           * 自动化任务永远不再被拾取）。
           */
          try {
            tick();
          } catch (err) {
            console.warn("[automation] 轮询失败：", errorMessage(err));
          } finally {
            if (timer) arm();
          }
        }, pollIntervalMs(ctx));
      };
      arm();
    },

    stop(): void {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      // 应用退出时不能只停轮询：正在执行 / 准备中的任务也必须中断，
      // 否则 Electron 退出后子进程会成为孤儿，或准备完成后又拉起新进程。
      for (const taskId of running) {
        stopping.add(taskId);
        const task = getAutomationTask(ctx, taskId);
        if (task?.sessionId) agentService.abort(task.sessionId);
      }
    },

    kick(): void {
      tick();
    },

    stopTask(taskId: string): boolean {
      const task = getAutomationTask(ctx, taskId);
      if (!task || task.status !== "running") return false;

      // 先登记「用户停止」：即使此刻进程刚结束，也不会被覆写成完成
      stopping.add(taskId);
      if (task.sessionId) agentService.abort(task.sessionId);
      patchTask(taskId, {
        status: "failed",
        error: stoppedError(),
        completedAt: Date.now(),
      });
      return true;
    },
  };
}
