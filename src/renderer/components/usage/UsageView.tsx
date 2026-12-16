/**
 * 用量统计页
 *
 * 数据来自主进程的 usage_events 账本（每次 Agent 运行结束写一行）。
 * 页面只读聚合结果：区间总量、时间桶、来源 / 员工 / 模型分布。
 *
 * 设计约束：
 * - 今日按小时、90 天按周、其余按天；所有桶由主进程按同一个窗口切好；
 * - 筛选行只有一行，日期范围在最前，所有卡片跟随同一组筛选；
 * - 刷新时保留上一帧并降低透明度，不闪骨架屏；
 * - 图表提供表格等价物，键盘可逐个数据点读取。
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChartNoAxesCombined, Download } from "lucide-react";
import type {
  UsageBucket,
  UsageFacets,
  UsageQuery,
  UsageRange,
  UsageSource,
  UsageSummary,
} from "@shared/usage";
import {
  USAGE_RANGE_LABELS,
  USAGE_SOURCES,
  USAGE_WEEKDAY_ORDER,
  usageModelLabel,
  usageSourceLabel,
} from "@shared/usage";
import { DAY_MS, WEEKDAY_LABELS } from "@shared/time";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { Page, PageBody, PageHeader, PageToolbar } from "../ui/Page";
import { Button } from "../ui/Button";
import { RefreshButton } from "../ui/RefreshButton";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { usePersistentState } from "../../hooks/usePersistentState";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Select, type SelectOption } from "../ui/Select";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerHeader,
} from "../ui/Drawer";
import { EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import {
  UsageChart,
  UsageChartTable,
  UsageLegend,
  USAGE_SERIES,
} from "./UsageChart";
import {
  assignUsageColors,
  formatInt,
  formatMoney,
  formatPct,
  formatTokens,
  type UsageColorKind,
} from "./usageFormat";
import { buildUsageWorkbook } from "./usageWorkbook";

const CARD =
  "min-w-0 rounded-xl border border-border bg-surface-2 p-card";
const FILTER_ALL = "all";
const FILTER_NONE = "__none__";
const FILTER_DEFAULT_MODEL = "__default__";

const RANGE_OPTIONS: ReadonlyArray<{ id: UsageRange; label: string }> = [
  { id: "today", label: USAGE_RANGE_LABELS.today },
  { id: "7d", label: USAGE_RANGE_LABELS["7d"] },
  { id: "30d", label: USAGE_RANGE_LABELS["30d"] },
  { id: "90d", label: USAGE_RANGE_LABELS["90d"] },
  { id: "all", label: USAGE_RANGE_LABELS.all },
];

/** 工具条筛选框：和卡片同一套表面 + 发丝线，选中 / 展开时提亮 */
const FILTER_TRIGGER =
  "h-8 min-w-[112px] max-w-[180px] rounded-lg border border-border bg-surface-2 px-2.5 ui-type-note text-text-secondary transition-colors hover:border-border-strong hover:text-text aria-expanded:border-accent/60 aria-expanded:text-text";

const SOURCE_OPTIONS: SelectOption[] = [
  { value: FILTER_ALL, label: "全部来源" },
  ...USAGE_SOURCES.map((source) => ({
    value: source,
    label: usageSourceLabel(source),
  })),
];

type ViewMode = "chart" | "table";
const VIEW_OPTIONS: ReadonlyArray<{ id: ViewMode; label: string }> = [
  { id: "chart", label: "图表" },
  { id: "table", label: "表格" },
];

/** 单格指标：标签 + 数值，只展示当前筛选范围内的总数 */
function MetricCell({
  label,
  value,
  unit,
}: {
  label: string;
  value: string;
  unit?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-center bg-surface-2 p-card">
      <div className="ui-type-note text-text-secondary">{label}</div>
      <div className="mt-1 ui-type-display font-semibold tabular-nums text-text">
        {value}
        {unit && (
          <span className="ml-1 ui-type-note font-normal text-text-muted">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}

/** Hero 行内的次要指标：固定最小宽度、内容居中，竖发丝线分隔 */
function InlineMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex w-32 min-w-0 flex-col items-center border-l border-border/70 px-2 py-1 text-center first:border-l-0">
      <div className="ui-type-note text-text-muted">{label}</div>
      <div className="mt-0.5 ui-type-heading font-semibold tabular-nums text-text">
        {value}
      </div>
    </div>
  );
}

/** 指标面板：发丝线分隔，外圈一个圆角，减少卡片数量；页顶 4 列，抽屉 2 列 */
function MetricGrid({
  children,
  columns = 4,
  ariaLabel = "本期概览",
}: {
  children: ReactNode;
  columns?: 2 | 4;
  ariaLabel?: string;
}) {
  return (
    <section
      className={`grid min-w-0 grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border ${
        columns === 4 ? "lg:grid-cols-4" : ""
      }`}
      aria-label={ariaLabel}
    >
      {children}
    </section>
  );
}

function RankCard({
  title,
  subtitle,
  rows,
  note,
  emptyText,
  kind,
}: {
  title: string;
  subtitle: string;
  rows: ReadonlyArray<{ id: string; label: string; tokens: number }>;
  note: string;
  emptyText: string;
  kind: UsageColorKind;
}) {
  const max = Math.max(1, ...rows.map((row) => row.tokens));
  const colors = useMemo(() => assignUsageColors(rows, kind), [rows, kind]);
  return (
    <section className={`${CARD} flex flex-col`}>
      <div>
        <h2 className="ui-type-title text-text">{title}</h2>
        <p className="mt-0.5 ui-type-note text-text-muted">{subtitle}</p>
      </div>
      {rows.length === 0 ? (
        <div className="mt-4 ui-type-note text-text-muted">{emptyText}</div>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {rows.map((row, index) => (
            <div key={row.id} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <span
                  className="truncate ui-type-body text-text-secondary"
                  title={row.label}
                >
                  {row.label}
                </span>
                <span className="shrink-0 ui-type-note tabular-nums text-text">
                  {formatTokens(row.tokens)}
                </span>
              </div>
              <span className="h-1.5 overflow-hidden rounded-full bg-surface-3/70">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${Math.min(100, (row.tokens / max) * 100)}%`,
                    background: colors[index],
                  }}
                />
              </span>
            </div>
          ))}
        </div>
      )}
      <div
        className="mt-auto truncate whitespace-nowrap pt-4 ui-type-note text-text-muted"
        title={note}
      >
        {note}
      </div>
    </section>
  );
}

/** 时段热力图：7 × 24 的 token 密度，回答「什么时段用得最多」 */
function HeatmapCard({
  matrix,
}: {
  matrix: UsageSummary["hourMatrix"];
}) {
  const cellTitle = (weekday: number, hour: number, value: number) => {
    const range = `${String(hour).padStart(2, "0")}:00–${String(
      (hour + 1) % 24,
    ).padStart(2, "0")}:00`;
    return `周${WEEKDAY_LABELS[weekday]} ${range} · ${
      value > 0 ? formatTokens(value) : "无用量"
    }`;
  };
  return (
    <section className={`${CARD} flex flex-col`}>
      <div>
        <h2 className="ui-type-title text-text">时段分布</h2>
        <p className="mt-0.5 ui-type-note text-text-muted">
          星期 × 24 小时（00–23 时）的 token 密度
        </p>
      </div>
      <div className="mt-4 flex flex-col gap-1" role="img"
        aria-label={`一周各时段用量热力图，峰值 ${formatTokens(matrix.max)}，合计 ${formatTokens(matrix.total)}`}
      >
        {USAGE_WEEKDAY_ORDER.map((weekday) => (
          <div key={weekday} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-right ui-type-micro tabular-nums text-text-muted">
              {WEEKDAY_LABELS[weekday]}
            </span>
            <div className="grid min-w-0 flex-1 grid-cols-24 gap-0.5">
              {matrix.cells[weekday].map((value, hour) => {
                const ratio = matrix.max > 0 ? value / matrix.max : 0;
                return (
                  <span
                    key={hour}
                    className="h-3.5 rounded-sm"
                    style={{
                      background:
                        value > 0
                          ? `color-mix(in srgb, var(--c-accent) ${Math.round(
                              8 + 92 * Math.pow(ratio, 1.4),
                            )}%, transparent)`
                          : `color-mix(in srgb, var(--c-text-muted) 8%, transparent)`,
                    }}
                    title={cellTitle(weekday, hour, value)}
                  />
                );
              })}
            </div>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <span className="w-5 shrink-0" aria-hidden />
          <div className="grid min-w-0 flex-1 grid-cols-24 gap-0.5">
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                key={hour}
                className="text-center ui-type-micro tabular-nums text-text-muted"
              >
                {String(hour).padStart(2, "0")}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-auto pt-4 ui-type-note text-text-muted">
        颜色越亮表示该时段用量越大
      </div>
    </section>
  );
}

/** 会话 Top 榜：落到具体会话的 token 与费用 */
function TopSessionsCard({
  rows,
}: {
  rows: ReadonlyArray<{
    id: string;
    label: string;
    tokens: number;
    costUsd: number;
    turns: number;
  }>;
}) {
  return (
    <section className={`${CARD} flex flex-col`}>
      <div>
        <h2 className="ui-type-title text-text">会话 Top 榜</h2>
        <p className="mt-0.5 ui-type-note text-text-muted">
          按区间 token 总量排序
        </p>
      </div>
      {rows.length === 0 ? (
        <div className="mt-4 ui-type-note text-text-muted">
          当前筛选下没有会话数据
        </div>
      ) : (
        <div className="mt-3 flex flex-col">
          {rows.map((row, index) => (
            <div
              key={row.id}
              className="grid grid-cols-[20px_minmax(0,1fr)_auto_auto] items-baseline gap-x-3 border-b border-border/50 py-2 last:border-b-0"
            >
              <span
                className={`ui-type-note tabular-nums ${
                  index === 0 ? "font-medium text-accent" : "text-text-muted"
                }`}
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <span
                className="truncate ui-type-body text-text-secondary"
                title={row.label}
              >
                {row.label}
              </span>
              <span className="ui-type-note tabular-nums text-text-muted">
                {formatMoney(row.costUsd)}
              </span>
              <span className="min-w-[52px] text-right ui-type-body tabular-nums text-text">
                {formatTokens(row.tokens)}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-auto pt-4 ui-type-note text-text-muted">
        费用为该会话在区间内的合计
      </div>
    </section>
  );
}

/** 抽屉里的构成块：一条 100% 堆叠条 + 对齐的名称 / 数值 / 占比三列 */
function BreakdownSection({
  title,
  total,
  items,
}: {
  title: string;
  total: number;
  items: ReadonlyArray<{
    key: string;
    name: string;
    value: number;
    color: string;
  }>;
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <div className="ui-type-label text-text-secondary">{title}</div>
        <span className="ui-type-note tabular-nums text-text-muted">
          {formatTokens(total)} tokens
        </span>
      </div>
      <div
        className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full"
        role="img"
        aria-label={items
          .map(
            (item) =>
              `${item.name} ${formatPct(
                total > 0 ? item.value / total : 0,
              )}`,
          )
          .join("，")}
      >
        {items.map((item) => (
          <span
            key={item.key}
            style={{ flexGrow: item.value, background: item.color }}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-col gap-2.5">
        {items.map((item) => (
          <div
            key={item.key}
            className="grid grid-cols-[10px_minmax(0,1fr)_auto_44px] items-center gap-2"
          >
            <span
              aria-hidden
              className="h-2 w-2 rounded-sm"
              style={{ background: item.color }}
            />
            <span className="truncate ui-type-body text-text-secondary">
              {item.name}
            </span>
            <span className="text-right ui-type-body tabular-nums text-text">
              {formatTokens(item.value)}
            </span>
            <span className="text-right ui-type-note tabular-nums text-text-muted">
              {formatPct(total > 0 ? item.value / total : 0)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function BucketDrawer({
  bucket,
  onClose,
}: {
  bucket: UsageBucket;
  onClose: () => void;
}) {
  const sourceTotal = USAGE_SOURCES.reduce(
    (sum, source) => sum + bucket.sources[source],
    0,
  );
  /* 与来源排行卡同一套固定身份色 */
  const sourceColors = assignUsageColors(
    USAGE_SOURCES.map((id) => ({ id })),
    "source",
  );
  return (
    <Drawer onClose={onClose} ariaLabel="用量明细" width="sm">
      <DrawerHeader>
        <div className="min-w-0 flex-1">
          <div className="truncate ui-type-title text-text">区间用量明细</div>
          <div className="truncate ui-type-note text-text-muted">
            {bucket.title} · 本地时区
          </div>
        </div>
        <DrawerCloseButton onClose={onClose} />
      </DrawerHeader>
      <DrawerBody className="space-y-5">
        <MetricGrid columns={2} ariaLabel="区间指标">
          <MetricCell
            label="总消耗"
            value={formatTokens(bucket.tokens.total)}
            unit="tokens"
          />
          <MetricCell label="费用" value={formatMoney(bucket.costUsd)} />
          <MetricCell label="轮次" value={formatInt(bucket.turns)} />
          <MetricCell label="会话" value={formatInt(bucket.sessions)} />
        </MetricGrid>

        <BreakdownSection
          title="Token 构成"
          total={bucket.tokens.total}
          items={USAGE_SERIES.map((series) => ({
            key: series.key,
            name: series.name,
            value: bucket.tokens[series.key],
            color: series.color,
          }))}
        />

        <div className="border-t border-border/70" />

        <BreakdownSection
          title="来源构成"
          total={sourceTotal}
          items={USAGE_SOURCES.map((source, index) => ({
            key: source,
            name: usageSourceLabel(source),
            value: bucket.sources[source],
            color: sourceColors[index],
          }))}
        />

        <div className="border-t border-border/70 pt-3 ui-type-note leading-relaxed text-text-muted">
          用量来自 Agent 结束行回报；费用以 CLI 回报为准，未回报时按模型价目估算。
        </div>
      </DrawerBody>
    </Drawer>
  );
}

export function UsageView() {
  // 时间范围与图表/表格视图属于界面偏好：切走再回来保持上次选择
  const [range, setRange] = usePersistentState<UsageRange>(
    "nova-usage-range",
    "30d",
    {
      parse: (raw) =>
        ["today", "7d", "30d", "90d", "all"].includes(raw)
          ? (raw as UsageRange)
          : "30d",
      serialize: (value) => value,
    },
  );
  const [source, setSource] = useState<UsageSource | "all">("all");
  const [employeeId, setEmployeeId] = useState<string>(FILTER_ALL);
  const [model, setModel] = useState<string>(FILTER_ALL);
  const [view, setView] = usePersistentState<ViewMode>(
    "nova-usage-view",
    "chart",
    {
      parse: (raw) => (raw === "table" ? "table" : "chart"),
      serialize: (value) => value,
    },
  );
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [facets, setFacets] = useState<UsageFacets>({
    models: [],
    employees: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<UsageBucket | null>(null);
  const [tick, setTick] = useState(0);

  const summaryRef = useRef<UsageSummary | null>(null);
  useEffect(() => {
    summaryRef.current = summary;
  }, [summary]);

  const query = useMemo<UsageQuery>(
    () => ({ range, source, employeeId, model }),
    [range, source, employeeId, model],
  );

  useEffect(() => {
    let cancelled = false;
    const hadData = summaryRef.current !== null;
    if (hadData) setRefreshing(true);
    else setLoading(true);
    setError(null);

    ipc
      .getUsageSummary(query)
      .then((data) => {
        if (cancelled) return;
        setSummary(data);
        setLoading(false);
        setRefreshing(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(toMessage(err));
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [query, tick]);

  useEffect(() => {
    let cancelled = false;
    ipc
      .getUsageFacets(range)
      .then((data) => {
        if (!cancelled) setFacets(data);
      })
      .catch(() => {
        // 选项加载失败不阻塞统计主体；保留上一次的选项
      });
    return () => {
      cancelled = true;
    };
  }, [range, tick]);

  useEffect(() => {
    setSelected(null);
  }, [range, source, employeeId, model]);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  /** 用量变化推送很频繁：合并成 600ms 后的一次重载 */
  const usageTimerRef = useRef(0);
  useIpcSubscription(
    "usage:changed",
    () => {
      window.clearTimeout(usageTimerRef.current);
      usageTimerRef.current = window.setTimeout(reload, 600);
    },
    () => window.clearTimeout(usageTimerRef.current),
  );

  const shownRange = summary?.range ?? range;
  const totals = summary?.totals;
  const totalTokens = totals?.tokens.total ?? 0;
  const avgPerTurn = totals && totals.turns > 0 ? totalTokens / totals.turns : 0;
  const rangeDays = summary
    ? Math.max(1, Math.round((summary.to - summary.from) / DAY_MS))
    : 1;
  const shownRangeLabel =
    shownRange === "all" ? "全部时间" : USAGE_RANGE_LABELS[shownRange];
  const cacheShare =
    totalTokens > 0 ? (totals?.tokens.cacheRead ?? 0) / totalTokens : 0;

  const peakBucket = useMemo(() => {
    if (!summary || summary.buckets.length === 0) return null;
    return summary.buckets.reduce((best, bucket) =>
      bucket.tokens.total > best.tokens.total ? bucket : best,
    );
  }, [summary]);

  const employeeOptions = useMemo<SelectOption[]>(() => {
    const options: SelectOption[] = [
      { value: FILTER_ALL, label: "全部数字员工" },
      ...facets.employees.map((item) => ({
        value: item.value,
        label: item.label,
      })),
    ];
    if (
      employeeId !== FILTER_ALL &&
      !options.some((option) => option.value === employeeId)
    ) {
      options.push({
        value: employeeId,
        label: employeeId === FILTER_NONE ? "通用助手" : "已删除员工",
      });
    }
    return options;
  }, [facets.employees, employeeId]);

  const modelOptions = useMemo<SelectOption[]>(() => {
    const options: SelectOption[] = [
      { value: FILTER_ALL, label: "全部模型" },
      ...facets.models.map((item) => ({
        value: item.value,
        label: item.label,
      })),
    ];
    if (model !== FILTER_ALL && !options.some((option) => option.value === model)) {
      options.push({
        value: model,
        label: usageModelLabel(
          model === FILTER_DEFAULT_MODEL ? null : model,
        ),
      });
    }
    return options;
  }, [facets.models, model]);

  const exportExcel = useCallback(() => {
    if (!summary) return;
    /* 文件名带上筛选上下文：不同筛选导出的文件不会互相覆盖语义 */
    const filterTags = [
      source !== FILTER_ALL ? usageSourceLabel(source) : null,
      employeeId !== FILTER_ALL
        ? (employeeOptions.find((o) => o.value === employeeId)?.label ??
          employeeId)
        : null,
      model !== FILTER_ALL
        ? (modelOptions.find((o) => o.value === model)?.label ?? model)
        : null,
    ]
      .filter(Boolean)
      .join("-")
      .replace(/[\\/:*?"<>|]/g, "-");
    const buffer = buildUsageWorkbook({
      buckets: summary.buckets,
      meta: {
        rangeLabel: shownRangeLabel,
        filters: filterTags,
        generatedAt: Date.now(),
      },
    });
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `nova-usage-${shownRange}${
      filterTags ? `-${filterTags}` : ""
    }-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    toast.info(
      `已导出${shownRangeLabel}${
        filterTags ? `（${filterTags}）` : ""
      }用量明细（Excel）`,
    );
  }, [
    summary,
    shownRange,
    shownRangeLabel,
    source,
    employeeId,
    model,
    employeeOptions,
    modelOptions,
  ]);

  const sourceRows = useMemo(
    () =>
      (summary?.bySource ?? [])
        .filter((row) => row.tokens > 0)
        .slice()
        .sort((a, b) => b.tokens - a.tokens),
    [summary],
  );
  const employeeRows = (summary?.byEmployee ?? []).slice(0, 5);
  const modelRows = summary?.byModel ?? [];
  const projectRows = (summary?.byProject ?? []).slice(0, 5);

  const topShare = (rows: ReadonlyArray<{ tokens: number }>) =>
    rows.length > 0 && totalTokens > 0 ? rows[0].tokens / totalTokens : 0;

  const sourceNote =
    source !== FILTER_ALL
      ? `当前筛选 · ${usageSourceLabel(source)}`
      : sourceRows.length > 0
        ? `主要 · ${sourceRows[0].label} ${formatPct(topShare(sourceRows), 0)}`
        : "—";
  const employeeLabel =
    employeeId === FILTER_ALL
      ? null
      : employeeOptions.find((option) => option.value === employeeId)?.label ??
        "—";
  const employeeNote = employeeLabel
    ? `当前筛选 · ${employeeLabel}`
    : employeeRows.length > 0
      ? `最高 · ${employeeRows[0].label} ${formatPct(topShare(employeeRows), 0)}`
      : "—";
  const modelLabel =
    model === FILTER_ALL
      ? null
      : modelOptions.find((option) => option.value === model)?.label ?? "—";
  const modelNote = modelLabel
    ? `当前筛选 · ${modelLabel}`
    : modelRows.length > 0
      ? `主要 · ${modelRows[0].label} ${formatPct(topShare(modelRows), 0)}`
      : "—";
  const projectNote =
    projectRows.length > 0
      ? `最高 · ${projectRows[0].label} ${formatPct(topShare(projectRows), 0)}`
      : "—";

  const composition = USAGE_SERIES.map((series) => ({
    ...series,
    value: totals?.tokens[series.key] ?? 0,
  }));
  const chartTitle =
    summary?.granularity === "hour"
      ? "每小时 token 消耗"
      : summary?.granularity === "week"
        ? "每周 token 消耗"
        : "每日 token 消耗";

  const hasFilters =
    source !== FILTER_ALL ||
    employeeId !== FILTER_ALL ||
    model !== FILTER_ALL;

  /** 一键清除来源 / 员工 / 模型筛选（时间范围保持不变） */
  const clearFilters = () => {
    setSource(FILTER_ALL);
    setEmployeeId(FILTER_ALL);
    setModel(FILTER_ALL);
  };

  return (
    <>
      <Page>
        <PageHeader
        title="用量统计"
        hue="blue"
        icon={<ChartNoAxesCombined className="h-4 w-4" />}
        subtitle="按区间统计 token 消耗与费用"
        actions={
          <>
            <RefreshButton loading={refreshing} label="刷新数据" onClick={reload} />
            <Button
              variant="primary"
              size="sm"
              icon={<Download className="h-4 w-4" />}
              onClick={exportExcel}
              disabled={!summary || summary.totals.turns === 0}
            >
              导出 Excel
            </Button>
          </>
        }
      />

      <PageToolbar>
        <SegmentedTabs
          options={RANGE_OPTIONS}
          value={range}
          onChange={setRange}
        />
        <Select
          value={source}
          onChange={(value) => setSource(value as UsageSource | "all")}
          options={SOURCE_OPTIONS}
          className={FILTER_TRIGGER}
          aria-label="按来源筛选"
        />
        <Select
          value={employeeId}
          onChange={setEmployeeId}
          options={employeeOptions}
          className={FILTER_TRIGGER}
          aria-label="按数字员工筛选"
          minMenuWidth={180}
        />
        <Select
          value={model}
          onChange={setModel}
          options={modelOptions}
          className={FILTER_TRIGGER}
          aria-label="按模型筛选"
          minMenuWidth={180}
        />
      </PageToolbar>

      <PageBody>
        {!summary && loading ? (
          <LoadingState text="正在读取用量账本" />
        ) : !summary && error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !summary ? null : summary.totals.turns === 0 ? (
          <EmptyState
            icon={<ChartNoAxesCombined />}
            hue="blue"
            title={hasFilters ? "当前筛选下没有用量记录" : "还没有用量数据"}
            description={
              hasFilters
                ? "换一个时间范围或筛选条件试试。"
                : "发起一次对话、运行工作流或自动化任务后，这里会开始累计；升级前的历史会话不会回溯补录。"
            }
            action={
              <div className="flex items-center gap-2">
                {hasFilters && (
                  <Button variant="primary" size="sm" onClick={clearFilters}>
                    清除筛选
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={reload}>
                  刷新
                </Button>
              </div>
            }
          />
        ) : (
          <div
            className={`mx-auto flex w-full max-w-[1240px] flex-col gap-4 transition-opacity ${
              refreshing ? "opacity-55" : ""
            }`}
          >
            {error && (
              <div className="rounded-lg border border-error/30 bg-error-bg px-3 py-2 ui-type-note text-error">
                刷新失败：{error}
              </div>
            )}

            <section className={`${CARD} flex flex-col`}>
              <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
                <div className="min-w-0">
                  <div className="ui-type-note text-text-secondary">
                    {shownRangeLabel}总消耗
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="ui-type-hero font-semibold tabular-nums text-text">
                      {formatTokens(totalTokens)}
                    </span>
                    <span className="ui-type-note text-text-muted">tokens</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-y-3">
                  <InlineMetric label="费用" value={formatMoney(totals?.costUsd ?? 0)} />
                  <InlineMetric label="对话轮次" value={formatInt(totals?.turns ?? 0)} />
                  <InlineMetric label="平均每轮" value={formatTokens(avgPerTurn)} />
                  <InlineMetric label="活跃会话" value={formatInt(totals?.sessions ?? 0)} />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t border-border/70 pt-3 ui-type-note text-text-muted">
                {shownRange === "today" && peakBucket ? (
                  <>
                    <span>
                      分时峰值{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatTokens(peakBucket.tokens.total)} ·{" "}
                        {peakBucket.label}
                      </span>
                    </span>
                    <span>
                      缓存读占{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatPct(cacheShare)}
                      </span>
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      日均{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatTokens(totalTokens / rangeDays)}
                      </span>
                    </span>
                    <span>
                      峰值{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {peakBucket
                          ? `${formatTokens(peakBucket.tokens.total)} · ${peakBucket.label}`
                          : "—"}
                      </span>
                    </span>
                    <span>
                      缓存读占{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatPct(cacheShare)}
                      </span>
                    </span>
                  </>
                )}
              </div>
            </section>

            <section className="grid gap-4 xl:grid-cols-[2.05fr_1fr]">
              <div className={`${CARD} flex flex-col`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="ui-type-title text-text">{chartTitle}</h2>
                    <p className="mt-0.5 ui-type-note text-text-muted">
                      按 token 类型堆叠 · 点击柱体查看明细
                    </p>
                  </div>
                  <SegmentedTabs
                    size="sm"
                    options={VIEW_OPTIONS}
                    value={view}
                    onChange={setView}
                  />
                </div>
                {view === "chart" && (
                  <div className="mt-3">
                    <UsageLegend />
                  </div>
                )}
                {view === "chart" ? (
                  <UsageChart
                    buckets={summary.buckets}
                    granularity={summary.granularity}
                    onSelect={setSelected}
                  />
                ) : (
                  <UsageChartTable
                    buckets={summary.buckets}
                    onSelect={setSelected}
                  />
                )}
              </div>

              <div className={`${CARD} flex flex-col`}>
                <div>
                  <h2 className="ui-type-title text-text">Token 构成</h2>
                  <p className="mt-0.5 ui-type-note text-text-muted">
                    各类型占区间总消耗
                  </p>
                </div>

                <div
                  className="mt-4 flex h-8 gap-0.5"
                  role="img"
                  aria-label={composition
                    .map(
                      (item) =>
                        `${item.name} ${formatPct(
                          totalTokens > 0 ? item.value / totalTokens : 0,
                        )}`,
                    )
                    .join("，")}
                >
                  {composition.map((item) => {
                    const share =
                      totalTokens > 0 ? item.value / totalTokens : 0;
                    return (
                      <div
                        key={item.key}
                        className="flex min-w-0 items-center rounded-sm pl-1.5 ui-type-note font-semibold"
                        style={{
                          flexGrow: item.value,
                          flexBasis: 0,
                          background: item.color,
                          color: "var(--c-chart-ink)",
                        }}
                        title={`${item.name} ${formatTokens(item.value)} · ${formatPct(share)}`}
                      >
                        {share >= 0.09 ? Math.round(share * 100) + "%" : ""}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-col gap-4">
                  {composition.map((item) => {
                    const share =
                      totalTokens > 0 ? item.value / totalTokens : 0;
                    return (
                      <div
                        key={item.key}
                        className="grid grid-cols-[10px_minmax(0,1fr)_auto_44px] items-center gap-2 py-0.5"
                      >
                        <span
                          aria-hidden
                          className="h-2 w-2 rounded-sm"
                          style={{ background: item.color }}
                        />
                        <span className="ui-type-body text-text-secondary">
                          {item.name}
                        </span>
                        <span className="text-right ui-type-body tabular-nums text-text">
                          {formatTokens(item.value)}
                        </span>
                        <span className="text-right ui-type-note tabular-nums text-text-muted">
                          {formatPct(share)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-auto border-t border-border/70 pt-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="ui-type-note text-text-secondary">
                      缓存命中率
                    </span>
                    <span className="ui-type-display font-semibold tabular-nums text-text">
                      {formatPct(summary.cache.hitRate)}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="grid gap-4 xl:grid-cols-[2.05fr_1fr]">
              <HeatmapCard matrix={summary.hourMatrix} />
              <TopSessionsCard rows={summary.topSessions} />
            </section>

            <section className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
              <RankCard
                title="来源分布"
                subtitle="对话 / 工作流 / 自动化"
                rows={sourceRows}
                note={sourceNote}
                emptyText="当前筛选下没有来源数据"
                kind="source"
              />
              <RankCard
                title="数字员工用量"
                subtitle="按区间 token 总量排序"
                rows={employeeRows}
                note={employeeNote}
                emptyText="当前筛选下没有员工数据"
                kind="employee"
              />
              <RankCard
                title="模型分布"
                subtitle="按区间 token 总量排序"
                rows={modelRows}
                note={modelNote}
                emptyText="当前筛选下没有模型数据"
                kind="model"
              />
              <RankCard
                title="工作区用量"
                subtitle="按区间 token 总量排序"
                rows={projectRows}
                note={projectNote}
                emptyText="当前筛选下没有工作区数据"
                kind="project"
              />
            </section>
          </div>
        )}
      </PageBody>
      </Page>

      {/* 抽屉放在 Page 外：Page 自带 z-index 叠层，放进页面会被标题栏盖住头部 */}
      {selected && (
        <BucketDrawer bucket={selected} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
