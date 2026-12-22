/**
 * 用量统计 — 跨进程共用的类型、时间窗口与聚合口径
 *
 * 只放纯函数：主进程按同一套窗口查询，渲染层用同一套标签展示。
 * 费用口径以 CLI 回报为准；未回报时按模型价目估算，估算值单独标记。
 */

import { DAY_MS, pad2, startOfDay, weekdayNarrow } from "./time.ts";
import {
  translate,
  type Locale,
  type TranslationKey,
} from "./i18n/index.ts";
import { splitModelContext } from "./model-context.ts";

/** 用量来源：与 SessionSource 对齐（workflow 节点也走同一个账本） */
export type UsageSource = "chat" | "workflow" | "automation" | "group";

/** 把账本里读到的 source 归一为已知来源；未知值回退到 chat */
export function normalizeUsageSource(value: unknown): UsageSource {
  return value === "workflow" ||
    value === "automation" ||
    value === "group" ||
    value === "chat"
    ? value
    : "chat";
}

/** 页面上的时间范围预设；all = 从账本最早一条记录到现在 */
export type UsageRange = "today" | "7d" | "30d" | "90d" | "all";

/** 分桶粒度：今日按小时、90 天（及更长的全部区间）按周，其余按天 */
export type UsageGranularity = "hour" | "day" | "week";

export const USAGE_SOURCES: readonly UsageSource[] = [
  "chat",
  "group",
  "automation",
  "workflow",
];

const USAGE_SOURCE_KEYS: Record<UsageSource, TranslationKey> = {
  chat: "usage.source.chat",
  workflow: "usage.source.workflow",
  automation: "usage.source.automation",
  group: "usage.source.group",
};

const USAGE_RANGE_KEYS: Record<UsageRange, TranslationKey> = {
  today: "usage.range.today",
  "7d": "usage.range.7d",
  "30d": "usage.range.30d",
  "90d": "usage.range.90d",
  all: "usage.range.all",
};

/** 时间范围展示名；默认 zh-CN 以保持既有调用方与测试兼容 */
export function usageRangeLabel(
  range: UsageRange,
  locale: Locale = "zh-CN",
): string {
  return translate(locale, USAGE_RANGE_KEYS[range]);
}

/** 四类 token 计数；total 为四项之和，统一在这里派生 */
export interface UsageTokens {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  total: number;
}

export interface UsageTotals {
  tokens: UsageTokens;
  costUsd: number;
  /** Agent 运行轮次（每个 usage_events 行算一轮） */
  turns: number;
  /** 区间内出现过的会话数（按 session_id 去重） */
  sessions: number;
  /** 区间内是否包含按价目估算的费用 */
  estimatedCost: boolean;
}

/** 图表与抽屉使用的时间桶 */
export interface UsageBucket {
  key: string;
  label: string;
  title: string;
  start: number;
  end: number;
  tokens: UsageTokens;
  costUsd: number;
  turns: number;
  sessions: number;
  /** 按来源拆分的 token 总量，供抽屉展示构成 */
  sources: Record<UsageSource, number>;
}

/** 排行卡的一行：来源 / 数字员工 / 模型 / 工作区 */
export interface UsageBreakdownRow {
  id: string;
  label: string;
  tokens: number;
  costUsd: number;
  turns: number;
}

/** 会话 Top 榜的一行 */
interface UsageSessionRow {
  id: string;
  label: string;
  tokens: number;
  costUsd: number;
  turns: number;
}

/** 时段热力图：一周 7 × 24 的 token 密度；cells[weekday][hour]，weekday 0 = 周日 */
interface UsageHourMatrix {
  cells: number[][];
  /** 全部格子里的最大值，用于归一化着色 */
  max: number;
  total: number;
}

export interface UsageSummary {
  range: UsageRange;
  /**
   * 生成这份汇总时使用的查询条件。
   * 渲染层据此让展示与导出始终对应当前数据，而不是拿到新筛选却导出旧数据。
   */
  query: UsageQuery;
  granularity: UsageGranularity;
  from: number;
  to: number;
  totals: UsageTotals;
  buckets: UsageBucket[];
  bySource: UsageBreakdownRow[];
  byEmployee: UsageBreakdownRow[];
  byModel: UsageBreakdownRow[];
  byProject: UsageBreakdownRow[];
  topSessions: UsageSessionRow[];
  hourMatrix: UsageHourMatrix;
  /** 缓存读取 / (输入 + 缓存读取 + 缓存写入) */
  cache: { hitRate: number };
  generatedAt: number;
}

interface UsageFacetOption {
  value: string;
  label: string;
  tokens: number;
}

export interface UsageFacets {
  models: UsageFacetOption[];
  employees: UsageFacetOption[];
}

/**
 * 统计页查询。
 *
 * source / employeeId / model 传 "all" 或空表示不过滤；
 * employeeId="__none__" 表示「通用助手」（employee_id IS NULL），
 * model="__default__" 表示「默认模型」（model IS NULL）。
 */
export interface UsageQuery {
  range: UsageRange;
  source?: UsageSource | "all" | null;
  employeeId?: string | null;
  model?: string | null;
}

/** 空 token 计数（每次返回新对象，避免共享引用被累加） */
function emptyUsageTokens(): UsageTokens {
  return { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, total: 0 };
}

/** 把 b 累加进 a，并同步 total */
function addUsageTokens(a: UsageTokens, b: UsageTokens): void {
  a.input += b.input;
  a.cacheRead += b.cacheRead;
  a.cacheWrite += b.cacheWrite;
  a.output += b.output;
  a.total += b.total;
}

export function usageTokensOf(input: {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}): UsageTokens {
  return {
    input: input.input,
    cacheRead: input.cacheRead,
    cacheWrite: input.cacheWrite,
    output: input.output,
    total:
      input.input + input.cacheRead + input.cacheWrite + input.output,
  };
}

/** 区间内按来源聚合后的一行（DB 层直接返回这个形状） */
export interface UsageGroupRow {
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

/** 一个时间桶的边界与标签；主进程按它把行聚合进桶 */
interface UsageBucketPlan {
  key: string;
  label: string;
  title: string;
  start: number;
  end: number;
}

interface UsageWindow {
  from: number;
  to: number;
}

const RANGE_DAYS: Record<Exclude<UsageRange, "today" | "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

/**
 * 计算统计区间。
 *
 * 今日是「今天 0 点 → 现在」；全部区间从账本最早一条记录所在日 0 点开始，
 * 没有账本时回退到今天；其余范围取紧邻的完整 N 天（含今天）。
 */
export function usageRangeWindow(
  range: UsageRange,
  now = Date.now(),
  earliest?: number | null,
): UsageWindow {
  const today = startOfDay(now);
  if (range === "today") {
    return { from: today, to: now };
  }

  if (range === "all") {
    return {
      from: earliest != null ? startOfDay(earliest) : today,
      to: now,
    };
  }

  const days = RANGE_DAYS[range];
  const from = new Date(today);
  from.setDate(from.getDate() - (days - 1));
  return { from: from.getTime(), to: now };
}

/** 本地日期 key：YYYY-MM-DD，与 SQLite 的 localtime 分组一致 */
export function localDayKey(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate(),
  )}`;
}

/** 本地小时 key：YYYY-MM-DDTHH，与 SQLite 的 localtime 分组一致 */
export function localHourKey(ts: number): string {
  return `${localDayKey(ts)}T${pad2(new Date(ts).getHours())}`;
}

/** 把本地日期 key 还原成当天 0 点；非法 key 返回 NaN */
export function parseLocalDayKey(key: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return Number.NaN;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  // Date 会把 13 月 / 40 日归一化到别的日期，必须回校验证
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return Number.NaN;
  }
  return date.getTime();
}

/** 把本地小时 key 还原成整点时间；非法 key 返回 NaN */
export function parseLocalHourKey(key: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})$/.exec(key);
  if (!match) return Number.NaN;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const date = new Date(year, month - 1, day, hour);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour
  ) {
    return Number.NaN;
  }
  return date.getTime();
}

/** 轴标签：M/D */
function shortDayLabel(ts: number): string {
  const date = new Date(ts);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** 抽屉标题：M 月 D 日 · 周X */
function fullDayLabel(ts: number, locale: Locale = "zh-CN"): string {
  const date = new Date(ts);
  return translate(locale, "usage.bucket.fullDay", {
    month: date.getMonth() + 1,
    day: date.getDate(),
    weekday: weekdayNarrow(ts, locale),
  });
}

/** 小时标签：HH:00 */
function hourLabel(ts: number): string {
  return `${pad2(new Date(ts).getHours())}:00`;
}

/**
 * 生成与 range 对应的时间桶。
 *
 * 今日只到当前小时（当前小时也保留，哪怕刚开始）；90 天按 7 天一段，
 * 最后一段可能不足 7 天。所有边界都按本地时区计算。
 */
export function usageBucketPlans(
  range: UsageRange,
  now = Date.now(),
  earliest?: number | null,
  locale: Locale = "zh-CN",
): { granularity: UsageGranularity; plans: UsageBucketPlan[] } {
  const window = usageRangeWindow(range, now, earliest);
  const span = window.to - window.from;
  const hourly =
    range === "today" || (range === "all" && span <= 1.5 * DAY_MS);

  if (hourly) {
    const plans: UsageBucketPlan[] = [];
    const cursor = new Date(window.from);
    while (cursor.getTime() <= window.to) {
      const start = cursor.getTime();
      const end = Math.min(start + 60 * 60 * 1000, window.to);
      const next = new Date(start + 60 * 60 * 1000);
      plans.push({
        key: localHourKey(start),
        label: hourLabel(start),
        title: `${fullDayLabel(start, locale)} ${pad2(
          new Date(start).getHours(),
        )}:00–${pad2(next.getHours())}:00`,
        start,
        end,
      });
      cursor.setHours(cursor.getHours() + 1);
    }
    return { granularity: "hour", plans };
  }

  const weekly = range === "90d" || (range === "all" && span > 90 * DAY_MS);
  if (weekly) {
    const plans: UsageBucketPlan[] = [];
    const cursor = new Date(window.from);
    while (cursor.getTime() < window.to) {
      const start = cursor.getTime();
      const endDate = new Date(cursor);
      endDate.setDate(endDate.getDate() + 7);
      const end = Math.min(endDate.getTime(), window.to);
      const last = new Date(end - 1);
      plans.push({
        key: `w${plans.length}`,
        label: shortDayLabel(start),
        title: `${shortDayLabel(start)} – ${shortDayLabel(last.getTime())}`,
        start,
        end,
      });
      cursor.setDate(cursor.getDate() + 7);
    }
    return { granularity: "week", plans };
  }

  const plans: UsageBucketPlan[] = [];
  const cursor = new Date(window.from);
  while (cursor.getTime() < window.to) {
    const start = cursor.getTime();
    const endDate = new Date(cursor);
    endDate.setDate(endDate.getDate() + 1);
    const end = endDate.getTime();
    plans.push({
      key: localDayKey(start),
      label: shortDayLabel(start),
      title: fullDayLabel(start, locale),
      start,
      end,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return { granularity: "day", plans };
}

/**
 * 把「桶 + 来源」的原始行聚合为页面要的桶。
 *
 * 周桶的原始行是日粒度的，用日期 key 还原时间后按 [start, end) 归属；
 * 时/日桶直接按 key 匹配。会话数按桶内日/小时去重后相加（跨天会话在
 * 周桶里可能被重复计一次，页面把它当近似值展示）。
 */
export function aggregateUsageBuckets(
  plans: readonly UsageBucketPlan[],
  rows: readonly UsageGroupRow[],
  granularity: UsageGranularity,
): UsageBucket[] {
  return plans.map((plan) => {
    const tokens = emptyUsageTokens();
    const sources: Record<UsageSource, number> = {
      chat: 0,
      workflow: 0,
      automation: 0,
      group: 0,
    };
    let costUsd = 0;
    let turns = 0;
    let sessions = 0;

    for (const row of rows) {
      const inBucket =
        granularity === "week"
          ? (() => {
              const day = parseLocalDayKey(row.bucket);
              return Number.isFinite(day) && day >= plan.start && day < plan.end;
            })()
          : row.bucket === plan.key;
      if (!inBucket) continue;

      const rowTokens = usageTokensOf(row);
      addUsageTokens(tokens, rowTokens);
      sources[row.source] += rowTokens.total;
      costUsd += row.costUsd;
      turns += row.turns;
      sessions += row.sessions;
    }

    return {
      key: plan.key,
      label: plan.label,
      title: plan.title,
      start: plan.start,
      end: plan.end,
      tokens,
      costUsd,
      turns,
      sessions,
      sources,
    };
  });
}

/** 把原始行按来源汇总为排行卡数据 */
export function aggregateUsageBySource(
  rows: readonly UsageGroupRow[],
  locale: Locale = "zh-CN",
): UsageBreakdownRow[] {
  const acc = new Map<
    UsageSource,
    { tokens: number; costUsd: number; turns: number }
  >();
  for (const source of USAGE_SOURCES) {
    acc.set(source, { tokens: 0, costUsd: 0, turns: 0 });
  }
  for (const row of rows) {
    const item = acc.get(row.source);
    if (!item) continue;
    item.tokens += row.input + row.cacheRead + row.cacheWrite + row.output;
    item.costUsd += row.costUsd;
    item.turns += row.turns;
  }
  return USAGE_SOURCES.map((source) => {
    const item = acc.get(source)!;
    return {
      id: source,
      label: usageSourceLabel(source, locale),
      tokens: item.tokens,
      costUsd: item.costUsd,
      turns: item.turns,
    };
  });
}

export function usageSourceLabel(
  source: UsageSource,
  locale: Locale = "zh-CN",
): string {
  return translate(locale, USAGE_SOURCE_KEYS[source] ?? "usage.source.chat");
}

/** 周内标签顺序：周一在前，周日最后 */
export const USAGE_WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/** 空的热力图矩阵 */
function emptyUsageHourMatrix(): UsageHourMatrix {
  return {
    cells: Array.from({ length: 7 }, () => new Array<number>(24).fill(0)),
    max: 0,
    total: 0,
  };
}

/** 单个「星期 × 小时」格子的汇总（直接来自 SQL 聚合） */
export interface UsageHourCell {
  weekday: number;
  hour: number;
  tokens: number;
}

/**
 * 把 SQL 直接按 星期 × 小时 分组的聚合结果转为热力图矩阵。
 * weekday 与 Date.getDay() 一致（0 = 周日），hour 为 0–23。
 */
export function aggregateUsageHourCells(
  rows: readonly UsageHourCell[],
): UsageHourMatrix {
  const matrix = emptyUsageHourMatrix();
  for (const row of rows) {
    if (
      !Number.isInteger(row.weekday) ||
      row.weekday < 0 ||
      row.weekday > 6 ||
      !Number.isInteger(row.hour) ||
      row.hour < 0 ||
      row.hour > 23
    ) {
      continue;
    }
    const tokens = Number.isFinite(row.tokens) ? Math.max(0, row.tokens) : 0;
    matrix.cells[row.weekday][row.hour] += tokens;
    matrix.total += tokens;
  }
  matrix.max = Math.max(0, ...matrix.cells.flat());
  return matrix;
}

/**
 * 把小时粒度的原始行聚合成「星期 × 小时」矩阵。
 * 输入是 listUsageGroups(..., "hour") 的结果，bucket 为 localHourKey。
 */
export function aggregateUsageHourMatrix(
  rows: readonly UsageGroupRow[],
): UsageHourMatrix {
  const matrix = emptyUsageHourMatrix();
  for (const row of rows) {
    const ts = parseLocalHourKey(row.bucket);
    if (!Number.isFinite(ts)) continue;
    const date = new Date(ts);
    const tokens = row.input + row.cacheRead + row.cacheWrite + row.output;
    matrix.cells[date.getDay()][date.getHours()] += tokens;
    matrix.total += tokens;
  }
  matrix.max = Math.max(0, ...matrix.cells.flat());
  return matrix;
}

/**
 * 模型展示名：直接采用模型选择器里看到的名字。
 *
 * 模型列表里的名称就是模型 ID；末尾的 [1m] 是上下文窗口后缀，
 * 不属于名字，展示时去掉：hs-deepseek-flash-latest[1m] →
 * hs-deepseek-flash-latest。不做 ID → 短名的映射。
 */
export function usageModelLabel(
  model: string | null,
  locale: Locale = "zh-CN",
): string {
  const raw = model?.trim();
  if (!raw) return translate(locale, "usage.model.default");
  return splitModelContext(raw).name || raw;
}

interface UsagePrice {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

/**
 * 价目（美元 / 百万 token）。
 *
 * CLI 回报 total_cost_usd 时以回报为准；第三方端点没有 cost 时用这组
 * 价格估算，页面会标注「估算」。按模型族取价，未知模型回退 Sonnet。
 */
function usagePrice(model: string | null): UsagePrice {
  const name = (model ?? "").toLowerCase();
  if (name.includes("opus")) {
    return { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 };
  }
  if (name.includes("haiku")) {
    return { input: 0.8, output: 4, cacheWrite: 1, cacheRead: 0.08 };
  }
  return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 };
}

/** 按 token 与模型价目估算一轮费用（美元） */
export function estimateUsageCostUsd(
  tokens: Pick<UsageTokens, "input" | "cacheRead" | "cacheWrite" | "output">,
  model: string | null,
): number {
  const price = usagePrice(model);
  return (
    (tokens.input * price.input +
      tokens.cacheWrite * price.cacheWrite +
      tokens.cacheRead * price.cacheRead +
      tokens.output * price.output) /
    1_000_000
  );
}
