/**
 * 用量统计聚合服务
 *
 * 从 IPC handler 抽离，便于单测：所有查询显式接收 DbContext。
 * 优化点：
 * - 非「今日」范围的热力图直接按 星期 × 小时 在 SQL 中分组（最多 168 行），
 *   不再把整段区间的小时桶明细拉回 JS；
 * - 相同查询在短 TTL 内复用缓存，账本追加（MAX(id) 变化）时自动失效。
 */

import type { DbContext } from "../db/context";
import { listDigitalEmployees } from "../db/repositories/employees";
import {
  aggregateUsage,
  listUsageByEmployee,
  listUsageByModel,
  listUsageByProject,
  listUsageBySession,
  listUsageGroups,
  listUsageHourCells,
  usageFacetEmployees,
  usageFacetModels,
  usageLedgerStartedAt,
  USAGE_FILTER_DEFAULT_MODEL,
  USAGE_FILTER_NONE,
  type UsageAggregateRow,
} from "../db/repositories/usage";
import { getMainLocale, t } from "../i18n";
import type { Locale } from "../../shared/i18n";
import {
  aggregateUsageBuckets,
  aggregateUsageBySource,
  aggregateUsageHourCells,
  aggregateUsageHourMatrix,
  usageBucketPlans,
  usageModelLabel,
  usageRangeWindow,
  usageTokensOf,
} from "../../shared/usage";
import type {
  UsageBreakdownRow,
  UsageFacets,
  UsageQuery,
  UsageRange,
  UsageSummary,
  UsageTotals,
} from "../../shared/usage";

/** 摘要缓存 TTL：只合并短时间内的重复请求，数据变化由 ledgerVersion 立即失效 */
const SUMMARY_CACHE_TTL_MS = 3_000;
const CACHE_MAX_ENTRIES = 12;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const summaryCache = new Map<string, CacheEntry<UsageSummary>>();
const facetsCache = new Map<string, CacheEntry<UsageFacets>>();

export interface UsageSummaryOptions {
  locale?: Locale;
  now?: number;
  /** 测试可关闭缓存 */
  cache?: boolean;
}

/** 清空缓存（测试 / 数据修复后使用） */
export function clearUsageSummaryCache(): void {
  summaryCache.clear();
  facetsCache.clear();
}

function cacheGet<T>(cache: Map<string, CacheEntry<T>>, key: string, now: number): T | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= now) {
    cache.delete(key);
    return undefined;
  }
  // LRU：命中后移到末尾
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function cacheSet<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  now: number,
): void {
  cache.set(key, { expiresAt: now + SUMMARY_CACHE_TTL_MS, value });
  while (cache.size > CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** 账本只追加不删除：MAX(id) 变化即代表新增了用量行 */
function ledgerVersion(ctx: DbContext): number {
  const row = ctx
    .prepare("SELECT COALESCE(MAX(id), 0) AS maxId FROM usage_events")
    .get() as { maxId?: unknown } | undefined;
  const value = Number(row?.maxId ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function normalizeQueryKey(query: UsageQuery): string {
  return JSON.stringify({
    range: query.range,
    source: query.source ?? "all",
    employeeId: query.employeeId ?? "all",
    model: query.model ?? "all",
  });
}

function toTotals(row: UsageAggregateRow): UsageTotals {
  return {
    tokens: usageTokensOf(row),
    costUsd: row.costUsd,
    turns: row.turns,
    sessions: row.sessions,
    estimatedCost: row.estimated > 0,
  };
}

/** 员工 id → 当前名称；员工被删除后仍保留账本行，页面显示「已删除员工」 */
function employeeNameMap(ctx: DbContext): Map<string, string> {
  return new Map(listDigitalEmployees(ctx).map((item) => [item.id, item.name]));
}

export function buildUsageSummary(
  ctx: DbContext,
  query: UsageQuery,
  options: UsageSummaryOptions = {},
): UsageSummary {
  const locale = options.locale ?? getMainLocale();
  const now = options.now ?? Date.now();
  const useCache = options.cache !== false;
  const cacheKey = `${locale}\u0000${ledgerVersion(ctx)}\u0000${normalizeQueryKey(query)}`;
  if (useCache) {
    const cached = cacheGet(summaryCache, cacheKey, now);
    if (cached) return cached;
  }

  const ledgerStartedAt = usageLedgerStartedAt(ctx);
  const window = usageRangeWindow(query.range, now, ledgerStartedAt);
  const { granularity, plans } = usageBucketPlans(
    query.range,
    now,
    ledgerStartedAt,
    locale,
  );
  const filters = {
    source: query.source ?? null,
    employeeId: query.employeeId ?? null,
    model: query.model ?? null,
  };

  const groups = listUsageGroups(
    ctx,
    window.from,
    window.to,
    filters,
    granularity === "hour" ? "hour" : "day",
  );
  const buckets = aggregateUsageBuckets(plans, groups, granularity);
  const totals = toTotals(aggregateUsage(ctx, window.from, window.to, filters));

  const names = employeeNameMap(ctx);
  const byEmployee: UsageBreakdownRow[] = listUsageByEmployee(
    ctx,
    window.from,
    window.to,
    filters,
  ).map((row) => ({
    id: row.id ?? USAGE_FILTER_NONE,
    label:
      row.id === null
        ? t("usage.filter.genericAssistant")
        : names.get(row.id) ?? t("usage.filter.deletedEmployee"),
    tokens: row.tokens,
    costUsd: row.costUsd,
    turns: row.turns,
  }));

  const byModel: UsageBreakdownRow[] = listUsageByModel(
    ctx,
    window.from,
    window.to,
    filters,
  ).map((row) => ({
    id: row.id ?? USAGE_FILTER_DEFAULT_MODEL,
    label: usageModelLabel(row.id, locale),
    tokens: row.tokens,
    costUsd: row.costUsd,
    turns: row.turns,
  }));

  const byProject: UsageBreakdownRow[] = listUsageByProject(
    ctx,
    window.from,
    window.to,
    filters,
  ).map((row) => ({
    id: row.id ?? "__no_project__",
    label: row.label ?? t("usage.filter.noProject"),
    tokens: row.tokens,
    costUsd: row.costUsd,
    turns: row.turns,
  }));

  /* 会话 Top 榜只统计对话会话（由查询固定限定 source='chat'），其余筛选照常生效 */
  const topSessions = listUsageBySession(ctx, window.from, window.to, filters, 5)
    .filter((row) => row.id !== null)
    .map((row) => ({
      id: row.id as string,
      label: row.label ?? t("shell.transcript.untitledSession"),
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  /*
   * 热力图：今日视图的 groups 已是小时粒度直接复用；其它范围直接让 SQL
   * 按 星期 × 小时 聚合，避免跨越数月时拉回大量小时桶行。
   */
  const hourMatrix =
    granularity === "hour"
      ? aggregateUsageHourMatrix(groups)
      : aggregateUsageHourCells(
          listUsageHourCells(ctx, window.from, window.to, filters),
        );

  const promptTokens =
    totals.tokens.input +
    totals.tokens.cacheRead +
    totals.tokens.cacheWrite;

  const summary: UsageSummary = {
    range: query.range,
    query: {
      range: query.range,
      source: query.source ?? null,
      employeeId: query.employeeId ?? null,
      model: query.model ?? null,
    },
    granularity,
    from: window.from,
    to: window.to,
    totals,
    buckets,
    bySource: aggregateUsageBySource(groups, locale),
    byEmployee,
    byModel,
    byProject,
    topSessions,
    hourMatrix,
    cache: {
      hitRate: promptTokens > 0 ? totals.tokens.cacheRead / promptTokens : 0,
    },
    generatedAt: now,
  };

  if (useCache) cacheSet(summaryCache, cacheKey, summary, now);
  return summary;
}

export function buildUsageFacets(
  ctx: DbContext,
  range: UsageRange,
  options: UsageSummaryOptions = {},
): UsageFacets {
  const locale = options.locale ?? getMainLocale();
  const now = options.now ?? Date.now();
  const useCache = options.cache !== false;
  const cacheKey = `${locale}\u0000${ledgerVersion(ctx)}\u0000${range}`;
  if (useCache) {
    const cached = cacheGet(facetsCache, cacheKey, now);
    if (cached) return cached;
  }

  const ledgerStartedAt = usageLedgerStartedAt(ctx);
  const window = usageRangeWindow(range, now, ledgerStartedAt);
  const names = employeeNameMap(ctx);

  const facets: UsageFacets = {
    models: usageFacetModels(ctx, window.from, window.to).map((row) => ({
      value: row.value ?? USAGE_FILTER_DEFAULT_MODEL,
      label: usageModelLabel(row.value, locale),
      tokens: row.tokens,
    })),
    employees: usageFacetEmployees(ctx, window.from, window.to).map((row) => ({
      value: row.value ?? USAGE_FILTER_NONE,
      label:
        row.value === null
          ? t("usage.filter.genericAssistant")
          : names.get(row.value) ?? t("usage.filter.deletedEmployee"),
      tokens: row.tokens,
    })),
  };

  if (useCache) cacheSet(facetsCache, cacheKey, facets, now);
  return facets;
}
