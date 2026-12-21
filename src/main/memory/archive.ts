/**
 * 记忆自动归档（关键词触发 + 语义去重）
 *
 * 流程：
 *   每轮聊天成功结束后 → 读取该会话最近两轮问答
 *   → 对本轮用户消息做关键词门禁（未命中直接返回，不调模型）+ 会话冷却
 *   → 组装「本轮问答 + 上一轮问答 + 已有同类记忆」prompt
 *     （会话绑定工作区 / 当前回答者是数字员工时同时归纳三类作用域）
 *   → provider.complete() + JSON Schema 输出 ops（add/update/merge/skip）
 *   → 宿主校验（作用域 / 分类 / 长度 / 敏感过滤 / targetId 有效性 / 手动与置顶保护）
 *   → 事务写 memories + memory_jobs → 重建对应作用域的物化文件
 *
 * 解耦约定：
 * - 所有异常都在本模块内部吞掉并转为返回值，绝不向调用方抛出；
 * - 不修改对话消息，不影响聊天主流程；
 * - 由 ipc 装配层在 onRunSucceeded 中通过 scheduleMemoryArchive 以
 *   setImmediate 异步触发，不阻塞运行收尾。
 */

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import type { DbContext } from "../db/context";
import { getSetting } from "../db/repositories/settings";
import {
  getSession,
  readLastUserMessage,
  readRecentSessionMessages,
} from "../db/repositories/sessions";
import {
  createMemory,
  findActiveByHash,
  getMemory,
  insertMemoryJob,
  listActiveMemories,
  updateMemory,
} from "../db/repositories/memories";
import { resolveCompletionProvider } from "../agents/complete";
import {
  GLOBAL_SCOPE,
  isMemoryKindForScope,
  type MemoryScope,
} from "../../shared/memory";
import { getProject } from "../db/repositories/projects";
import { getDigitalEmployee } from "../db/repositories/employees";
import {
  buildMemoryArchivePrompt,
  matchMemoryTrigger,
  MEMORY_ARCHIVE_SCHEMA,
  parseMemoryArchiveOps,
  rerouteGlobalOpToProject,
  resolveMemoryArchiveScope,
  type MemoryArchiveOp,
} from "../../shared/memory-archive";
import { validateMemoryDraft } from "./rules";
import { materializeGlobalMemory, materializeScopeMemory } from "./store";
import type { MemoryDraft, Message } from "../../shared/types";
import { errorMessage } from "../../shared/error";

/** 一次归档模型调用的超时上限 */
const ARCHIVE_TIMEOUT_MS = 60_000;
/** 进入 prompt 的文本截断长度（字符） */
const CURRENT_USER_MAX = 2000;
const CURRENT_ASSISTANT_MAX = 4000;
const PREVIOUS_TURN_MAX = 1500;
/** 附带对比的已有 active 记忆上限（正常数据量远小于此） */
const EXISTING_MEMORIES_MAX = 100;
/** 低于该置信度不允许 update / merge */
const MIN_OVERWRITE_CONFIDENCE = 0.6;
/** 同一会话两次归档之间的最小间隔，避免短时间连续触发模型调用 */
const ARCHIVE_COOLDOWN_MS = 60_000;
/** 冷却记录上限；超出时清理过期项，避免长期运行内存增长 */
const LAST_ARCHIVE_MAX_ENTRIES = 200;

interface MemoryArchiveStats {
  added: number;
  updated: number;
  merged: number;
  skipped: number;
}

type MemoryArchiveOutcome =
  | {
      status: "skipped";
      reason: "disabled" | "not-chat" | "no-content" | "no-trigger" | "cooldown";
    }
  | {
      status: "completed";
      changed: boolean;
      stats: MemoryArchiveStats;
      matchedKeyword: string;
      /** 会话绑定了工作区时，项目作用域的归档结果 */
      project?: {
        scopeId: string;
        changed: boolean;
        stats: MemoryArchiveStats;
      };
      /** 当前回答者是数字员工时，员工作用域的归档结果 */
      employee?: {
        scopeId: string;
        changed: boolean;
        stats: MemoryArchiveStats;
      };
    }
  | {
      status: "failed";
      error: string;
      matchedKeyword: string;
    };

interface MemoryArchiveDeps {
  /** 一次性模型调用（测试可注入替身；缺省走 provider.complete） */
  complete?: (prompt: string, cwd: string) => Promise<string>;
  /** 提交成功且记忆有变化后回调（装配层用来推送 memory:changed） */
  onChanged?: () => void;
  /** 归档开始（关键词命中后）/ 全部结束时的状态回调；附当前正在归档的会话数 */
  onStatusChange?: (building: boolean, activeSessions: number) => void;
}

/**
 * 当前正在归档的会话及并发计数；仅用于汇总「是否正在构建记忆」。
 * 同一会话可能因新一轮快速完成而被再次触发，必须计数而不是集合去重，
 * 否则先结束的一次会把「构建中」状态提前清零。
 */
const activeArchives = new Map<string, number>();

function setArchiveActive(
  sessionId: string,
  active: boolean,
  notify?: (building: boolean, activeSessions: number) => void,
): void {
  const previousSessions = activeArchives.size;
  if (active) {
    activeArchives.set(sessionId, (activeArchives.get(sessionId) ?? 0) + 1);
  } else {
    const next = (activeArchives.get(sessionId) ?? 0) - 1;
    if (next > 0) activeArchives.set(sessionId, next);
    else activeArchives.delete(sessionId);
  }
  const activeSessions = activeArchives.size;
  const building = activeSessions > 0;
  // 状态或并发会话数有变化时都通知，界面才能实时显示「N 个会话」
  if ((previousSessions > 0) === building && previousSessions === activeSessions) {
    return;
  }
  try {
    notify?.(building, activeSessions);
  } catch (err) {
    console.warn("[memory] 归档状态回调失败：", err);
  }
}

/** 各会话最近一次开始归档的时间，用于关键词命中后的冷却门禁 */
const lastArchiveAt = new Map<string, number>();

function isInCooldown(sessionId: string, now: number): boolean {
  const previous = lastArchiveAt.get(sessionId);
  return previous !== undefined && now - previous < ARCHIVE_COOLDOWN_MS;
}

function markArchiveStarted(sessionId: string, now: number): void {
  if (lastArchiveAt.size >= LAST_ARCHIVE_MAX_ENTRIES) {
    for (const [key, at] of lastArchiveAt) {
      if (now - at >= ARCHIVE_COOLDOWN_MS) lastArchiveAt.delete(key);
    }
    // 全部都在冷却窗口内时按插入顺序淘汰最旧的一条
    if (lastArchiveAt.size >= LAST_ARCHIVE_MAX_ENTRIES) {
      const oldest = lastArchiveAt.keys().next().value;
      if (oldest !== undefined) lastArchiveAt.delete(oldest);
    }
  }
  lastArchiveAt.set(sessionId, now);
}

interface ConversationTurn {
  user: Message;
  assistant?: Message;
}

interface PlannedAction {
  type: "add" | "update" | "merge";
  targetId?: string;
  draft: MemoryDraft;
  contentHash: string;
  confidence: number;
}

// ============================================================================
// 消息文本提取
// ============================================================================

function userTextOf(message: Message): string {
  return message.content
    .map((event) => (event.type === "text" ? event.content : ""))
    .filter((part) => part.trim())
    .join("\n")
    .trim();
}

/** 与 agent-service 的 lastAssistantText 一致：倒序取最后一段非空正文 */
function assistantTextOf(message: Message | undefined): string {
  if (!message) return "";
  for (let i = message.content.length - 1; i >= 0; i -= 1) {
    const event = message.content[i];
    if (event.type === "text" && event.content.trim()) {
      return event.content.trim();
    }
  }
  return "";
}

function collectTurns(messages: readonly Message[]): ConversationTurn[] {
  const turns: ConversationTurn[] = [];
  let current: ConversationTurn | null = null;
  for (const message of messages) {
    if (message.role === "user") {
      current = { user: message };
      turns.push(current);
    } else if (message.role === "assistant" && current) {
      // 同一轮若因重试产生多条 assistant，取最新一条
      current.assistant = message;
    }
  }
  return turns;
}

function clip(text: string, max: number): string {
  if (!text) return "";
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : text;
}

// ============================================================================
// 模型调用
// ============================================================================

async function defaultComplete(prompt: string, cwd: string): Promise<string> {
  const provider = resolveCompletionProvider("自动归档记忆");
  return provider.complete({
    prompt,
    cwd,
    timeoutMs: ARCHIVE_TIMEOUT_MS,
    jsonSchema: MEMORY_ARCHIVE_SCHEMA as unknown as Record<string, unknown>,
  });
}

// ============================================================================
// 宿主校验与写入规划
// ============================================================================

function emptyStats(): MemoryArchiveStats {
  return { added: 0, updated: 0, merged: 0, skipped: 0 };
}

function planActions(
  ctx: DbContext,
  scope: MemoryScope,
  ops: readonly MemoryArchiveOp[],
  stats: MemoryArchiveStats,
  crossScopes: readonly MemoryScope[] = [],
  pendingHashes: Set<string> = new Set(),
): PlannedAction[] {
  const actions: PlannedAction[] = [];
  const plannedTargetIds = new Set<string>();

  for (const op of ops) {
    if (op.op === "skip") {
      stats.skipped += 1;
      continue;
    }

    const confidence =
      typeof op.confidence === "number" && Number.isFinite(op.confidence)
        ? Math.min(1, Math.max(0, op.confidence))
        : 0.8;

    if (
      (op.op === "update" || op.op === "merge") &&
      confidence < MIN_OVERWRITE_CONFIDENCE
    ) {
      stats.skipped += 1;
      continue;
    }

    const validation = validateMemoryDraft(scope, {
      kind: op.kind as MemoryDraft["kind"],
      content: typeof op.content === "string" ? op.content : "",
      importance:
        typeof op.importance === "number" ? op.importance : 3,
      pinned: false,
    });
    if (!validation.ok) {
      stats.skipped += 1;
      continue;
    }

    /*
     * add 的 kind 必须是该作用域允许的分类：模型显式给了非法分类（例如
     * scope=global 却给 kind=decision）时跳过，避免被静默归一成「其他」。
     * update / merge 会保留目标条目原有分类，不受此限。
     */
    if (
      op.op === "add" &&
      typeof op.kind === "string" &&
      op.kind.trim() &&
      !isMemoryKindForScope(scope.kind, op.kind)
    ) {
      stats.skipped += 1;
      continue;
    }

    const hasHashConflict = (excludeId?: string): boolean =>
      Boolean(findActiveByHash(ctx, scope, validation.contentHash, excludeId)) ||
      crossScopes.some((other) =>
        Boolean(findActiveByHash(ctx, other, validation.contentHash, excludeId)),
      ) ||
      pendingHashes.has(validation.contentHash);

    const pushAdd = (): void => {
      if (hasHashConflict()) {
        stats.skipped += 1;
        return;
      }
      pendingHashes.add(validation.contentHash);
      actions.push({
        type: "add",
        draft: validation.draft,
        contentHash: validation.contentHash,
        confidence,
      });
      stats.added += 1;
    };

    if (op.op === "add") {
      pushAdd();
      continue;
    }

    // update / merge：targetId 必须存在、同作用域、active、非手动、非置顶
    const target = op.targetId ? getMemory(ctx, op.targetId) : null;
    if (!target) {
      // 模型给了过期 / 不存在的 id：降级为新增（仍走去重）
      pushAdd();
      continue;
    }
    if (
      target.scopeKind !== scope.kind ||
      target.scopeId !== scope.id ||
      target.status !== "active" ||
      target.pinned ||
      target.source === "manual"
    ) {
      stats.skipped += 1;
      continue;
    }
    if (plannedTargetIds.has(target.id)) {
      stats.skipped += 1;
      continue;
    }
    if (
      target.content === validation.draft.content &&
      target.kind === validation.draft.kind &&
      target.importance === validation.draft.importance
    ) {
      stats.skipped += 1;
      continue;
    }
    if (hasHashConflict(target.id)) {
      stats.skipped += 1;
      continue;
    }

    pendingHashes.add(validation.contentHash);
    plannedTargetIds.add(target.id);
    // update / merge 保持原分类，避免错分把记忆移动到其它 kind
    const draft: MemoryDraft = {
      ...validation.draft,
      kind: target.kind,
      pinned: false,
    };
    actions.push({
      type: op.op,
      targetId: target.id,
      draft,
      contentHash: validation.contentHash,
      confidence,
    });
    if (op.op === "merge") stats.merged += 1;
    else stats.updated += 1;
  }

  return actions;
}

function buildDigest(
  ops: readonly MemoryArchiveOp[],
  stats: MemoryArchiveStats,
): string {
  const lines = [
    `stats: added=${stats.added} updated=${stats.updated} merged=${stats.merged} skipped=${stats.skipped}`,
  ];
  for (const op of ops) {
    const kind = typeof op.kind === "string" ? `[${op.kind}] ` : "";
    const content =
      typeof op.content === "string" ? clip(op.content.trim(), 120) : "";
    const target = op.targetId ? ` (${op.targetId})` : "";
    const reason = op.reason ? ` — ${clip(op.reason, 120)}` : "";
    lines.push(`- ${op.op}${target} ${kind}${content}${reason}`.trim());
  }
  return lines.join("\n");
}

function recordFailedJob(
  ctx: DbContext,
  scope: MemoryScope,
  error: string,
  startedAt: number,
  digest?: string,
): void {
  try {
    insertMemoryJob(ctx, {
      kind: "extract",
      scope,
      status: "failed",
      statsJson: "{}",
      digestMd: digest ?? null,
      error: clip(error, 1000),
      startedAt,
      finishedAt: Date.now(),
    });
  } catch (jobError) {
    // 连失败日志都写不进去（例如数据库已关闭）：只记控制台，不影响主流程
    console.warn("[memory] 记录归档失败日志失败：", jobError);
  }
}

function recordFailedJobs(
  ctx: DbContext,
  scopes: readonly MemoryScope[],
  error: string,
  startedAt: number,
  digest?: string,
): void {
  for (const scope of scopes) {
    recordFailedJob(ctx, scope, error, startedAt, digest);
  }
}

// ============================================================================
// 对外入口
// ============================================================================

/**
 * 对一次聊天轮次执行自动归档。
 * 永不抛错：所有异常转换为 failed / skipped 结果。
 *
 * 会话绑定工作区 / 当前回答者是数字员工时，一次模型调用同时产出
 * 全局、项目、员工记忆，按作用域分别校验、分别落库、分别重建物化文件。
 */
async function archiveChatTurn(
  ctx: DbContext,
  sessionId: string,
  deps: MemoryArchiveDeps = {},
): Promise<MemoryArchiveOutcome> {
  let startedAt = Date.now();
  let markedBuilding = false;
  let projectScope: MemoryScope | null = null;
  let employeeScope: MemoryScope | null = null;
  try {
    const session = getSession(ctx, sessionId);
    const source = session?.source ?? "chat";
    if (!session || (source !== "chat" && source !== "group")) {
      return { status: "skipped", reason: "not-chat" };
    }

    /*
     * 关键词门禁只看最后一条用户消息：未命中就返回，不能先读取并解析
     * 整段会话历史（长会话里 assistant 的工具输出可能有数 MB）。
     */
    const lastUserMessage = readLastUserMessage(ctx, sessionId);
    if (!lastUserMessage) return { status: "skipped", reason: "no-content" };

    const currentUser = userTextOf(lastUserMessage);
    if (!currentUser) return { status: "skipped", reason: "no-content" };

    // 关键词门禁：未命中直接返回，不读记忆、不调模型、不写库
    const matchedKeyword = matchMemoryTrigger(currentUser);
    if (!matchedKeyword) {
      return { status: "skipped", reason: "no-trigger" };
    }

    // 会话冷却：短时间内连续命中（例如用户连续几轮微调要求）只归档一次
    const archiveStartedAt = Date.now();
    if (isInCooldown(sessionId, archiveStartedAt)) {
      return { status: "skipped", reason: "cooldown" };
    }
    markArchiveStarted(sessionId, archiveStartedAt);

    // 命中后才取本轮与上一轮消息（锚定倒数第二条用户消息，只解析最近两轮）
    const messages = readRecentSessionMessages(ctx, sessionId, 2) ?? [];
    const turns = collectTurns(messages);
    const current = turns[turns.length - 1];
    if (!current) return { status: "skipped", reason: "no-content" };

    // 只有命中关键词、真正开始构建时才提示用户
    markedBuilding = true;
    setArchiveActive(sessionId, true, deps.onStatusChange);

    const project = session.projectId
      ? getProject(ctx, session.projectId)
      : null;
    if (project) projectScope = { kind: "project", id: project.id };

    // 当前回答者：优先取本轮 assistant 消息上的 employeeId（显式 null = 通用助手），
    // 仅老数据缺列（undefined）时才回退到会话当前绑定。
    const messageEmployeeId = current.assistant?.employeeId;
    const speakerEmployeeId =
      messageEmployeeId === undefined
        ? (session.employeeId ?? null)
        : messageEmployeeId;
    const employee = speakerEmployeeId
      ? getDigitalEmployee(ctx, speakerEmployeeId)
      : null;
    if (employee) employeeScope = { kind: "employee", id: employee.id };

    const currentAssistant = assistantTextOf(current.assistant);
    const previous = turns.length >= 2 ? turns[turns.length - 2] : undefined;
    const previousUser = previous ? userTextOf(previous.user) : "";
    const previousAssistant = previous ? assistantTextOf(previous.assistant) : "";
    // 与当前轮一致：显式 null = 通用助手，仅老数据缺列（undefined）时回退会话绑定
    const previousRawEmployeeId = previous?.assistant?.employeeId;
    const previousEmployeeId =
      !previous?.assistant
        ? null
        : previousRawEmployeeId === undefined
          ? (session.employeeId ?? null)
          : previousRawEmployeeId;
    const previousSpeakerName =
      previousEmployeeId === null
        ? undefined
        : previousEmployeeId === speakerEmployeeId
          ? employee?.name
          : getDigitalEmployee(ctx, previousEmployeeId)?.name;

    const existingGlobal = listActiveMemories(ctx, GLOBAL_SCOPE).slice(
      0,
      EXISTING_MEMORIES_MAX,
    );
    const existingProject = projectScope
      ? listActiveMemories(ctx, projectScope).slice(0, EXISTING_MEMORIES_MAX)
      : [];
    const existingEmployee = employeeScope
      ? listActiveMemories(ctx, employeeScope).slice(0, EXISTING_MEMORIES_MAX)
      : [];
    const prompt = buildMemoryArchivePrompt({
      currentUser: clip(currentUser, CURRENT_USER_MAX),
      currentAssistant: clip(currentAssistant, CURRENT_ASSISTANT_MAX),
      previousUser: clip(previousUser, PREVIOUS_TURN_MAX),
      previousAssistant: clip(previousAssistant, PREVIOUS_TURN_MAX),
      currentSpeaker: employee?.name,
      previousSpeaker: previousSpeakerName,
      existing: existingGlobal.map((item) => ({
        id: item.id,
        kind: item.kind,
        content: item.content,
      })),
      project: project
        ? {
            name: project.name,
            cwd: project.cwd,
            existing: existingProject.map((item) => ({
              id: item.id,
              kind: item.kind,
              content: item.content,
            })),
          }
        : undefined,
      employee: employee
        ? {
            name: employee.name,
            role: employee.role?.trim() || undefined,
            existing: existingEmployee.map((item) => ({
              id: item.id,
              kind: item.kind,
              content: item.content,
            })),
          }
        : undefined,
    });

    const defaultCwd = getSetting(ctx, "defaultCwd")?.trim() || homedir();
    const cwd =
      session.cwd && existsSync(session.cwd) ? session.cwd : defaultCwd;

    const failedScopes = [
      GLOBAL_SCOPE,
      ...(projectScope ? [projectScope] : []),
      ...(employeeScope ? [employeeScope] : []),
    ];

    startedAt = Date.now();
    const complete = deps.complete ?? defaultComplete;
    let raw: string;
    try {
      raw = await complete(prompt, cwd);
    } catch (err) {
      const message = errorMessage(err);
      recordFailedJobs(ctx, failedScopes, message, startedAt);
      console.warn("[memory] 自动归档模型调用失败：", message);
      return { status: "failed", error: message, matchedKeyword };
    }

    let ops: MemoryArchiveOp[];
    try {
      ops = parseMemoryArchiveOps(raw);
    } catch (err) {
      const message = errorMessage(err);
      recordFailedJobs(
        ctx,
        failedScopes,
        message,
        startedAt,
        clip(raw, 500),
      );
      console.warn("[memory] 自动归档结果解析失败：", message);
      return { status: "failed", error: message, matchedKeyword };
    }

    // 按作用域拆分 op；不可用的作用域（未绑定项目 / 当前非数字员工）丢弃
    const scopeContext = {
      hasProject: projectScope !== null,
      hasEmployee: employeeScope !== null,
    };
    const globalOps: MemoryArchiveOp[] = [];
    const projectOps: MemoryArchiveOp[] = [];
    const employeeOps: MemoryArchiveOp[] = [];
    let droppedOps = 0;
    for (const op of ops) {
      const resolved = resolveMemoryArchiveScope(op, scopeContext);
      // 宿主兜底：绑定项目时，明确提到当前项目名 / 目录名的「全局」条目属于项目
      if (resolved === "global" && project && op.op !== "skip") {
        const rerouted = rerouteGlobalOpToProject(op, project);
        if (rerouted) {
          projectOps.push(rerouted);
          continue;
        }
      }
      if (resolved === "project") projectOps.push(op);
      else if (resolved === "employee") employeeOps.push(op);
      else if (resolved === "global") globalOps.push(op);
      else droppedOps += 1;
    }

    const globalStats = emptyStats();
    const projectStats = projectScope ? emptyStats() : null;
    const employeeStats = employeeScope ? emptyStats() : null;
    globalStats.skipped += droppedOps;
    // 三个作用域共用同一份「本次计划写入的内容哈希」，避免同一句话被重复写入多个作用域
    const pendingHashes = new Set<string>();
    const globalActions = planActions(
      ctx,
      GLOBAL_SCOPE,
      globalOps,
      globalStats,
      [projectScope, employeeScope].filter(
        (scope): scope is MemoryScope => scope !== null,
      ),
      pendingHashes,
    );
    const projectActions =
      projectScope && projectStats
        ? planActions(
            ctx,
            projectScope,
            projectOps,
            projectStats,
            [GLOBAL_SCOPE, ...(employeeScope ? [employeeScope] : [])],
            pendingHashes,
          )
        : [];
    const employeeActions =
      employeeScope && employeeStats
        ? planActions(
            ctx,
            employeeScope,
            employeeOps,
            employeeStats,
            [GLOBAL_SCOPE, ...(projectScope ? [projectScope] : [])],
            pendingHashes,
          )
        : [];
    const globalDigest = buildDigest(globalOps, globalStats);
    const projectDigest = projectStats
      ? buildDigest(projectOps, projectStats)
      : "";
    const employeeDigest = employeeStats
      ? buildDigest(employeeOps, employeeStats)
      : "";

    // 归档期间项目 / 员工可能已被删除：提交前再确认一次，删除后丢弃对应动作
    const projectAlive = projectScope
      ? getProject(ctx, projectScope.id) !== null
      : false;
    const employeeAlive = employeeScope
      ? getDigitalEmployee(ctx, employeeScope.id) !== null
      : false;
    const committedProjectActions = projectAlive ? projectActions : [];
    const committedProjectStats =
      projectAlive && projectStats ? projectStats : null;
    const committedEmployeeActions = employeeAlive ? employeeActions : [];
    const committedEmployeeStats =
      employeeAlive && employeeStats ? employeeStats : null;

    const sourceMessageId = current.assistant?.id ?? current.user.id;
    // 与上面的 speakerEmployeeId 保持同一口径（显式 null 不回退会话绑定）
    const sourceEmployeeId = speakerEmployeeId;

    const applyActions = (scope: MemoryScope, actions: PlannedAction[]) => {
      for (const action of actions) {
        if (action.type === "add") {
          createMemory(ctx, {
            scope,
            draft: action.draft,
            contentHash: action.contentHash,
            source: "extract",
            confidence: action.confidence,
            sourceSessionId: session.id,
            sourceSessionTitle: session.title,
            sourceMessageId,
            sourceEmployeeId,
          });
        } else if (action.targetId) {
          updateMemory(ctx, action.targetId, action.draft, action.contentHash);
        }
      }
    };

    try {
      ctx.transaction(() => {
        applyActions(GLOBAL_SCOPE, globalActions);
        if (projectScope && projectAlive) {
          applyActions(projectScope, committedProjectActions);
        }
        if (employeeScope && employeeAlive) {
          applyActions(employeeScope, committedEmployeeActions);
        }
        const finishedAt = Date.now();
        insertMemoryJob(ctx, {
          kind: "extract",
          scope: GLOBAL_SCOPE,
          status: "succeeded",
          statsJson: JSON.stringify(globalStats),
          digestMd: globalDigest,
          startedAt,
          finishedAt,
        });
        if (projectScope && committedProjectStats) {
          insertMemoryJob(ctx, {
            kind: "extract",
            scope: projectScope,
            status: "succeeded",
            statsJson: JSON.stringify(committedProjectStats),
            digestMd: projectDigest,
            startedAt,
            finishedAt,
          });
        }
        if (employeeScope && committedEmployeeStats) {
          insertMemoryJob(ctx, {
            kind: "extract",
            scope: employeeScope,
            status: "succeeded",
            statsJson: JSON.stringify(committedEmployeeStats),
            digestMd: employeeDigest,
            startedAt,
            finishedAt,
          });
        }
      });
    } catch (err) {
      const message = errorMessage(err);
      recordFailedJobs(ctx, failedScopes, message, startedAt, globalDigest);
      console.warn("[memory] 自动归档写入失败：", message);
      return { status: "failed", error: message, matchedKeyword };
    }

    const globalChanged = globalActions.length > 0;
    const projectChanged = committedProjectActions.length > 0;
    const employeeChanged = committedEmployeeActions.length > 0;
    if (globalChanged) {
      await materializeGlobalMemory(ctx);
    }
    if (projectChanged && projectScope) {
      await materializeScopeMemory(ctx, projectScope);
    }
    if (employeeChanged && employeeScope) {
      await materializeScopeMemory(ctx, employeeScope);
    }

    const changed = globalChanged || projectChanged || employeeChanged;
    if (changed) {
      try {
        deps.onChanged?.();
      } catch (err) {
        console.warn("[memory] 自动归档变更回调失败：", err);
      }
    }

    return {
      status: "completed",
      changed,
      stats: globalStats,
      matchedKeyword,
      project: projectScope
        ? {
            scopeId: projectScope.id,
            changed: projectChanged,
            stats: committedProjectStats ?? emptyStats(),
          }
        : undefined,
      employee: employeeScope
        ? {
            scopeId: employeeScope.id,
            changed: employeeChanged,
            stats: committedEmployeeStats ?? emptyStats(),
          }
        : undefined,
    };
  } catch (err) {
    // 任何未预料异常（数据库关闭 / 读取失败等）都在这里收口，绝不外抛
    const message = errorMessage(err);
    console.warn("[memory] 自动归档异常：", message);
    recordFailedJobs(
      ctx,
      [
        GLOBAL_SCOPE,
        ...(projectScope ? [projectScope] : []),
        ...(employeeScope ? [employeeScope] : []),
      ],
      message,
      startedAt,
    );
    return { status: "failed", error: message, matchedKeyword: "" };
  } finally {
    if (markedBuilding) {
      setArchiveActive(sessionId, false, deps.onStatusChange);
    }
  }
}

interface MemoryArchiveHooks {
  onChanged?: () => void;
  onStatusChange?: (building: boolean, activeSessions: number) => void;
}

/**
 * 异步触发一次自动归档（供运行结束回调调用）。
 * 同步调用本身绝不抛错；使用 setImmediate 让归档完全脱离当前运行收尾栈。
 */
export function scheduleMemoryArchive(
  ctx: DbContext,
  sessionId: string,
  hooks: MemoryArchiveHooks = {},
  deps: Omit<MemoryArchiveDeps, "onChanged"> = {},
): void {
  try {
    setImmediate(() => {
      void archiveChatTurn(ctx, sessionId, {
        complete: deps.complete,
        onChanged: hooks.onChanged,
        onStatusChange: hooks.onStatusChange,
      }).catch((err) => {
        console.warn("[memory] 自动归档未捕获异常：", err);
      });
    });
  } catch (err) {
    console.warn("[memory] 调度自动归档失败：", err);
  }
}
