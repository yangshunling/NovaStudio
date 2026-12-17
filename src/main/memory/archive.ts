/**
 * 全局记忆自动归档（关键词触发 + 语义去重）
 *
 * 流程：
 *   每轮聊天成功结束后 → 读取该会话最近两轮问答
 *   → 对本轮用户消息做关键词门禁（未命中直接返回，不调模型）
 *   → 组装「本轮问答 + 上一轮问答 + 已有同类记忆」prompt
 *   → provider.complete() + JSON Schema 输出 ops（add/update/merge/skip）
 *   → 宿主校验（分类 / 长度 / 敏感过滤 / targetId 有效性 / 手动与置顶保护）
 *   → 事务写 memories + memory_jobs → 重建 global.md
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
import { getSession, readSessionMessages } from "../db/repositories/sessions";
import {
  createMemory,
  findActiveByHash,
  getMemory,
  insertMemoryJob,
  listActiveMemories,
  updateMemory,
} from "../db/repositories/memories";
import { resolveCompletionProvider } from "../agents/complete";
import { GLOBAL_SCOPE } from "../../shared/memory";
import {
  buildMemoryArchivePrompt,
  matchMemoryTrigger,
  MEMORY_ARCHIVE_SCHEMA,
  parseMemoryArchiveOps,
  type MemoryArchiveOp,
} from "../../shared/memory-archive";
import { validateMemoryDraft } from "./rules";
import { materializeGlobalMemory } from "./store";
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

export interface MemoryArchiveStats {
  added: number;
  updated: number;
  merged: number;
  skipped: number;
}

export type MemoryArchiveOutcome =
  | {
      status: "skipped";
      reason: "disabled" | "not-chat" | "no-content" | "no-trigger";
    }
  | {
      status: "completed";
      changed: boolean;
      stats: MemoryArchiveStats;
      matchedKeyword: string;
    }
  | {
      status: "failed";
      error: string;
      matchedKeyword: string;
    };

export interface MemoryArchiveDeps {
  /** 一次性模型调用（测试可注入替身；缺省走 provider.complete） */
  complete?: (prompt: string, cwd: string) => Promise<string>;
  /** 提交成功且记忆有变化后回调（装配层用来推送 memory:changed） */
  onChanged?: () => void;
  /** 归档开始（关键词命中后）/ 全部结束时的状态回调 */
  onStatusChange?: (building: boolean) => void;
}

/** 当前正在归档的会话集合；仅用于汇总「是否正在构建记忆」 */
const activeArchives = new Set<string>();

function setArchiveActive(
  sessionId: string,
  active: boolean,
  notify?: (building: boolean) => void,
): void {
  const wasBuilding = activeArchives.size > 0;
  if (active) activeArchives.add(sessionId);
  else activeArchives.delete(sessionId);
  const building = activeArchives.size > 0;
  if (wasBuilding === building) return;
  try {
    notify?.(building);
  } catch (err) {
    console.warn("[memory] 归档状态回调失败：", err);
  }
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

function planActions(
  ctx: DbContext,
  scope: typeof GLOBAL_SCOPE,
  ops: readonly MemoryArchiveOp[],
  stats: MemoryArchiveStats,
): PlannedAction[] {
  const actions: PlannedAction[] = [];
  const pendingHashes = new Set<string>();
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

    const pushAdd = (): void => {
      if (
        findActiveByHash(ctx, scope, validation.contentHash) ||
        pendingHashes.has(validation.contentHash)
      ) {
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
      target.scopeKind !== "global" ||
      target.scopeId !== "" ||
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
    if (
      findActiveByHash(ctx, scope, validation.contentHash, target.id) ||
      pendingHashes.has(validation.contentHash)
    ) {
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
  error: string,
  startedAt: number,
  digest?: string,
): void {
  try {
    insertMemoryJob(ctx, {
      kind: "extract",
      scope: GLOBAL_SCOPE,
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

// ============================================================================
// 对外入口
// ============================================================================

/**
 * 对一次聊天轮次执行自动归档。
 * 永不抛错：所有异常转换为 failed / skipped 结果。
 */
export async function archiveChatTurn(
  ctx: DbContext,
  sessionId: string,
  deps: MemoryArchiveDeps = {},
): Promise<MemoryArchiveOutcome> {
  let startedAt = Date.now();
  let markedBuilding = false;
  try {
    const session = getSession(ctx, sessionId);
    if (!session || (session.source ?? "chat") !== "chat") {
      return { status: "skipped", reason: "not-chat" };
    }

    const messages = readSessionMessages(ctx, sessionId) ?? [];
    const turns = collectTurns(messages);
    const current = turns[turns.length - 1];
    if (!current) return { status: "skipped", reason: "no-content" };

    const currentUser = userTextOf(current.user);
    if (!currentUser) return { status: "skipped", reason: "no-content" };

    // 关键词门禁：未命中直接返回，不读记忆、不调模型、不写库
    const matchedKeyword = matchMemoryTrigger(currentUser);
    if (!matchedKeyword) {
      return { status: "skipped", reason: "no-trigger" };
    }

    // 只有命中关键词、真正开始构建时才提示用户
    markedBuilding = true;
    setArchiveActive(sessionId, true, deps.onStatusChange);

    const currentAssistant = assistantTextOf(current.assistant);
    const previous = turns.length >= 2 ? turns[turns.length - 2] : undefined;
    const previousUser = previous ? userTextOf(previous.user) : "";
    const previousAssistant = previous ? assistantTextOf(previous.assistant) : "";

    const existing = listActiveMemories(ctx, GLOBAL_SCOPE).slice(
      0,
      EXISTING_MEMORIES_MAX,
    );
    const prompt = buildMemoryArchivePrompt({
      currentUser: clip(currentUser, CURRENT_USER_MAX),
      currentAssistant: clip(currentAssistant, CURRENT_ASSISTANT_MAX),
      previousUser: clip(previousUser, PREVIOUS_TURN_MAX),
      previousAssistant: clip(previousAssistant, PREVIOUS_TURN_MAX),
      existing: existing.map((item) => ({
        id: item.id,
        kind: item.kind,
        content: item.content,
      })),
    });

    const defaultCwd = getSetting(ctx, "defaultCwd")?.trim() || homedir();
    const cwd =
      session.cwd && existsSync(session.cwd) ? session.cwd : defaultCwd;

    startedAt = Date.now();
    const complete = deps.complete ?? defaultComplete;
    let raw: string;
    try {
      raw = await complete(prompt, cwd);
    } catch (err) {
      const message = errorMessage(err);
      recordFailedJob(ctx, message, startedAt);
      console.warn("[memory] 自动归档模型调用失败：", message);
      return { status: "failed", error: message, matchedKeyword };
    }

    let ops: MemoryArchiveOp[];
    try {
      ops = parseMemoryArchiveOps(raw);
    } catch (err) {
      const message = errorMessage(err);
      recordFailedJob(ctx, message, startedAt, clip(raw, 500));
      console.warn("[memory] 自动归档结果解析失败：", message);
      return { status: "failed", error: message, matchedKeyword };
    }

    const stats: MemoryArchiveStats = {
      added: 0,
      updated: 0,
      merged: 0,
      skipped: 0,
    };
    const actions = planActions(ctx, GLOBAL_SCOPE, ops, stats);
    const digest = buildDigest(ops, stats);
    const sourceMessageId = current.assistant?.id ?? current.user.id;
    const sourceEmployeeId =
      current.assistant?.employeeId ?? session.employeeId ?? null;

    try {
      ctx.transaction(() => {
        for (const action of actions) {
          if (action.type === "add") {
            createMemory(ctx, {
              scope: GLOBAL_SCOPE,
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
            updateMemory(
              ctx,
              action.targetId,
              action.draft,
              action.contentHash,
            );
          }
        }
        insertMemoryJob(ctx, {
          kind: "extract",
          scope: GLOBAL_SCOPE,
          status: "succeeded",
          statsJson: JSON.stringify(stats),
          digestMd: digest,
          startedAt,
          finishedAt: Date.now(),
        });
      });
    } catch (err) {
      const message = errorMessage(err);
      recordFailedJob(ctx, message, startedAt, digest);
      console.warn("[memory] 自动归档写入失败：", message);
      return { status: "failed", error: message, matchedKeyword };
    }

    const changed = actions.length > 0;
    if (changed) {
      await materializeGlobalMemory(ctx);
      try {
        deps.onChanged?.();
      } catch (err) {
        console.warn("[memory] 自动归档变更回调失败：", err);
      }
    }

    return {
      status: "completed",
      changed,
      stats,
      matchedKeyword,
    };
  } catch (err) {
    // 任何未预料异常（数据库关闭 / 读取失败等）都在这里收口，绝不外抛
    const message = errorMessage(err);
    console.warn("[memory] 自动归档异常：", message);
    recordFailedJob(ctx, message, startedAt);
    return { status: "failed", error: message, matchedKeyword: "" };
  } finally {
    if (markedBuilding) {
      setArchiveActive(sessionId, false, deps.onStatusChange);
    }
  }
}

export interface MemoryArchiveHooks {
  onChanged?: () => void;
  onStatusChange?: (building: boolean) => void;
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
