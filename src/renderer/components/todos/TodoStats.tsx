/**
 * 待办统计
 *
 * 右栏的完成情况卡：
 * - 完成率圆环，中心是百分比
 * - 待处理 / 已逾期 / 今日完成 / 连续处理四个小格
 * - 最近 7 天的完成柱状图（进入时从底部生长一次，可用 reduced-motion 关闭）
 */

import { useEffect, useMemo, useState } from "react";
import type { TodoItem } from "@shared/types";
import { completionSeries, completionStreak, isOverdue } from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { Tooltip } from "../ui/Tooltip";
import { CARD_BASE } from "../asset/AssetUi";

const RING_SIZE = 92;
const RING_STROKE = 6;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
/** 柱状图每根柱子的入场错峰步长 */
const BAR_STAGGER_MS = 40;

export function TodoStats({ todos }: { todos: TodoItem[] }) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const stats = useMemo(() => {
    const total = todos.length;
    const done = todos.filter((item) => item.done).length;
    const pending = total - done;
    const overdue = todos.filter((item) => isOverdue(item)).length;
    const series = completionSeries(todos, 7, Date.now(), locale);
    const todayDone = series[series.length - 1]?.count ?? 0;
    const weekDone = series.reduce((sum, day) => sum + day.count, 0);
    const streak = completionStreak(todos);
    return {
      total,
      done,
      pending,
      overdue,
      todayDone,
      weekDone,
      streak,
      rate: total === 0 ? 0 : done / total,
      series,
    };
 }, [todos, locale]);

  // 首帧先画整圈，下一帧再收到目标值，让圆环有一次生长动画
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const offset = mounted
    ? RING_CIRCUMFERENCE * (1 - stats.rate)
    : RING_CIRCUMFERENCE;
  const maxCount = Math.max(1, ...stats.series.map((day) => day.count));

  return (
    <section className={CARD_BASE}>
      <div className="flex items-baseline justify-between">
        <h3 className="ui-type-note font-medium text-text-secondary">
          {t("todos.stats.title")}
        </h3>
        <span className="ui-type-sub tabular-nums text-text-muted">
          {t("todos.stats.total", { count: stats.total })}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-4">
        <div className="relative h-20 w-20 shrink-0">
          <svg
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            className="h-full w-full -rotate-90"
            aria-hidden
          >
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--c-surface-hover)"
              strokeWidth={RING_STROKE}
            />
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--c-accent)"
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={offset}
              className="transition-[stroke-dashoffset] duration-[var(--c-motion-base)] ease-[var(--c-ease-standard)] motion-reduce:transition-none"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="ui-type-title font-medium tabular-nums text-text">
              {Math.round(stats.rate * 100)}%
            </span>
            <span className="ui-type-sub text-text-muted">
              {t("todos.stats.rate")}
            </span>
          </div>
        </div>

        <div className="min-w-0">
          <div className="ui-type-sub text-text-muted">
            {t("todos.stats.doneTotal")}
          </div>
          <div className="mt-0.5 ui-type-heading font-medium tabular-nums text-text">
            {stats.done}
            <span className="ml-0.5 ui-type-note font-normal text-text-muted">
              {t("todos.stats.unit")}
            </span>
          </div>
          <div className="mt-1 ui-type-sub text-text-muted">
            {t("todos.stats.remaining", { pending: stats.pending })}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Metric label={t("todos.stats.pending")} value={stats.pending} />
        <Metric
          label={t("todos.stats.overdue")}
          value={stats.overdue}
          tone={stats.overdue > 0 ? "error" : "default"}
        />
        <Metric label={t("todos.stats.todayDone")} value={stats.todayDone} />
        <Metric
          label={t("todos.stats.streak")}
          value={stats.streak}
          suffix={t("todos.stats.streakSuffix")}
        />
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <div className="flex items-baseline justify-between">
          <span className="ui-type-label text-text-secondary">
            {t("todos.stats.recent7")}
          </span>
          <span className="ui-type-sub tabular-nums text-text-muted">
            {t("todos.stats.weekDone", { count: stats.weekDone })}
          </span>
        </div>

        <div className="mt-3 flex items-end gap-1.5">
          {stats.series.map((day, index) => {
            const height =
              day.count === 0
                ? 3
                : Math.round(6 + (day.count / maxCount) * 28);
            return (
              <div
                key={day.ts}
                className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
              >
                <Tooltip
                  content={t("todos.stats.dayTooltip", {
                    day: day.label,
                    count: day.count,
                  })}
                >
                  <div
                    tabIndex={0}
                    aria-label={t("todos.stats.dayTooltip", {
                      day: day.label,
                      count: day.count,
                    })}
                    className="flex h-9 w-full items-end justify-center"
                  >
                    <div
                      className={`todo-bar w-2 rounded-full ${
                        day.count === 0
                          ? "bg-surface-hover"
                          : day.isToday
                            ? "bg-accent"
                            : "bg-text-faint"
                      }`}
                      style={{
                        height,
                        animationDelay: `${index * BAR_STAGGER_MS}ms`,
                      }}
                    />
                  </div>
                </Tooltip>
                <span
                  className={`ui-type-sub ${
                    day.isToday
                      ? "font-medium text-text"
                      : "text-text-muted"
                  }`}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Metric({
  label,
  value,
  suffix,
  tone = "default",
}: {
  label: string;
  value: number;
  suffix?: string;
  tone?: "default" | "error";
}) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <div className="ui-type-sub text-text-muted">{label}</div>
      <div
        className={`mt-0.5 ui-type-title font-medium tabular-nums ${
          tone === "error" ? "text-error" : "text-text"
        }`}
      >
        {value}
        {suffix && (
          <span className="ml-0.5 ui-type-sub font-normal text-text-muted">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}
