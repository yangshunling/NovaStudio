/**
 * Agent 服务 —— 会话与运行的唯一编排入口
 *
 * 把原先集中在一个大文件里的三类逻辑收拢到一处：
 * 1. 运行编排：启动 provider → 转发事件 → 规范化会话引用 → 落库
 * 2. 历史回放：带 LRU 缓存，缓存键与失效判断完全交给 provider
 * 3. 会话侧数据释放：删会话 / 删项目 / 重试任务共用同一套逻辑
 *
 * 本模块不感知 Electron 与 IPC —— 事件通过构造时注入的 emit 送出，
 * 因此可以脱离窗口独立测试。
 */

import { existsSync } from "fs";
import { randomUUID } from "crypto";
import type {
  AgentEvent,
  DisplayReference,
  InputImage,
  Message,
  Session,
  SessionOptions,
  SessionSource,
} from "../../shared/types";
import { DEFAULT_SETTINGS } from "../../shared/types";
import { appendEvent } from "../../shared/agent-events";
import type { AgentInfo } from "../../shared/contracts/agent";
import type { Emit } from "../../shared/contracts/ipc";
import { notifyActivityChanged } from "../lifecycle/activity";
import { getProvider, listProviders } from "../agents/registry";
import { isResumeFailure } from "../agents/resume-error";
import type { AgentInvocationInfo, RunSession } from "../agents/types";
import type {
  PermissionPromptDecision,
  PermissionPromptRequest,
  PermissionPromptResolved,
  PermissionPromptView,
  PermissionResolvedReason,
  PermissionRespondResult,
} from "../../shared/permission-prompt";
import type { DbContext } from "../db/context";
import { clearAgentSessionId, getSession, hasSessionMessages, importSessionMessages, isSessionHistoryComplete, listSessionIdsByProject, markSessionHistoryComplete, readSessionMessages, readSessionMessagesPage, saveSessionMessage, saveSessionMessageAsync, updateAgentSessionId } from "../db/repositories/sessions";
import { getSetting } from "../db/repositories/settings";
import { recordUsageEvent } from "../db/repositories/usage";
import { externalizeImageEvents } from "../attachments/store";
import { errorMessage } from "../../shared/error";
import { t } from "../i18n";

/** 历史缓存容量上限（超出后淘汰最久未使用的条目） */
const HISTORY_CACHE_LIMIT = 32;

/** 退出时等待运行收尾的上限：超时后仍然退出，避免应用关不掉 */
const SHUTDOWN_TIMEOUT_MS = 5000;

/** 单次运行超时（毫秒）：来自设置里的分钟数，非法值回退默认 */
function resolveTimeoutMs(ctx: DbContext): number {
  const raw = getSetting(ctx, "agentTimeoutMinutes");
  const minutes = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return DEFAULT_SETTINGS.agentTimeoutMinutes * 60_000;
  }
  // 向下取整会把 0.5 分钟变成 0ms（立即超时）；这里至少保留 1 分钟
  return Math.max(1, Math.round(minutes)) * 60_000;
}

interface RunParams {
  sessionId: string;
  prompt: string;
  /**
   * 聊天里展示的正文；缺省等于 prompt。
   * 引用说明只存在于 prompt 中，不写进用户可见的历史。
   */
  displayPrompt?: string;
  /** 引用标签：只落库供界面渲染成块，不送给 Agent */
  displayReferences?: DisplayReference[];
  /** 随本轮消息发送的图片；落库与送入 CLI 使用同一份数据 */
  images?: InputImage[];
  /**
   * 实际送入 CLI 上下文的文本；缺省等于 prompt。
   *
   * 同一会话由多位员工共享一份 CLI 上下文，历史里的消息本身没有发言者标记。
   * 聊天入口会在正文前加上「@回答者」再作为 contextPrompt 传入，而落库 / 界面
   * 展示仍使用原始 prompt，避免把上下文标记写进用户可见的历史。
   */
  contextPrompt?: string;
  cwd: string;
  opts?: SessionOptions;
  /** 子进程追加环境变量（工作流节点的独立配置目录等） */
  env?: Record<string, string>;
  /** 子进程需要剔除的环境变量（避免宿主环境污染隔离配置） */
  envRemove?: string[];
  /** provider 额外命令行参数（工作流节点的 MCP / 会话持久化等） */
  extraArgs?: string[];
  /**
   * 本轮权限模式覆盖（settings 命名）。
   *
   * 缺省时按「会话快照 → provider 本机默认」解析；聊天发送不需要传，
   * 会话工具栏已经把选择写进会话记录。工作流 / 自动化显式传
   * `bypassPermissions`，避免无人值守时工具被静默拒绝。
   */
  permissionMode?: string;
  /**
   * 本轮模型覆盖（完整模型 ID）。
   *
   * 缺省时取会话记录里的选择；两者都没有则不传 `--model`，
   * 沿用 CLI 本机配置的默认模型。
   */
  model?: string;
  /**
   * 本轮是否把工具授权询问交给宿主（弹出允许 / 拒绝）。
   *
   * 只有聊天入口传 true；工作流与自动化是无人值守运行，保持 false，
   * CLI 按自己的权限规则处理，不会等待界面。
   */
  interactivePermissions?: boolean;
  /**
   * 本轮是否把用户消息写入历史。
   * 重试已有轮次时传 false：原用户消息已经落库，避免历史里出现两条相同提问。
   */
  recordUserMessage?: boolean;
  /**
   * 渲染层为本次用户消息生成的乐观消息 id。
   *
   * 落库时优先沿用该 id（trim 后非空且长度不超过 128 才采用，否则回退
   * randomUUID()），让数据库记录与前端内存消息 id 一致，分页游标 / 重试 /
   * 合并去重时不会失配。
   */
  userMessageId?: string;
  /** 本轮回答者：数字员工 id；null / 缺省表示走 Agent 全局配置 */
  employeeId?: string | null;
  /** 宿主侧旁路监听：除推送到渲染层外，引擎也需要实时拿到事件 */
  onEvent?: (event: AgentEvent) => void;
  /**
   * 用户消息落库后回调消息 id。
   * 工作流用它把「本轮起点」立即写进调用记录，运行中查看详情时才能正确切分轮次。
   */
  onUserMessage?: (messageId: string) => void;
  /** 子进程启动前拿到精确调用信息（运行产物审计用） */
  onInvocation?: (info: AgentInvocationInfo) => void;
  /**
   * 宿主在启动前询问是否已取消。
   *
   * 用于覆盖「运行时准备」阶段的停止请求：此时还没有 RunSession 可中断，
   * 由调用方（聊天入口）维护取消标记，这里在落用户消息前最后一刻检查。
   */
  shouldCancel?: () => boolean;
}

export interface RunOutcome {
  ok: boolean;
  exitCode: number;
  duration: number;
  /** 被用户中断：不记为完成，也不推送 done */
  aborted: boolean;
  /**
   * 启动前被取消：没有落用户消息、没有拉起进程。
   * 调用方应回滚会话计数并推送 aborted，而不是当作失败。
   */
  canceled?: boolean;
  error?: string;
  /** 本轮落库的用户消息 id；会话不存在等早期失败时为空 */
  userMessageId?: string;
  /**
   * 用户消息是否已经真正写入 messages 表。
   * 失败收尾时宿主据此决定是否回滚会话计数：已落库则不能减，否则计数会失真。
   */
  userMessagePersisted?: boolean;
  /** 本轮落库的 assistant 消息 id；没有可保存内容时为空 */
  assistantMessageId?: string;
  /**
   * 本轮最终正文（来自权威 message_end 块）。
   * 工作流用它把产物精确归属到当前轮，避免多轮共用会话时拿到上一轮结果。
   */
  assistantText?: string;
  /**
   * 本轮的 --resume 失效（CLI 找不到旧会话）。
   * 工作流修改轮据此明确失败，而不是把「没接上上下文」当成一次成功修改。
   */
  resumeFailed?: boolean;
}

export interface AgentService {
  /** 全部 Agent 的 manifest + 运行时检测结果 + 本机配置位置 */
  listAgentInfos(): Promise<AgentInfo[]>;
  /** 解析工作目录：取第一个存在的候选，否则回退主进程目录 */
  resolveCwd(...candidates: (string | undefined | null)[]): string;
  /** 执行一次对话（新建或恢复由会话已存的引用 + provider 能力决定） */
  run(params: RunParams): Promise<RunOutcome>;
  /** 中断指定会话；返回是否确实有运行中的会话 */
  abort(sessionId: string): boolean;
  /** 指定会话是否仍有运行中的 Agent 进程（含尚未完成落库的收尾阶段） */
  isRunning(sessionId: string): boolean;
  /** 是否还有任意会话在运行（供窗口后台节流开关判断） */
  hasRunningSessions(): boolean;
  /**
   * 是否有正在运行的会话使用该数字员工。
   *
   * 会话的 employee_id 会被「下一轮回答者」覆盖，运行中切走后就不再指向
   * 本轮员工，因此不能用绑定关系判断「谁在运行」，必须按运行快照判断。
   */
  isEmployeeInUse(employeeId: string): boolean;
  /** 取会话元数据 + 回放历史 */
  getSessionWithHistory(sessionId: string): Promise<Session | null>;
  /**
   * 分页取会话历史：只解析最近 N 条，更早的按 before 游标继续取。
   * 用于打开长会话时避免一次性 JSON.parse 全部消息。
   */
  getSessionPage(
    sessionId: string,
    input: { limit: number; beforeTimestamp?: number; beforeMessageId?: string },
  ): Promise<Session | null>;
  /**
   * 中断该会话、等待运行收尾，再清理其 CLI 侧数据与缓存。
   * 必须先等运行结束再删数据库行，否则运行收尾写入 messages 会触发外键错误。
   */
  releaseSession(sessionId: string): Promise<void>;
  /** 中断并清理某项目下所有会话的 CLI 侧数据与缓存 */
  releaseProject(projectId: string): Promise<void>;
  /**
   * 应用退出：中断全部运行中的会话，并等待它们完成落库收尾。
   * 必须在关库之前 await，否则最后一条 assistant 消息可能写不进去。
   */
  shutdown(): Promise<void>;
  /** 回答一次工具授权询问；请求已失效时返回 ok:false */
  respondPermission(
    sessionId: string,
    requestId: string,
    decision: PermissionPromptDecision,
  ): PermissionRespondResult;
  /** 渲染层重载后补齐仍待处理的询问 */
  listPendingPermissions(): PermissionPromptView[];
  /** 窗口关闭 / 渲染进程崩溃：所有待处理询问一律拒绝，避免运行永久挂起 */
  denyAllPending(message: string, reason: PermissionResolvedReason): void;
}

/**
 * 取事件流里最后一段非空正文。
 *
 * message_end 已在 appendEvent 里收敛成普通 text 块，因此这里直接倒序找 text。
 * 工作流多轮共用同一个会话时，返回值只代表「本轮」的最终正文。
 */
function lastAssistantText(content: AgentEvent[]): string {
  for (let i = content.length - 1; i >= 0; i -= 1) {
    const event = content[i];
    if (event.type !== "text") continue;
    const text = event.content.trim();
    if (text) return text;
  }
  return "";
}

/**
 * 运行异常收尾时，把仍处于 running 的子代理标记为 stopped。
 *
 * 正常收到 task_notification 的子代理会有终态；用户中断 / 超时 / 进程异常退出时
 * CLI 可能来不及发通知，如果不补，历史里委派卡片会永远停在“进行中”。
 */
function markRunningSubagentsStopped(content: AgentEvent[]): AgentEvent[] {
  const latestStatus = new Map<
    string,
    Extract<AgentEvent, { type: "subagent_status" }>
  >();
  const calls = new Map<string, boolean>();

  for (const event of content) {
    if (
      event.type === "tool_call" &&
      event.callId &&
      (event.kind === "subagent" || /^(agent|task)$/i.test(event.name))
    ) {
      if (!calls.has(event.callId)) calls.set(event.callId, false);
    } else if (
      event.type === "tool_result" &&
      event.callId &&
      calls.has(event.callId)
    ) {
      calls.set(event.callId, true);
    } else if (event.type === "subagent_status") {
      const key =
        event.callId ?? (event.agentId ? `agent:${event.agentId}` : undefined);
      if (key) latestStatus.set(key, event);
    }
  }

  const updates: AgentEvent[] = [];
  const coveredCalls = new Set<string>();
  for (const event of latestStatus.values()) {
    if (event.callId) coveredCalls.add(event.callId);
    if (event.status !== "running") continue;
    updates.push({
      type: "subagent_status",
      ...(event.callId ? { callId: event.callId } : {}),
      ...(event.agentId ? { agentId: event.agentId } : {}),
      status: "stopped",
      ...(event.subagentType ? { subagentType: event.subagentType } : {}),
      ...(event.description ? { description: event.description } : {}),
      ...(event.model ? { model: event.model } : {}),
    });
  }
  for (const [callId, hasResult] of calls) {
    if (coveredCalls.has(callId) || hasResult) continue;
    updates.push({ type: "subagent_status", callId, status: "stopped" });
  }
  return updates;
}

/** 服务运行选项（IPC 层注入，便于脱离窗口测试） */
interface AgentServiceOptions {
  /** 数据库上下文（由装配层注入，便于脱离主进程单测） */
  ctx: DbContext;
  /** 当前是否有可用的渲染窗口；没有则立即拒绝授权，避免无人应答 */
  canAskUser?: () => boolean;
  /**
   * 授权询问已登记并推给渲染层。
   * 装配层用它发送系统通知；本模块保持不感知 Electron。
   */
  onPermissionPrompt?: (view: PermissionPromptView) => void;
  /**
   * 授权询问已有结果（回答 / 超时 / 取消 / 运行结束）。
   * 装配层用它关闭对应的系统通知，避免「已经处理完还在提示等待授权」。
   */
  onPermissionSettled?: (input: {
    sessionId: string;
    requestId: string;
  }) => void;
  /**
   * 一次运行成功收尾（退出码 0 且未被用户中断）。
   * 工作流节点不在本回调里汇报：整条工作流完成由运行器统一通知。
   */
  onRunSucceeded?: (info: {
    sessionId: string;
    source: Exclude<SessionSource, "workflow">;
    title: string;
    durationMs: number;
  }) => void;
}

/** 授权询问等待上限：超过后自动拒绝，让模型继续收尾 */
const PERMISSION_PROMPT_TIMEOUT_MS = 5 * 60_000;

interface PendingPermission {
  sessionId: string;
  request: PermissionPromptRequest;
  timer: NodeJS.Timeout;
  expiresAt: number;
}

export function createAgentService(
  emit: Emit,
  options: AgentServiceOptions,
): AgentService {
  const { ctx } = options;
  /** 并发运行表：sessionId → 运行句柄。仅在 run() 的 finally 中移除 */
  const running = new Map<string, RunSession>();
  /**
   * 准备阶段占位：sessionId → 取消标记。
   *
   * run() 在检查并发与登记 running 之间还有多处 await（历史导入、
   * 图片落盘）。若这段窗口不算「会话忙」，并发调用会双双通过检查，
   * abort() / shutdown() / waitForIdle() 也找不到可中断的对象。
   * 进入 run() 时同步占位，交给 running 之前再移除。
   */
  const preparing = new Map<string, { canceled: boolean }>();
  const isBusy = (sessionId: string): boolean =>
    running.has(sessionId) || preparing.has(sessionId);
  /**
   * 待回答的工具授权询问。
   *
   * 键用 `sessionId + requestId` 复合，避免不同会话的 uuid 碰撞；
   * 请求不落库，进程退出 / 会话删除后即失效。
   */
  const pendingPermissions = new Map<string, PendingPermission>();
  const permissionKey = (sessionId: string, requestId: string) =>
    `${sessionId}\u0000${requestId}`;

  const permissionView = (pending: PendingPermission): PermissionPromptView => ({
    ...pending.request,
    sessionId: pending.sessionId,
    createdAt: pending.expiresAt - PERMISSION_PROMPT_TIMEOUT_MS,
    expiresAt: pending.expiresAt,
  });

  const emitResolved = (
    sessionId: string,
    requestId: string,
    reason: PermissionResolvedReason,
    behavior?: "allow" | "deny",
  ): void => {
    const payload: PermissionPromptResolved = {
      sessionId,
      requestId,
      reason,
      ...(behavior ? { behavior } : {}),
    };
    emit("agent:permission:resolved", payload);
    // 宿主动作（关闭系统通知等）：失败不能阻塞授权状态同步
    try {
      options.onPermissionSettled?.({ sessionId, requestId });
    } catch (err) {
      console.warn("[agent] 授权结束通知回调失败：", err);
    }
  };

  /**
   * 移除一条待处理询问。
   * decision 为 null 表示不写回（CLI 已取消 / 进程已结束）。
   */
  const settlePermission = (
    sessionId: string,
    requestId: string,
    decision: PermissionPromptDecision | null,
    reason: PermissionResolvedReason,
  ): boolean => {
    const key = permissionKey(sessionId, requestId);
    const pending = pendingPermissions.get(key);
    if (!pending) return false;
    pendingPermissions.delete(key);
    clearTimeout(pending.timer);
    if (decision) {
      running.get(sessionId)?.respondPermission?.(requestId, decision);
    }
    emitResolved(sessionId, requestId, reason, decision?.behavior);
    return true;
  };

  /** 清掉某会话的全部待处理询问（中断 / 删除 / 运行收尾） */
  const clearSessionPermissions = (
    sessionId: string,
    reason: PermissionResolvedReason,
    message = t("agents.permission.runEnded"),
  ): void => {
    for (const [key, pending] of [...pendingPermissions]) {
      if (pending.sessionId !== sessionId) continue;
      pendingPermissions.delete(key);
      clearTimeout(pending.timer);
      running.get(sessionId)?.respondPermission?.(pending.request.requestId, {
        behavior: "deny",
        message,
        interrupt: false,
      });
      emitResolved(sessionId, pending.request.requestId, reason, "deny");
    }
  };
  /**
   * 运行快照：sessionId → 本轮实际使用的员工 id（null 表示通用助手）。
   *
   * 会话绑定可能在运行中被改成「下一轮回答者」，这里单独记录本轮的真实归属，
   * 删除员工 / 诊断时才有可靠依据。与 running 同生共死。
   */
  const runningEmployees = new Map<string, string | null>();

  /** 历史缓存：provider + 配置目录 + 会话引用 → { 版本, 消息 } */
  const historyCache = new Map<string, { version: string; messages: Message[] }>();

  /** 缓存键必须区分 configDir：同一引用在隔离配置目录下指向不同文件 */
  function historyKey(session: Session): string | null {
    if (!session.agentSessionId) return null;
    return `${session.agentId}\u0000${session.configDir ?? ""}\u0000${session.agentSessionId}`;
  }

  /**
   * 带缓存的历史回放。
   * 先问版本号（廉价），命中即返回；未命中才真正读取，再按 provider 给的版本号入缓存。
   */
  async function readHistoryCached(session: Session): Promise<Message[]> {
    const provider = getProvider(session.agentId);
    const ref = session.agentSessionId;
    if (!provider || !ref) return [];

    const key = historyKey(session);
    if (!key) return [];

    const historyCtx = {
      cwd: session.cwd,
      configDir: session.configDir ?? null,
    };
    const version = await provider.historyVersion(ref, historyCtx);

    if (version !== null) {
      const cached = historyCache.get(key);
      if (cached && cached.version === version) {
        // LRU：命中后重新插入，使其成为"最近使用"
        historyCache.delete(key);
        historyCache.set(key, cached);
        return cached.messages;
      }
    }

    const messages = await provider.readHistory(ref, historyCtx);

    if (version !== null) {
      historyCache.set(key, { version, messages });
      while (historyCache.size > HISTORY_CACHE_LIMIT) {
        const oldest = historyCache.keys().next().value;
        if (oldest === undefined) break;
        historyCache.delete(oldest);
      }
    }
    return messages;
  }

  /**
   * 给本地已落库的旧消息补齐 diff 行号。
   *
   * lineStarts 是后加的字段：在此之前落库的 tool_call 没有行号，而历史展示
   * 优先读数据库，于是老会话的 diff 永远拿不到行号。provider 回放能算出这些
   * 行号（Claude 会话文件里有 originalFile / structuredPatch），这里按 callId
   * 合并回去 —— 只补缺失，不覆盖已有值。
   *
   * 没有「写文件类调用缺行号」时直接返回，避免为每一次打开会话都回放。
   */
  async function backfillLineStarts(session: Session, messages: Message[]): Promise<Message[]> {
    const missing = messages.some((message) =>
      message.content.some(
        (event) => event.type === "tool_call" && event.kind === "write" && !event.lineStarts,
      ),
    );
    if (!missing) return messages;

    const replayed = await readHistoryCached(session);
    if (replayed.length === 0) return messages;

    const byCall = new Map<string, number[]>();
    for (const message of replayed) {
      for (const event of message.content) {
        if (event.type === "tool_call" && event.callId && event.lineStarts) {
          byCall.set(event.callId, event.lineStarts);
        }
      }
    }
    if (byCall.size === 0) return messages;

    for (const message of messages) {
      for (const event of message.content) {
        if (event.type !== "tool_call" || event.lineStarts || !event.callId) continue;
        const starts = byCall.get(event.callId);
        if (starts) event.lineStarts = starts;
      }
    }
    return messages;
  }

  /**
   * 给本地已落库的旧消息补齐子代理委派元数据。
   *
   * 旧版本把 Agent 调用当成普通 tool_call + tool_result 落库，缺少
   * subagent_status（模型、状态、结果摘要），详情也无法按 agentId 加载；
   * 旧回放还可能把 <task-notification> 当成用户气泡。这里按 provider 回放
   * 补齐状态块，并过滤掉通知气泡 —— 只补缺失，不覆盖已有状态。
   */
  async function backfillSubagents(session: Session, messages: Message[]): Promise<Message[]> {
    const filtered = messages.filter((message) => {
      if (message.role !== "user" || message.content.length !== 1) return true;
      const event = message.content[0];
      return !(
        event.type === "text" &&
        event.content.trim().startsWith("<task-notification>")
      );
    });

    const isSubagentCall = (event: AgentEvent): boolean =>
      event.type === "tool_call" &&
      (event.kind === "subagent" || /^(agent|task)$/i.test(event.name));

    const needsBackfill = filtered.some((message) =>
      message.content.some((event) => {
        if (!isSubagentCall(event) || event.type !== "tool_call" || !event.callId) {
          return false;
        }
        return !message.content.some(
          (item) =>
            item.type === "subagent_status" && item.callId === event.callId,
        );
      }),
    );
    if (!needsBackfill) return filtered;

    const replayed = await readHistoryCached(session);
    if (replayed.length === 0) return filtered;

    const statusByCall = new Map<string, AgentEvent[]>();
    const callMeta = new Map<string, { target: string }>();
    for (const message of replayed) {
      for (const event of message.content) {
        if (
          event.type === "tool_call" &&
          event.callId &&
          (event.kind === "subagent" || /^(agent|task)$/i.test(event.name))
        ) {
          callMeta.set(event.callId, { target: event.target });
        } else if (event.type === "subagent_status" && event.callId) {
          const list = statusByCall.get(event.callId) ?? [];
          list.push(event);
          statusByCall.set(event.callId, list);
        }
      }
    }
    if (statusByCall.size === 0 && callMeta.size === 0) return filtered;

    for (const message of filtered) {
      for (const event of message.content) {
        if (!isSubagentCall(event) || event.type !== "tool_call" || !event.callId) {
          continue;
        }
        const meta = callMeta.get(event.callId);
        if (meta) {
          event.kind = "subagent";
          if (!event.target && meta.target) event.target = meta.target;
        }
        const already = message.content.some(
          (item) =>
            item.type === "subagent_status" && item.callId === event.callId,
        );
        if (already) continue;
        const statuses = statusByCall.get(event.callId);
        if (statuses?.length) message.content.push(...statuses);
      }
    }
    return filtered;
  }

  /** 释放单个会话的 CLI 侧数据；是否清理由 provider 的能力声明决定 */
  async function dropSessionArtifacts(sessionId: string): Promise<void> {
    const session = getSession(ctx, sessionId);
    if (!session) return;
    const ref = session.agentSessionId;
    if (!ref) return;

    const provider = getProvider(session.agentId);
    if (provider?.manifest.capabilities.sessionCleanup) {
      await provider.deleteSession(ref, {
        cwd: session.cwd,
        configDir: session.configDir ?? null,
      });
    }
    const key = historyKey(session);
    if (key) historyCache.delete(key);
  }

  /**
   * 等待某个会话的运行完全收尾（含消息落库）。
   *
   * run() 在写库完成后才从 running 表移除记录，因此这里是可靠的同步点。
   * 超时后仍继续清理：极端情况下宁可清理失败，也不能让删除操作永远挂起。
   */
  async function waitForIdle(sessionId: string, timeoutMs = 5000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (isBusy(sessionId) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (isBusy(sessionId)) {
      console.warn(`[agent] 会话 ${sessionId} 未在 ${timeoutMs}ms 内结束，继续清理`);
    }
  }

  /** 请求中断某会话：准备阶段置取消标记，运行阶段直接 abort 进程 */
  function requestAbort(sessionId: string): boolean {
    const gate = preparing.get(sessionId);
    if (gate) {
      gate.canceled = true;
      return true;
    }
    const runSession = running.get(sessionId);
    if (!runSession) return false;
    // 中断前先清掉待授权询问：进程即将被杀，界面不应继续等待
    clearSessionPermissions(sessionId, "aborted", t("agents.permission.runAborted"));
    // 不在此处移除表项：由 run() 的 finally 统一清理，
    // 这样 run() 才能读到 runSession.aborted 来判断是否被中断
    runSession.abort();
    return true;
  }

  return {
    async listAgentInfos(): Promise<AgentInfo[]> {
      const providers = listProviders();
      const statuses = await Promise.all(
        providers.map((p) => p.detect().catch(() => ({ installed: false }))),
      );
      return providers.map((p, i) => {
        const config = p.configInfo?.() ?? {
          configPath: null,
          configExists: false,
        };
        return {
          ...p.manifest,
          status: statuses[i],
          ...config,
        };
      });
    },

    resolveCwd(...candidates) {
      const raw = candidates.find((c) => c);
      if (raw && existsSync(raw)) return raw;
      return process.cwd();
    },

    async run(params: RunParams): Promise<RunOutcome> {
      const {
        sessionId,
        prompt,
        images,
        contextPrompt = prompt,
        cwd,
        opts,
        env,
        envRemove,
        extraArgs,
        onEvent,
        onInvocation,
      } = params;
      const failed = (error: string): RunOutcome => ({
        ok: false,
        exitCode: -1,
        duration: 0,
        aborted: false,
        error,
      });

      const session = getSession(ctx, sessionId);
      if (!session) return failed(t("agents.error.sessionNotFound", { sessionId }));

      // 同一会话只允许一个运行：running / preparing 表按 sessionId 存放句柄，
      // 并发进入会互相覆盖，中断 / 状态判断都会错乱。
      if (isBusy(sessionId)) {
        return failed(t("agents.error.sessionBusy"));
      }

      const provider = getProvider(session.agentId);
      if (!provider) return failed(t("agents.error.unknownAgent", { agentId: session.agentId }));

      /*
       * 同步占位：从下面的第一个 await 开始，直到 provider.start 返回把
       * 句柄写进 running 之前，这段准备窗口也必须算「会话忙」。
       */
      const gate = { canceled: false };
      preparing.set(sessionId, gate);
      runningEmployees.set(sessionId, params.employeeId ?? null);
      notifyActivityChanged();

      try {
      /*
       * 权限模式解析顺序：调用方显式覆盖 → 会话快照 → Agent 本机默认。
       * 工作流 / 自动化会话没有工具栏，落库的 permission_mode 为 NULL，
       * 因此会跟随 Agent 配置，而不是固定吃数据库默认值。
       */
      const permissionMode =
        params.permissionMode ??
        session.permissionMode ??
        provider.defaultPermissionMode?.();

      /*
       * 模型解析顺序：调用方显式覆盖 → 会话记录 → 不传。
       * 不传时由 CLI 读取本机 settings.json，保持「改全局默认影响未显式
       * 选过模型的会话」这一预期。
       */
      const model = params.model?.trim() || session.model?.trim() || undefined;

      // 能力驱动：不支持多轮的 provider 永远按新会话发起
      const canResume =
        provider.manifest.capabilities.resume && !!session.agentSessionId;
      const sessionRef = canResume ? session.agentSessionId : null;

      // 用对象持有闭包内的赋值，避免被控制流分析误判为恒 null
      const captured: { rawId: string | null } = { rawId: null };

      /*
       * 升级兼容：旧会话的历史只存在于 CLI 侧，本地 messages 表是空的。
       * 如果直接开始写新消息，后续 getSessionWithHistory 只会返回新消息，
       * 旧对话在界面上会“消失”。因此在第一次运行前把 CLI 历史导入本地。
       */
      if (
        !hasSessionMessages(ctx, sessionId) &&
        !isSessionHistoryComplete(ctx, sessionId) &&
        session.agentSessionId
      ) {
        const history = await readHistoryCached(session);
        if (history.length > 0) {
          // CLI 回放里可能带 base64 图片：导入前同样转成附件 ref
          const persisted = await Promise.all(
            history.map(async (message) => ({
              ...message,
              content: await externalizeImageEvents(sessionId, message.content),
            })),
          );
          importSessionMessages(ctx, sessionId, persisted);
        }
      }

      /*
       * 历史导入期间用户可能点了停止（abort 会置 gate.canceled），
       * 宿主也可能通过 shouldCancel 告知取消。此时尚未落用户消息，
       * 取消是干净的无副作用退出。
       */
      if (gate.canceled || params.shouldCancel?.()) {
        return {
          ok: true,
          exitCode: -1,
          duration: 0,
          aborted: true,
          canceled: true,
        };
      }

      /*
       * 持久化用户消息：在运行前落库，确保即使运行失败也能看到原始指令。
       *
       * 落库内容与送入 CLI 的 prompt 分开：正文用 displayPrompt（缺省回退
       * 到 prompt），引用说明单独存成 reference 事件，界面渲染成块状引用，
       * 不再把「请读取…@path」这类长指令原样展示给用户。
       */
      const visiblePrompt =
        params.displayPrompt !== undefined ? params.displayPrompt : prompt;
      /*
       * 沿用渲染层的乐观消息 id：仅接受 trim 后非空且长度受限的值，
       * 避免空白 / 超长 id 进入数据库；其余情况回退随机生成。
       */
      const providedUserId =
        typeof params.userMessageId === "string"
          ? params.userMessageId.trim()
          : "";
      const userMsg: Message = {
        id:
          providedUserId && providedUserId.length <= 128
            ? providedUserId
            : randomUUID(),
        role: "user",
        content: [
          ...(params.displayReferences ?? []).map(
            (reference): AgentEvent => ({ type: "reference", ...reference }),
          ),
          ...(images ?? []).map(
            (image): AgentEvent => ({
              type: "image",
              mediaType: image.mediaType,
              data: image.data,
            }),
          ),
          ...(visiblePrompt
            ? [{ type: "text" as const, content: visiblePrompt }]
            : []),
        ],
        timestamp: Date.now(),
      };
      const userMessagePersisted = params.recordUserMessage !== false;
      /*
       * 图片落盘后再落库：DB 只保存 ref，避免把几 MB 的 base64 写进
       * messages 行、并在每次打开会话时重复经 IPC 搬运。
       * 单张落盘失败时保留 base64，消息完整性优先。
       * 重试轮次不重复落库用户消息，也不应再把附件写盘留下无引用文件。
       */
      const persistedUserContent = userMessagePersisted
        ? await externalizeImageEvents(sessionId, userMsg.content)
        : userMsg.content;
      /*
       * 图片落盘同样有 await：期间到达的停止 / 退出请求必须在这里刹车，
       * 否则取消会丢失，进程仍会被拉起。尚未写用户消息，可干净返回。
       */
      if (gate.canceled || params.shouldCancel?.()) {
        return {
          ok: true,
          exitCode: -1,
          duration: 0,
          aborted: true,
          canceled: true,
        };
      }
      if (userMessagePersisted) {
        saveSessionMessage(ctx, sessionId, {
          ...userMsg,
          content: persistedUserContent,
        });
      }
      const userMessageId = userMsg.id;
      if (userMessagePersisted) {
        params.onUserMessage?.(userMessageId);
      }

      // 累积 assistant 消息的事件流（镜像渲染进程的 appendEvent 逻辑）
      let assistantContent: AgentEvent[] = [];
      /**
       * 本轮的整轮 token 汇总（result 行的 usage，scope 缺省）。
       * 只取最后一次：CLI 正常只有一条；错误 / 中断路径若也上报，以最后一条为准。
       * scope="context" 的快照不参与账本，避免把单次调用当成整轮重复累计。
       */
      const usageRef: {
        current: Extract<AgentEvent, { type: "usage" }> | null;
      } = { current: null };
      /** provider 回报的墙钟耗时；usage 事件没带 durationMs 时兜底 */
      let runDurationMs = 0;

      let runSession: RunSession;
      // provider.start 返回前不会收到控制帧；用 ref 让回调能拿到句柄
      const runRef: { current: RunSession | null } = { current: null };
      try {
        runSession = provider.start({
          // 上下文里用带发言者前缀的文本；落库与界面仍用原始 prompt
          prompt: contextPrompt,
          images,
          cwd,
          mode: session.source === "workflow" ? "workflow" : "chat",
          sessionRef,
          opts,
          env,
          envRemove,
          extraArgs,
          ...(permissionMode ? { permissionMode } : {}),
          ...(model ? { model } : {}),
          allowPermissionPrompts: params.interactivePermissions === true,
          onControl: (control) => {
            if (control.type === "permission_cancel") {
              // CLI 已取消该询问：不写回，只清掉界面上的待处理项
              settlePermission(sessionId, control.requestId, null, "canceled");
              return;
            }
            if (control.type !== "permission_request") return;

            const request = control.request;
            const key = permissionKey(sessionId, request.requestId);
            // 同一 requestId 只挂一次，避免重复计时 / 重复弹窗
            if (pendingPermissions.has(key)) return;

            const canAsk =
              params.interactivePermissions === true &&
              (options.canAskUser?.() ?? true);
            if (!canAsk) {
              const message = params.interactivePermissions
                ? t("agents.permission.noUiAutoDeny")
                : t("agents.permission.unattendedAutoDeny");
              runRef.current?.respondPermission?.(request.requestId, {
                behavior: "deny",
                message,
                interrupt: false,
              });
              emitResolved(sessionId, request.requestId, "unavailable", "deny");
              return;
            }

            const expiresAt = Date.now() + PERMISSION_PROMPT_TIMEOUT_MS;
            const timer = setTimeout(() => {
              settlePermission(
                sessionId,
                request.requestId,
                {
                  behavior: "deny",
                  message: t("agents.permission.timeoutAutoDeny"),
                  interrupt: false,
                },
                "timeout",
              );
            }, PERMISSION_PROMPT_TIMEOUT_MS);
            timer.unref?.();

            pendingPermissions.set(key, {
              sessionId,
              request,
              timer,
              expiresAt,
            });
            const view: PermissionPromptView = {
              ...request,
              sessionId,
              createdAt: Date.now(),
              expiresAt,
            };
            emit("agent:permission:request", view);
            // 桌面通知等宿主动作：失败不能阻塞授权流程
            try {
              options.onPermissionPrompt?.(view);
            } catch (err) {
              console.warn("[agent] 授权通知回调失败：", err);
            }
          },
          configDir: session.configDir ?? null,
          timeoutMs: resolveTimeoutMs(ctx),
          onEvent: (event) => {
            assistantContent = appendEvent(assistantContent, event);
            if (event.type === "usage" && event.scope !== "context") {
              usageRef.current = event;
            }
            // 工作流会话不出现在聊天界面，事件只交给引擎；
            // 否则渲染层的 messagesBySession 会持续堆积永远不会展示的数据。
            if (session.source !== "workflow") {
              emit("agent:event", { sessionId, event });
            }
            onEvent?.(event);
          },
          onSessionId: (rawId) => {
            captured.rawId = rawId;
          },
          onInvocation,
        });
      } catch (err) {
        // provider 在拉起进程前失败（临时文件、配置投影等）
        return {
          ...failed(errorMessage(err)),
          userMessageId,
          userMessagePersisted,
        };
      }
      runRef.current = runSession;
      running.set(sessionId, runSession);
      // 同步交接：先登记 running 再移除占位，中间没有 await，isBusy 不会出现空窗
      preparing.delete(sessionId);
      runningEmployees.set(sessionId, params.employeeId ?? null);
      notifyActivityChanged();

      try {
        const result = await runSession.done;
        runDurationMs = result.duration;

        /*
         * 中断 / 超时 / 异常退出时 CLI 可能来不及发子代理结束通知；
         * 这里统一把仍在 running 的子代理补成 stopped，界面与落库状态才对得上。
         */
        if (runSession.aborted || result.exitCode !== 0) {
          for (const event of markRunningSubagentsStopped(assistantContent)) {
            assistantContent = appendEvent(assistantContent, event);
            if (session.source !== "workflow") {
              emit("agent:event", { sessionId, event });
            }
            onEvent?.(event);
          }
        }

        /*
         * 恢复失败自愈：--resume 指向的 CLI 会话已经不存在（文件被删、
         * cwd 变化、版本不兼容）。不能继续沿用旧引用，否则后续每次发送
         * 都会重复失败。清掉引用并告知用户，下一轮自动开启新上下文。
         *
         * 诊断文本有两个来源：line-run 收集的 stderr 尾部，以及解码层
         * 从 CLI result 行提取的错误事件。两者任一包含失效文案都要自愈，
         * 避免某些版本只把错误写进 stdout。
         */
        const errorMessages = assistantContent
          .filter(
            (event): event is Extract<AgentEvent, { type: "error" }> =>
              event.type === "error",
          )
          .map((event) => event.message);
        const failureText = [result.error, ...errorMessages]
          .filter(Boolean)
          .join("\n");

        const resumeFailed =
          Boolean(sessionRef) &&
          !runSession.aborted &&
          isResumeFailure(failureText);
        if (resumeFailed) {
          const previousKey = historyKey(session);
          if (previousKey) historyCache.delete(previousKey);
          clearAgentSessionId(ctx, sessionId);

          const warning: AgentEvent = {
            type: "warning",
            message: t("agents.warning.contextExpired"),
          };
          assistantContent = appendEvent(assistantContent, warning);
          // 工作流会话只在引擎内部使用，不往聊天界面推
          if (session.source !== "workflow") {
            emit("agent:event", { sessionId, event: warning });
          }
          onEvent?.(warning);
        }

        // 持久化 assistant 消息：无论成功/失败/中断，已累积的事件流都落库
        let assistantMessageId: string | null = null;
        if (assistantContent.length > 0) {
          assistantMessageId = randomUUID();
          // 工具输出图片同样落盘，DB 只留 ref
          const persistedContent = await externalizeImageEvents(
            sessionId,
            assistantContent,
          );
          await saveSessionMessageAsync(ctx, sessionId, {
            id: assistantMessageId,
            role: "assistant",
            content: persistedContent,
            timestamp: Date.now(),
            employeeId: params.employeeId ?? null,
          });
        }

        // 会话引用规范化 + 落库：语义由 provider 决定，宿主只负责存取。
        // 只要本轮已经拿到 CLI 侧的会话 id，就必须落库 —— 即便本轮被中断/超时，
        // CLI 侧会话依然存在且可恢复。否则用户随后在同一会话里追问时会话引用缺失，
        // Agent 会"失忆"（自动化任务被停止/超时后追问，就是这种表现）。
        // resume 失败时 CLI 回报的仍是那个失效的旧 id，不要把它写回数据库
        if (!resumeFailed && captured.rawId) {
          const ref = provider.normalizeSessionRef(captured.rawId, { cwd });
          if (ref !== session.agentSessionId) {
            const previousKey = historyKey(session);
            if (previousKey) historyCache.delete(previousKey);
            updateAgentSessionId(ctx, sessionId, ref);
          }
        }

        /*
         * 成功收尾的系统通知。
         * 标题可能在首条消息后由宿主改写，重新读一次再回调；
         * 工作流节点由运行器按整条运行汇报，这里跳过避免逐节点刷屏。
         */
        const source = session.source ?? "chat";
        if (!runSession.aborted && result.exitCode === 0 && source !== "workflow") {
          try {
            options.onRunSucceeded?.({
              sessionId,
              source,
              title: getSession(ctx, sessionId)?.title ?? session.title,
              durationMs: result.duration,
            });
          } catch (err) {
            console.warn("[agent] 运行成功通知回调失败：", err);
          }
        }

        return {
          ok: true,
          exitCode: result.exitCode,
          duration: result.duration,
          aborted: runSession.aborted,
          userMessageId,
          userMessagePersisted,
          assistantMessageId: assistantMessageId ?? undefined,
          assistantText: lastAssistantText(assistantContent),
          resumeFailed,
        };
      } finally {
        /*
         * 用量入账：失败 / 中断的轮次也可能已经产生 token，只要 CLI 回报了
         * 整轮汇总就记一笔。统计页面通过 usage:changed 就地刷新。
         * 账本写入失败不能影响运行收尾（消息落库 / 引用更新更重要）。
         */
        const finalUsage = usageRef.current;
        if (finalUsage) {
          const at = Date.now();
          try {
            recordUsageEvent(ctx, {
              sessionId,
              projectId: session.projectId,
              source: session.source ?? "chat",
              employeeId: params.employeeId ?? session.employeeId ?? null,
              agentId: session.agentId,
              model: finalUsage.model ?? model ?? session.model ?? null,
              tokens: {
                input: finalUsage.inputTokens,
                cacheRead: finalUsage.cacheReadInputTokens,
                cacheWrite: finalUsage.cacheCreationInputTokens,
                output: finalUsage.outputTokens,
                total:
                  finalUsage.inputTokens +
                  finalUsage.cacheReadInputTokens +
                  finalUsage.cacheCreationInputTokens +
                  finalUsage.outputTokens,
              },
              costUsd: finalUsage.costUsd ?? null,
              durationMs: finalUsage.durationMs ?? runDurationMs,
              createdAt: at,
            });
            emit("usage:changed", { at });
          } catch (err) {
            console.warn("[usage] 记录用量失败：", err);
          }
        }

        // 运行结束（正常 / 失败 / 中断）后不应再有待授权询问
        clearSessionPermissions(sessionId, "run-ended");
        runRef.current = null;
        try {
          // 本地消息已经覆盖本次运行；之后再打开会话无需再向 CLI 补历史
          markSessionHistoryComplete(ctx, sessionId);
        } catch {
          // 应用退出时数据库可能已关闭：不能因此丢失 running 表的清理
        }
        running.delete(sessionId);
        runningEmployees.delete(sessionId);
        notifyActivityChanged();
      }
      } finally {
        // 准备阶段提前返回（取消 / 启动失败 / 抛错）时释放占位；
        // 已交接给 running 的运行由上面的内层 finally 负责清理。
        if (preparing.get(sessionId) === gate) {
          preparing.delete(sessionId);
          runningEmployees.delete(sessionId);
          notifyActivityChanged();
        }
      }
    },

    isRunning(sessionId: string): boolean {
      return isBusy(sessionId);
    },

    hasRunningSessions(): boolean {
      return running.size > 0 || preparing.size > 0;
    },

    isEmployeeInUse(employeeId: string): boolean {
      for (const id of runningEmployees.values()) {
        if (id === employeeId) return true;
      }
      return false;
    },

    abort(sessionId: string): boolean {
      return requestAbort(sessionId);
    },

    respondPermission(
      sessionId: string,
      requestId: string,
      decision: PermissionPromptDecision,
    ): PermissionRespondResult {
      const key = permissionKey(sessionId, requestId);
      const pending = pendingPermissions.get(key);
      if (!pending) {
        return { ok: false, error: t("agents.error.permissionExpired") };
      }
      pendingPermissions.delete(key);
      clearTimeout(pending.timer);

      /*
       * allow 必须回传工具入参：CLI 用 updatedInput 执行本次调用。
       * 界面上没有改写入口时原样回传，避免出现空入参。
       *
       * AskUserQuestion 的答案同样走 updatedInput：CLI 读取
       * `updatedInput.answers`（question → label / 自定义文本）作为问卷结果。
       * 空 answers 表示用户跳过。这里把 answers 合并进原始 input。
       */
      let finalDecision: PermissionPromptDecision = decision;
      if (decision.behavior === "allow") {
        const baseInput =
          pending.request.input && typeof pending.request.input === "object"
            ? (pending.request.input as Record<string, unknown>)
            : {};
        /*
         * 只有 AskUserQuestion 请求携带 questions；普通授权即使误带
         * answers 也不能写进 updatedInput，否则 CLI 会因 schema 不匹配拒绝。
         */
        const isQuestionRequest = (pending.request.questions?.length ?? 0) > 0;
        if (decision.answers && isQuestionRequest) {
          /*
           * answers 只留在 updatedInput 里：control_response 的 response
           * 对象按 CLI 协议只认 behavior / updatedInput（多余的 answers
           * 顶层字段不能透传，避免被当作非法字段拒绝）。
           */
          finalDecision = {
            behavior: "allow",
            updatedInput: {
              ...baseInput,
              ...(decision.updatedInput ?? {}),
              answers: decision.answers,
            },
          };
        } else if (!decision.updatedInput) {
          finalDecision = { behavior: "allow", updatedInput: baseInput };
        } else {
          finalDecision = { behavior: "allow", updatedInput: decision.updatedInput };
        }
      }

      const written =
        running
          .get(sessionId)
          ?.respondPermission?.(requestId, finalDecision) ?? false;
      emitResolved(sessionId, requestId, "answered", finalDecision.behavior);
      return written
        ? { ok: true }
        : { ok: false, error: t("agents.error.permissionNotDelivered") };
    },

    listPendingPermissions(): PermissionPromptView[] {
      return [...pendingPermissions.values()].map(permissionView);
    },

    denyAllPending(
      message: string,
      reason: PermissionResolvedReason,
    ): void {
      for (const [key, pending] of [...pendingPermissions]) {
        pendingPermissions.delete(key);
        clearTimeout(pending.timer);
        running.get(pending.sessionId)?.respondPermission?.(
          pending.request.requestId,
          { behavior: "deny", message, interrupt: false },
        );
        emitResolved(
          pending.sessionId,
          pending.request.requestId,
          reason,
          "deny",
        );
      }
    },

    async getSessionWithHistory(sessionId: string): Promise<Session | null> {
      const session = getSession(ctx, sessionId);
      if (!session) return null;

      // 优先从数据库读取持久化的完整事件流（含工具调用、思考等）。
      // 新会话在 run() 里已落库；老会话（升级前创建的）无 DB 数据，
      // 回退到 provider 从 CLI 侧回放（仅文本，不含工具调用细节）。
      const persisted = readSessionMessages(ctx, sessionId);
      if (persisted) {
        const withLines = await backfillLineStarts(session, persisted);
        return { ...session, messages: await backfillSubagents(session, withLines) };
      }
      return { ...session, messages: await readHistoryCached(session) };
    },

    async getSessionPage(
      sessionId: string,
      input: { limit: number; beforeTimestamp?: number; beforeMessageId?: string },
    ): Promise<Session | null> {
      const session = getSession(ctx, sessionId);
      if (!session) return null;

      const persisted = readSessionMessagesPage(ctx, sessionId, input);
      if (persisted) {
        const withLines = await backfillLineStarts(session, persisted.messages);
        return {
          ...session,
          messages: await backfillSubagents(session, withLines),
          hasMoreMessages: persisted.hasMore,
        };
      }

      // 本地已有消息但这一页为空：说明更早的消息已经取完，不要再回放 CLI 历史
      if (hasSessionMessages(ctx, sessionId)) {
        return { ...session, messages: [], hasMoreMessages: false };
      }

      // 升级前的老会话没有本地消息：从 provider 回放后按游标切片
      const all = await readHistoryCached(session);
      const filtered =
        input.beforeTimestamp === undefined
          ? all
          : all.filter((message) => message.timestamp < input.beforeTimestamp!);
      const page = filtered.slice(-Math.max(1, Math.min(500, input.limit)));
      return {
        ...session,
        messages: page,
        hasMoreMessages: filtered.length > page.length,
      };
    },

    async releaseSession(sessionId: string): Promise<void> {
      requestAbort(sessionId);
      await waitForIdle(sessionId);
      await dropSessionArtifacts(sessionId);
    },

    async releaseProject(projectId: string): Promise<void> {
      const sessionIds = listSessionIdsByProject(ctx, projectId);
      for (const sessionId of sessionIds) requestAbort(sessionId);
      await Promise.all(sessionIds.map((sessionId) => waitForIdle(sessionId)));
      await Promise.all(sessionIds.map((sessionId) => dropSessionArtifacts(sessionId)));
    },

    async shutdown(): Promise<void> {
      // 准备阶段的运行还没有进程句柄，置取消标记后它们会在下一个检查点退出
      for (const gate of preparing.values()) gate.canceled = true;
      for (const runSession of running.values()) runSession.abort();

      /*
       * 不能只等 RunSession.done：run() 在 done 之后还要写 messages /
       * 更新会话引用，真正完成收尾才会从 running 表移除；准备阶段占位
       * 也必须等它退出。这里以两表都变空为准，并设置上限，避免异常进程
       * 让应用永远退不掉。
       */
      const deadline = Date.now() + SHUTDOWN_TIMEOUT_MS;
      while (
        (running.size > 0 || preparing.size > 0) &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const pending = running.size + preparing.size;
      if (pending > 0) {
        console.warn(
          `[agent] 退出时仍有 ${pending} 个会话未在 ${SHUTDOWN_TIMEOUT_MS}ms 内收尾，继续退出`,
        );
      }
    },
  };
}
