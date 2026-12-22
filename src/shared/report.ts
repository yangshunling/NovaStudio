/**
 * 周报生成的共享模型与纯函数
 *
 * 渲染层用它们做配置与统计；主进程用同一套逻辑组装
 * prompt。两侧共用一份筛选口径，避免出现「界面显示 12 条、实际只发了 10 条」
 * 这种只在生成后才发现的偏差。
 *
 * 这里不依赖 DOM、IPC 或数据库：输入是 TodoItem[] 与时间区间，输出是纯数据。
 */

import type { TodoItem } from "./types";
import { addDays, startOfDay, startOfWeek } from "./time.ts";
import {
  translate,
  type Locale,
  type TranslationKey,
} from "./i18n/index.ts";

// ============================================================================
// 类型
// ============================================================================

/** 周期选项 */
export type ReportPeriod = "this-week" | "last-week" | "this-month" | "custom";

/** 周报口径：决定 prompt 的组织方式与字数要求 */
export type ReportStyle = "concise" | "formal" | "executive";

export interface WeeklyReportOptions {
  /** 是否包含已完成事项 */
  includeDone: boolean;
  /** 是否包含未完成事项 */
  includePending: boolean;
  /** 包含没有截止日期的未完成项（只在生成当前周期时通常有意义） */
  includeUndated: boolean;
  style: ReportStyle;
  /**
   * 自定义输出格式（Markdown 结构或排版要求）。
   * 留空 / 缺省时使用内置标准格式；支持 {{range}} / {{start}} / {{end}} 占位符。
   */
  format?: string;
}

/** 半开区间 [start, end)：end 为周期最后一刻的下一毫秒 */
export interface ReportRange {
  start: number;
  end: number;
}

interface ReportEntry {
  section: string;
  title: string;
  note: string;
  done: boolean;
  dueAt: number | null;
}

interface ReportBundle {
  entries: ReportEntry[];
  done: ReportEntry[];
  pending: ReportEntry[];
  /** 区间内出现过的全部板块 */
  sections: string[];
}

/** 生成结果：ok=false 时 error 是可直接展示给用户的原因 */
export type WeeklyReportResult =
  | { ok: true; markdown: string }
  | { ok: false; error: string };

// ============================================================================
// 默认值
// ============================================================================

export const DEFAULT_REPORT_OPTIONS: WeeklyReportOptions = {
  includeDone: true,
  includePending: true,
  includeUndated: false,
  style: "formal",
};

/** 周报标签：历史导入的周报统一带这个标签，分组时跳过它 */
const REPORT_TAG = "周报";

// ============================================================================
// 周期
// ============================================================================

/**
 * 计算周期区间。
 *
 * - 本周：周一 00:00 起，共 7 天
 * - 上周：上周一 00:00 起，共 7 天
 * - 本月：本月 1 日 00:00 起，至下月 1 日 00:00
 * - 自定义：起止日期都按本地 0 点处理，结束日当天包含在内
 */
export function resolveReportRange(
  period: ReportPeriod,
  customStart: number | null,
  customEnd: number | null,
  now = Date.now(),
): ReportRange {
  const monday = startOfWeek(now);
  switch (period) {
    case "last-week":
      return { start: addDays(monday, -7), end: monday };
    case "this-month": {
      const date = new Date(now);
      return {
        start: new Date(date.getFullYear(), date.getMonth(), 1).getTime(),
        end: new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime(),
      };
    }
    case "custom": {
      const start = startOfDay(customStart ?? monday);
      // 只改了起始日时保持 7 天窗口；起止都未填时默认整周
      const end =
        customEnd === null
          ? addDays(start, 7)
          : addDays(startOfDay(customEnd), 1);
      // 起止顺序填反时以「起始日一天」兜底，不让空区间进入后续流程
      return end > start ? { start, end } : { start, end: addDays(start, 1) };
    }
    default:
      return { start: monday, end: addDays(monday, 7) };
  }
}

// ============================================================================
// 取数与分组
// ============================================================================

/**
 * 一条待办归属的板块。
 *
 * 优先取第一个非「周报」标签：历史导入的周报形如 ["周报", "AIGC"]，
 * 日常待办形如 ["工作", "测试"]，两种来源都能落到有意义的板块上。
 */
function reportSection(todo: TodoItem, locale: Locale): string {
  const tag = todo.tags.find(
    (item) => item.toLowerCase() !== REPORT_TAG.toLowerCase(),
  );
  return tag ?? translate(locale, "todos.report.otherSection");
}

/**
 * 按周期与选项收敛出周报素材。
 *
 * 归周规则：
 * - 已完成：完成时间（缺失时退化为更新时间）落在区间内
 * - 未完成：截止时间早于周期结束（含历史逾期），不把未来的事提前写进本周
 * - 无截止日期：只有显式勾选 includeUndated 才纳入
 */
export function collectReportBundle(
  todos: TodoItem[],
  range: ReportRange,
  options: WeeklyReportOptions,
  locale: Locale = "zh-CN",
): ReportBundle {
  const entries: ReportEntry[] = [];

  for (const todo of todos) {
    const section = reportSection(todo, locale);

    if (todo.done) {
      if (!options.includeDone) continue;
      const at = todo.completedAt ?? todo.updatedAt;
      if (at < range.start || at >= range.end) continue;
    } else {
      if (!options.includePending) continue;
      if (todo.dueAt === null) {
        if (!options.includeUndated) continue;
      } else if (todo.dueAt >= range.end) {
        // 周期结束之后才到期的事项不属于这一期
        continue;
      }
    }

    entries.push({
      section,
      title: todo.title,
      note: todo.note,
      done: todo.done,
      dueAt: todo.dueAt,
    });
  }

  const sections = Array.from(new Set(entries.map((entry) => entry.section)));

  return {
    entries,
    done: entries.filter((entry) => entry.done),
    pending: entries.filter((entry) => !entry.done),
    sections,
  };
}

// ============================================================================
// Prompt
// ============================================================================

/** 2026-11-10 */
export function formatYmd(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

/** 11月10日（按语言） */
export function formatMonthDay(ts: number, locale: Locale = "zh-CN"): string {
  const date = new Date(ts);
  return translate(locale, "todos.report.monthDay", {
    month: date.getMonth() + 1,
    day: date.getDate(),
  });
}

const STYLE_RULES: Record<ReportStyle, TranslationKey[]> = {
  concise: ["todos.report.prompt.styleConcise"],
  formal: ["todos.report.prompt.styleFormal"],
  executive: [
    "todos.report.prompt.styleExecutive",
    "todos.report.prompt.styleExecutiveQuant",
  ],
};

function renderSection(entries: ReportEntry[], locale: Locale): string {
  const bySection = new Map<string, ReportEntry[]>();
  for (const entry of entries) {
    const list = bySection.get(entry.section);
    if (list) list.push(entry);
    else bySection.set(entry.section, [entry]);
  }
  return [...bySection.entries()]
    .map(([section, list]) => {
      const lines = list.map((entry) =>
        entry.note
          ? translate(locale, "todos.report.prompt.bulletWithNote", {
              title: entry.title,
              note: entry.note,
            })
          : `- ${entry.title}`,
      );
      return [`### ${section}`, ...lines].join("\n");
    })
    .join("\n\n");
}

/**
 * 展开自定义格式里的占位符：{{range}} / {{start}} / {{end}}。
 * 未识别的占位符保持原样，交给用户自行决定是否保留。
 */
export function renderCustomReportFormat(
  template: string,
  range: ReportRange,
): string {
  const start = formatYmd(range.start);
  const end = formatYmd(range.end - 1);
  return template.replace(
    /\{\{\s*(range|start|end)\s*\}\}/gi,
    (_, token: string) => {
      const key = token.toLowerCase();
      if (key === "start") return start;
      if (key === "end") return end;
      return `${formatMonthDay(range.start)} - ${formatMonthDay(range.end - 1)}`;
    },
  );
}

/**
 * 组装一次性生成用的 prompt。
 *
 * 只传结构化素材，不让模型自己推断周期或去读数据库；同时明确禁止工具调用，
 * 与 provider.complete 的 `--tools ""` 形成双保险。
 */
export function buildWeeklyReportPrompt(
  bundle: ReportBundle,
  range: ReportRange,
  options: WeeklyReportOptions,
  locale: Locale = "zh-CN",
): string {
  const titleRange = `${formatMonthDay(range.start, locale)} - ${formatMonthDay(
    range.end - 1,
    locale,
  )}`;
  const customFormat =
    typeof options.format === "string" ? options.format.trim() : "";

  const instructions = [
    translate(locale, "todos.report.prompt.role"),
    "",
    translate(locale, "todos.report.prompt.periodLine", {
      start: formatYmd(range.start),
      end: formatYmd(range.end - 1),
    }),
    translate(locale, "todos.report.prompt.recordLine", {
      done: bundle.done.length,
      pending: bundle.pending.length,
    }),
    "",
    translate(locale, "todos.report.prompt.requirements"),
    translate(locale, "todos.report.prompt.rule1"),
    translate(locale, "todos.report.prompt.rule2"),
    translate(locale, "todos.report.prompt.rule3"),
    translate(locale, "todos.report.prompt.rule4"),
  ];

  if (customFormat) {
    // 自定义格式接管标题 / 分节 / 条目写法，标准结构规则不再生效
    instructions.push(
      translate(locale, "todos.report.prompt.ruleCustomFormat"),
    );
  } else {
    instructions.push(
      translate(locale, "todos.report.prompt.rule5"),
      translate(locale, "todos.report.prompt.rule6"),
    );
  }

  // 自定义格式完全接管版式，不再叠加预置文风要求
  if (!customFormat) {
    STYLE_RULES[options.style].forEach((ruleKey, index) => {
      instructions.push(`${7 + index}. ${translate(locale, ruleKey)}`);
    });
  }

  if (customFormat) {
    instructions.push(
      "",
      translate(locale, "todos.report.prompt.customFormatDivider"),
      translate(locale, "todos.report.prompt.customFormatBlock", {
        body: renderCustomReportFormat(customFormat, range),
      }),
    );
  } else {
    instructions.push(
      translate(locale, "todos.report.prompt.titleRule", { range: titleRange }),
      "",
      translate(locale, "todos.report.prompt.refStructure"),
      translate(locale, "todos.report.prompt.titleTemplate", {
        range: titleRange,
      }),
      translate(locale, "todos.report.prompt.completedHeading"),
      translate(locale, "todos.report.prompt.sectionPlaceholder"),
      translate(locale, "todos.report.prompt.itemPlaceholder"),
      "",
      translate(locale, "todos.report.prompt.pendingHeading"),
      translate(locale, "todos.report.prompt.sectionPlaceholder"),
      translate(locale, "todos.report.prompt.itemPlaceholder"),
    );
  }

  instructions.push(
    "",
    translate(locale, "todos.report.prompt.recordsDivider"),
    "",
  );

  const blocks: string[] = [];
  if (bundle.done.length > 0) {
    blocks.push(
      translate(locale, "todos.report.prompt.doneBlock", {
        body: renderSection(bundle.done, locale),
      }),
    );
  }
  if (bundle.pending.length > 0) {
    blocks.push(
      translate(locale, "todos.report.prompt.pendingBlock", {
        body: renderSection(bundle.pending, locale),
      }),
    );
  }
  if (blocks.length === 0) {
    blocks.push(translate(locale, "todos.report.prompt.noRecords"));
  }

  return [...instructions, blocks.join("\n\n")].join("\n");
}

// ============================================================================
// 结果清洗
// ============================================================================

/**
 * 去掉模型偶尔额外包上的 Markdown 代码围栏。
 *
 * 只处理「整段被 ``` 包裹」这一种情况：正文内部的代码块保持原样。
 */
export function stripReportMarkdown(raw: string): string {
  const text = raw.trim();
  if (!text.startsWith("```")) return text;

  const lines = text.split(/\r?\n/);
  if (lines.length < 2) return text;
  if (!/^```[a-zA-Z0-9_-]*\s*$/.test(lines[0])) return text;

  let end = -1;
  for (let i = lines.length - 1; i > 0; i -= 1) {
    if (lines[i].trim() === "```") {
      end = i;
      break;
    }
  }
  if (end < 0) return text;
  return lines.slice(1, end).join("\n").trim();
}
