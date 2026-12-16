/**
 * 万年历
 *
 * 点选任意日期后，左侧列表切换到「那一天」：日期主视觉、页签计数与
 * 新待办的默认截止日期都会跟着走。再次点击已选日期或点「回到全部」清除。
 *
 * 日期下方的小圆点表示当天有截止任务：
 * - 红：有过期未完成
 * - 蓝：有未完成
 * - 灰：只有已完成
 */

import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { TodoItem } from "@shared/types";
import type { TranslationKey } from "@shared/i18n";
import { startOfDay } from "@shared/time";
import { useT } from "../../i18n";

interface TodoCalendarProps {
  todos: TodoItem[];
  selectedDate: number | null;
  onSelectDate: (date: number | null) => void;
}

const WEEKDAY_INDEXES = [1, 2, 3, 4, 5, 6, 0] as const;

function startOfMonth(ts: number): number {
  const date = new Date(ts);
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function TodoCalendar({
  todos,
  selectedDate,
  onSelectDate,
}: TodoCalendarProps) {
  const t = useT();
  const now = Date.now();
  const today = startOfDay(now);
  const [viewMonth, setViewMonth] = useState(() =>
    startOfMonth(selectedDate ?? now),
  );
  const gridRef = useRef<HTMLDivElement>(null);

  /** 按天汇总截止任务，供日期下方的小圆点使用 */
  const dayMarks = useMemo(() => {
    const marks = new Map<
      number,
      { pending: number; done: number; overdue: boolean }
    >();
    for (const todo of todos) {
      if (todo.dueAt === null) continue;
      const key = startOfDay(todo.dueAt);
      const mark = marks.get(key) ?? {
        pending: 0,
        done: 0,
        overdue: false,
      };
      if (todo.done) {
        mark.done += 1;
      } else {
        mark.pending += 1;
        if (key < today) mark.overdue = true;
      }
      marks.set(key, mark);
    }
    return marks;
  }, [todos, today]);

  /** 固定 6 行 × 7 列，避免切换月份时网格高度跳动 */
  const cells = useMemo(() => {
    const first = new Date(viewMonth);
    const offset = (first.getDay() + 6) % 7; // 周一为第一列
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    start.setHours(0, 0, 0, 0);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date.getTime();
    });
  }, [viewMonth]);

  const monthDate = new Date(viewMonth);
 const monthLabel = t("todos.calendar.monthLabel", {
    year: monthDate.getFullYear(),
    month: monthDate.getMonth() + 1,
  });

  /*
   * roving tabindex：只保留一个 Tab 停靠点（选中日 → 今天 → 当月第一天），
   * 其余日期通过方向键在网格内移动，避免 42 个按钮把键盘用户困在日历里。
   */
  const selectedIndex =
    selectedDate !== null ? cells.indexOf(startOfDay(selectedDate)) : -1;
  const todayIndex = cells.indexOf(today);
  const firstInMonthIndex = cells.findIndex((ts) => {
    const date = new Date(ts);
    return (
      date.getMonth() === monthDate.getMonth() &&
      date.getFullYear() === monthDate.getFullYear()
    );
  });
  const tabStopIndex =
    selectedIndex >= 0
      ? selectedIndex
      : todayIndex >= 0
        ? todayIndex
        : Math.max(0, firstInMonthIndex);

  const focusCell = (index: number) => {
    requestAnimationFrame(() => {
      gridRef.current
        ?.querySelector<HTMLElement>(`[data-cal-index="${index}"]`)
        ?.focus();
    });
  };

  const handleCellKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let next = index;
    if (event.key === "ArrowRight") next = index + 1;
    else if (event.key === "ArrowLeft") next = index - 1;
    else if (event.key === "ArrowDown") next = index + 7;
    else if (event.key === "ArrowUp") next = index - 7;
    else if (event.key === "Home") next = index - (index % 7);
    else if (event.key === "End") next = index - (index % 7) + 6;
    else return;
    event.preventDefault();
    if (next < 0 || next >= cells.length) return;
    const targetTs = cells[next];
    const target = new Date(targetTs);
    const targetInMonth =
      target.getMonth() === monthDate.getMonth() &&
      target.getFullYear() === monthDate.getFullYear();
    if (!targetInMonth) setViewMonth(startOfMonth(targetTs));
    focusCell(next);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(viewMonth);
    next.setMonth(next.getMonth() + delta, 1);
    next.setHours(0, 0, 0, 0);
    setViewMonth(next.getTime());
  };

  const goToday = () => {
    setViewMonth(startOfMonth(now));
    onSelectDate(today);
  };

  return (
    <section className="rounded-xl border border-border bg-surface-2/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
                       aria-label={t("todos.calendar.prevMonth")}
            className="flex h-7 w-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[92px] text-center ui-type-body font-medium text-text">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label={t("todos.calendar.nextMonth")}
            className="flex h-7 w-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={goToday}
          className="shrink-0 rounded-md px-2 py-1 ui-type-sub text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
        >
                    {t("todos.date.today")}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-7 text-center">
 {WEEKDAY_INDEXES.map((day) => (
          <span key={day} className="pb-1 ui-type-sub text-text-muted">
            {t(`todos.weekday.narrow.${day}` as TranslationKey)}
          </span>
        ))}
      </div>

      <div ref={gridRef} role="grid" aria-label={monthLabel} className="grid grid-cols-7 gap-y-0.5">
        {cells.map((ts, index) => {
          const date = new Date(ts);
          const inMonth =
            date.getMonth() === monthDate.getMonth() &&
            date.getFullYear() === monthDate.getFullYear();
          const isToday = ts === today;
          const isSelected = selectedDate !== null && ts === selectedDate;
          const mark = dayMarks.get(ts);
          const dot = mark
            ? mark.overdue
              ? "bg-error"
              : mark.pending > 0
                ? "bg-accent"
                : "bg-text-faint"
            : null;
          // 选中日是蓝底，圆点改用前景色，否则会与底色糊在一起
          const dotClass = isSelected ? "bg-accent-foreground/80" : dot;

          const stateClass = isSelected
            ? "bg-accent font-medium text-accent-foreground"
            : isToday
              ? "bg-accent-soft font-medium text-accent ring-1 ring-accent/30"
              : inMonth
                ? "text-text-secondary hover:bg-surface-hover hover:text-text"
                : "text-text-faint hover:bg-surface-hover/60";

          const taskCount = mark ? mark.pending + mark.done : 0;

          return (
            <button
              key={ts}
              type="button"
              role="gridcell"
              data-cal-index={index}
              tabIndex={index === tabStopIndex ? 0 : -1}
              onKeyDown={(event) => handleCellKeyDown(event, index)}
              onClick={() => {
                if (!inMonth) setViewMonth(startOfMonth(ts));
                onSelectDate(isSelected ? null : ts);
              }}
 aria-label={
                taskCount > 0
                  ? t("todos.calendar.dayAriaWithTasks", {
                      date: t("todos.date.ymd", {
                        year: date.getFullYear(),
                        month: date.getMonth() + 1,
                        day: date.getDate(),
                      }),
                      count: taskCount,
                    })
                  : t("todos.date.ymd", {
                      year: date.getFullYear(),
                      month: date.getMonth() + 1,
                      day: date.getDate(),
                    })
              }
              aria-selected={isSelected}
              className={`relative mx-auto flex h-8 w-8 items-center justify-center rounded-md ui-type-note transition-colors ${stateClass}`}
            >
              {date.getDate()}
              {dot && (
                <span
                  aria-hidden
                  className={`absolute bottom-0.5 h-1 w-1 rounded-full ${dotClass}`}
                />
              )}
            </button>
          );
        })}
      </div>

      <p className="mt-3 border-t border-border pt-3 ui-type-sub text-text-muted">
        {t("todos.calendar.legend")}
      </p>
    </section>
  );
}
