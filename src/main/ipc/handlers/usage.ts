/**
 * 用量统计 IPC
 *
 * 账本写入在 Agent 运行收尾（agent-service）完成，本 handler 只读聚合：
 * 区间总量、时间桶、来源 / 员工 / 模型分布，以及筛选下拉的选项。
 */

import { getDbContext } from "../../db/default-context";
import { listDigitalEmployees } from "../../db/repositories/employees";
import { aggregateUsage, listUsageByEmployee, listUsageByModel, listUsageByProject, listUsageBySession, listUsageGroups, usageFacetEmployees, usageFacetModels, usageLedgerStartedAt } from "../../db/repositories/usage";
import { handle } from "../register";
import { saveBinaryFile } from "../nativeUi";
import {
  USAGE_FILTER_DEFAULT_MODEL,
  USAGE_FILTER_NONE,
} from "../../db/repositories/usage";
import type { UsageAggregateRow } from "../../db/repositories/usage";
import { getMainLocale, t } from "../../i18n";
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
  return new Map(listDigitalEmployees(getDbContext()).map((item) => [item.id, item.name]));
}

function buildSummary(query: UsageQuery): UsageSummary {
  const now = Date.now();
  const locale = getMainLocale();
  const ledgerStartedAt = usageLedgerStartedAt(getDbContext());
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

  const groups = listUsageGroups(getDbContext(), 
    window.from,
    window.to,
    filters,
    granularity === "hour" ? "hour" : "day",
  );
  const buckets = aggregateUsageBuckets(plans, groups, granularity);
  const totals = toTotals(
    aggregateUsage(getDbContext(), window.from, window.to, filters),
  );

  const names = employeeNameMap();
  const byEmployee: UsageBreakdownRow[] = listUsageByEmployee(getDbContext(), window.from, window.to, filters)
    .map((row) => ({
      id: row.id ?? USAGE_FILTER_NONE,
      label:
        row.id === null
          ? t("usage.filter.genericAssistant")
          : names.get(row.id) ?? t("usage.filter.deletedEmployee"),
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  const byModel: UsageBreakdownRow[] = listUsageByModel(getDbContext(), window.from, window.to, filters)
    .map((row) => ({
      id: row.id ?? USAGE_FILTER_DEFAULT_MODEL,
           label: usageModelLabel(row.id, locale),
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  const byProject: UsageBreakdownRow[] = listUsageByProject(getDbContext(), window.from, window.to, filters)
    .map((row) => ({
      id: row.id ?? "__no_project__",
      label: row.label ?? t("usage.filter.noProject"),
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

   /* 会话 Top 榜只统计对话会话（由查询固定限定 source='chat'），其余筛选照常生效 */
  const topSessions = listUsageBySession(getDbContext(), window.from, window.to, filters, 5)
    .filter((row) => row.id !== null)
    .map((row) => ({
      id: row.id as string,
      // 查询已过滤掉被删除的会话；标题缺失（如空标题）时显示「未命名会话」
      label: row.label ?? t("shell.transcript.untitledSession"),
      tokens: row.tokens,
      costUsd: row.costUsd,
      turns: row.turns,
    }));

  /* 热力图需要小时粒度；今日视图的 groups 已是小时粒度，直接复用 */
  const hourRows =
    granularity === "hour"
      ? groups
      : listUsageGroups(getDbContext(), window.from, window.to, filters, "hour");

  const promptTokens =
    totals.tokens.input +
    totals.tokens.cacheRead +
    totals.tokens.cacheWrite;

  return {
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
    hourMatrix: aggregateUsageHourMatrix(hourRows),
    cache: {
      hitRate: promptTokens > 0 ? totals.tokens.cacheRead / promptTokens : 0,
    },
    generatedAt: now,
  };
}

function buildFacets(range: UsageRange): UsageFacets {
  const locale = getMainLocale();
  const ledgerStartedAt = usageLedgerStartedAt(getDbContext());
  const window = usageRangeWindow(range, Date.now(), ledgerStartedAt);
  const names = employeeNameMap();

  return {
    models: usageFacetModels(getDbContext(), window.from, window.to).map((row) => ({
      value: row.value ?? USAGE_FILTER_DEFAULT_MODEL,
      label: usageModelLabel(row.value, locale),
      tokens: row.tokens,
    })),
    employees: usageFacetEmployees(getDbContext(), window.from, window.to).map((row) => ({
      value: row.value ?? USAGE_FILTER_NONE,
      label:
        row.value === null
          ? t("usage.filter.genericAssistant")
          : names.get(row.value) ?? t("usage.filter.deletedEmployee"),
      tokens: row.tokens,
    })),
  };
}

export function registerUsageHandlers(): void {
  handle("usage:summary", (query) => buildSummary(query));
  handle("usage:facets", ({ range }) => buildFacets(range));
  handle("usage:export", ({ fileName, data }) => {
    if (!fileName.trim()) throw new Error("导出文件名不能为空");
    if (!(data instanceof Uint8Array)) throw new Error("导出数据格式无效");
    return saveBinaryFile(data, fileName.trim(), [
      { name: "Excel", extensions: ["xlsx"] },
    ]);
  });
}
