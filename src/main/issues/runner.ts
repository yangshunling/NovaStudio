/**
 * Issues 执行器
 *
 * Issues 没有定时调度：只有被用户指派（或创建时直接指派）的 Issue 才会执行。
 * 本模块只负责「执行一个已满足条件的 Issue」以及停止 / 退出中断：
 * - run(issue)：立即执行，不等待、不轮询；
 * - start()：应用启动时清理上次遗留的 running Issue，并补跑已指派但尚未开始的 pending Issue；
 * - stopIssue(id)：手动停止执行中的 Issue；
 * - stop()：应用退出时中断全部执行中的 Issue。
 *
 * 所有执行态都收在 createIssueRunner 闭包里，生命周期由装配层掌握。
 */

import {
  isGeneralAssistantEmployeeId,
  type DigitalEmployee,
  type Issue,
} from "../../shared/types";
import {
  canStopIssue,
  isIssuePickupReady,
} from "../../shared/issue-policy";
import { HEADLESS_PERMISSION_MODE } from "../../shared/permission";
import { errorMessage } from "../../shared/error";
import type { Emit } from "../../shared/contracts/ipc";
import type { AgentService } from "../agents/agent-service";
import { defaultAgentId } from "../agents/default-agent";
import { BASE_CHAT_NAME } from "../agents/chat-identity";
import { prepareSessionChatRun } from "../sessions/runtime";
import type { DbContext } from "../db/context";
import {
  getIssue,
  listIssues,
  listPendingAssignedIssues,
  updateIssue,
} from "../db/repositories/issues";
import { getDigitalEmployee } from "../db/repositories/employees";
import { getProject } from "../db/repositories/projects";
import { createSession, getSession, setSessionConfigDir } from "../db/repositories/sessions";
import { getSetting } from "../db/repositories/settings";
import {
  listPendingIssueComments,
  markIssueCommentsConsumed,
} from "../db/repositories/issue-comments";
import { recordIssueEvent } from "./events";
import { t } from "../i18n";

/**
 * 执行器对外出口，由装配层注入。
 *
 * 与 AgentService 保持一致：本模块不感知 Electron / IPC，注入后可以脱离
 * 窗口单测。flushEvents 单独给一份，是因为 Issue 结束前必须把批量聚合的
 * 流式事件冲掉，否则「完成」会先于最后几条事件到达渲染层。
 */
interface RunnerTransport {
  emit: Emit;
  flushEvents: () => void;
}

/** 用户手动停止时写入的错误信息（与执行失败区分开） */
function stoppedError(): string {
  return t("issues.error.stopped");
}

/** 数字员工 / 通用助手作为事件发起方 */
function agentActor(
  employeeId: string | null,
  employeeName: string | null,
): {
  actorType: "employee" | "system";
  actorId: string | null;
  actorName: string | null;
} {
  if (!employeeId) {
    return { actorType: "system", actorId: null, actorName: null };
  }
  return {
    actorType: "employee",
    actorId: employeeId,
    actorName:
      employeeName ??
      (isGeneralAssistantEmployeeId(employeeId)
        ? t("groups.members.fixedName")
        : null),
  };
}

export interface IssueRunner {
  /** 应用启动：清理残留 running 并补跑已指派的 pending Issue */
  start(): void;
  /** 立即执行一个满足条件的 Issue（非阻塞、防重入） */
  run(issue: Issue): void;
  /** 应用退出：中断全部执行中的 Issue */
  stop(): void;
  /** 手动停止一个执行中的 Issue；返回是否命中 */
  stopIssue(issueId: string): boolean;
}

/** 基于给定 AgentService 与出口创建一个 Issue 执行器 */
export function createIssueRunner(
  agentService: AgentService,
  transport: RunnerTransport,
  ctx: DbContext,
): IssueRunner {
  const { emit, flushEvents } = transport;
  let started = false;
  /** 正在执行的 Issue id（用于停止 / 退出时中断，并避免重复拾取） */
  const running = new Set<string>();
  /** 已被用户请求停止的 Issue id —— 防止 run 结束后覆写用户已看到的停止状态 */
  const stopping = new Set<string>();
  /** 执行器已停止（应用退出）：不再接受新的执行 */
  let stopped = false;

  /** 更新 Issue 状态并推送变更 */
  function patchIssue(
    id: string,
    patch: Parameters<typeof updateIssue>[2],
  ): void {
    updateIssue(ctx, id, patch);
    const issue = getIssue(ctx, id);
    if (issue) emit("issues:updated", issue);
  }

  /**
   * 清理上一个进程遗留的 running Issue。
   * 子进程随应用退出一同结束，所以启动瞬间不可能真的有 Issue 在跑；
   * 不清理的话这些 Issue 会永远停在「执行中」列转圈（既跑不了也停不下来）。
   */
  function recoverStuckIssues(): void {
    for (const issue of listIssues(ctx)) {
      if (issue.status !== "running") continue;
      const error = t("issues.error.appExited");
      patchIssue(issue.id, {
        status: "failed",
        error,
        completedAt: Date.now(),
      });
      recordIssueEvent(ctx, emit, {
        issueId: issue.id,
        type: "failed",
        actorType: "system",
        payload: { error, reason: "appExited" },
      });
    }
  }

  function run(issue: Issue): void {
    if (stopped || !isIssuePickupReady(issue)) return;
    if (running.has(issue.id) || stopping.has(issue.id)) return;
    running.add(issue.id);
    void runIssue(issue);
  }

  /** 执行并兜底：保证 Issue 一旦被认领就一定离开 running */
  async function runIssue(issue: Issue): Promise<void> {
    try {
      await execute(issue);
    } catch (err) {
      // 用户已停止 / 应用退出：状态已由 stopIssue 写入或交给下次启动恢复，
      // 不能被异常收尾覆写
      if (!stopping.has(issue.id)) {
        // 任何未预期的异常都必须落到 failed，绝不能把 Issue 留在 running。
        // 应用退出时数据库可能已关闭，收尾失败只记录日志。
        try {
          const error = errorMessage(err);
          const current = getIssue(ctx, issue.id);
          patchIssue(issue.id, {
            status: "failed",
            error,
            completedAt: Date.now(),
          });
          recordIssueEvent(ctx, emit, {
            issueId: issue.id,
            type: "failed",
            actorType: "system",
            payload: {
              error,
              reason: "runtime",
              ...(current?.sessionId ? { sessionId: current.sessionId } : {}),
            },
          });
        } catch {
          console.warn("[issues] Issue 收尾失败：", err);
        }
      }
    } finally {
      running.delete(issue.id);
      stopping.delete(issue.id);
      /*
       * 停止/删除期间用户可能已把这条 Issue 重新置回待执行（重试、评论、
       * 重新指派）：当时 startIfReady 触发的 run() 被 running/stopping 挡住，
       * 而旧执行从 prepare 返回后看到 stopping 就直接退出了。这里收尾后
       * 补一次拾取，避免 Issue 永远停在 pending 直到重启应用。
       */
      if (!stopped) {
        try {
          const latest = getIssue(ctx, issue.id);
          if (latest && isIssuePickupReady(latest) && !running.has(latest.id)) {
            run(latest);
          }
        } catch (err) {
          console.warn("[issues] 重新拾取 Issue 失败：", err);
        }
      }
    }
  }

  async function execute(issue: Issue): Promise<void> {
    if (stopped || stopping.has(issue.id)) return;

    const project = getProject(ctx, issue.projectId);
    if (!project) throw new Error(t("issues.error.projectNotFound"));

    const cwd = agentService.resolveCwd(project.cwd, getSetting(ctx, "defaultCwd"));

    /*
     * 执行人：通用助手使用 Agent 全局配置，不绑定数字员工；
     * 数字员工在指派时已校验过，但员工可能在排队期间被停用 / 删除，
     * 运行前必须再确认一次，否则会按不存在的员工静默降级。
     */
    let employee: DigitalEmployee | null = null;
    if (!isGeneralAssistantEmployeeId(issue.employeeId)) {
      const found = issue.employeeId
        ? getDigitalEmployee(ctx, issue.employeeId)
        : null;
      if (!found) throw new Error(t("issues.error.employeeMissing"));
      if (!found.enabled) {
        throw new Error(
          t("issues.error.employeeDisabled", { name: found.name }),
        );
      }
      employee = found;
    }

    // 评论触发的继续执行：读取待消费评论，续用原会话上下文
    const pendingComments = listPendingIssueComments(ctx, issue.id);
    const followUp = pendingComments.length > 0;
    const commentText = followUp
      ? pendingComments.map((comment) => comment.content).join("\n\n")
      : null;

    // 开始执行时刷新执行人姓名快照：员工可能改名，历史展示以实际执行时为准
    const startedAt = Date.now();
    patchIssue(issue.id, {
      status: "running",
      startedAt,
      employeeName: employee?.name ?? null,
    });

    /*
     * 续跑（评论触发）优先复用原会话，让 Agent 基于历史上下文继续修改；
     * 首次执行或旧会话不存在时创建新会话。来源固定为 issue，不进入会话列表。
     */
    const existingSession =
      followUp && issue.sessionId ? getSession(ctx, issue.sessionId) : null;
    const session =
      existingSession ??
      createSession(
        ctx,
        issue.agentId,
        issue.projectId,
        cwd,
        (followUp && commentText ? commentText : issue.prompt).slice(0, 40),
        null,
        "issue",
        employee?.id ?? null,
      );
    if (!existingSession) {
      patchIssue(issue.id, { sessionId: session.id });
    }
    recordIssueEvent(ctx, emit, {
      issueId: issue.id,
      type: "started",
      ...agentActor(issue.employeeId, employee?.name ?? null),
      payload: {
        sessionId: session.id,
        ...(followUp
          ? { commentIds: pendingComments.map((comment) => comment.id) }
          : {}),
      },
      createdAt: startedAt,
    });

    // 与聊天一致：按执行人物化运行时（配置目录 / MCP / 技能 / 系统提示词）
    let run: Awaited<ReturnType<typeof prepareSessionChatRun>>;
    try {
      run = await prepareSessionChatRun(session, employee);
    } catch (err) {
      throw new Error(
        t("issues.error.runtimePrepareFailed", {
          error: errorMessage(err),
        }),
      );
    }
    if (run.configDir) setSessionConfigDir(ctx, session.id, run.configDir);
    if (run.warnings.length > 0) {
      console.warn(
        `[issues] 会话运行时警告：\n${run.warnings.join("\n")}`,
      );
    }

    /*
     * 准备阶段可能持续数秒，期间用户点了停止或应用开始退出：
     * 此时还没有启动 Agent 进程，直接放弃本轮，
     * 绝不能继续调用 agentService.run 浪费一次完整的模型调用。
     */
    if (stopped || stopping.has(issue.id)) {
      return;
    }

    /*
     * 发言者前缀只加在送入 CLI 的上下文里（与聊天入口一致）：
     * 落库与详情页仍是用户原始指令，模型则能明确本次由谁执行。
     *
     * 评论续跑：复用原会话时直接发送评论正文（历史上下文由会话续接提供）；
     * 若旧会话缺失退回新会话，则把原任务与评论一并作为本次指令。
     */
    const promptText = followUp
      ? existingSession
        ? (commentText ?? issue.prompt)
        : `${issue.prompt}\n\n${commentText ?? ""}`.trim()
      : issue.prompt;
    const speaker = employee?.name ?? BASE_CHAT_NAME;
    const contextPrompt = promptText.startsWith(`@${speaker}`)
      ? promptText
      : promptText.trim()
        ? `@${speaker} ${promptText}`
        : `@${speaker}`;

    const outcome = await agentService.run({
      sessionId: session.id,
      prompt: promptText,
      contextPrompt,
      cwd,
      /*
       * Issues 无人值守：不等待人工授权，并显式使用 bypassPermissions，
       * 避免 Agent 默认权限调低后工具被静默拒绝、Issue「成功」但结果残缺。
       */
      permissionMode: HEADLESS_PERMISSION_MODE,
      interactivePermissions: false,
      employeeId: employee?.id ?? null,
      // 数字员工运行时定义：执行器 / 模型 / 推理档位跟随员工（空则沿用会话 / 默认 Agent）
      ...(employee
        ? {
            agentId: employee.agentId?.trim() || defaultAgentId(),
            ...(employee.model?.trim() ? { model: employee.model.trim() } : {}),
            ...(employee.reasoningEffort?.trim()
              ? { effort: employee.reasoningEffort.trim() }
              : {}),
          }
        : {}),
      shouldCancel: () => stopped || stopping.has(issue.id),
      ...(run.env ? { env: run.env } : {}),
      extraArgs: run.extraArgs,
      ...(run.systemPrompt
        ? { opts: { systemPrompt: run.systemPrompt } }
        : {}),
    });
    /*
     * 只有运行真正开始并落库了用户消息后才消费评论：准备阶段失败 / 被停止
     * （或运行在落库前被取消）时评论保持未消费，重试会再次带上这条追加
     * 需求，而不是永久丢失。
     */
    if (followUp && outcome.userMessagePersisted) {
      markIssueCommentsConsumed(
        ctx,
        pendingComments.map((comment) => comment.id),
        startedAt,
      );
    }
    flushEvents();

    // 用户已手动停止：状态在 stopIssue 里已落库，这里不再覆写
    if (stopping.has(issue.id)) return;

    if (!outcome.ok) {
      throw new Error(outcome.error ?? t("issues.error.runFailed"));
    }

    const durationMs = Date.now() - startedAt;
    const actor = agentActor(issue.employeeId, employee?.name ?? null);

    // 被动中断（非用户发起）同样属于失败，不能留在 running
    if (outcome.aborted) {
      const error = t("issues.error.aborted");
      patchIssue(issue.id, {
        status: "failed",
        error,
        completedAt: Date.now(),
      });
      recordIssueEvent(ctx, emit, {
        issueId: issue.id,
        type: "failed",
        ...actor,
        payload: {
          error,
          reason: "aborted",
          durationMs,
          sessionId: session.id,
        },
      });
      return;
    }

    emit("agent:done", {
      sessionId: session.id,
      exitCode: outcome.exitCode,
      duration: outcome.duration,
    });

    if (outcome.exitCode === 0) {
      // 执行成功进入「待处理」（待验证），由用户验证通过后才归档为已完成
      patchIssue(issue.id, { status: "review", completedAt: Date.now() });
      recordIssueEvent(ctx, emit, {
        issueId: issue.id,
        type: "completed",
        ...actor,
        payload: {
          exitCode: outcome.exitCode,
          durationMs,
          sessionId: session.id,
        },
      });
      return;
    }

    const error = t("issues.error.exitCode", { code: outcome.exitCode });
    patchIssue(issue.id, {
      status: "failed",
      error,
      completedAt: Date.now(),
    });
    recordIssueEvent(ctx, emit, {
      issueId: issue.id,
      type: "failed",
      ...actor,
      payload: {
        error,
        reason: "exitCode",
        exitCode: outcome.exitCode,
        durationMs,
        sessionId: session.id,
      },
    });
  }

  return {
    start(): void {
      if (started) return;
      started = true;
      stopped = false;
      // 启动恢复：先收拾上一个进程留下的 running Issue，再补跑已指派的 pending Issue
      recoverStuckIssues();
      for (const issue of listPendingAssignedIssues(ctx)) {
        run(issue);
      }
    },

    run,

    stop(): void {
      stopped = true;
      started = false;
      // 应用退出时中断正在执行 / 准备中的 Issue，避免 Electron 退出后子进程成为孤儿，
      // 或准备完成后又拉起新进程。
      for (const issueId of running) {
        stopping.add(issueId);
        const issue = getIssue(ctx, issueId);
        if (issue?.sessionId) agentService.abort(issue.sessionId);
      }
    },

    stopIssue(issueId: string): boolean {
      const issue = getIssue(ctx, issueId);
      if (!issue || !canStopIssue(issue)) return false;

      // 先登记「用户停止」：即使此刻进程刚结束，也不会被覆写成完成
      stopping.add(issueId);
      if (issue.sessionId) agentService.abort(issue.sessionId);
      patchIssue(issueId, {
        status: "failed",
        error: stoppedError(),
        completedAt: Date.now(),
      });
      recordIssueEvent(ctx, emit, {
        issueId,
        type: "stopped",
        actorType: "user",
        payload: { error: stoppedError(), sessionId: issue.sessionId ?? undefined },
      });
      return true;
    },
  };
}
