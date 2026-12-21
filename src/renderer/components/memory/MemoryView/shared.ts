import type { KeyboardEvent } from "react";
import {
  BookA,
  BookOpen,
  Brain,
  Briefcase,
  FileText,
  FolderKanban,
  Heart,
  Lightbulb,
  ListChecks,
  MessageSquareText,
  MoreHorizontal,
  ShieldAlert,
  TriangleAlert,
  User,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@shared/i18n";
import { MEMORY_KINDS_BY_SCOPE } from "@shared/memory";
import type {
  MemoryDraft,
  MemoryItem,
  MemoryKind,
  MemoryScopeKind,
  MemoryScopeStat,
} from "@shared/types";
import { ACCENT_TONES, type AccentTone } from "../../ui/AccentSurface";
import type { PageHue } from "../../ui/Page";
import type { TFunction } from "../../../i18n";

/** 记忆页面主体列宽（总览 / 范围页 / 顶部统计条共用） */
export const MEMORY_CONTENT_WIDTH_CLASS = "mx-auto w-full max-w-[980px]";

export type MemoryViewKey = "overview" | "global" | "projects" | "employees";

export type MemoryEditing =
  | { mode: "create" }
  | { mode: "edit"; item: MemoryItem }
  | null;

/** 总览最近更新列表条目 */
export interface RecentEntry {
  item: MemoryItem;
  scopeKind: MemoryScopeKind;
  viewKey: MemoryViewKey;
  label: string;
}

/** 各分类的卡片视觉锚点（覆盖全部作用域分类） */
export const KIND_ICONS: Record<MemoryKind, LucideIcon> = {
  identity: User,
  communication: MessageSquareText,
  collaboration: Users,
  feedback: ShieldAlert,
  output: FileText,
  environment: Wrench,
  convention: ListChecks,
  decision: Lightbulb,
  pitfall: TriangleAlert,
  fact: BookOpen,
  term: BookA,
  preference: Heart,
  other: MoreHorizontal,
};

export const SCOPE_ICONS: Record<MemoryScopeKind, LucideIcon> = {
  global: Brain,
  project: FolderKanban,
  employee: Briefcase,
};

/**
 * 作用域语义色（全局蓝 / 项目青绿 / 员工琥珀）。
 * 仅表示作用域身份，与 UsageView 等处纯装饰性的 AccentTones 不共享语义。
 */
export const SCOPE_TONES: Record<MemoryScopeKind, AccentTone> = {
  global: ACCENT_TONES.accent,
  project: ACCENT_TONES.teal,
  employee: ACCENT_TONES.amber,
};

/** 作用域 → 空态 / 页头使用的分区色 */
export const SCOPE_HUES: Record<MemoryScopeKind, PageHue> = {
  global: "blue",
  project: "teal",
  employee: "amber",
};

/** 最近更新的记忆展示上限 */
export const RECENT_LIMIT = 20;
/** 搜索输入防抖间隔（毫秒） */
export const SEARCH_DEBOUNCE_MS = 150;
/** 总览定位到具体记忆后高亮的持续时间（毫秒） */
export const LOCATE_HIGHLIGHT_MS = 1800;
/** 重要度选项（单选组键盘漫游使用字符串值） */
export const IMPORTANCE_VALUES: readonly string[] = ["1", "2", "3", "4", "5"];

export function statOf(items: readonly MemoryItem[]): MemoryScopeStat {
  return {
    total: items.length,
    pinned: items.filter((item) => item.pinned).length,
    auto: items.filter((item) => item.source !== "manual").length,
  };
}

export function kindsForScope(
  scopeKind: MemoryScopeKind,
): readonly MemoryKind[] {
  return MEMORY_KINDS_BY_SCOPE[scopeKind];
}

export function defaultKindFor(scopeKind: MemoryScopeKind): MemoryKind {
  if (scopeKind === "project") return "convention";
  if (scopeKind === "employee") return "preference";
  return "feedback";
}

export function kindLabelFor(
  t: TFunction,
  scopeKind: MemoryScopeKind,
  kind: MemoryKind,
): string {
  if (scopeKind === "employee") {
    return t(`memory.employeeKind.${kind}` as TranslationKey);
  }
  return t(`memory.kind.${kind}` as TranslationKey);
}

export function kindDescriptionFor(
  t: TFunction,
  scopeKind: MemoryScopeKind,
  kind: MemoryKind,
): string {
  if (scopeKind === "employee") {
    return t(`memory.employeeKindDesc.${kind}` as TranslationKey);
  }
  return t(`memory.kindDesc.${kind}` as TranslationKey);
}

export function sourceLabel(t: TFunction, source: MemoryItem["source"]): string {
  return t(`memory.source.${source}` as TranslationKey);
}

export function scopeTitleFor(t: TFunction, scopeKind: MemoryScopeKind): string {
  if (scopeKind === "project") return t("memory.scope.project");
  if (scopeKind === "employee") return t("memory.scope.employee");
  return t("memory.scope.global");
}

export function draftFromItem(item: MemoryItem): MemoryDraft {
  return {
    kind: item.kind,
    content: item.content,
    importance: item.importance,
    pinned: item.pinned,
  };
}

/** 内容长度按 Unicode 码点计，与宿主校验规则一致 */
export function contentLength(content: string): number {
  return Array.from(content).length;
}

export function sortMemories(items: readonly MemoryItem[]): MemoryItem[] {
  return items.slice().sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.importance !== b.importance) return b.importance - a.importance;
    return b.updatedAt - a.updatedAt;
  });
}

export function matchesQuery(item: MemoryItem, query: string): boolean {
  const keyword = query.trim().toLowerCase();
  return !keyword || item.content.toLowerCase().includes(keyword);
}

/**
 * 单选组键盘漫游：方向键 / Home / End 在选项间移动并立即选中，
 * Tab 只在当前选中项停靠（与原生 radio 行为一致）。
 */
export function handleRadioGroupKeyDown<T extends string>(
  event: KeyboardEvent<HTMLButtonElement>,
  values: readonly T[],
  onSelect: (value: T) => void,
): void {
  const current = event.currentTarget.dataset.radioValue as T | undefined;
  const index = current === undefined ? -1 : values.indexOf(current);
  let next: number;
  switch (event.key) {
    case "ArrowRight":
    case "ArrowDown":
      next = (index + 1 + values.length) % values.length;
      break;
    case "ArrowLeft":
    case "ArrowUp":
      next = (index - 1 + values.length) % values.length;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = values.length - 1;
      break;
    default:
      return;
  }
  if (values.length === 0) return;
  event.preventDefault();
  const value = values[next];
  onSelect(value);
  const group = event.currentTarget.closest('[role="radiogroup"]');
  group
    ?.querySelector<HTMLButtonElement>(
      `[role="radio"][data-radio-value="${value}"]`,
    )
    ?.focus();
}
