/**
 * 记忆（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 * 所有查询都按 (scope_kind, scope_id) 限定作用域，为后续员工 / 项目记忆预留。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type {
  MemoryDraft,
  MemoryItem,
  MemoryKind,
  MemoryScopeKind,
  MemorySource,
} from "../../../shared/types";
import {
  MEMORY_KINDS_BY_SCOPE,
  type MemoryScope,
} from "../../../shared/memory";

// ============================================================================
// 行映射
// ============================================================================

function toMemoryKind(
  value: unknown,
  scopeKind: MemoryScopeKind,
): MemoryKind {
  const allowed = MEMORY_KINDS_BY_SCOPE[scopeKind] as readonly string[];
  return typeof value === "string" && allowed.includes(value)
    ? (value as MemoryKind)
    : "other";
}

function toScopeKind(value: unknown): MemoryScopeKind {
  return value === "employee" || value === "project" ? value : "global";
}

function rowToMemory(row: any): MemoryItem {
  const scopeKind = toScopeKind(row.scope_kind);
  return {
    id: row.id,
    scopeKind,
    scopeId: row.scope_id ?? "",
    kind: toMemoryKind(row.kind, scopeKind),
    content: row.content ?? "",
    importance:
      typeof row.importance === "number" && Number.isFinite(row.importance)
        ? row.importance
        : 3,
    pinned: row.pinned === 1,
    status: row.status === "archived" ? "archived" : "active",
    source:
      row.source === "extract" || row.source === "consolidate"
        ? (row.source as MemorySource)
        : "manual",
    sourceSessionId: row.source_session_id ?? null,
    sourceSessionTitle: row.source_session_title ?? null,
    sourceMessageId: row.source_message_id ?? null,
    sourceEmployeeId: row.source_employee_id ?? null,
    confidence:
      typeof row.confidence === "number" && Number.isFinite(row.confidence)
        ? row.confidence
        : 1,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
    lastUsedAt:
      row.last_used_at === null || row.last_used_at === undefined
        ? null
        : Number(row.last_used_at),
    useCount: Number(row.use_count ?? 0),
  };
}

// ============================================================================
// 查询
// ============================================================================

export interface MemoryListFilter {
  kind?: MemoryKind | "all";
  query?: string;
}

/** 列出某作用域记忆；默认按置顶、重要度、最近更新排序 */
export function listMemories(
  ctx: DbContext,
  scope: MemoryScope,
  filter: MemoryListFilter = {},
): MemoryItem[] {
  const where: string[] = [
    "scope_kind = ?",
    "scope_id = ?",
    "status = 'active'",
  ];
  const params: unknown[] = [scope.kind, scope.id];

  if (filter.kind && filter.kind !== "all") {
    where.push("kind = ?");
    params.push(filter.kind);
  }
  const query = filter.query?.trim();
  if (query) {
    where.push("instr(lower(content), lower(?)) > 0");
    params.push(query);
  }

  const rows = ctx
    .prepare(
      `SELECT * FROM memories
       WHERE ${where.join(" AND ")}
       ORDER BY pinned DESC, importance DESC, updated_at DESC, created_at DESC`,
    )
    .all(...params) as any[];
  return rows.map(rowToMemory);
}

export interface MemoryAcrossScopesFilter {
  /** 限定某个项目 / 员工；不传或空串表示该作用域下的全部 */
  scopeId?: string;
  kind?: MemoryKind | "all";
  query?: string;
}

/** 列出某一类作用域下的全部 active 记忆（跨工作区 / 跨员工聚合，供管理页筛选） */
export function listMemoriesAcrossScopes(
  ctx: DbContext,
  scopeKind: MemoryScopeKind,
  filter: MemoryAcrossScopesFilter = {},
): MemoryItem[] {
  const where: string[] = ["scope_kind = ?", "status = 'active'"];
  const params: unknown[] = [scopeKind];

  const scopeId = filter.scopeId?.trim();
  if (scopeId) {
    where.push("scope_id = ?");
    params.push(scopeId);
  }
  if (filter.kind && filter.kind !== "all") {
    where.push("kind = ?");
    params.push(filter.kind);
  }
  const query = filter.query?.trim();
  if (query) {
    where.push("instr(lower(content), lower(?)) > 0");
    params.push(query);
  }

  const rows = ctx
    .prepare(
      `SELECT * FROM memories
       WHERE ${where.join(" AND ")}
       ORDER BY pinned DESC, importance DESC, updated_at DESC, created_at DESC`,
    )
    .all(...params) as any[];
  return rows.map(rowToMemory);
}

export interface MemoryScopeCountRow {
  scopeKind: MemoryScopeKind;
  scopeId: string;
  total: number;
  pinned: number;
  auto: number;
}

/** 统计全部 active 记忆，按作用域分组（记忆管理页左侧导航与总览用） */
export function countActiveMemoriesByScope(
  ctx: DbContext,
): MemoryScopeCountRow[] {
  const rows = ctx
    .prepare(
      `SELECT scope_kind,
              scope_id,
              COUNT(*) AS total,
              SUM(CASE WHEN pinned = 1 THEN 1 ELSE 0 END) AS pinned,
              SUM(CASE WHEN source IN ('extract', 'consolidate') THEN 1 ELSE 0 END) AS auto
       FROM memories
       WHERE status = 'active'
       GROUP BY scope_kind, scope_id`,
    )
    .all() as any[];
  return rows.map((row) => ({
    scopeKind: toScopeKind(row.scope_kind),
    scopeId: row.scope_id ?? "",
    total: Number(row.total ?? 0),
    pinned: Number(row.pinned ?? 0),
    auto: Number(row.auto ?? 0),
  }));
}

export function getMemory(ctx: DbContext, id: string): MemoryItem | null {
  const row = ctx.prepare("SELECT * FROM memories WHERE id = ?").get(id) as
    | any
    | undefined;
  return row ? rowToMemory(row) : null;
}

/** 同作用域内按内容哈希查找 active 记忆（去重 / 冲突判断） */
export function findActiveByHash(
  ctx: DbContext,
  scope: MemoryScope,
  hash: string,
  excludeId?: string,
): MemoryItem | null {
  const row = ctx
    .prepare(
      `SELECT * FROM memories
       WHERE scope_kind = ? AND scope_id = ? AND content_hash = ?
         AND status = 'active' AND id <> ?`,
    )
    .get(scope.kind, scope.id, hash, excludeId ?? "") as any | undefined;
  return row ? rowToMemory(row) : null;
}

/** 读取某作用域全部 active 记忆（编译注入段落用） */
export function listActiveMemories(
  ctx: DbContext,
  scope: MemoryScope,
): MemoryItem[] {
  const rows = ctx
    .prepare(
      `SELECT * FROM memories
       WHERE scope_kind = ? AND scope_id = ? AND status = 'active'
       ORDER BY pinned DESC, importance DESC, updated_at DESC, created_at DESC`,
    )
    .all(scope.kind, scope.id) as any[];
  return rows.map(rowToMemory);
}

// ============================================================================
// 写入
// ============================================================================

export interface CreateMemoryInput {
  scope: MemoryScope;
  draft: MemoryDraft;
  contentHash: string;
  source?: MemorySource;
  confidence?: number;
  sourceSessionId?: string | null;
  sourceSessionTitle?: string | null;
  sourceMessageId?: string | null;
  sourceEmployeeId?: string | null;
}

export function createMemory(
  ctx: DbContext,
  input: CreateMemoryInput,
): MemoryItem {
  const id = randomUUID();
  const now = Date.now();
  ctx
    .prepare(
      `INSERT INTO memories (
         id, scope_kind, scope_id, kind, content, importance, pinned, status,
         source, source_session_id, source_session_title, source_message_id,
         source_employee_id, confidence, content_hash, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.scope.kind,
      input.scope.id,
      input.draft.kind,
      input.draft.content,
      input.draft.importance,
      input.draft.pinned ? 1 : 0,
      input.source ?? "manual",
      input.sourceSessionId ?? null,
      input.sourceSessionTitle ?? null,
      input.sourceMessageId ?? null,
      input.sourceEmployeeId ?? null,
      input.confidence ?? 1,
      input.contentHash,
      now,
      now,
    );
  return getMemory(ctx, id)!;
}

export function updateMemory(
  ctx: DbContext,
  id: string,
  draft: MemoryDraft,
  contentHash: string,
): MemoryItem | null {
  const info = ctx
    .prepare(
      `UPDATE memories
       SET kind = ?, content = ?, importance = ?, pinned = ?,
           content_hash = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      draft.kind,
      draft.content,
      draft.importance,
      draft.pinned ? 1 : 0,
      contentHash,
      Date.now(),
      id,
    );
  return info.changes > 0 ? getMemory(ctx, id) : null;
}

export function setMemoryPinned(
  ctx: DbContext,
  id: string,
  pinned: boolean,
): MemoryItem | null {
  const info = ctx
    .prepare("UPDATE memories SET pinned = ?, updated_at = ? WHERE id = ?")
    .run(pinned ? 1 : 0, Date.now(), id);
  return info.changes > 0 ? getMemory(ctx, id) : null;
}

/** 用户显式删除：物理删除单条（自动整理只归档，不调用这里） */
export function deleteMemory(ctx: DbContext, id: string): boolean {
  return ctx.prepare("DELETE FROM memories WHERE id = ?").run(id).changes > 0;
}

// ============================================================================
// 作用域清理（为员工 / 项目删除与清空全部预留）
// ============================================================================

export function deleteMemoriesByScope(
  ctx: DbContext,
  scope: MemoryScope,
): number {
  return ctx
    .prepare("DELETE FROM memories WHERE scope_kind = ? AND scope_id = ?")
    .run(scope.kind, scope.id).changes;
}

/** 删除某作用域的全部记忆数据（memories / memory_jobs / memory_ingestions） */
export function deleteMemoryScopeData(
  ctx: DbContext,
  scope: MemoryScope,
): void {
  ctx.transaction(() => {
    ctx
      .prepare("DELETE FROM memories WHERE scope_kind = ? AND scope_id = ?")
      .run(scope.kind, scope.id);
    ctx
      .prepare("DELETE FROM memory_jobs WHERE scope_kind = ? AND scope_id = ?")
      .run(scope.kind, scope.id);
    ctx
      .prepare(
        "DELETE FROM memory_ingestions WHERE scope_kind = ? AND scope_id = ?",
      )
      .run(scope.kind, scope.id);
  });
}

/** 清空全部记忆数据（三张表），供「清空全部记忆」使用 */
export function clearAllMemoryData(ctx: DbContext): void {
  ctx.transaction(() => {
    ctx.prepare("DELETE FROM memories").run();
    ctx.prepare("DELETE FROM memory_ingestions").run();
    ctx.prepare("DELETE FROM memory_jobs").run();
  });
}

/** 会话删除：清掉该会话在全部作用域的水位线 */
export function clearIngestionsForSession(
  ctx: DbContext,
  sessionId: string,
): void {
  ctx.prepare("DELETE FROM memory_ingestions WHERE session_id = ?").run(sessionId);
}

/** 会话删除：记忆保留，只断开来源会话引用（标题快照保留） */
export function detachSessionSource(
  ctx: DbContext,
  sessionIds: readonly string[],
): void {
  if (sessionIds.length === 0) return;
  const stmt = ctx.prepare(
    "UPDATE memories SET source_session_id = NULL WHERE source_session_id = ?",
  );
  ctx.transaction(() => {
    for (const sessionId of sessionIds) stmt.run(sessionId);
  });
}

// ============================================================================
// 任务日志（memory_jobs）
// ============================================================================

export interface CreateMemoryJobInput {
  kind: "extract" | "consolidate";
  scope: MemoryScope;
  status: "running" | "succeeded" | "failed";
  statsJson?: string;
  digestMd?: string | null;
  error?: string | null;
  startedAt: number;
  finishedAt?: number | null;
}

export function insertMemoryJob(
  ctx: DbContext,
  input: CreateMemoryJobInput,
): string {
  const id = randomUUID();
  ctx
    .prepare(
      `INSERT INTO memory_jobs (
         id, kind, scope_kind, scope_id, status, stats_json, digest_md, error,
         started_at, finished_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.kind,
      input.scope.kind,
      input.scope.id,
      input.status,
      input.statsJson ?? "{}",
      input.digestMd ?? null,
      input.error ?? null,
      input.startedAt,
      input.finishedAt ?? null,
    );
  return id;
}

/** 注入统计回写：异步批量记录哪些记忆被使用过 */
export function touchMemoriesUsed(
  ctx: DbContext,
  ids: readonly string[],
  usedAt: number = Date.now(),
): void {
  if (ids.length === 0) return;
  const stmt = ctx.prepare(
    "UPDATE memories SET last_used_at = ?, use_count = use_count + 1 WHERE id = ?",
  );
  ctx.transaction(() => {
    for (const id of ids) stmt.run(usedAt, id);
  });
}
