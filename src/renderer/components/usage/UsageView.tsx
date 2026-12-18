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
import {
  ChartColumn,
  ChartNoAxesCombined,
  Clock,
  Cpu,
  Download,
  FolderKanban,
  Layers,
  PieChart,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import type {
  UsageBucket,
  UsageFacets,
  UsageQuery,
  UsageRange,
  UsageSource,
  UsageSummary,
} from "@shared/usage";
import {
  USAGE_SOURCES,
  USAGE_WEEKDAY_ORDER,
  usageModelLabel,
  usageRangeLabel,
  usageSourceLabel,
} from "@shared/usage";
import { DAY_MS, weekdayNarrow } from "@shared/time";
import type { TranslationKey } from "@shared/i18n";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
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
import { Tooltip } from "../ui/Tooltip";
import {
  ACCENT_CARD_BASE,
  ACCENT_TONES,
  AccentCardDecor,
  AccentIconTile,
  type AccentTone,
} from "../ui/AccentSurface";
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

const FILTER_ALL = "all";
const FILTER_NONE = "__none__";
const FILTER_DEFAULT_MODEL = "__default__";

/** 带色系的统计卡片外壳（与记忆总览卡片同一套表面） */
const ACCENT_CARD = `${ACCENT_CARD_BASE} min-w-0 p-card`;

const RANGE_IDS: readonly UsageRange[] = ["today", "7d", "30d", "90d", "all"];

/** 两个查询条件是否指向同一份数据（空值统一视为 all） */
function sameUsageQuery(a: UsageQuery, b: UsageQuery): boolean {
  const norm = (value: string | null | undefined) =>
    !value || value === FILTER_ALL ? FILTER_ALL : value;
  return (
    a.range === b.range &&
    norm(a.source) === norm(b.source) &&
    norm(a.employeeId) === norm(b.employeeId) &&
    norm(a.model) === norm(b.model)
  );
}

/** 工具条筛选框：和卡片同一套表面 + 发丝线，选中 / 展开时提亮 */
const FILTER_TRIGGER =
  "h-control-sm min-w-28 max-w-44 rounded-lg border border-border bg-surface-2 px-2.5 ui-type-note text-text-secondary transition-colors hover:border-border-strong hover:text-text aria-expanded:border-accent/60 aria-expanded:text-text";
/** 页面主体最大宽度：数据看板用宽内容 token，而非聊天 / 预览的阅读宽度 */
const CONTENT_WIDTH_CLASS =
  "mx-auto flex w-full max-w-[var(--c-layout-wide)] flex-col gap-4";
/** Top 榜 token 列的最小宽度，保证右对齐不发虚 */
const TOKEN_COLUMN_MIN_WIDTH_CLASS = "min-w-14";
/** 抽屉内构成明细的四列模板（色块 / 名称 / 数值 / 占比） */
const BREAKDOWN_COLUMNS =
  "grid grid-cols-[10px_minmax(0,1fr)_auto_44px] items-center gap-2";

/** 热力图单格底色：无用量时中性浅底，有用量按比例取强调色浓度 */
function heatmapCellBackground(value: number, ratio: number): string {
  return value > 0
    ? `color-mix(in srgb, var(--c-accent) ${Math.round(
        8 + 92 * Math.pow(ratio, 1.4),
      )}%, transparent)`
    : "color-mix(in srgb, var(--c-text-muted) 8%, transparent)";
}

type ViewMode = "chart" | "table";
const VIEW_OPTIONS: ReadonlyArray<{
  id: ViewMode;
  labelKey: TranslationKey;
}> = [
  { id: "chart", labelKey: "usage.view.chart" },
  { id: "table", labelKey: "usage.view.table" },
];

/** 卡片标题区：色系图标块 + 标题 + 说明，与记忆卡片保持同一观感 */
function CardHeading({
  tone,
  icon,
  title,
  subtitle,
}: {
  tone: AccentTone;
  icon: LucideIcon;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <AccentIconTile tone={tone} icon={icon} />
      <div className="min-w-0">
        <h2 className="ui-type-title text-text">{title}</h2>
        <p className="mt-0.5 ui-type-note text-text-muted">{subtitle}</p>
      </div>
    </div>
  );
}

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
                <div className="mt-1 ui-type-heading font-semibold tabular-nums text-text">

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
  ariaLabel,
}: {
  children: ReactNode;
  columns?: 2 | 4;
  ariaLabel?: string;
}) {
  const t = useT();
  return (
    <section
      className={`grid min-w-0 grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border ${
        columns === 4 ? "lg:grid-cols-4" : ""
      }`}
      aria-label={ariaLabel ?? t("usage.metric.overviewAria")}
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
  tone,
  icon,
}: {
  title: string;
  subtitle: string;
  rows: ReadonlyArray<{ id: string; label: string; tokens: number }>;
  note: string;
  emptyText: string;
  kind: UsageColorKind;
  tone: AccentTone;
  icon: LucideIcon;
}) {
  const max = Math.max(1, ...rows.map((row) => row.tokens));
  const colors = useMemo(() => assignUsageColors(rows, kind), [rows, kind]);
  return (
    <section className={`${ACCENT_CARD} flex flex-col`}>
      <AccentCardDecor tone={tone} icon={icon} />
      <div className="relative flex flex-1 flex-col">
        <CardHeading tone={tone} icon={icon} title={title} subtitle={subtitle} />
        {rows.length === 0 ? (
          <div className="mt-4 ui-type-note text-text-muted">{emptyText}</div>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            {rows.map((row, index) => (
              <div key={row.id} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <Tooltip content={row.label}>
                    <span
                      tabIndex={0}
                      aria-label={row.label}
                      className="truncate ui-type-body text-text-secondary"
                    >
                      {row.label}
                    </span>
                  </Tooltip>
                  <span className="shrink-0 ui-type-note tabular-nums text-text">
                    {formatTokens(row.tokens)}
                  </span>
                </div>
                <span className="h-1.5 overflow-hidden rounded-full bg-surface-3">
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
        <div className="mt-auto truncate whitespace-nowrap pt-4 ui-type-note text-text-muted">
          {note}
        </div>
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
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const cellTitle = (weekday: number, hour: number, value: number) => {
    const range = `${String(hour).padStart(2, "0")}:00–${String(
      (hour + 1) % 24,
    ).padStart(2, "0")}:00`;
    return t("usage.heatmap.cellTitle", {
      weekday: weekdayNarrow(
        new Date(2023, 0, 1 + weekday).getTime(),
        locale,
      ),
      range,
      value: value > 0 ? formatTokens(value) : t("usage.heatmap.noUsage"),
    });
  };
  const tone = ACCENT_TONES.sky;
  return (
    <section className={`${ACCENT_CARD} flex flex-col`}>
      <AccentCardDecor tone={tone} icon={Clock} />
      <div className="relative flex flex-1 flex-col">
      <CardHeading
        tone={tone}
        icon={Clock}
        title={t("usage.heatmap.title")}
        subtitle={t("usage.heatmap.subtitle")}
      />
      <div className="mt-4 flex flex-col gap-1" role="img"
        aria-label={t("usage.heatmap.aria", {
          max: formatTokens(matrix.max),
          total: formatTokens(matrix.total),
        })}
      >
        {USAGE_WEEKDAY_ORDER.map((weekday) => (
          <div key={weekday} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-right ui-type-sub tabular-nums text-text-muted">
              {weekdayNarrow(
                new Date(2023, 0, 1 + weekday).getTime(),
                locale,
              )}
            </span>
            <div className="grid min-w-0 flex-1 grid-cols-24 gap-0.5">
              {matrix.cells[weekday].map((value, hour) => {
                const ratio = matrix.max > 0 ? value / matrix.max : 0;
                return (
                  <Tooltip key={hour} content={cellTitle(weekday, hour, value)}>
                    <span
                      tabIndex={0}
                      aria-label={cellTitle(weekday, hour, value)}
                      className="h-3.5 rounded-sm"
                      style={{
                        background: heatmapCellBackground(value, ratio),
                      }}
                    />
                  </Tooltip>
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
                className="text-center ui-type-sub tabular-nums text-text-muted"
              >
                {String(hour).padStart(2, "0")}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-auto pt-4 ui-type-note text-text-muted">
        {t("usage.heatmap.hint")}
      </div>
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
  const t = useT();
  const tone = ACCENT_TONES.amber;
  return (
    <section className={`${ACCENT_CARD} flex flex-col`}>
      <AccentCardDecor tone={tone} icon={Trophy} />
      <div className="relative flex flex-1 flex-col">
      <CardHeading
        tone={tone}
        icon={Trophy}
        title={t("usage.topSessions.title")}
        subtitle={t("usage.topSessions.subtitle")}
      />
      {rows.length === 0 ? (
        <div className="mt-4 ui-type-note text-text-muted">
          {t("usage.topSessions.empty")}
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
              <Tooltip content={row.label}>
                <span
                  tabIndex={0}
                  aria-label={row.label}
                  className="truncate ui-type-body text-text-secondary"
                >
                  {row.label}
                </span>
              </Tooltip>
              <span className="ui-type-note tabular-nums text-text-muted">
                {formatMoney(row.costUsd)}
              </span>
              <span className={`${TOKEN_COLUMN_MIN_WIDTH_CLASS} text-right ui-type-body tabular-nums text-text`}>
                {formatTokens(row.tokens)}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-auto pt-4 ui-type-note text-text-muted">
        {t("usage.topSessions.note")}
      </div>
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
  const t = useT();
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
              t("usage.composition.ariaItem", {
                name: item.name,
                pct: formatPct(total > 0 ? item.value / total : 0),
              }),
          )
          .join(t("usage.listSeparator"))}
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
          <div key={item.key} className={BREAKDOWN_COLUMNS}>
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
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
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
    <Drawer onClose={onClose} ariaLabel={t("usage.metric.drawerAria")} width="sm">
      <DrawerHeader>
        <div className="min-w-0 flex-1">
          <div className="truncate ui-type-title text-text">
            {t("usage.metric.bucketTitle")}
          </div>
          <div className="truncate ui-type-note text-text-muted">
            {t("usage.metric.drawerSubtitle", { title: bucket.title })}
          </div>
        </div>
        <DrawerCloseButton onClose={onClose} />
      </DrawerHeader>
      <DrawerBody className="space-y-5">
        <MetricGrid columns={2} ariaLabel={t("usage.metric.bucketAria")}>
          <MetricCell
            label={t("usage.metric.totalTokens")}
            value={formatTokens(bucket.tokens.total)}
            unit="tokens"
          />
          <MetricCell
            label={t("usage.metric.cost")}
            value={formatMoney(bucket.costUsd)}
          />
          <MetricCell
            label={t("usage.metric.turns")}
            value={formatInt(bucket.turns, locale)}
          />
          <MetricCell
            label={t("usage.metric.sessions")}
            value={formatInt(bucket.sessions, locale)}
          />
        </MetricGrid>

        <BreakdownSection
          title={t("usage.breakdown.tokenTitle")}
          total={bucket.tokens.total}
          items={USAGE_SERIES.map((series) => ({
            key: series.key,
            name: t(series.nameKey),
            value: bucket.tokens[series.key],
            color: series.color,
          }))}
        />

        <div className="border-t border-border/70" />

        <BreakdownSection
          title={t("usage.breakdown.sourceTitle")}
          total={sourceTotal}
          items={USAGE_SOURCES.map((source, index) => ({
            key: source,
            name: usageSourceLabel(source, locale),
            value: bucket.sources[source],
            color: sourceColors[index],
          }))}
        />

        <div className="border-t border-border/70 pt-3 ui-type-note text-text-muted">
          {t("usage.breakdown.note")}
        </div>
      </DrawerBody>
    </Drawer>
  );
}

export function UsageView() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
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
  const [exporting, setExporting] = useState(false);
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

  /** 当前 summary 是否对应当前筛选；不等时说明界面正在展示上一帧旧数据 */
  const summaryMatchesQuery =
    summary !== null &&
    summary.query !== undefined &&
    sameUsageQuery(summary.query, query);
  const shownRange = summary?.query?.range ?? summary?.range ?? range;
  const totals = summary?.totals;
  const totalTokens = totals?.tokens.total ?? 0;
  const avgPerTurn = totals && totals.turns > 0 ? totalTokens / totals.turns : 0;
  const rangeDays = summary
    ? Math.max(1, Math.round((summary.to - summary.from) / DAY_MS))
    : 1;
  const shownRangeLabel =
    shownRange === "all"
      ? t("usage.range.allTime")
      : usageRangeLabel(shownRange, locale);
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
      { value: FILTER_ALL, label: t("usage.filter.allEmployees") },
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
        label:
          employeeId === FILTER_NONE
            ? t("usage.filter.genericAssistant")
            : t("usage.filter.deletedEmployee"),
      });
    }
    return options;
  }, [facets.employees, employeeId, t]);

  const modelOptions = useMemo<SelectOption[]>(() => {
    const options: SelectOption[] = [
      { value: FILTER_ALL, label: t("usage.filter.allModels") },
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
          locale,
        ),
      });
    }
    return options;
  }, [facets.models, model, t, locale]);

  const rangeOptions = useMemo(
    () =>
      RANGE_IDS.map((id) => ({
        id,
        label: usageRangeLabel(id, locale),
      })),
    [locale],
  );

  const sourceOptions = useMemo<SelectOption[]>(
    () => [
      { value: FILTER_ALL, label: t("usage.filter.allSources") },
      ...USAGE_SOURCES.map((source) => ({
        value: source,
        label: usageSourceLabel(source, locale),
      })),
    ],
    [locale, t],
  );

  const viewOptions = useMemo(
    () => VIEW_OPTIONS.map((option) => ({ id: option.id, label: t(option.labelKey) })),
    [t],
  );

  const exportExcel = useCallback(async () => {
    // 只导出与当前筛选匹配的数据：请求仍在途 / 上次刷新失败时旧数据不能冒充新筛选
    if (!summary || !summaryMatchesQuery || refreshing || exporting) return;
    const dataQuery = summary.query ?? query;
    const querySource = dataQuery.source ?? FILTER_ALL;
    const queryEmployee = dataQuery.employeeId ?? FILTER_ALL;
    const queryModel = dataQuery.model ?? FILTER_ALL;
    /* 文件名带上筛选上下文：不同筛选导出的文件不会互相覆盖语义 */
    const filterTags = [
      querySource !== FILTER_ALL
        ? usageSourceLabel(querySource, locale)
        : null,
      queryEmployee !== FILTER_ALL
        ? queryEmployee === FILTER_NONE
          ? t("usage.filter.genericAssistant")
          : (employeeOptions.find((o) => o.value === queryEmployee)?.label ??
            t("usage.filter.deletedEmployee"))
        : null,
      queryModel !== FILTER_ALL
        ? (modelOptions.find((o) => o.value === queryModel)?.label ??
          usageModelLabel(
            queryModel === FILTER_DEFAULT_MODEL ? null : queryModel,
            locale,
          ))
        : null,
    ]
      .filter(Boolean)
      .join("-")
      .replace(/[\\/:*?"<>|]/g, "-");
    const buffer = buildUsageWorkbook({
      buckets: summary.buckets,
      locale,
      meta: {
        rangeLabel: shownRangeLabel,
        filters: filterTags,
        generatedAt: Date.now(),
      },
    });
    const fileName = `nova-usage-${shownRange}${
      filterTags ? `-${filterTags}` : ""
    }-${new Date().toISOString().slice(0, 10)}.xlsx`;
    setExporting(true);
    try {
      /* 走主进程保存框写盘：用户取消返回 null，不提示成功 */
      const savedPath = await ipc.exportUsageWorkbook(
        fileName,
        new Uint8Array(buffer),
      );
      if (!savedPath) return;
      toast.info(
        filterTags
          ? t("usage.exportToast", {
              range: shownRangeLabel,
              filters: filterTags,
            })
          : t("usage.exportToastNoFilters", { range: shownRangeLabel }),
      );
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setExporting(false);
    }
  }, [
    summary,
    summaryMatchesQuery,
    refreshing,
    exporting,
    shownRange,
    shownRangeLabel,
    query,
    employeeOptions,
    modelOptions,
    locale,
    t,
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
      ? t("usage.note.currentFilter", {
          label: usageSourceLabel(source, locale),
        })
      : sourceRows.length > 0
        ? t("usage.note.primary", {
            label: sourceRows[0].label,
            pct: formatPct(topShare(sourceRows), 0),
          })
        : "—";
  const employeeLabel =
    employeeId === FILTER_ALL
      ? null
      : employeeOptions.find((option) => option.value === employeeId)?.label ??
        "—";
  const employeeNote = employeeLabel
    ? t("usage.note.currentFilter", { label: employeeLabel })
    : employeeRows.length > 0
      ? t("usage.note.highest", {
          label: employeeRows[0].label,
          pct: formatPct(topShare(employeeRows), 0),
        })
      : "—";
  const modelLabel =
    model === FILTER_ALL
      ? null
      : modelOptions.find((option) => option.value === model)?.label ?? "—";
  const modelNote = modelLabel
    ? t("usage.note.currentFilter", { label: modelLabel })
    : modelRows.length > 0
      ? t("usage.note.primary", {
          label: modelRows[0].label,
          pct: formatPct(topShare(modelRows), 0),
        })
      : "—";
  const projectNote =
    projectRows.length > 0
      ? t("usage.note.highest", {
          label: projectRows[0].label,
          pct: formatPct(topShare(projectRows), 0),
        })
      : "—";

  const composition = USAGE_SERIES.map((series) => ({
    ...series,
    name: t(series.nameKey),
    value: totals?.tokens[series.key] ?? 0,
  }));
  const chartTitle =
    summary?.granularity === "hour"
      ? t("usage.chart.titleHour")
      : summary?.granularity === "week"
        ? t("usage.chart.titleWeek")
        : t("usage.chart.titleDay");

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
        title={t("usage.title")}
        icon={<ChartNoAxesCombined className="h-4 w-4" />}
        subtitle={t("usage.subtitle")}
        actions={
          <>
            <RefreshButton
              loading={refreshing}
              label={t("usage.refresh")}
              onClick={reload}
            />
            <Button
              variant="primary"
              size="sm"
              icon={<Download className="h-4 w-4" />}
              onClick={exportExcel}
              loading={exporting}
              disabled={
                !summary ||
                !summaryMatchesQuery ||
                refreshing ||
                exporting ||
                summary.totals.turns === 0
              }
            >
              {t("usage.exportExcel")}
            </Button>
          </>
        }
      />

      <PageToolbar>
        <SegmentedTabs
          options={rangeOptions}
          value={range}
          onChange={setRange}
        />
        <Select
          value={source}
          onChange={(value) => setSource(value as UsageSource | "all")}
          options={sourceOptions}
          className={FILTER_TRIGGER}
          aria-label={t("usage.filter.bySource")}
        />
        <Select
          value={employeeId}
          onChange={setEmployeeId}
          options={employeeOptions}
          className={FILTER_TRIGGER}
          aria-label={t("usage.filter.byEmployee")}
        />
        <Select
          value={model}
          onChange={setModel}
          options={modelOptions}
          className={FILTER_TRIGGER}
          aria-label={t("usage.filter.byModel")}
        />
      </PageToolbar>

      <PageBody>
        {!summary && loading ? (
          <LoadingState text={t("usage.loading")} />
        ) : !summary && error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !summary ? null : summary.totals.turns === 0 ? (
                   <EmptyState
            icon={<ChartNoAxesCombined />}
            title={
              hasFilters
                ? t("usage.empty.filteredTitle")
                : t("usage.empty.title")
            }
            description={
              hasFilters
                ? t("usage.empty.filteredDesc")
                : t("usage.empty.desc")
            }
            action={
              <div className="flex items-center gap-2">
                {hasFilters && (
                  <Button variant="primary" size="sm" onClick={clearFilters}>
                    {t("usage.clearFilters")}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={reload}>
                  {t("usage.refresh")}
                </Button>
              </div>
            }
          />
        ) : (
          <div
            className={`${CONTENT_WIDTH_CLASS} transition-opacity ${
              refreshing || !summaryMatchesQuery ? "opacity-55" : ""
            }`}
          >
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-error/30 bg-error-bg px-3 py-2 ui-type-note text-error"
              >
                {t("usage.refreshFailed", { error })}
              </div>
            )}

            <section className={`${ACCENT_CARD} flex flex-col`}>
              <AccentCardDecor
                tone={ACCENT_TONES.accent}
                icon={ChartNoAxesCombined}
              />
              <div className="relative">
              <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
                <div className="min-w-0">
                  <div className="ui-type-note text-text-secondary">
                    {t("usage.hero.totalLabel", { range: shownRangeLabel })}
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="ui-type-heading font-semibold tabular-nums text-text">
                      {formatTokens(totalTokens)}
                    </span>
                    <span className="ui-type-note text-text-muted">tokens</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-y-3">
                  <InlineMetric
                    label={t("usage.metric.cost")}
                    value={formatMoney(totals?.costUsd ?? 0)}
                  />
                  <InlineMetric
                    label={t("usage.metric.turnsHero")}
                    value={formatInt(totals?.turns ?? 0, locale)}
                  />
                  <InlineMetric
                    label={t("usage.metric.avgPerTurn")}
                    value={formatTokens(avgPerTurn)}
                  />
                  <InlineMetric
                    label={t("usage.metric.activeSessions")}
                    value={formatInt(totals?.sessions ?? 0, locale)}
                  />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t border-border/70 pt-3 ui-type-note text-text-muted">
                {shownRange === "today" && peakBucket ? (
                  <>
                    <span>
                      {t("usage.hero.peakHour")}{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatTokens(peakBucket.tokens.total)} ·{" "}
                        {peakBucket.label}
                      </span>
                    </span>
                    <span>
                      {t("usage.hero.cacheReadShare")}{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatPct(cacheShare)}
                      </span>
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      {t("usage.hero.dailyAvg")}{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatTokens(totalTokens / rangeDays)}
                      </span>
                    </span>
                    <span>
                      {t("usage.hero.peak")}{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {peakBucket
                          ? `${formatTokens(peakBucket.tokens.total)} · ${peakBucket.label}`
                          : "—"}
                      </span>
                    </span>
                    <span>
                      {t("usage.hero.cacheReadShare")}{" "}
                      <span className="ui-type-body font-medium tabular-nums text-text-secondary">
                        {formatPct(cacheShare)}
                      </span>
                    </span>
                  </>
                )}
              </div>
              </div>
            </section>

            <section className="grid gap-4 xl:grid-cols-[2.05fr_1fr]">
              <div className={`${ACCENT_CARD} flex flex-col`}>
                <AccentCardDecor
                  tone={ACCENT_TONES.accent}
                  icon={ChartColumn}
                />
                <div className="relative flex flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <CardHeading
                    tone={ACCENT_TONES.accent}
                    icon={ChartColumn}
                    title={chartTitle}
                    subtitle={t("usage.chart.subtitle")}
                  />
                  <SegmentedTabs
                    size="sm"
                    options={viewOptions}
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
              </div>

              <div className={`${ACCENT_CARD} flex flex-col`}>
                <AccentCardDecor
                  tone={ACCENT_TONES.teal}
                  icon={PieChart}
                />
                <div className="relative flex flex-1 flex-col">
                <CardHeading
                  tone={ACCENT_TONES.teal}
                  icon={PieChart}
                  title={t("usage.composition.title")}
                  subtitle={t("usage.composition.subtitle")}
                />

                <div
                  className="mt-4 flex h-8 gap-0.5"
                  role="img"
                  aria-label={composition
                    .map((item) =>
                      t("usage.composition.ariaItem", {
                        name: item.name,
                        pct: formatPct(
                          totalTokens > 0 ? item.value / totalTokens : 0,
                        ),
                      }),
                    )
                    .join(t("usage.listSeparator"))}
                >
                  {composition.map((item) => {
                    const share =
                      totalTokens > 0 ? item.value / totalTokens : 0;
                    const label = `${item.name} ${formatTokens(item.value)} · ${formatPct(share)}`;
                    return (
                      <Tooltip key={item.key} content={label}>
                        <div
                          tabIndex={0}
                          aria-label={label}
                          className="flex min-w-0 items-center rounded-sm pl-1.5 ui-type-note font-semibold text-[color:var(--c-chart-ink)]"
                          style={{
                            flexGrow: item.value,
                            flexBasis: 0,
                            background: item.color,
                          }}
                        >
                          {share >= 0.09 ? Math.round(share * 100) + "%" : ""}
                        </div>
                      </Tooltip>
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
                        className={`${BREAKDOWN_COLUMNS} py-0.5`}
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
                      {t("usage.cacheHitRate")}
                    </span>
                    <span className="ui-type-title font-semibold tabular-nums text-text">
                      {formatPct(summary.cache.hitRate)}
                    </span>
                  </div>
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
                title={t("usage.rank.source.title")}
                subtitle={t("usage.rank.source.subtitle")}
                rows={sourceRows}
                note={sourceNote}
                emptyText={t("usage.rank.source.empty")}
                kind="source"
                tone={ACCENT_TONES.accent}
                icon={Layers}
              />
              <RankCard
                title={t("usage.rank.employee.title")}
                subtitle={t("usage.rank.sortByTokens")}
                rows={employeeRows}
                note={employeeNote}
                emptyText={t("usage.rank.employee.empty")}
                kind="employee"
                tone={ACCENT_TONES.rose}
                icon={Users}
              />
              <RankCard
                title={t("usage.rank.model.title")}
                subtitle={t("usage.rank.sortByTokens")}
                rows={modelRows}
                note={modelNote}
                emptyText={t("usage.rank.model.empty")}
                kind="model"
                tone={ACCENT_TONES.moss}
                icon={Cpu}
              />
              <RankCard
                title={t("usage.rank.project.title")}
                subtitle={t("usage.rank.sortByTokens")}
                rows={projectRows}
                note={projectNote}
                emptyText={t("usage.rank.project.empty")}
                kind="project"
                tone={ACCENT_TONES.teal}
                icon={FolderKanban}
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
