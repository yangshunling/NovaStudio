/**
 * IPC 注册入口
 *
 * 职责：装配 AgentService，按域注册各 handler，启动自动化轮询。
 * 具体业务逻辑全部在 engine / issues / db，本目录只做「接线」。
 */

import { BrowserWindow } from "electron";
import { getDbContext } from "../db/default-context";
import { getProject } from "../db/repositories/projects";
import { getSession } from "../db/repositories/sessions";
import { updateWorkflowTriggerRuntime } from "../db/repositories/triggers";
import { getWorkflowRun } from "../db/repositories/workflow-runs";
import { createAgentService, type AgentService } from "../agents/agent-service";
import {
  createWorkflowRunner,
  type WorkflowRunner,
} from "../workflow/runner";
import { createIssueRunner, type IssueRunner } from "../issues/runner";
import { createIssueService } from "../issues/service";
import {
  createTerminalManager,
  type TerminalManager,
} from "../terminal/manager";
import {
  createTriggerScheduler,
  type TriggerScheduler,
} from "../workflow/trigger-scheduler";
import { flushEvents, getMainWindow, push, setMainWindow } from "./push";
import { t } from "../i18n";
import { registerAgentHandlers } from "./handlers/agent";
import { registerSessionHandlers } from "./handlers/session";
import { registerGroupHandlers } from "./handlers/group";
import { registerOrgHandlers } from "./handlers/org";
import { registerProjectHandlers } from "./handlers/project";
import { registerSettingsHandlers } from "./handlers/settings";
import { registerDialogHandlers } from "./handlers/dialog";
import { registerFileHandlers } from "./handlers/file";
import { configureWorkspaceWatcher } from "../files/watcher";
import { registerIssueHandlers } from "./handlers/issues";
import { registerTerminalHandlers } from "./handlers/terminal";
import { registerEmployeeHandlers } from "./handlers/employee";
import { registerMcpHandlers } from "./handlers/mcp";
import { registerSkillHandlers } from "./handlers/skill";
import { registerKnowledgeHandlers } from "./handlers/knowledge";
import { registerWorkflowHandlers } from "./handlers/workflow";
import { registerWorkflowRunHandlers } from "./handlers/workflow-run";
import { purgeStaleWorkflowSessionFiles } from "../workflow/cleanup";
import { registerTriggerHandlers } from "./handlers/trigger";
import { registerTodoHandlers } from "./handlers/todo";
import { registerReportHandlers } from "./handlers/report";
import { registerPromptHandlers } from "./handlers/prompt";
import { registerMemoryHandlers } from "./handlers/memory";
import { scheduleMemoryArchive } from "../memory/archive";
import { registerUsageHandlers } from "./handlers/usage";
import { registerGitHandlers } from "./handlers/git";
import { registerUpdaterHandlers } from "./handlers/updater";
import { registerAppHandlers } from "./handlers/app";
import { registerWindowHandlers } from "./handlers/window";
import { registerUnsavedHandlers } from "./handlers/unsaved";
import { appLifecycle } from "../lifecycle";
import { shutdownAllChildProcesses } from "../agents/child-processes";
import {
  dismissPermissionNotification,
  notifyPermissionRequired,
  notifyRunSucceeded,
  notifyWorkflowApprovalRequired,
  notifyWorkflowSucceeded,
} from "../system/notifications";

/** Issue 执行器；由本层（装配层）持有其生命周期 */
let issueRunner: IssueRunner | null = null;

/** 工作流运行器；应用退出时需要中断运行中的节点 */
let workflowRunner: WorkflowRunner | null = null;

/** 定时触发器调度器 */
let triggerScheduler: TriggerScheduler | null = null;

/** Agent 服务实例；应用退出时需要中断所有运行中的会话 */
let agentService: AgentService | null = null;

/** 终端管理器；窗口关闭 / 渲染进程崩溃时需要回收全部 PTY */
let terminalManager: TerminalManager | null = null;

/** 回收全部终端进程（窗口销毁时调用） */
export function stopTerminals(): void {
  terminalManager?.stopAll();
}

/**
 * 窗口关闭 / 渲染进程崩溃：拒绝所有待处理的工具授权询问。
 *
 * 无人应答时 CLI 会一直阻塞，因此必须显式拒绝，让运行继续收尾。
 */
export function denyPendingPermissions(): void {
  attachMainWindow(null);
  agentService?.denyAllPending(
    t("shell.main.ipc.windowClosedDeny"),
    "window-closed",
  );
}

/**
 * 把主进程推送绑定到窗口。
 *
 * macOS 关闭所有窗口后应用仍然存活，重新激活时会创建新窗口，
 * 此时必须重新绑定，否则所有事件推送会发往已销毁的窗口。
 */
export function attachMainWindow(window: BrowserWindow | null): void {
  setMainWindow(window);
}

/**
 * 注册全部 IPC 处理器。
 * 必须在窗口创建之后调用：push 模块需要真实窗口引用，
 * 否则所有事件推送会静默丢弃。
 */
export function initIpcHandlers(window: BrowserWindow): void {
  attachMainWindow(window);
  const ctx = getDbContext();

  const service = createAgentService(push, {
    ctx,
    canAskUser: () => getMainWindow() !== null,
    // 授权询问：窗口在后台时通过系统通知把用户拉回来；前台由界面横幅承接
    onPermissionPrompt: (view) => {
      notifyPermissionRequired({
        requestId: view.requestId,
        sessionId: view.sessionId,
        sessionTitle: getSession(ctx, view.sessionId)?.title ?? "",
        toolName: view.displayName,
        description: view.description,
      });
    },
    // 询问已有结果：关掉对应通知，避免过期提示继续误导用户
    onPermissionSettled: ({ sessionId, requestId }) => {
      dismissPermissionNotification(sessionId, requestId);
    },
    // 聊天 / Issue 运行成功：工作流由下方运行事件统一汇报
    onRunSucceeded: ({ sessionId, source, title, durationMs }) => {
      notifyRunSucceeded({
        source: source === "issue" ? "issue" : "chat",
        title,
        durationMs,
      });
      // 自动归档：聊天与团队群聊会话；异步旁路，任何失败都不影响对话主流程
      if (source === "chat" || source === "group") {
        scheduleMemoryArchive(ctx, sessionId, {
          onChanged: () =>
            push("memory:changed", { at: Date.now(), origin: "archive" }),
          onStatusChange: (building, activeSessions) =>
            push("memory:archiveStatus", { building, activeSessions }),
        });
      }
    },
  });
  agentService = service;

  // 删除工作流 / 工作区前需要查询是否有活跃运行，因此运行器先于 handler 创建
  const runner = createWorkflowRunner({
    service,
    ctx,
    emit: (event) => {
      push("workflow:run:event", event);

      /*
       * 工作流的人机协同点：节点产出后等待审核、整条运行成功收尾。
       * 通知放在事件出口而不是 runner 内部，runner 继续保持不感知 Electron。
       */
      if (event.type === "approval_required") {
        const run = getWorkflowRun(ctx, event.runId);
        notifyWorkflowApprovalRequired({
          workflowName: run?.workflowName ?? "",
          nodeName:
            typeof event.payload.nodeName === "string"
              ? event.payload.nodeName
              : "",
        });
      } else if (
        event.type === "run_finished" &&
        event.payload.status === "succeeded"
      ) {
        notifyWorkflowSucceeded({
          workflowName: getWorkflowRun(ctx, event.runId)?.workflowName ?? "",
        });
      }
    },
    emitAgentEvent: (payload) => push("workflow:run:agentEvent", payload),
    flushEvents,
    // 触发器启动的运行结束后，把结果回写到触发器卡片
    onRunFinished: (run) => {
      if (run.source !== "trigger" || !run.triggerId) return;
      const error =
        run.status === "failed" || run.status === "interrupted"
          ? run.error ?? run.status
          : null;
      const updated = updateWorkflowTriggerRuntime(ctx, run.triggerId, {
        lastError: error,
      });
      if (updated) push("triggers:updated", updated);
    },
  });
  workflowRunner = runner;

  /*
   * 异常退出可能在工作流会话的 CLI 目录里留下 JSONL。工作流运行详情
   * 从 messages 表回放，不需要这些文件，启动时兜底删除。
   */
  void purgeStaleWorkflowSessionFiles(service, ctx).catch((err) => {
    console.warn("[workflow] 清理遗留会话文件失败：", err);
  });

  registerAgentHandlers(service);
  registerSessionHandlers(service);
  registerGroupHandlers(service);
  registerOrgHandlers();
  registerProjectHandlers(service, runner);
  registerSettingsHandlers();
  registerDialogHandlers();
  // 工作区监听与数据库 / IPC 推送解耦：在这里注入项目路径查询与事件出口
  configureWorkspaceWatcher({
    getProjectCwd: (projectId) => getProject(ctx, projectId)?.cwd ?? null,
    emit: (event) => push("workspace:changed", event),
  });
  registerFileHandlers();
  terminalManager = createTerminalManager(push);
  registerTerminalHandlers(terminalManager);
  registerEmployeeHandlers(service, runner);
  registerMcpHandlers();
  registerSkillHandlers();
  registerKnowledgeHandlers();
  registerWorkflowHandlers(service, runner);
  registerWorkflowRunHandlers(service, runner);
  registerTriggerHandlers();
  registerTodoHandlers();
  registerReportHandlers();
  registerPromptHandlers();
  registerMemoryHandlers();
  registerUsageHandlers();
  registerGitHandlers();
  registerUpdaterHandlers();
  registerAppHandlers();
  registerWindowHandlers();
  registerUnsavedHandlers();

  // 执行器与领域服务：handler 只转发；启动时恢复遗留状态并补跑已指派的 Issue
  issueRunner = createIssueRunner(service, { emit: push, flushEvents }, ctx);
  const issueService = createIssueService({
    ctx,
    agentService: service,
    runner: issueRunner,
    emit: push,
  });
  registerIssueHandlers(issueService);
  issueRunner.start();

  // 触发器调度器依赖工作流运行器；启动时会把下次触发时间重算到未来
  triggerScheduler = createTriggerScheduler({
    runner,
    ctx,
    emit: (trigger) => push("triggers:updated", trigger),
  });
  triggerScheduler.start();

  /*
   * 退出清理：在本层创建的资源就地登记，退出主流程不再逐个硬编码。
   * order 决定顺序 —— 先停调度与触发器，再中断运行、回收终端，
   * 最后等 Agent 收尾落库（它可能写 messages / 更新会话引用）。
   */
  appLifecycle.register({ name: "issues", order: 20, run: stopIssues });
  appLifecycle.register({ name: "triggers", order: 30, run: stopTriggers });
  appLifecycle.register({
    name: "workflows",
    order: 40,
    timeoutMs: 15_000,
    run: stopWorkflows,
  });
  appLifecycle.register({ name: "terminals", order: 50, run: stopTerminals });
  appLifecycle.register({
    name: "child-processes",
    order: 70,
    run: shutdownAllChildProcesses,
  });
  appLifecycle.register({
    name: "agents",
    order: 80,
    timeoutMs: 10_000,
    run: stopAgents,
  });
}

/** 是否仍有需要保持全速运行的后台工作（聊天 / Issue / 工作流） */
export function hasActiveBackgroundWork(): boolean {
  return Boolean(
    agentService?.hasRunningSessions() || workflowRunner?.hasActiveRuns(),
  );
}

/** 停止 Issues 执行器（应用退出时中断执行中的 Issue） */
function stopIssues(): void {
  issueRunner?.stop();
  issueRunner = null;
}

/** 中断所有运行中的工作流，并等待节点任务收尾（避免关库后仍在写库） */
async function stopWorkflows(): Promise<void> {
  const runner = workflowRunner;
  workflowRunner = null;
  if (runner) await runner.shutdown();
}

/** 停止触发器轮询（应用退出时调用） */
function stopTriggers(): void {
  triggerScheduler?.stop();
  triggerScheduler = null;
}

/**
 * 中断聊天 / 自动化等所有运行中的 Agent 会话（应用退出时调用）。
 * 返回 Promise：调用方必须在关库前 await，保证消息落库完成。
 */
async function stopAgents(): Promise<void> {
  const service = agentService;
  agentService = null;
  if (service) await service.shutdown();
}
