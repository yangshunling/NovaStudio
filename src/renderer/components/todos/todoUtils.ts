/**
 * 待办页的纯函数：筛选 / 按日期分组 / 标签汇总 / 截止时间文案 / 日期输入转换。
 *
 * 与 DOM、React 无关，页面只负责组合。分组粒度到「天」，
 * 所有比较都基于本地时区的当天 0 点，避免时区换算带来的跨天误差。
 * 截止时间允许携带时分：当天 0 点表示「只选了日期」，其余时间表示具体时刻。
 */

import type { TodoItem, TodoPriority } from "@shared/types";
import {
  DAY_MS,
  addDays,
  formatHm,
  pad2,
  startOfDay,
  startOfWeek,
  weekdayShort,
} from "@shared/time";
import {
  translate,
  type Locale,
  type TranslationKey,
} from "@shared/i18n";

export type TodoFilter = "all" | "today" | "week" | "done";

/** 一个按天聚合的分组 */
export interface TodoGroup {
  /** 分组键：本地 0 点时间戳；无日期为 "none"；已完成按完成日分组 */
  key: string;
  label: string;
  items: TodoItem[];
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

/** 截止时间是否带具体时分（当天 0 点视为只有日期） */
export function hasDueTime(dueAt: number): boolean {
  const date = new Date(dueAt);
  return date.getHours() !== 0 || date.getMinutes() !== 0;
}

export function isOverdue(item: TodoItem, now = Date.now()): boolean {
  if (item.done || item.dueAt === null) return false;
  const today = startOfDay(now);
  if (item.dueAt < today) return true;
  if (startOfDay(item.dueAt) === today && hasDueTime(item.dueAt)) {
    return item.dueAt < now;
  }
  return false;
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

/** 列表分组标题：今天 · 12月20日 / 明天 · 12月21日 / 周五 · 12月18日 */
export function formatDayLabel(
  ts: number,
  now = Date.now(),
  locale: Locale = "zh-CN",
): string {
  const day = startOfDay(ts);
  const today = startOfDay(now);
  const diffDays = Math.round((day - today) / DAY_MS);
  const datePart = formatDateLabel(day, now, locale);
  if (diffDays === 0) {
    return `${translate(locale, "todos.date.today")} · ${datePart}`;
  }
  if (diffDays === 1) {
    return `${translate(locale, "todos.date.tomorrow")} · ${datePart}`;
  }
  if (diffDays === -1) {
    return `${translate(locale, "todos.date.yesterday")} · ${datePart}`;
  }
  return `${weekdayShort(day, locale)} · ${datePart}`;
}

/** 行内截止日期文案：今天 / 明天 / 昨天 / 周四 / 8月12日；带时分时追加 HH:mm */
export function formatDueLabel(
  dueAt: number,
  now = Date.now(),
  locale: Locale = "zh-CN",
): string {
  const today = startOfDay(now);
  const diffDays = Math.round((startOfDay(dueAt) - today) / DAY_MS);
  let base: string;
  if (diffDays === 0) base = translate(locale, "todos.date.today");
  else if (diffDays === 1) base = translate(locale, "todos.date.tomorrow");
  else if (diffDays === -1) base = translate(locale, "todos.date.yesterday");
  else if (diffDays > 0 && diffDays < 7) base = weekdayShort(dueAt, locale);
  else base = formatDateLabel(dueAt, now, locale);

  return hasDueTime(dueAt) ? `${base} ${formatHm(dueAt)}` : base;
}

/** 完成时间文案：今天 14:20 / 8月12日 */
export function formatCompletedAt(
  ts: number,
  now = Date.now(),
  locale: Locale = "zh-CN",
): string {
  if (startOfDay(ts) === startOfDay(now)) {
    return translate(locale, "todos.date.todayTime", {
      time: formatHm(ts),
    });
  }
  return formatDateLabel(ts, now, locale);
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

/** 同一天内未完成项的手动顺序；到期时间与优先级只在手动序相同时兜底 */
export function sortManual(items: TodoItem[]): TodoItem[] {
  return [...items].sort(
    (a, b) => compareManual(a, b) || compareDue(a, b) || comparePriority(a, b),
  );
}

/** 已完成条目按完成时间倒序 */
function sortDone(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
}

function dueDayKey(item: TodoItem): number | null {
  return item.dueAt === null ? null : startOfDay(item.dueAt);
}

/** 本周范围 [周一 0 点, 下周一 0 点) */
export function currentWeekRange(now = Date.now()): {
  start: number;
  end: number;
} {
  const start = startOfWeek(now);
  return { start, end: addDays(start, 7) };
}

/** 当前筛选与搜索 / 标签 / 日历选中日期共同收敛出的可见条目 */
export function filterTodos(
  todos: TodoItem[],
  options: {
    filter: TodoFilter;
    query: string;
    activeTag: string | null;
    selectedDate: number | null;
    now?: number;
  },
): TodoItem[] {
  const now = options.now ?? Date.now();
  const keyword = options.query.trim().toLowerCase();
  const today = startOfDay(now);
  const week = currentWeekRange(now);
  const tagKey = options.activeTag?.toLowerCase() ?? null;

  return todos.filter((item) => {
    if (options.filter === "done" && !item.done) return false;

    if (options.filter === "today") {
      if (item.dueAt === null || startOfDay(item.dueAt) !== today) return false;
    }
    if (options.filter === "week") {
      if (item.dueAt === null) return false;
      const day = startOfDay(item.dueAt);
      if (day < week.start || day >= week.end) return false;
    }

    if (options.selectedDate !== null) {
      if (
        item.dueAt === null ||
        startOfDay(item.dueAt) !== options.selectedDate
      ) {
        return false;
      }
    }

    if (tagKey !== null) {
      if (!item.tags.some((tag) => tag.toLowerCase() === tagKey)) return false;
    }

    if (!keyword) return true;
    return [item.title, item.note, ...item.tags]
      .join("\n")
      .toLowerCase()
      .includes(keyword);
  });
}

/**
 * 把可见条目按天分组：
 * - 普通视图：按截止日升序，无日期沉底；同组内未完成在前（手动顺序），已完成在后；
 * - 已完成视图：按完成日倒序分组，同组内按完成时间倒序。
 */
export function groupTodos(
  visible: TodoItem[],
  filter: TodoFilter,
  now = Date.now(),
  locale: Locale = "zh-CN",
): TodoGroup[] {
  if (filter === "done") {
    const buckets = new Map<number, TodoItem[]>();
    for (const item of visible) {
      const key = startOfDay(item.completedAt ?? item.updatedAt);
      const list = buckets.get(key);
      if (list) list.push(item);
      else buckets.set(key, [item]);
    }
    return [...buckets.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([day, items]) => ({
        key: String(day),
        label: formatDayLabel(day, now, locale),
        items: sortDone(items),
      }));
  }

  const dayBuckets = new Map<number, TodoItem[]>();
  const undated: TodoItem[] = [];
  for (const item of visible) {
    const key = dueDayKey(item);
    if (key === null) {
      undated.push(item);
      continue;
    }
    const list = dayBuckets.get(key);
    if (list) list.push(item);
    else dayBuckets.set(key, [item]);
  }

  const groups: TodoGroup[] = [...dayBuckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, items]) => ({
      key: String(day),
      label: formatDayLabel(day, now, locale),
      items: [...sortManual(items.filter((item) => !item.done)), ...sortDone(items.filter((item) => item.done))],
    }));

  if (undated.length > 0) {
    groups.push({
      key: "none",
      label: translate(locale, "todos.bucket.none"),
      items: [...sortManual(undated.filter((item) => !item.done)), ...sortDone(undated.filter((item) => item.done))],
    });
  }
  return groups;
}

/** 汇总全部标签，按使用频次倒序；频次相同按名称排序，保证顺序稳定 */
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

const TAG_TONES = ["violet", "sky", "amber", "moss", "rose"] as const;
export type TagTone = (typeof TAG_TONES)[number];

/** 同一个标签始终落到同一个色相上（按名称哈希，不依赖出现顺序） */
export function tagTone(tag: string): TagTone {
  let hash = 0;
  for (const char of tag) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return TAG_TONES[hash % TAG_TONES.length];
}

/** 时间戳 → <input type="date"> 的 yyyy-MM-dd */
export function toDateInputValue(ts: number | null): string {
  if (ts === null) return "";
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate(),
  )}`;
}

/** 时间戳 → <input type="time"> 的 HH:mm；无具体时分时返回空串 */
export function toTimeInputValue(ts: number | null): string {
  if (ts === null || !hasDueTime(ts)) return "";
  const date = new Date(ts);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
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

/** 日期 + 可选时间 → 截止时间戳；没填日期返回 null，没填时间落到当天 0 点 */
export function composeDueAt(
  dateValue: string,
  timeValue: string,
): number | null {
  const day = fromDateInputValue(dateValue);
  if (day === null) return null;
  if (!timeValue) return day;
  const [hours, minutes] = timeValue.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return day;
  const date = new Date(day);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}
