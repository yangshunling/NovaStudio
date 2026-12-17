/**
 * 用量账本（SQLite repository）
 *
 * 每次 Agent 运行结束写一行：一轮 = 一行，保留来源 / 会话 / 员工 / 模型，
 * 四类 token 分开累计。统计页只读聚合结果，不读明细。
 *
 * 口径：
 * - 只记录 CLI 结束行回报的整轮汇总（scope 缺省的 usage 事件）；
 *   scope="context" 的上下文快照不进入账本，避免重复累计。
 * - 费用优先用 CLI 回报的 total_cost_usd；未回报时按模型价目估算，
 *   并在行上标记 cost_estimated=1，页面据此提示「含估算」。
 */

import type { DbContext } from "../context";
import type {
  UsageHourCell,
  UsageSource,
  UsageTokens,
} from "../../../shared/usage";
import { estimateUsageCostUsd } from "../../../shared/usage";

/** 过滤值约定：null / "all" 表示不过滤，特殊哨兵表示 NULL 分组 */
const USAGE_FILTER_ALL = "all";
export const USAGE_FILTER_NONE = "__none__";
export const USAGE_FILTER_DEFAULT_MODEL = "__default__";

export interface UsageFilter {
  source?: UsageSource | string | null;
  employeeId?: string | null;
  model?: string | null;
}

interface UsageRecordInput {
  sessionId: string | null;
  projectId: string | null;
  source: UsageSource;
  employeeId: string | null;
  agentId: string | null;
  model: string | null;
  tokens: UsageTokens;
  /** CLI 回报的费用；null 表示未回报，写入时按价目估算 */
  costUsd: number | null;
  durationMs: number | null;
  createdAt: number;
}

export interface UsageAggregateRow {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  costUsd: number;
  turns: number;
  sessions: number;
  durationMs: number;
  estimated: number;
}

interface UsageGroupRowRaw {
  bucket: string;
  source: UsageSource;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  costUsd: number;
  turns: number;
  sessions: number;
}

interface UsageBreakdownRowRaw {
  id: string | null;
  tokens: number;
  costUsd: number;
  turns: number;
}

interface UsageFacetRowRaw {
  value: string | null;
  tokens: number;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** 写一行用量；费用缺省时按模型价目估算并标记 */
export function recordUsageEvent(ctx: DbContext, input: UsageRecordInput): void {
  const tokens = input.tokens;
  const reportedCost = input.costUsd;
  const reported =
    reportedCost !== null &&
    Number.isFinite(reportedCost) &&
    reportedCost >= 0;
  const cost = reported
    ? (reportedCost as number)
    : estimateUsageCostUsd(tokens, input.model);

  ctx.prepare(
    `INSERT INTO usage_events (
       session_id, project_id, source, employee_id, agent_id, model,
       input_tokens, cache_read_tokens, cache_write_tokens, output_tokens,
       cost_usd, cost_estimated, duration_ms, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.sessionId,
    input.projectId,
    input.source,
    input.employeeId,
    input.agentId,
    input.model,
    Math.max(0, Math.round(tokens.input)),
    Math.max(0, Math.round(tokens.cacheRead)),
    Math.max(0, Math.round(tokens.cacheWrite)),
    Math.max(0, Math.round(tokens.output)),
    Math.round(cost * 1_000_000) / 1_000_000,
    reported ? 0 : 1,
    input.durationMs === null ? null : Math.max(0, Math.round(input.durationMs)),
    input.createdAt,
  );
}

/**
 * 拼出 WHERE 子句；参数顺序与占位符一致。
 *
 * alias 用于带 JOIN 的查询：projects / sessions 也有 created_at、
 * sessions 还有 employee_id / model，列名必须带表别名，否则 SQLite
 * 会报 ambiguous column name。
 */
function buildWhere(
  from: number,
  to: number,
  filters: UsageFilter,
  alias = "",
): { sql: string; params: unknown[] } {
  const clauses = [`${alias}created_at >= ?`, `${alias}created_at < ?`];
  const params: unknown[] = [from, to];

  const source = filters.source;
  if (source && source !== USAGE_FILTER_ALL) {
    clauses.push(`${alias}source = ?`);
    params.push(source);
  }

  const employeeId = filters.employeeId;
  if (employeeId === USAGE_FILTER_NONE) {
    clauses.push(`${alias}employee_id IS NULL`);
  } else if (employeeId && employeeId !== USAGE_FILTER_ALL) {
    clauses.push(`${alias}employee_id = ?`);
    params.push(employeeId);
  }

  const model = filters.model;
  if (model === USAGE_FILTER_DEFAULT_MODEL) {
    clauses.push(`${alias}model IS NULL`);
  } else if (model && model !== USAGE_FILTER_ALL) {
    clauses.push(`${alias}model = ?`);
    params.push(model);
  }

  return { sql: clauses.join(" AND "), params };
}

/** 区间总量（会话数按 session_id 去重，费用含估算标记） */
export function aggregateUsage(ctx: DbContext,
  from: number,
  to: number,
  filters: UsageFilter,
): UsageAggregateRow {
  const where = buildWhere(from, to, filters);
  const row = ctx
    .prepare(
      `SELECT
         COALESCE(SUM(input_tokens), 0) AS input,
         COALESCE(SUM(cache_read_tokens), 0) AS cacheRead,
         COALESCE(SUM(cache_write_tokens), 0) AS cacheWrite,
         COALESCE(SUM(output_tokens), 0) AS output,
         COALESCE(SUM(cost_usd), 0) AS costUsd,
         COUNT(*) AS turns,
         COUNT(DISTINCT session_id) AS sessions,
         COALESCE(SUM(duration_ms), 0) AS durationMs,
         COALESCE(SUM(cost_estimated), 0) AS estimated
       FROM usage_events
       WHERE ${where.sql}`,
    )
    .get(...where.params) as Record<string, unknown> | undefined;

  return {
    input: num(row?.input),
    cacheRead: num(row?.cacheRead),
    cacheWrite: num(row?.cacheWrite),
    output: num(row?.output),
    costUsd: num(row?.costUsd),
    turns: num(row?.turns),
    sessions: num(row?.sessions),
    durationMs: num(row?.durationMs),
    estimated: num(row?.estimated),
  };
}

/**
 * 按桶 + 来源分组。
 *
 * grouping=hour 用于「今日」；day 用于 7 / 30 / 90 天（周桶由上层再把日行
 * 合并成 7 天一段）。key 与 shared/usage.ts 的 localDayKey/localHourKey 一致。
 */
export function listUsageGroups(ctx: DbContext,
  from: number,
  to: number,
  filters: UsageFilter,
  grouping: "hour" | "day",
): UsageGroupRowRaw[] {
  const where = buildWhere(from, to, filters);
  const bucketExpr =
    grouping === "hour"
      ? "strftime('%Y-%m-%dT%H', created_at / 1000.0, 'unixepoch', 'localtime')"
      : "strftime('%Y-%m-%d', created_at / 1000.0, 'unixepoch', 'localtime')";
  const rows = ctx
    .prepare(
      `SELECT
         ${bucketExpr} AS bucket,
         source,
         COALESCE(SUM(input_tokens), 0) AS input,
         COALESCE(SUM(cache_read_tokens), 0) AS cacheRead,
         COALESCE(SUM(cache_write_tokens), 0) AS cacheWrite,
         COALESCE(SUM(output_tokens), 0) AS output,
         COALESCE(SUM(cost_usd), 0) AS costUsd,
         COUNT(*) AS turns,
         COUNT(DISTINCT session_id) AS sessions
       FROM usage_events
       WHERE ${where.sql}
       GROUP BY bucket, source
       ORDER BY bucket ASC`,
    )
    .all(...where.params) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    bucket: String(row.bucket ?? ""),
    source: (row.source === "workflow" || row.source === "automation"
      ? row.source
      : "chat") as UsageSource,
    input: num(row.input),
    cacheRead: num(row.cacheRead),
    cacheWrite: num(row.cacheWrite),
    output: num(row.output),
    costUsd: num(row.costUsd),
    turns: num(row.turns),
    sessions: num(row.sessions),
  }));
}

/**
 * 按「星期 × 小时」直接聚合 token 总量（热力图专用）。
 * 结果最多 168 行，避免把完整的小时桶序列（可达成千上万行）经 SQL 搬进 JS。
 */
export function listUsageHourCells(
  ctx: DbContext,
  from: number,
  to: number,
  filters: UsageFilter,
): UsageHourCell[] {
  const where = buildWhere(from, to, filters);
  const rows = ctx
    .prepare(
      `SELECT
         CAST(strftime('%w', created_at / 1000.0, 'unixepoch', 'localtime') AS INTEGER) AS weekday,
         CAST(strftime('%H', created_at / 1000.0, 'unixepoch', 'localtime') AS INTEGER) AS hour,
         COALESCE(SUM(input_tokens + cache_read_tokens + cache_write_tokens + output_tokens), 0) AS tokens
       FROM usage_events
       WHERE ${where.sql}
       GROUP BY weekday, hour
       ORDER BY weekday ASC, hour ASC`,
    )
    .all(...where.params) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    weekday: num(row.weekday),
    hour: num(row.hour),
    tokens: num(row.tokens),
  }));
}

/** 按数字员工聚合；employee_id 为 NULL 的分组由页面显示为「通用助手」 */
export function listUsageByEmployee(ctx: DbContext,
  from: number,
  to: number,
  filters: UsageFilter,
): UsageBreakdownRowRaw[] {
  const where = buildWhere(from, to, filters);
  const rows = ctx
    .prepare(
      `SELECT
         employee_id AS id,
         COALESCE(SUM(input_tokens + cache_read_tokens + cache_write_tokens + output_tokens), 0) AS tokens,
         COALESCE(SUM(cost_usd), 0) AS costUsd,
         COUNT(*) AS turns
       FROM usage_events
       WHERE ${where.sql}
       GROUP BY employee_id
       ORDER BY tokens DESC`,
    )
    .all(...where.params) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: typeof row.id === "string" ? row.id : null,
    tokens: num(row.tokens),
    costUsd: num(row.costUsd),
    turns: num(row.turns),
  }));
}

/** 按模型聚合；model 为 NULL 的分组由页面显示为「默认模型」 */
export function listUsageByModel(ctx: DbContext,
  from: number,
  to: number,
  filters: UsageFilter,
): UsageBreakdownRowRaw[] {
  const where = buildWhere(from, to, filters);
  const rows = ctx
    .prepare(
      `SELECT
         model AS id,
         COALESCE(SUM(input_tokens + cache_read_tokens + cache_write_tokens + output_tokens), 0) AS tokens,
         COALESCE(SUM(cost_usd), 0) AS costUsd,
         COUNT(*) AS turns
       FROM usage_events
       WHERE ${where.sql}
       GROUP BY model
       ORDER BY tokens DESC`,
    )
    .all(...where.params) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: typeof row.id === "string" ? row.id : null,
    tokens: num(row.tokens),
    costUsd: num(row.costUsd),
    turns: num(row.turns),
  }));
}

/** 按工作区聚合；project_id 为 NULL 的分组由页面显示为「未关联工作区」 */
export function listUsageByProject(ctx: DbContext,
  from: number,
  to: number,
  filters: UsageFilter,
): Array<UsageBreakdownRowRaw & { label: string | null }> {
  const where = buildWhere(from, to, filters, "ue.");
  const rows = ctx
    .prepare(
      `SELECT
         ue.project_id AS id,
         p.name AS label,
         COALESCE(SUM(ue.input_tokens + ue.cache_read_tokens + ue.cache_write_tokens + ue.output_tokens), 0) AS tokens,
         COALESCE(SUM(ue.cost_usd), 0) AS costUsd,
         COUNT(*) AS turns
       FROM usage_events ue
       LEFT JOIN projects p ON p.id = ue.project_id
       WHERE ${where.sql}
       GROUP BY ue.project_id
       ORDER BY tokens DESC`,
    )
    .all(...where.params) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: typeof row.id === "string" ? row.id : null,
    label: typeof row.label === "string" ? row.label : null,
    tokens: num(row.tokens),
    costUsd: num(row.costUsd),
    turns: num(row.turns),
  }));
}

/**
 * 按会话聚合（取 token 最多的前 N 条）。
 * 只统计对话会话：工作流节点与自动化任务也走同一个账本，但不是「会话」，
 * 查询固定附加 ue.source = 'chat'，因此来源筛选为工作流 / 自动化时结果为空。
 * 已删除的会话不再参与排行：INNER JOIN 后 LIMIT 在过滤后的集合上生效，
 * 空出的名额由仍然存在的会话按用量顺延补上。
 * 账本本身不删，区间总量 / 来源 / 员工等汇总仍包含已删除会话的历史消耗。
 */
export function listUsageBySession(ctx: DbContext,
  from: number,
  to: number,
  filters: UsageFilter,
  limit: number,
): Array<UsageBreakdownRowRaw & { label: string | null }> {
  const where = buildWhere(from, to, filters, "ue.");
  const rows = ctx
    .prepare(
      `SELECT
         ue.session_id AS id,
         s.title AS label,
         COALESCE(SUM(ue.input_tokens + ue.cache_read_tokens + ue.cache_write_tokens + ue.output_tokens), 0) AS tokens,
         COALESCE(SUM(ue.cost_usd), 0) AS costUsd,
         COUNT(*) AS turns
       FROM usage_events ue
       INNER JOIN sessions s ON s.id = ue.session_id
       WHERE ${where.sql} AND ue.source = 'chat'
       GROUP BY ue.session_id
       ORDER BY tokens DESC
       LIMIT ?`,
    )
    .all(...where.params, limit) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: typeof row.id === "string" ? row.id : null,
    label: typeof row.label === "string" ? row.label : null,
    tokens: num(row.tokens),
    costUsd: num(row.costUsd),
    turns: num(row.turns),
  }));
}

/**
 * 筛选选项：只按时间范围统计，不受当前筛选影响，
 * 否则选了一个模型之后其他模型就从下拉里消失了。
 */
export function usageFacetModels(ctx: DbContext,
  from: number,
  to: number,
): UsageFacetRowRaw[] {
  const rows = ctx
    .prepare(
      `SELECT
         model AS value,
         COALESCE(SUM(input_tokens + cache_read_tokens + cache_write_tokens + output_tokens), 0) AS tokens
       FROM usage_events
       WHERE created_at >= ? AND created_at < ?
       GROUP BY model
       ORDER BY tokens DESC`,
    )
    .all(from, to) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    value: typeof row.value === "string" ? row.value : null,
    tokens: num(row.tokens),
  }));
}

/** 账本最早一条记录的时间；用于判断上一周期是否有完整历史可比 */
export function usageLedgerStartedAt(ctx: DbContext): number | null {
  const row = ctx
    .prepare("SELECT MIN(created_at) AS startedAt FROM usage_events")
    .get() as { startedAt?: unknown } | undefined;
  return typeof row?.startedAt === "number" ? row.startedAt : null;
}

export function usageFacetEmployees(ctx: DbContext,
  from: number,
  to: number,
): UsageFacetRowRaw[] {
  const rows = ctx
    .prepare(
      `SELECT
         employee_id AS value,
         COALESCE(SUM(input_tokens + cache_read_tokens + cache_write_tokens + output_tokens), 0) AS tokens
       FROM usage_events
       WHERE created_at >= ? AND created_at < ?
       GROUP BY employee_id
       ORDER BY tokens DESC`,
    )
    .all(from, to) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    value: typeof row.value === "string" ? row.value : null,
    tokens: num(row.tokens),
  }));
}
