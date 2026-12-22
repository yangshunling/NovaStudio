import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateUsageBuckets,
  aggregateUsageBySource,
  aggregateUsageHourMatrix,
  estimateUsageCostUsd,
  localDayKey,
  localHourKey,
  parseLocalDayKey,
  parseLocalHourKey,
  usageBucketPlans,
  usageModelLabel,
  usageRangeWindow,
  usageTokensOf,
} from "../src/shared/usage.ts";
import type { UsageGroupRow } from "../src/shared/usage.ts";
import { DAY_MS, startOfDay } from "../src/shared/time.ts";

const NOW = new Date(2026, 11, 11, 14, 30, 0, 0).getTime();
const TODAY = startOfDay(NOW);

test("30 天窗口包含今天，取紧邻的完整 30 天", () => {
  const window = usageRangeWindow("30d", NOW);
  assert.equal(window.from, TODAY - 29 * DAY_MS);
  assert.equal(window.to, NOW);
});

test("全部区间从账本最早记录开始，并按跨度选择分桶粒度", () => {
  const earliest = NOW - 120 * DAY_MS;
  const window = usageRangeWindow("all", NOW, earliest);
  assert.equal(window.from, startOfDay(earliest));
  assert.equal(window.to, NOW);

  assert.equal(
    usageBucketPlans("all", NOW, NOW - 30 * DAY_MS).granularity,
    "day",
  );
  assert.equal(usageBucketPlans("all", NOW, earliest).granularity, "week");
  assert.equal(usageBucketPlans("all", NOW, null).granularity, "hour");

  const noLedger = usageRangeWindow("all", NOW, null);
  assert.equal(noLedger.from, TODAY);
});

test("今日窗口从 0 点到当前时刻", () => {
  const window = usageRangeWindow("today", NOW);
  assert.equal(window.from, TODAY);
  assert.equal(window.to, NOW);
});

test("今日按小时出桶，最后一个小时只到当前时刻", () => {
  const { granularity, plans } = usageBucketPlans("today", NOW);
  assert.equal(granularity, "hour");
  assert.equal(plans.length, 15); // 0:00 - 14:00
  assert.equal(plans[0].key, localHourKey(TODAY));
  assert.equal(plans[0].label, "00:00");
  assert.equal(plans[plans.length - 1].label, "14:00");
  assert.equal(plans[plans.length - 1].end, NOW);
});

test("30 天按天出桶，90 天按 7 天一段出桶", () => {
  const daily = usageBucketPlans("30d", NOW);
  assert.equal(daily.granularity, "day");
  assert.equal(daily.plans.length, 30);
  assert.equal(daily.plans[0].start, TODAY - 29 * DAY_MS);
  assert.equal(daily.plans[29].label, "12/11");

  const weekly = usageBucketPlans("90d", NOW);
  assert.equal(weekly.granularity, "week");
  assert.equal(weekly.plans.length, 13);
  assert.equal(weekly.plans[0].label, "9/13");
  assert.equal(weekly.plans[12].end, NOW);
});

test("日 key 与小时 key 可还原成本地时间", () => {
  assert.equal(parseLocalDayKey(localDayKey(NOW)), TODAY);
  assert.equal(
    parseLocalHourKey(localHourKey(NOW)),
    new Date(2026, 11, 11, 14, 0, 0, 0).getTime(),
  );
  assert.ok(Number.isNaN(parseLocalDayKey("not-a-day")));
  assert.ok(Number.isNaN(parseLocalDayKey("2026-13-40")));
  assert.ok(Number.isNaN(parseLocalHourKey("2026-02-30T10")));
  assert.ok(Number.isNaN(parseLocalHourKey("2026-01-01T25")));
});

test("行聚合按天归入桶，并把来源拆开", () => {
  const { plans } = usageBucketPlans("7d", NOW);
  const day0 = plans[0].key;
  const day1 = plans[1].key;
  const rows: UsageGroupRow[] = [
    {
      bucket: day0,
      source: "chat",
      input: 100,
      cacheRead: 50,
      cacheWrite: 10,
      output: 5,
      costUsd: 1,
      turns: 2,
      sessions: 1,
    },
    {
      bucket: day0,
      source: "workflow",
      input: 20,
      cacheRead: 10,
      cacheWrite: 0,
      output: 2,
      costUsd: 0.5,
      turns: 1,
      sessions: 1,
    },
    {
      bucket: day1,
      source: "automation",
      input: 7,
      cacheRead: 3,
      cacheWrite: 1,
      output: 1,
      costUsd: 0.1,
      turns: 1,
      sessions: 1,
    },
    {
      bucket: day1,
      source: "group",
      input: 4,
      cacheRead: 0,
      cacheWrite: 0,
      output: 2,
      costUsd: 0.05,
      turns: 1,
      sessions: 1,
    },
  ];

  const buckets = aggregateUsageBuckets(plans, rows, "day");
  assert.equal(buckets.length, 7);
  assert.deepEqual(buckets[0].tokens, {
    input: 120,
    cacheRead: 60,
    cacheWrite: 10,
    output: 7,
    total: 197,
  });
  assert.equal(buckets[0].costUsd, 1.5);
  assert.equal(buckets[0].turns, 3);
  assert.equal(buckets[0].sessions, 2);
  assert.deepEqual(buckets[0].sources, {
    chat: 165,
    workflow: 32,
    automation: 0,
    group: 0,
  });
  assert.equal(buckets[1].tokens.total, 18);
  assert.equal(buckets[1].sources.automation, 12);
  assert.equal(buckets[1].sources.group, 6);
});

test("周桶从日行按日期范围归并", () => {
  const { plans } = usageBucketPlans("90d", NOW);
  const firstDay = plans[0].start;
  const secondWeekDay = plans[1].start;
  const rows: UsageGroupRow[] = [
    {
      bucket: localDayKey(firstDay),
      source: "chat",
      input: 10,
      cacheRead: 0,
      cacheWrite: 0,
      output: 0,
      costUsd: 0.1,
      turns: 1,
      sessions: 1,
    },
    {
      bucket: localDayKey(secondWeekDay),
      source: "workflow",
      input: 20,
      cacheRead: 0,
      cacheWrite: 0,
      output: 0,
      costUsd: 0.2,
      turns: 1,
      sessions: 1,
    },
  ];
  const buckets = aggregateUsageBuckets(plans, rows, "week");
  assert.equal(buckets[0].tokens.total, 10);
  assert.equal(buckets[1].tokens.total, 20);
});

test("来源汇总固定返回四个来源并保留顺序", () => {
  const rows: UsageGroupRow[] = [
    {
      bucket: "2026-12-11",
      source: "workflow",
      input: 10,
      cacheRead: 5,
      cacheWrite: 0,
      output: 1,
      costUsd: 0.2,
      turns: 1,
      sessions: 1,
    },
    {
      bucket: "2026-12-11",
      source: "group",
      input: 8,
      cacheRead: 0,
      cacheWrite: 0,
      output: 2,
      costUsd: 0.1,
      turns: 1,
      sessions: 1,
    },
  ];
  const result = aggregateUsageBySource(rows);
  assert.deepEqual(
    result.map((row) => row.label),
    ["对话", "数字团队", "自动化", "工作流"],
  );
  assert.equal(result[1].tokens, 10);
  assert.equal(result[0].tokens, 0);
  assert.equal(result[3].tokens, 16);
});

test("模型名与选择器一致，只去掉上下文后缀", () => {
  assert.equal(usageModelLabel(null), "默认模型");
  assert.equal(
    usageModelLabel("hs-deepseek-flash-latest[1m]"),
    "hs-deepseek-flash-latest",
  );
  assert.equal(
    usageModelLabel("claude-sonnet-4-5-20250929"),
    "claude-sonnet-4-5-20250929",
  );
  assert.equal(usageModelLabel("custom-model"), "custom-model");
});

test("费用估算按模型族取价", () => {
  const tokens = usageTokensOf({
    input: 1_000_000,
    cacheRead: 1_000_000,
    cacheWrite: 1_000_000,
    output: 1_000_000,
  });
  assert.ok(Math.abs(estimateUsageCostUsd(tokens, "sonnet") - 22.05) < 1e-9);
  assert.ok(
    Math.abs(estimateUsageCostUsd(tokens, "claude-opus-4-1") - 110.25) < 1e-9,
  );
});

test("时段热力图按星期 × 小时聚合", () => {
  // 2026-12-09 是周三；用两个不同星期、不同小时的桶验证归位
  const wed10am = localHourKey(new Date(2026, 11, 9, 10, 0).getTime());
  const wed11am = localHourKey(new Date(2026, 11, 9, 11, 0).getTime());
  const sun8pm = localHourKey(new Date(2026, 11, 13, 20, 0).getTime());
  const rows = [
    { bucket: wed10am, source: "chat", input: 100, cacheRead: 0, cacheWrite: 0, output: 20, costUsd: 0.1, turns: 1, sessions: 1 },
    { bucket: wed11am, source: "chat", input: 50, cacheRead: 0, cacheWrite: 0, output: 10, costUsd: 0.1, turns: 1, sessions: 1 },
    { bucket: sun8pm, source: "chat", input: 7, cacheRead: 0, cacheWrite: 0, output: 1, costUsd: 0.1, turns: 1, sessions: 1 },
  ] as UsageGroupRow[];

  const matrix = aggregateUsageHourMatrix(rows);
  const wed = new Date(2026, 11, 9).getDay(); // 3
  const sun = new Date(2026, 11, 13).getDay(); // 0
  assert.equal(matrix.cells[wed][10], 120);
  assert.equal(matrix.cells[wed][11], 60);
  assert.equal(matrix.cells[sun][20], 8);
  assert.equal(matrix.max, 120);
  assert.equal(matrix.total, 188);
});
