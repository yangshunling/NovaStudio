/**
 * 待办页的纯函数：日期分桶 / 排序 / 标签汇总 / 日期输入转换。
 *
 * 与 DOM、React 无关，页面只负责组合。日期粒度到「天」，
 * 所有比较都基于本地时区的当天 0 点，避免时区换算带来的跨天误差。
 */

import type { TodoItem, TodoPriority } from "@shared/types";
import {
  DAY_MS,
  formatHm,
  isSameDay,
  pad2,
  startOfDay,
  startOfWeek,
  weekdayNarrow,
  weekdayShort,
} from "@shared/time";
import {
  translate,
  type Locale,
  type TranslationKey,
} from "@shared/i18n";

export type TodoFilter = "all" | "pending" | "done";
export type TodoSort = "manual" | "due" | "priority" | "created";
export type DueBucket = "overdue" | "today" | "week" | "later" | "none";

const DUE_BUCKET_ORDER: DueBucket[] = [
  "overdue",
  "today",
  "week",
  "later",
  "none",
];

export function dueBucketLabel(
  bucket: DueBucket,
  locale: Locale = "zh-CN",
): string {
  return translate(locale, `todos.bucket.${bucket}` as TranslationKey);
}

export function priorityLabel(
  priority: TodoPriority,
  locale: Locale = "zh-CN",
): string {
  return translate(locale, `todos.priority.${priority}` as TranslationKey);
}

const PRIORITY_ORDER: Record<TodoPriority, number> = {
  high: 0,
  normal: 1,
  low: 2,
};

const PRIORITY_IDS: TodoPriority[] = ["high", "normal", "low"];

export function priorityOptions(
  locale: Locale = "zh-CN",
): { id: TodoPriority; label: string }[] {
  return PRIORITY_IDS.map((id) => ({ id, label: priorityLabel(id, locale) }));
}

const SORT_IDS: TodoSort[] = ["manual", "due", "priority", "created"];

export function sortOptions(
  locale: Locale = "zh-CN",
): { value: TodoSort; label: string }[] {
  return SORT_IDS.map((value) => ({
    value,
    label: translate(locale, `todos.sort.${value}` as TranslationKey),
  }));
}

/** 本周结束 = 下一个周一 0 点 */
function endOfWeek(now: number): number {
  return startOfWeek(now) + 7 * DAY_MS;
}

/**
 * 连续处理天数。
 * 今天还没有完成时从昨天开始算，避免白天就显示为断档。
 */
export function completionStreak(todos: TodoItem[], now = Date.now()): number {
  const days = new Set(
    todos
      .filter((item) => item.done && item.completedAt !== null)
      .map((item) => startOfDay(item.completedAt!)),
  );
  let cursor = startOfDay(now);
  if (!days.has(cursor)) cursor -= DAY_MS;
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor -= DAY_MS;
  }
  return streak;
}

interface CompletionDay {
  ts: number;
  /** 周几单字，用于柱状图标签 */
  label: string;
  count: number;
  isToday: boolean;
}

/** 最近 N 天（含今天）的完成数量，按时间正序返回 */
export function completionSeries(
  todos: TodoItem[],
  days = 7,
  now = Date.now(),
  locale: Locale = "zh-CN",
): CompletionDay[] {
  const today = startOfDay(now);
  const counts = new Map<number, number>();
  for (const item of todos) {
    if (!item.done || item.completedAt === null) continue;
    const key = startOfDay(item.completedAt);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, index) => {
    const ts = today - (days - 1 - index) * DAY_MS;
    return {
      ts,
      label: weekdayNarrow(ts, locale),
      count: counts.get(ts) ?? 0,
      isToday: ts === today,
    };
  });
}

export function dueBucket(dueAt: number | null, now = Date.now()): DueBucket {
  if (dueAt === null) return "none";
  const today = startOfDay(now);
  if (dueAt < today) return "overdue";
  if (dueAt < today + DAY_MS) return "today";
  if (dueAt < endOfWeek(now)) return "week";
  return "later";
}

export function isOverdue(item: TodoItem, now = Date.now()): boolean {
  return !item.done && item.dueAt !== null && item.dueAt < startOfDay(now);
}

/** 行内截止日期文案：今天 / 明天 / 昨天 / 周四 / 8月12日 / 2027年1月3日 */
export function formatDueLabel(
  dueAt: number,
  now = Date.now(),
  locale: Locale = "zh-CN",
): string {
  const today = startOfDay(now);
  const diffDays = Math.round((startOfDay(dueAt) - today) / DAY_MS);
  if (diffDays === 0) return translate(locale, "todos.date.today");
  if (diffDays === 1) return translate(locale, "todos.date.tomorrow");
  if (diffDays === -1) return translate(locale, "todos.date.yesterday");

  if (dueAt >= today && dueAt < endOfWeek(now)) {
    return weekdayShort(dueAt, locale);
  }
  return formatDateLabel(dueAt, now, locale);
}

/** 纯日期文案：8月12日 / 2027年1月3日（不带「今天 / 明天」语义） */
export function formatDateLabel(
  ts: number,
  now = Date.now(),
  locale: Locale = "zh-CN",
): string {
  const date = new Date(ts);
  if (date.getFullYear() !== new Date(now).getFullYear()) {
    return translate(locale, "todos.date.ymd", {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
    });
  }
  return translate(locale, "todos.date.md", {
    month: date.getMonth() + 1,
    day: date.getDate(),
  });
}

/** 完成时间文案：今天 14:20 / 8月12日 */
export function formatCompletedAt(
  ts: number,
  now = Date.now(),
  locale: Locale = "zh-CN",
): string {
  if (isSameDay(ts, now)) {
    return translate(locale, "todos.date.todayTime", {
      time: formatHm(ts),
    });
  }
  return formatDueLabel(ts, now, locale);
}

function compareManual(a: TodoItem, b: TodoItem): number {
  return a.sortOrder - b.sortOrder || b.createdAt - a.createdAt;
}

function comparePriority(a: TodoItem, b: TodoItem): number {
  return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
}

function compareDue(a: TodoItem, b: TodoItem): number {
  if (a.dueAt === null && b.dueAt === null) return 0;
  if (a.dueAt === null) return 1;
  if (b.dueAt === null) return -1;
  return a.dueAt - b.dueAt;
}

export function sortTodos(items: TodoItem[], sort: TodoSort): TodoItem[] {
  const list = [...items];
  switch (sort) {
    case "created":
      return list.sort((a, b) => b.createdAt - a.createdAt);
    case "due":
      return list.sort(
        (a, b) =>
          compareDue(a, b) ||
          comparePriority(a, b) ||
          compareManual(a, b),
      );
    case "priority":
      return list.sort(
        (a, b) =>
          comparePriority(a, b) ||
          compareDue(a, b) ||
          compareManual(a, b),
      );
    default:
      return list.sort(compareManual);
  }
}

interface TodoGroup {
  bucket: DueBucket;
  label: string;
  items: TodoItem[];
}

/** 按截止时间分组；空分组不返回，顺序固定为「逾期 → 今天 → 本周 → 以后 → 无日期」 */
export function groupTodos(
  items: TodoItem[],
  now = Date.now(),
  locale: Locale = "zh-CN",
): TodoGroup[] {
  const buckets = new Map<DueBucket, TodoItem[]>();
  for (const item of items) {
    const bucket = dueBucket(item.dueAt, now);
    const list = buckets.get(bucket);
    if (list) list.push(item);
    else buckets.set(bucket, [item]);
  }
  return DUE_BUCKET_ORDER.filter((bucket) => buckets.has(bucket)).map(
    (bucket) => ({
      bucket,
      label: dueBucketLabel(bucket, locale),
      items: buckets.get(bucket)!,
    }),
  );
}

/** 已完成条目按完成时间倒序 */
function sortDone(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
}

/**
 * 页面主体三块列表共用的排序规则：
 * - 全部：未完成按当前排序置前，已完成按完成时间倒序沉底；
 * - 待办：直接按当前排序；
 * - 已完成：按完成时间倒序。
 */
export function orderVisibleTodos(
  visible: TodoItem[],
  filter: TodoFilter,
  sort: TodoSort,
  selectedDate: number | null,
): {
  pendingForGroups: TodoItem[];
  dayList: TodoItem[];
  doneList: TodoItem[];
} {
  const pendingSorted = () => sortTodos(visible.filter((item) => !item.done), sort);
  const allOrdered = () => [...pendingSorted(), ...sortDone(visible)];
  const pendingForGroups =
    filter === "done" || selectedDate !== null
      ? []
      : filter === "all"
        ? allOrdered()
        : sortTodos(visible, sort);
  const dayList =
    selectedDate === null
      ? []
      : filter === "done"
        ? sortDone(visible)
        : filter === "all"
          ? allOrdered()
          : sortTodos(visible, sort);
  const doneList = filter === "done" ? sortDone(visible) : [];
  return { pendingForGroups, dayList, doneList };
}

/** 汇总全部标签，按使用频次倒序；频次相同按拼音排序，保证顺序稳定 */
export function collectTags(items: TodoItem[]): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const item of items) {
    for (const tag of item.tags) {
      const key = tag.toLowerCase();
      const entry = counts.get(key);
      if (entry) entry.count += 1;
      else counts.set(key, { label: tag, count: 1 });
    }
  }
  return [...counts.values()]
    .sort(
      (a, b) =>
        b.count - a.count || a.label.localeCompare(b.label, "zh-CN"),
    )
    .map((entry) => entry.label);
}

/** 时间戳 → <input type="date"> 的 yyyy-MM-dd */
export function toDateInputValue(ts: number | null): string {
  if (ts === null) return "";
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate(),
  )}`;
}

/** <input type="date"> 的值 → 当天 0 点时间戳 */
export function fromDateInputValue(value: string): number | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}
