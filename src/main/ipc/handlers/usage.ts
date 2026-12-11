/**
 * 用量统计 IPC
 *
 * 账本写入在 Agent 运行收尾（agent-service）完成，本 handler 只读聚合：
 * 区间总量、时间桶、来源 / 员工 / 模型分布，以及筛选下拉的选项。
 */

import * as db from "../../db/sqlite";
import { handle } from "../register";
import {
  USAGE_FILTER_DEFAULT_MODEL,
  USAGE_FILTER_NONE,
} from "../../db/repositories/usage";
import type { UsageAggregateRow } from "../../db/repositories/usage";
import {
  aggregateUsageBuckets,
  aggregateUsageBySource,
  aggregateUsageHourMatrix,
  usageBucketPlans,
  usageModelLabel,
  usageRangeWindow,
  usageTokensOf,
} from "../../../shared/usage";
import type {
  UsageBreakdownRow,
  UsageFacets,
  UsageQuery,
  UsageRange,
  UsageSummary,
  UsageTotals,
} from "../../../shared/usage";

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
function employeeNameMap(): Map<string, string> {
  return new Map(db.listDigitalEmployees().map((item) => [item.id, item.name]));
}

function buildSummary(query: UsageQuery): UsageSummary {
  const now = Date.now();
  const ledgerStartedAt = db.usageLedgerStartedAt();
  const window = usageRangeWindow(query.range, now, ledgerStartedAt);
  const { granularity, plans } = usageBucketPlans(
    query.range,
    now,
    ledgerStartedAt,
  );
  const filters = {
    source: query.source ?? null,
    employeeId: query.employeeId ?? null,
    model: query.model ?? null,
  };

  const groups = db.listUsageGroups(
    window.from,
    window.to,
    filters,
    granularity === "hour" ? "hour" : "day",
  );
  const buckets = aggregateUsageBuckets(plans, groups, granularity);
  const totals = toTotals(
    db.aggregateUsage(window.from, window.to, filters),
  );

  const names = employeeNameMap();
  const byEmployee: UsageBreakdownRow[] = db
    .listUsageByEmployee(window.from, window.to, filters)
    .map((row) => ({
      id: row.id ?? USAGE_FILTER_NONE,
      label:
        row.id === null
          ? "通用助手"
          : names.get(row.id) ?? "已删除员工",
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  const byModel: UsageBreakdownRow[] = db
    .listUsageByModel(window.from, window.to, filters)
    .map((row) => ({
      id: row.id ?? USAGE_FILTER_DEFAULT_MODEL,
      label: usageModelLabel(row.id),
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  const byProject: UsageBreakdownRow[] = db
    .listUsageByProject(window.from, window.to, filters)
    .map((row) => ({
      id: row.id ?? "__no_project__",
      label: row.label ?? "未关联工作区",
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  const topSessions = db
    .listUsageBySession(window.from, window.to, filters, 5)
    .filter((row) => row.id !== null)
    .map((row) => ({
      id: row.id as string,
      label: row.label ?? "已删除的会话",
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  /* 热力图需要小时粒度；今日视图的 groups 已是小时粒度，直接复用 */
  const hourRows =
    granularity === "hour"
      ? groups
      : db.listUsageGroups(window.from, window.to, filters, "hour");

  const promptTokens =
    totals.tokens.input +
    totals.tokens.cacheRead +
    totals.tokens.cacheWrite;

  return {
    range: query.range,
    granularity,
    from: window.from,
    to: window.to,
    totals,
    buckets,
    bySource: aggregateUsageBySource(groups),
    byEmployee,
    byModel,
    byProject,
    topSessions,
    hourMatrix: aggregateUsageHourMatrix(hourRows),
    cache: {
      hitRate: promptTokens > 0 ? totals.tokens.cacheRead / promptTokens : 0,
    },
    generatedAt: now,
  };
}

function buildFacets(range: UsageRange): UsageFacets {
  const ledgerStartedAt = db.usageLedgerStartedAt();
  const window = usageRangeWindow(range, Date.now(), ledgerStartedAt);
  const names = employeeNameMap();

  return {
    models: db.usageFacetModels(window.from, window.to).map((row) => ({
      value: row.value ?? USAGE_FILTER_DEFAULT_MODEL,
      label: usageModelLabel(row.value),
      tokens: row.tokens,
    })),
    employees: db.usageFacetEmployees(window.from, window.to).map((row) => ({
      value: row.value ?? USAGE_FILTER_NONE,
      label:
        row.value === null
          ? "通用助手"
          : names.get(row.value) ?? "已删除员工",
      tokens: row.tokens,
    })),
  };
}

export function registerUsageHandlers(): void {
  handle("usage:summary", (query) => buildSummary(query));
  handle("usage:facets", ({ range }) => buildFacets(range));
}
