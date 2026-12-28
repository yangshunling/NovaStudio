/**
 * 用量统计图表
 *
 * 手写 SVG，不引入图表库：
 * - 堆叠柱按缓存读取 → 输入 → 缓存写入 → 输出排列，段间留 2px 表面缝；
 * - 柱体顶部 4px 圆角、基线方角；
 * - hover / 键盘聚焦共用同一份明细，表格视图是无障碍等价物。
 *
 * 颜色全部来自 --c-chart-*，换肤不改组件。
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { UsageBucket, UsageGranularity } from "@shared/usage";
import type { TranslationKey } from "@shared/i18n";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { formatInt, formatMoney, formatTokens } from "./usageFormat";
import { FLOATING_PANEL_CLASS } from "../ui/floatingStyles";
import { cn } from "../../lib/cn";

type SeriesKey = "cacheRead" | "input" | "cacheWrite" | "output";

export const USAGE_SERIES: ReadonlyArray<{
  key: SeriesKey;
  nameKey: TranslationKey;
  color: string;
}> = [
  { key: "cacheRead", nameKey: "usage.series.cacheRead", color: "var(--c-chart-cache-read)" },
  { key: "input", nameKey: "usage.series.input", color: "var(--c-chart-input)" },
  { key: "cacheWrite", nameKey: "usage.series.cacheWrite", color: "var(--c-chart-cache-write)" },
  { key: "output", nameKey: "usage.series.output", color: "var(--c-chart-output)" },
];

const CHART_HEIGHT = 240;
/** 表格视图滚动区与图表同高 */
const CHART_HEIGHT_CLASS = "h-[var(--c-layout-chart)]";
const MARGIN = { left: 52, right: 8, top: 14, bottom: 28 };
const GAP = 2;
/** 柱体入场错峰步长（毫秒），上限避免长序列等太久 */
const BAR_STAGGER_MS = 40;
const BAR_STAGGER_MAX_MS = 300;
/** 浮层宽度（与 w-46 对应，用于左右夹取定位） */
const TOOLTIP_WIDTH = 184;
const TOOLTIP_EDGE = 8;

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  const f = raw / p;
  const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return n * p;
}

function topRoundedPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, h, w / 2));
  return (
    `M${x} ${y + h}` +
    ` L${x} ${y + rr}` +
    ` Q${x} ${y} ${x + rr} ${y}` +
    ` L${x + w - rr} ${y}` +
    ` Q${x + w} ${y} ${x + w} ${y + rr}` +
    ` L${x + w} ${y + h} Z`
  );
}

/** 图例：两个及以上系列必须有可读的标识，不依赖颜色记忆 */
export function UsageLegend() {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {USAGE_SERIES.map((series) => (
        <span key={series.key} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="h-0.5 w-2.5 rounded-full"
            style={{ background: series.color }}
          />
          <span className="ui-type-note text-text-muted">
            {t(series.nameKey)}
          </span>
        </span>
      ))}
    </div>
  );
}

interface UsageChartProps {
  buckets: UsageBucket[];
  granularity: UsageGranularity;
  onSelect: (bucket: UsageBucket) => void;
}

export function UsageChart({ buckets, granularity, onSelect }: UsageChartProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const hostRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(720);
  const [tipIndex, setTipIndex] = useState<number | null>(null);
  /** roving tabindex：整张图只有一个 Tab 停靠点，柱体间用左右方向键移动 */
  const [focusIndex, setFocusIndex] = useState(0);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const apply = () => {
      const next = Math.max(320, Math.floor(host.clientWidth || 720));
      setWidth(next);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setTipIndex(null);
    setFocusIndex(0);
  }, [buckets]);

  /** 把焦点移动到指定柱体（超出范围时回绕） */
  const moveBarFocus = (index: number) => {
    const count = buckets.length;
    if (count === 0) return;
    const next = ((index % count) + count) % count;
    setFocusIndex(next);
    setTipIndex(next);
    requestAnimationFrame(() => {
      svgRef.current
        ?.querySelector<SVGElement>(`[data-bar-index="${next}"]`)
        ?.focus();
    });
  };

  const plotW = width - MARGIN.left - MARGIN.right;
  const plotH = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;
  const y0 = MARGIN.top + plotH;
  const count = Math.max(1, buckets.length);
  const slot = plotW / count;
  const barW = Math.min(24, Math.max(4, slot * 0.58));

  const maxTotal = Math.max(1, ...buckets.map((bucket) => bucket.tokens.total));
  const step = niceStep(maxTotal / 4);
  const yMax = Math.max(step, Math.ceil(maxTotal / step) * step);
  const ticks: number[] = [];
  for (let value = 0; value <= yMax + step * 0.001; value += step) {
    ticks.push(value);
  }

  const labelEvery = Math.max(1, Math.ceil(count / 8));
  const labelIdx: number[] = [];
  for (let i = 0; i < count; i += labelEvery) labelIdx.push(i);
  const lastIdx = count - 1;
  if (labelIdx[labelIdx.length - 1] !== lastIdx) {
    if (lastIdx - labelIdx[labelIdx.length - 1] < labelEvery / 2) {
      labelIdx[labelIdx.length - 1] = lastIdx;
    } else {
      labelIdx.push(lastIdx);
    }
  }

  const tipBucket = tipIndex === null ? null : buckets[tipIndex];
  const tipX =
    tipIndex === null
      ? 0
      : MARGIN.left + slot * tipIndex + slot / 2;
  const tipLeft = Math.min(
    Math.max(tipX - TOOLTIP_WIDTH / 2, TOOLTIP_EDGE),
    Math.max(TOOLTIP_EDGE, width - TOOLTIP_WIDTH - TOOLTIP_EDGE),
  );
  const granularityLabel = t(
    granularity === "hour"
      ? "usage.granularity.hour"
      : granularity === "week"
        ? "usage.granularity.week"
        : "usage.granularity.day",
  );

  return (
    <div ref={hostRef} className="relative mt-1">
      {/*
        可交互的柱体放在 role="group" 而不是 role="img" 的 SVG 内：
        role="img" 会把子节点当呈现内容，读屏会忽略其中可聚焦的按钮。
        图表的文字摘要放在下方 sr-only 段落里，表格视图仍是完整等价物。
      */}
      <p className="sr-only">
        {t("usage.chart.srSummary", {
          granularity: granularityLabel,
          count: buckets.length,
          max: formatTokens(maxTotal),
        })}
      </p>
      <svg
        ref={svgRef}
        width={width}
        height={CHART_HEIGHT}
        viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
        role="group"
        aria-label={t("usage.chart.ariaLabel", {
          granularity: granularityLabel,
        })}
        className="block w-full"
      >
        {ticks.map((tick) => {
          const y = y0 - (tick / yMax) * plotH;
          return (
            <g key={tick}>
              {tick > 0 && (
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y}
                  y2={y}
                  stroke="var(--c-border)"
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
              )}
              <text
                x={MARGIN.left - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="var(--c-text-muted)"
                className="ui-type-sub tabular-nums"
              >
                {tick === 0 ? "0" : formatTokens(tick)}
              </text>
            </g>
          );
        })}

        <line
          x1={MARGIN.left}
          x2={width - MARGIN.right}
          y1={y0}
          y2={y0}
          stroke="var(--c-border-strong)"
          strokeWidth={1}
          shapeRendering="crispEdges"
        />

        {labelIdx.map((index) => {
          const bucket = buckets[index];
          if (!bucket) return null;
          return (
            <text
              key={`label-${bucket.key}`}
              x={MARGIN.left + slot * index + slot / 2}
              y={CHART_HEIGHT - 8}
              textAnchor="middle"
              fill="var(--c-text-muted)"
              className="ui-type-sub"
            >
              {bucket.label}
            </text>
          );
        })}

        {buckets.map((bucket, index) => {
          const x = MARGIN.left + slot * index + (slot - barW) / 2;
          let cursor = y0;
          let topKey: SeriesKey | null = null;
          for (const series of USAGE_SERIES) {
            if (bucket.tokens[series.key] >= 0.4) topKey = series.key;
          }
          const dimmed = tipIndex !== null && tipIndex !== index;
          return (
            <g
              key={bucket.key}
              className={`transition-opacity motion-reduce:transition-none ${
                dimmed ? "opacity-35" : ""
              }`}
            >
              <g
                className="usage-bar-col"
                style={{
                  animationDelay: `${Math.min(
                    index * BAR_STAGGER_MS,
                    BAR_STAGGER_MAX_MS,
                  )}ms`,
                }}
              >
                {USAGE_SERIES.map((series) => {
                  const value = bucket.tokens[series.key] || 0;
                  const height = (value / yMax) * plotH;
                  if (height < 0.4) return null;
                  const top = cursor - height;
                  const common = {
                    fill: series.color,
                    pointerEvents: "none" as const,
                  };
                  cursor = top - GAP;
                  return topKey === series.key ? (
                    <path
                      key={series.key}
                      d={topRoundedPath(x, top, barW, height, 4)}
                      {...common}
                    />
                  ) : (
                    <rect
                      key={series.key}
                      x={x}
                      y={top}
                      width={barW}
                      height={height}
                      {...common}
                    />
                  );
                })}
              </g>
            </g>
          );
        })}

        {tipIndex !== null && tipBucket && (
          <line
            x1={tipX}
            x2={tipX}
            y1={MARGIN.top}
            y2={y0}
            stroke="var(--c-border-strong)"
            strokeWidth={1}
            pointerEvents="none"
            shapeRendering="crispEdges"
          />
        )}

        {buckets.map((bucket, index) => (
          <rect
            key={`hit-${bucket.key}`}
            data-bar-index={index}
            x={MARGIN.left + slot * index}
            y={MARGIN.top}
            width={slot}
            height={plotH}
            fill="transparent"
            tabIndex={index === focusIndex ? 0 : -1}
            role="button"
            aria-label={t("usage.chart.barAria", {
              title: bucket.title,
              tokens: formatTokens(bucket.tokens.total),
              cost: formatMoney(bucket.costUsd),
            })}
            className="outline-none focus-visible:stroke-accent"
            onPointerEnter={() => setTipIndex(index)}
            onPointerMove={() => setTipIndex(index)}
            onPointerLeave={() => setTipIndex(null)}
            onFocus={() => {
              setFocusIndex(index);
              setTipIndex(index);
            }}
            onBlur={() => setTipIndex(null)}
            onClick={() => onSelect(bucket)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(bucket);
                return;
              }
              if (event.key === "ArrowRight") {
                event.preventDefault();
                moveBarFocus(index + 1);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                moveBarFocus(index - 1);
              } else if (event.key === "Home") {
                event.preventDefault();
                moveBarFocus(0);
              } else if (event.key === "End") {
                event.preventDefault();
                moveBarFocus(buckets.length - 1);
              }
            }}
          />
        ))}
      </svg>

      {tipBucket && (
        <div
          className={cn(
            FLOATING_PANEL_CLASS,
            "pointer-events-none absolute z-20 w-46 p-2.5",
          )}
          style={{ left: tipLeft, top: 8 }}
          role="status"
        >
          <div className="ui-type-note text-text-muted">{tipBucket.title}</div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="ui-type-heading font-semibold tabular-nums text-text">
              {formatTokens(tipBucket.tokens.total)}
            </span>
            <span className="ui-type-note text-text-muted">tokens</span>
          </div>
          <div className="mt-1.5 flex flex-col gap-1">
            {USAGE_SERIES.map((series) => (
              <div
                key={series.key}
                className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-1.5"
              >
                <span
                  aria-hidden
                  className="h-0.5 w-2.5 rounded-full"
                  style={{ background: series.color }}
                />
                <span className="ui-type-note text-text-muted">
                  {t(series.nameKey)}
                </span>
                <span className="ui-type-note tabular-nums text-text">
                  {formatTokens(tipBucket.tokens[series.key])}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex items-center justify-between border-t border-border pt-1.5 ui-type-note text-text-muted">
            <span>{formatMoney(tipBucket.costUsd)}</span>
            <span>
              {t("usage.chart.turns", { count: formatInt(tipBucket.turns, locale) })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** 图表的表格等价物：每个值都能不 hover 读到，行可点击 / 回车打开明细 */
export function UsageChartTable({
  buckets,
  onSelect,
}: {
  buckets: UsageBucket[];
  onSelect?: (bucket: UsageBucket) => void;
}) {
  const t = useT();
  return (
    <div
      className={`mt-3 ${CHART_HEIGHT_CLASS} overflow-auto rounded-lg border border-border`}
    >
      <table className="w-full border-separate border-spacing-0">
        <thead className="sticky top-0 z-10">
          <tr className="bg-surface-2">
            <th className="border-b border-border px-2.5 py-2 text-left ui-type-note font-medium text-text-muted">
              {t("usage.table.time")}
            </th>
            {USAGE_SERIES.map((series) => (
              <th
                key={series.key}
                className="border-b border-border px-2.5 py-2 text-right ui-type-note font-medium text-text-muted"
              >
                {t(series.nameKey)}
              </th>
            ))}
            <th className="border-b border-border px-2.5 py-2 text-right ui-type-note font-medium text-text-muted">
              {t("usage.table.total")}
            </th>
            <th className="border-b border-border px-2.5 py-2 text-right ui-type-note font-medium text-text-muted">
              {t("usage.table.cost")}
            </th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((bucket) => (
            <tr
              key={bucket.key}
              tabIndex={onSelect ? 0 : undefined}
              onClick={onSelect ? () => onSelect(bucket) : undefined}
              onKeyDown={
                onSelect
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(bucket);
                      }
                    }
                  : undefined
              }
              aria-label={
                onSelect
                  ? t("usage.table.rowAria", {
                      title: bucket.title,
                      tokens: formatTokens(bucket.tokens.total),
                      cost: formatMoney(bucket.costUsd),
                    })
                  : undefined
              }
              className={`ui-hover-surface hover:bg-surface-hover ${
                onSelect
                  ? "cursor-pointer outline-none focus-visible:bg-surface-hover"
                  : ""
              }`}
            >
              <td className="border-b border-border/60 px-2.5 py-1.5 ui-type-note text-text-secondary">
                {bucket.label}
              </td>
              {USAGE_SERIES.map((series) => (
                <td
                  key={series.key}
                  className="border-b border-border/60 px-2.5 py-1.5 text-right ui-type-note tabular-nums text-text"
                >
                  {formatTokens(bucket.tokens[series.key])}
                </td>
              ))}
              <td className="border-b border-border/60 px-2.5 py-1.5 text-right ui-type-note tabular-nums text-text">
                {formatTokens(bucket.tokens.total)}
              </td>
              <td className="border-b border-border/60 px-2.5 py-1.5 text-right ui-type-note tabular-nums text-text-secondary">
                {formatMoney(bucket.costUsd)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

