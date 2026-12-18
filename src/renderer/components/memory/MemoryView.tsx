/**
 * 记忆管理 — 全局记忆 + 项目记忆 + 员工记忆
 *
 * 版面：
 * - 左侧固定导航：总览 / 全局记忆 / 项目记忆 / 员工记忆（不随工作区、员工数量增长）
 * - 总览：三类作用域卡片 + 最近更新的记忆（最多 20 条）
 * - 各记忆视图统一结构：顶部总览卡片 → 搜索框 + 下拉筛选 → 单行记忆卡片列表
 * - 项目 / 员工记忆在「全部」下拉下跨工作区 / 跨员工聚合展示，卡片带作用域标签
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  BookA,
  BookOpen,
  Brain,
  Briefcase,
  ChevronRight,
  FileText,
  FolderKanban,
  Heart,
  LayoutGrid,
  Lightbulb,
  ListChecks,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  TriangleAlert,
  User,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@shared/i18n";
import {
  MEMORY_CONTENT_MAX_LENGTH,
  MEMORY_KINDS_BY_SCOPE,
} from "@shared/memory";
import type {
  DigitalEmployee,
  MemoryDraft,
  MemoryItem,
  MemoryKind,
  MemoryScopeKind,
  MemoryScopeStat,
  Project,
} from "@shared/types";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { useT, type TFunction } from "../../i18n";
import { toast } from "../../stores/toast";
import { useMemoryStatusStore } from "../../stores/memoryStatus";
import { Spinner } from "../ui/Spinner";
import { ACCENT_TONES, type AccentTone } from "../ui/AccentSurface";
import { confirmDialog } from "../../stores/confirm";
import { Page, PageBody, PageHeader } from "../ui/Page";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { RefreshButton } from "../ui/RefreshButton";
import { SearchInput } from "../ui/SearchInput";
import { Select } from "../ui/Select";
import { Tooltip } from "../ui/Tooltip";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../ui/EmptyState";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Toggle } from "../ui/Toggle";
import { formatAssetTime } from "../asset/AssetUi";

type MemoryViewKey = "overview" | "global" | "projects" | "employees";

/** 各分类的卡片视觉锚点（覆盖全部作用域分类） */
const KIND_ICONS: Record<MemoryKind, LucideIcon> = {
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

const SCOPE_ICONS: Record<MemoryScopeKind, LucideIcon> = {
  global: Brain,
  project: FolderKanban,
  employee: Briefcase,
};

/** 每个作用域的图标色与文本色（全局蓝 / 项目青绿 / 员工琥珀） */
const SCOPE_TONES: Record<MemoryScopeKind, AccentTone> = {
  global: ACCENT_TONES.accent,
  project: ACCENT_TONES.teal,
  employee: ACCENT_TONES.amber,
};

/** 最近更新的记忆展示上限 */
const RECENT_LIMIT = 20;

function statOf(items: readonly MemoryItem[]): MemoryScopeStat {
  return {
    total: items.length,
    pinned: items.filter((item) => item.pinned).length,
    auto: items.filter((item) => item.source !== "manual").length,
  };
}

function kindsForScope(scopeKind: MemoryScopeKind): readonly MemoryKind[] {
  return MEMORY_KINDS_BY_SCOPE[scopeKind];
}

function defaultKindFor(scopeKind: MemoryScopeKind): MemoryKind {
  if (scopeKind === "project") return "convention";
  if (scopeKind === "employee") return "preference";
  return "feedback";
}

function kindLabelFor(
  t: TFunction,
  scopeKind: MemoryScopeKind,
  kind: MemoryKind,
): string {
  if (scopeKind === "employee") {
    return t(`memory.employeeKind.${kind}` as TranslationKey);
  }
  return t(`memory.kind.${kind}` as TranslationKey);
}

function kindDescriptionFor(
  t: TFunction,
  scopeKind: MemoryScopeKind,
  kind: MemoryKind,
): string {
  if (scopeKind === "employee") {
    return t(`memory.employeeKindDesc.${kind}` as TranslationKey);
  }
  return t(`memory.kindDesc.${kind}` as TranslationKey);
}

function sourceLabel(t: TFunction, source: MemoryItem["source"]): string {
  return t(`memory.source.${source}` as TranslationKey);
}

function scopeTitleFor(t: TFunction, scopeKind: MemoryScopeKind): string {
  if (scopeKind === "project") return t("memory.scope.project");
  if (scopeKind === "employee") return t("memory.scope.employee");
  return t("memory.scope.global");
}

function draftFromItem(item: MemoryItem): MemoryDraft {
  return {
    kind: item.kind,
    content: item.content,
    importance: item.importance,
    pinned: item.pinned,
  };
}

/** 内容长度按 Unicode 码点计，与宿主校验规则一致 */
function contentLength(content: string): number {
  return Array.from(content).length;
}

function sortMemories(items: readonly MemoryItem[]): MemoryItem[] {
  return items.slice().sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.importance !== b.importance) return b.importance - a.importance;
    return b.updatedAt - a.updatedAt;
  });
}

function matchesQuery(item: MemoryItem, query: string): boolean {
  const keyword = query.trim().toLowerCase();
  return !keyword || item.content.toLowerCase().includes(keyword);
}

// ============================================================================
// 小组件
// ============================================================================

interface RailItemProps {
  icon: LucideIcon;
  label: string;
  hint: string;
  count: number;
  active: boolean;
  iconClass: string;
  onClick: () => void;
}

function RailItem({
  icon: Icon,
  label,
  hint,
  count,
  active,
  iconClass,
  onClick,
}: RailItemProps) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`relative flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
        active
          ? "border-accent/30 bg-accent-soft"
          : "border-transparent text-text-secondary hover:bg-surface-hover hover:text-text"
      }`}
    >
      {active && (
        <span
          aria-hidden
          className="absolute bottom-2 left-0 top-2 w-0.5 rounded-full bg-accent"
        />
      )}
      <span
        aria-hidden
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconClass}`}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate ui-type-item font-medium ${
            active ? "text-text" : ""
          }`}
        >
          {label}
        </span>
        <span className="block truncate ui-type-sub text-text-faint">
          {hint}
        </span>
      </span>
      <span
        className={`min-w-[22px] shrink-0 rounded-full px-1.5 py-0.5 text-center ui-type-note tabular-nums ${
          active
            ? "bg-accent/20 text-accent"
            : count > 0
              ? "bg-surface-hover text-text-secondary"
              : "text-text-faint"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

function StatBlock({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-right">
      <div className="ui-type-heading font-semibold leading-none tabular-nums text-text">
        {value}
      </div>
      <div className="mt-1.5 ui-type-note text-text-muted">{label}</div>
    </div>
  );
}

interface MemoryCardProps {
  item: MemoryItem;
  scopeKind: MemoryScopeKind;
  scopeName?: string;
  scopeHint?: string;
  t: TFunction;
  locale: string;
  onPin: (item: MemoryItem) => void;
  onEdit: (item: MemoryItem) => void;
  onDelete: (item: MemoryItem) => void;
}

function MemoryCard({
  item,
  scopeKind,
  scopeName,
  scopeHint,
  t,
  locale,
  onPin,
  onEdit,
  onDelete,
}: MemoryCardProps) {
  const KindIcon = KIND_ICONS[item.kind] ?? MoreHorizontal;
  const showScopeBadge =
    (scopeKind === "project" || scopeKind === "employee") && scopeName;
  const ScopeIcon = scopeKind === "employee" ? User : FolderKanban;
  const scopeBadgeClass =
    scopeKind === "employee"
      ? "border-hue-amber/25 text-hue-amber"
      : "border-hue-teal/25 text-hue-teal";

  return (
    <article
      className={`relative min-w-0 rounded-xl border py-3.5 pl-[18px] pr-4 transition-colors ${
        item.pinned
          ? "border-accent/40 bg-gradient-to-r from-accent/10 via-accent/[0.04] to-surface-2 hover:border-accent/60"
          : "border-border bg-surface-2 hover:border-border-strong"
      }`}
    >
      {item.pinned && (
        <span
          aria-hidden
          className="absolute bottom-2.5 left-0 top-2.5 w-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--c-accent-soft)]"
        />
      )}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p
            title={item.content}
            className="truncate ui-type-body text-text"
          >
            {item.content}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 ui-type-note text-text-muted">
            {showScopeBadge && (
              <Tooltip content={scopeHint || scopeName || ""}>
                <span
                  tabIndex={0}
                  aria-label={scopeHint || scopeName || ""}
                  className={`inline-flex max-w-[200px] items-center gap-1 rounded-md border bg-surface px-1.5 py-0.5 ui-type-sub ${scopeBadgeClass}`}
                >
                  <ScopeIcon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{scopeName}</span>
                </span>
              </Tooltip>
            )}
            <span className="inline-flex max-w-[200px] items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 ui-type-sub text-text-secondary">
              <KindIcon className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {kindLabelFor(t, scopeKind, item.kind)}
              </span>
            </span>
            {item.pinned && (
              <span className="inline-flex items-center gap-1 rounded-md border border-accent/30 bg-accent-soft px-1.5 py-0.5 ui-type-sub font-medium text-accent">
                <Pin className="h-3 w-3" />
                {t("memory.card.pinned")}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              {item.source !== "manual" && <Sparkles className="h-3 w-3" />}
              {sourceLabel(t, item.source)}
            </span>
            <Tooltip
              content={t("memory.card.importanceAria", {
                level: item.importance,
              })}
            >
              <span
                tabIndex={0}
                aria-label={t("memory.card.importanceAria", {
                  level: item.importance,
                })}
                className="inline-flex items-center gap-1 rounded-sm"
              >
                <span
                  aria-hidden
                  className="inline-flex items-center gap-0.5"
                >
                  {[1, 2, 3, 4, 5].map((level) => (
                    <span
                      key={level}
                      aria-hidden
                      className={`h-1.5 w-3 rounded-full ${
                        level <= item.importance
                          ? "bg-accent/70"
                          : "bg-surface-3"
                      }`}
                    />
                  ))}
                </span>
                <span className="tabular-nums">{item.importance}</span>
              </span>
            </Tooltip>
            <span>
              {t("memory.card.updatedAt", {
                time: formatAssetTime(item.updatedAt, locale),
              })}
            </span>
            {item.sourceSessionTitle && (
              <Tooltip
                content={t("memory.card.fromSession", {
                  title: item.sourceSessionTitle,
                })}
              >
                <span
                  tabIndex={0}
                  aria-label={t("memory.card.fromSession", {
                    title: item.sourceSessionTitle,
                  })}
                  className="inline-flex min-w-0 max-w-[220px] items-center gap-1 rounded-sm"
                >
                  <MessageSquareText className="h-3 w-3 shrink-0" />
                  <span className="truncate">{item.sourceSessionTitle}</span>
                </span>
              </Tooltip>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            icon={<Pin className="h-3.5 w-3.5" />}
            label={
              item.pinned ? t("memory.action.unpin") : t("memory.action.pin")
            }
            size="xs"
            tone={item.pinned ? "accent" : "muted"}
            className={
              item.pinned ? "border border-accent/30 bg-accent-soft" : ""
            }
            onClick={() => onPin(item)}
          />
          <IconButton
            icon={<Pencil className="h-3.5 w-3.5" />}
            label={t("memory.action.edit")}
            size="xs"
            tone="muted"
            onClick={() => onEdit(item)}
          />
          <IconButton
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label={t("memory.action.delete")}
            size="xs"
            tone="danger"
            onClick={() => onDelete(item)}
          />
        </div>
      </div>
    </article>
  );
}

// ============================================================================
// 主视图
// ============================================================================

export function MemoryView() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const memoryBuilding = useMemoryStatusStore((s) => s.building);

  const [view, setView] = useState<MemoryViewKey>("overview");
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<DigitalEmployee[]>([]);
  const [globalItems, setGlobalItems] = useState<MemoryItem[]>([]);
  const [projectItems, setProjectItems] = useState<MemoryItem[]>([]);
  const [employeeItems, setEmployeeItems] = useState<MemoryItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [globalQuery, setGlobalQuery] = useState("");
  const [globalKind, setGlobalKind] = useState<MemoryKind | "all">("all");
  const [projectQuery, setProjectQuery] = useState("");
  const [projectScope, setProjectScope] = useState<string>("all");
  const [projectKind, setProjectKind] = useState<MemoryKind | "all">("all");
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [employeeScope, setEmployeeScope] = useState<string>("all");
  const [employeeKind, setEmployeeKind] = useState<MemoryKind | "all">("all");

  const [editing, setEditing] = useState<
    { mode: "create" } | { mode: "edit"; item: MemoryItem } | null
  >(null);
  const [draft, setDraft] = useState<MemoryDraft>(() => ({
    kind: "feedback",
    content: "",
    importance: 3,
    pinned: false,
  }));
  const [targetKind, setTargetKind] = useState<MemoryScopeKind>("global");
  const [targetScopeId, setTargetScopeId] = useState("");
  const [saving, setSaving] = useState(false);

  const projectById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects],
  );
  const employeeById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees],
  );

  const loadAll = useCallback(async (initial: boolean): Promise<void> => {
    try {
      const [nextProjects, nextEmployees, nextGlobal, nextProjectsMem, nextEmployeeMem] =
        await Promise.all([
          ipc.listProjects(),
          ipc.listEmployees(),
          ipc.listAllMemories({ scopeKind: "global" }),
          ipc.listAllMemories({ scopeKind: "project" }),
          ipc.listAllMemories({ scopeKind: "employee" }),
        ]);
      setProjects(nextProjects);
      setEmployees(nextEmployees);
      setGlobalItems(nextGlobal);
      setProjectItems(nextProjectsMem);
      setEmployeeItems(nextEmployeeMem);
      setError(null);
    } catch (err) {
      const message = toMessage(err);
      if (initial) setError(message);
      else toast.error(message);
    } finally {
      if (initial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(true);
  }, [loadAll]);

  // 主进程推送：新增 / 修改 / 删除 / 置顶 / 自动归档后刷新
  useIpcSubscription("memory:changed", () => {
    void loadAll(false);
  });

  // 当前筛选的工作区 / 员工被删除时回到「全部」
  useEffect(() => {
    if (projectScope !== "all" && !projectById.has(projectScope)) {
      setProjectScope("all");
    }
  }, [projectById, projectScope]);

  useEffect(() => {
    if (employeeScope !== "all" && !employeeById.has(employeeScope)) {
      setEmployeeScope("all");
    }
  }, [employeeById, employeeScope]);

  const refresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      await loadAll(false);
    } finally {
      setRefreshing(false);
    }
  }, [loadAll]);

  // ---- 统计 ----
  const globalStat = useMemo(() => statOf(globalItems), [globalItems]);
  const projectStat = useMemo(() => statOf(projectItems), [projectItems]);
  const employeeStat = useMemo(() => statOf(employeeItems), [employeeItems]);
  const totalCount =
    globalStat.total + projectStat.total + employeeStat.total;
  const projectsWithMemory = useMemo(
    () => new Set(projectItems.map((item) => item.scopeId)).size,
    [projectItems],
  );
  const employeesWithMemory = useMemo(
    () => new Set(employeeItems.map((item) => item.scopeId)).size,
    [employeeItems],
  );

  // ---- 总览：最近更新的记忆（最多 20 条） ----
  const recentEntries = useMemo(() => {
    const entries: Array<{
      item: MemoryItem;
      scopeKind: MemoryScopeKind;
      viewKey: MemoryViewKey;
      label: string;
    }> = [];
    for (const item of globalItems) {
      entries.push({
        item,
        scopeKind: "global",
        viewKey: "global",
        label: t("memory.scope.section.global"),
      });
    }
    for (const item of projectItems) {
      const name = projectById.get(item.scopeId)?.name ?? "";
      entries.push({
        item,
        scopeKind: "project",
        viewKey: "projects",
        label: t("memory.overview.recentProject", { name }),
      });
    }
    for (const item of employeeItems) {
      const name = employeeById.get(item.scopeId)?.name ?? "";
      entries.push({
        item,
        scopeKind: "employee",
        viewKey: "employees",
        label: t("memory.overview.recentEmployee", { name }),
      });
    }
    entries.sort((a, b) => b.item.updatedAt - a.item.updatedAt);
    return entries.slice(0, RECENT_LIMIT);
  }, [employeeById, employeeItems, globalItems, projectById, projectItems, t]);

  // ---- 各视图过滤结果 ----
  const filteredGlobal = useMemo(
    () =>
      sortMemories(
        globalItems.filter(
          (item) =>
            (globalKind === "all" || item.kind === globalKind) &&
            matchesQuery(item, globalQuery),
        ),
      ),
    [globalItems, globalKind, globalQuery],
  );
  const filteredProjects = useMemo(
    () =>
      sortMemories(
        projectItems.filter(
          (item) =>
            (projectScope === "all" || item.scopeId === projectScope) &&
            (projectKind === "all" || item.kind === projectKind) &&
            matchesQuery(item, projectQuery),
        ),
      ),
    [projectItems, projectKind, projectQuery, projectScope],
  );
  const filteredEmployees = useMemo(
    () =>
      sortMemories(
        employeeItems.filter(
          (item) =>
            (employeeScope === "all" || item.scopeId === employeeScope) &&
            (employeeKind === "all" || item.kind === employeeKind) &&
            matchesQuery(item, employeeQuery),
        ),
      ),
    [employeeItems, employeeKind, employeeQuery, employeeScope],
  );

  const resetFilters = () => {
    if (view === "global") {
      setGlobalQuery("");
      setGlobalKind("all");
    } else if (view === "projects") {
      setProjectQuery("");
      setProjectScope("all");
      setProjectKind("all");
    } else if (view === "employees") {
      setEmployeeQuery("");
      setEmployeeScope("all");
      setEmployeeKind("all");
    }
  };

  // ---- 本地列表维护 ----
  const replaceMemory = (updated: MemoryItem) => {
    const patch = (list: MemoryItem[]) =>
      list.map((item) => (item.id === updated.id ? updated : item));
    setGlobalItems(patch);
    setProjectItems(patch);
    setEmployeeItems(patch);
  };
  const removeMemoryLocal = (id: string) => {
    const drop = (list: MemoryItem[]) =>
      list.filter((item) => item.id !== id);
    setGlobalItems(drop);
    setProjectItems(drop);
    setEmployeeItems(drop);
  };

  // ---- 弹窗 ----
  const openCreate = () => {
    let kind: MemoryScopeKind = "global";
    let scopeId = "";
    if (view === "projects") {
      kind = "project";
      scopeId =
        projectScope !== "all" ? projectScope : (projects[0]?.id ?? "");
    } else if (view === "employees") {
      kind = "employee";
      scopeId =
        employeeScope !== "all" ? employeeScope : (employees[0]?.id ?? "");
    }
    setTargetKind(kind);
    setTargetScopeId(scopeId);
    setDraft({
      kind: defaultKindFor(kind),
      content: "",
      importance: 3,
      pinned: false,
    });
    setEditing({ mode: "create" });
  };

  const openEdit = (item: MemoryItem) => {
    setTargetKind(item.scopeKind);
    setTargetScopeId(item.scopeId);
    setDraft(draftFromItem(item));
    setEditing({ mode: "edit", item });
  };

  const closeDialog = () => {
    if (saving) return;
    setEditing(null);
  };

  const changeTargetKind = (nextKind: MemoryScopeKind) => {
    setTargetKind(nextKind);
    if (nextKind === "project") {
      setTargetScopeId((current) =>
        current && projectById.has(current) ? current : (projects[0]?.id ?? ""),
      );
    } else if (nextKind === "employee") {
      setTargetScopeId((current) =>
        current && employeeById.has(current)
          ? current
          : (employees[0]?.id ?? ""),
      );
    } else {
      setTargetScopeId("");
    }
    setDraft((current) => {
      const allowed = kindsForScope(nextKind) as readonly string[];
      return allowed.includes(current.kind)
        ? current
        : { ...current, kind: defaultKindFor(nextKind) };
    });
  };

  const targetMissing =
    (targetKind === "project" && !targetScopeId) ||
    (targetKind === "employee" && !targetScopeId);

  const save = async () => {
    if (!editing || saving || targetMissing) return;
    setSaving(true);
    try {
      if (editing.mode === "create") {
        const created = await ipc.createMemory({
          scopeKind: targetKind,
          scopeId: targetKind === "global" ? "" : targetScopeId,
          draft,
        });
        if (created.scopeKind === "global") {
          setGlobalItems((prev) => [created, ...prev]);
        } else if (created.scopeKind === "project") {
          setProjectItems((prev) => [created, ...prev]);
        } else {
          setEmployeeItems((prev) => [created, ...prev]);
        }
        toast.success(t("memory.toast.created"));
      } else {
        const updated = await ipc.updateMemory(editing.item.id, draft);
        if (!updated) throw new Error(t("memory.error.duplicate"));
        replaceMemory(updated);
        toast.success(t("memory.toast.saved"));
      }
      setEditing(null);
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (item: MemoryItem) => {
    try {
      const updated = await ipc.setMemoryPinned(item.id, !item.pinned);
      if (updated) {
        replaceMemory(updated);
        toast.success(
          t(updated.pinned ? "memory.toast.pinned" : "memory.toast.unpinned"),
        );
      }
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const remove = async (item: MemoryItem) => {
    const ok = await confirmDialog({
      title: t("memory.confirm.deleteTitle"),
      message: t("memory.confirm.deleteMessage", { content: item.content }),
      tone: "danger",
      confirmLabel: t("common.delete"),
    });
    if (!ok) return;
    try {
      const deleted = await ipc.deleteMemory(item.id);
      if (!deleted) throw new Error(t("empty.loadFailed"));
      removeMemoryLocal(item.id);
      toast.success(t("memory.toast.deleted"));
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  // ---- 通用渲染片段 ----
  const renderMemoryCard = (
    item: MemoryItem,
    scopeKind: MemoryScopeKind,
  ) => {
    let scopeName: string | undefined;
    let scopeHint: string | undefined;
    if (scopeKind === "project") {
      const project = projectById.get(item.scopeId);
      scopeName = project?.name ?? "";
      scopeHint = project?.cwd ?? "";
    } else if (scopeKind === "employee") {
      const employee = employeeById.get(item.scopeId);
      scopeName = employee?.name ?? "";
      scopeHint = employee?.role ?? employee?.description ?? "";
    }
    return (
      <MemoryCard
        key={item.id}
        item={item}
        scopeKind={scopeKind}
        scopeName={scopeName}
        scopeHint={scopeHint}
        t={t}
        locale={locale}
        onPin={(target) => void togglePin(target)}
        onEdit={openEdit}
        onDelete={(target) => void remove(target)}
      />
    );
  };

  const renderScopeCards = () => {
    const cards: Array<{
      viewKey: MemoryViewKey;
      scopeKind: MemoryScopeKind;
      title: string;
      hint: string;
      total: number;
      stats: Array<{ icon: LucideIcon; label: string; value: string }>;
    }> = [
      {
        viewKey: "global",
        scopeKind: "global",
        title: t("memory.scope.global"),
        hint: t("memory.nav.globalHint"),
        total: globalStat.total,
        stats: [
          {
            icon: Pin,
            label: t("memory.stats.pinned"),
            value: String(globalStat.pinned),
          },
          {
            icon: Sparkles,
            label: t("memory.stats.auto"),
            value: String(globalStat.auto),
          },
        ],
      },
      {
        viewKey: "projects",
        scopeKind: "project",
        title: t("memory.scope.project"),
        hint: t("memory.nav.projectHint"),
        total: projectStat.total,
        stats: [
          {
            icon: FolderKanban,
            label: t("memory.overview.activeProjects"),
            value: `${projectsWithMemory} / ${projects.length}`,
          },
          {
            icon: Pin,
            label: t("memory.stats.pinned"),
            value: String(projectStat.pinned),
          },
        ],
      },
      {
        viewKey: "employees",
        scopeKind: "employee",
        title: t("memory.scope.employee"),
        hint: t("memory.nav.employeeHint"),
        total: employeeStat.total,
        stats: [
          {
            icon: User,
            label: t("memory.overview.activeEmployees"),
            value: `${employeesWithMemory} / ${employees.length}`,
          },
          {
            icon: Pin,
            label: t("memory.stats.pinned"),
            value: String(employeeStat.pinned),
          },
        ],
      },
    ];
    return (
      <div className="grid gap-3 md:grid-cols-3">
        {cards.map((card) => {
          const tone = SCOPE_TONES[card.scopeKind];
          const Icon = SCOPE_ICONS[card.scopeKind];
          return (
            <button
              key={card.viewKey}
              type="button"
              onClick={() => setView(card.viewKey)}
              className={`group relative flex flex-col overflow-hidden rounded-xl border border-border bg-gradient-to-b from-surface-2 to-surface/80 p-card text-left text-text shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${tone.hoverBorder}`}
            >
              {/* 顶部高光线：随作用域着色 */}
              <span
                aria-hidden
                className={`pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent to-transparent ${tone.topLine}`}
              />
              {/* 右上角柔和光晕 */}
              <span
                aria-hidden
                className={`pointer-events-none absolute -right-12 -top-14 h-36 w-36 rounded-full opacity-40 blur-3xl transition-all duration-300 group-hover:scale-110 group-hover:opacity-75 ${tone.glow}`}
              />
              {/* 右下角水印图标 */}
              <Icon
                aria-hidden
                className={`pointer-events-none absolute -bottom-5 -right-3 h-24 w-24 opacity-[0.06] transition-opacity duration-300 group-hover:opacity-[0.11] ${tone.text}`}
              />

              <div className="relative flex items-center gap-3">
                <span
                  aria-hidden
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-sm ring-1 ring-inset ${tone.tile} ${tone.ring}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate ui-type-title font-semibold text-text">
                    {card.title}
                  </div>
                  <div className="mt-0.5 truncate ui-type-note text-text-muted">
                    {card.hint}
                  </div>
                </div>
              </div>

              <div className="relative mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`ui-type-heading font-semibold leading-none tabular-nums tracking-tight ${tone.text}`}
                  >
                    {card.total}
                  </span>
                  <span className="ui-type-note text-text-muted">
                    {t("memory.countSuffix")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 ui-type-sub text-text-muted">
                  {card.stats.map((stat) => {
                    const StatIcon = stat.icon;
                    return (
                      <span
                        key={stat.label}
                        className="inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <StatIcon className="h-3 w-3 shrink-0 text-text-faint" />
                        <span className="text-text-faint">{stat.label}</span>
                        <span className="font-medium tabular-nums text-text-secondary">
                          {stat.value}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  const renderOverview = () => (
    <div className="mx-auto flex w-full max-w-[980px] flex-col gap-5">
      <div className="flex flex-col gap-1 px-0.5">
        <h2 className="ui-type-heading font-semibold text-text">
          {t("memory.overview.title")}
        </h2>
        <p className="ui-type-note text-text-muted">
          {t("memory.overview.description")}
        </p>
      </div>

      {renderScopeCards()}

      <div className="flex items-center gap-2 px-0.5 pt-1 ui-type-note font-medium text-text-secondary">
        <span>{t("memory.overview.recentTitle")}</span>
        <span className="font-normal text-text-muted">
          {t("memory.overview.recentCount", { count: recentEntries.length })}
        </span>
      </div>

      {recentEntries.length === 0 ? (
        <EmptyState
          icon={<Brain className="h-4 w-4" />}
          hue="blue"
          title={t("memory.empty.title")}
          description={t("memory.empty.description")}
          action={
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              onClick={openCreate}
            >
              {t("memory.empty.action")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-1.5">
          {recentEntries.map((entry) => {
            const tone = SCOPE_TONES[entry.scopeKind];
            const ScopeIcon = SCOPE_ICONS[entry.scopeKind];
            return (
              <button
                key={entry.item.id}
                type="button"
                onClick={() => setView(entry.viewKey)}
                className="flex w-full items-start gap-3 rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-left text-text transition-colors hover:border-border-strong hover:bg-surface-hover/40"
              >
                <span className="min-w-0 flex-1">
                  <span
                    title={entry.item.content}
                    className="block truncate ui-type-body text-text"
                  >
                    {entry.item.content}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 ui-type-note text-text-muted">
                    <span
                      className={`inline-flex max-w-[190px] items-center gap-1 rounded-md border px-1.5 py-0.5 ui-type-sub font-medium ${tone.badge}`}
                    >
                      <ScopeIcon className="h-3 w-3 shrink-0" />
                      <span className="truncate">{entry.label}</span>
                    </span>
                    <span>
                      {kindLabelFor(t, entry.scopeKind, entry.item.kind)}
                    </span>
                    <span>{sourceLabel(t, entry.item.source)}</span>
                    <span>
                      {t("memory.card.updatedAt", {
                        time: formatAssetTime(entry.item.updatedAt, locale),
                      })}
                    </span>
                  </span>
                </span>
                <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-faint" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderMemoryView = () => {
    const scopeKind: MemoryScopeKind =
      view === "projects"
        ? "project"
        : view === "employees"
          ? "employee"
          : "global";
    const tone = SCOPE_TONES[scopeKind];
    const ScopeIcon = SCOPE_ICONS[scopeKind];
    const stat =
      view === "global"
        ? globalStat
        : view === "projects"
          ? projectStat
          : employeeStat;
    const desc =
      view === "global"
        ? t("memory.list.desc.global")
        : view === "projects"
          ? t("memory.list.desc.project")
          : t("memory.list.desc.employee");
    const items =
      view === "global"
        ? filteredGlobal
        : view === "projects"
          ? filteredProjects
          : filteredEmployees;
    const kindOptions = [
      { value: "all", label: t("memory.filter.allKinds") },
      ...kindsForScope(scopeKind).map((kind) => ({
        value: kind,
        label: kindLabelFor(t, scopeKind, kind),
      })),
    ];

    const selectClass =
      "ui-ring ui-control w-52 shrink-0 rounded-input bg-input-bg px-3 ui-type-note text-text";

    let filterBar: ReactNode = null;
    if (view === "global") {
      filterBar = (
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={globalQuery}
            onChange={setGlobalQuery}
            placeholder={t("memory.search.placeholder")}
            widthClass="w-52"
          />
          <Select
            value={globalKind}
            onChange={(value) =>
              setGlobalKind(value as MemoryKind | "all")
            }
            options={kindOptions}
            className={selectClass}
            aria-label={t("memory.field.kind")}
          />
          <span className="ml-auto ui-type-note tabular-nums text-text-muted">
            {t("memory.filter.resultCount", { count: items.length })}
          </span>
        </div>
      );
    } else if (view === "projects") {
      const scopeOptions = [
        { value: "all", label: t("memory.filter.allProjects") },
        ...projects.map((project) => ({
          value: project.id,
          label: project.name,
          description: project.cwd,
        })),
      ];
      filterBar = (
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={projectQuery}
            onChange={setProjectQuery}
            placeholder={t("memory.search.project")}
            widthClass="w-52"
          />
          <Select
            value={projectScope}
            onChange={setProjectScope}
            options={scopeOptions}
            className={selectClass}
            minMenuWidth={280}
            aria-label={t("memory.nav.projectHint")}
          />
          <Select
            value={projectKind}
            onChange={(value) =>
              setProjectKind(value as MemoryKind | "all")
            }
            options={kindOptions}
            className={selectClass}
            aria-label={t("memory.field.kind")}
          />
          <span className="ml-auto ui-type-note tabular-nums text-text-muted">
            {t("memory.filter.resultCount", { count: items.length })}
          </span>
        </div>
      );
    } else {
      const scopeOptions = [
        { value: "all", label: t("memory.filter.allEmployees") },
        ...employees.map((employee) => ({
          value: employee.id,
          label: employee.name,
          description: employee.role,
        })),
      ];
      filterBar = (
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={employeeQuery}
            onChange={setEmployeeQuery}
            placeholder={t("memory.search.employee")}
            widthClass="w-52"
          />
          <Select
            value={employeeScope}
            onChange={setEmployeeScope}
            options={scopeOptions}
            className={selectClass}
            minMenuWidth={260}
            aria-label={t("memory.nav.employeeHint")}
          />
          <Select
            value={employeeKind}
            onChange={(value) =>
              setEmployeeKind(value as MemoryKind | "all")
            }
            options={kindOptions}
            className={selectClass}
            aria-label={t("memory.field.kind")}
          />
          <span className="ml-auto ui-type-note tabular-nums text-text-muted">
            {t("memory.filter.resultCount", { count: items.length })}
          </span>
        </div>
      );
    }

    const emptyAll = stat.total === 0;
    const emptyTitle =
      view === "global"
        ? t("memory.empty.title")
        : view === "projects"
          ? t("memory.empty.title.project")
          : t("memory.empty.title.employee");
    const emptyDescription =
      view === "global"
        ? t("memory.empty.description")
        : view === "projects"
          ? t("memory.empty.description.project")
          : t("memory.empty.description.employee");
    const emptyAction =
      view === "global"
        ? t("memory.empty.action")
        : view === "projects"
          ? t("memory.empty.action.project")
          : t("memory.empty.action.employee");

    return (
      <div className="mx-auto flex w-full max-w-[980px] flex-col gap-5">
        {/* 总览卡片：放在最上面 */}
        <section className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-border bg-surface-2 px-card py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}
            >
              <ScopeIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="ui-type-title text-text">
                {scopeTitleFor(t, scopeKind)}
              </h2>
              <p className="mt-0.5 ui-type-note text-text-muted">{desc}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-6">
            <StatBlock label={t("memory.stats.total")} value={stat.total} />
            <span aria-hidden className="h-7 w-px bg-border" />
            <StatBlock label={t("memory.stats.pinned")} value={stat.pinned} />
            <span aria-hidden className="h-7 w-px bg-border" />
            <StatBlock label={t("memory.stats.auto")} value={stat.auto} />
          </div>
        </section>

        {/* 搜索 + 下拉筛选：放在总览卡片下面 */}
        {!emptyAll && filterBar}

        {emptyAll ? (
          <EmptyState
            icon={<ScopeIcon className="h-4 w-4" />}
            hue="blue"
            title={emptyTitle}
            description={emptyDescription}
            action={
              <Button
                variant="primary"
                icon={<Plus className="h-4 w-4" />}
                onClick={openCreate}
              >
                {emptyAction}
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Brain className="h-4 w-4" />}
            hue="blue"
            title={t("memory.filterEmpty.title")}
            description={t("memory.filterEmpty.description")}
            action={
              <Button variant="ghost" onClick={resetFilters}>
                {t("memory.filter.reset")}
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-2">
            {items.map((item) => renderMemoryCard(item, scopeKind))}
          </div>
        )}
      </div>
    );
  };

  // ---- 弹窗派生数据 ----
  const editingItem = editing?.mode === "edit" ? editing.item : null;
  const dialogScopeKind: MemoryScopeKind = editingItem
    ? editingItem.scopeKind
    : targetKind;
  const dialogKinds = kindsForScope(dialogScopeKind);
  const dialogKindInScope = dialogKinds.includes(draft.kind)
    ? draft.kind
    : defaultKindFor(dialogScopeKind);
  const dialogScopeName =
    dialogScopeKind === "project"
      ? (projectById.get(targetScopeId)?.name ?? "")
      : dialogScopeKind === "employee"
        ? (employeeById.get(targetScopeId)?.name ?? "")
        : "";

  const dialogTitle = editingItem
    ? t(
        dialogScopeKind === "project"
          ? "memory.dialog.editTitle.project"
          : dialogScopeKind === "employee"
            ? "memory.dialog.editTitle.employee"
            : "memory.dialog.editTitle",
      )
    : t(
        dialogScopeKind === "project"
          ? "memory.dialog.createTitle.project"
          : dialogScopeKind === "employee"
            ? "memory.dialog.createTitle.employee"
            : "memory.dialog.createTitle",
      );
  const dialogDescription = t(
    dialogScopeKind === "project"
      ? "memory.dialog.description.project"
      : dialogScopeKind === "employee"
        ? "memory.dialog.description.employee"
        : "memory.dialog.description",
  );
  const contentPlaceholder = t(
    dialogScopeKind === "project"
      ? "memory.placeholder.content.project"
      : dialogScopeKind === "employee"
        ? "memory.placeholder.content.employee"
        : "memory.placeholder.content",
  );
  const contentTip = t(
    dialogScopeKind === "project"
      ? "memory.field.contentTip.project"
      : dialogScopeKind === "employee"
        ? "memory.field.contentTip.employee"
        : "memory.field.contentTip",
  );

  const targetOptions =
    targetKind === "project"
      ? projects.map((project) => ({
          value: project.id,
          label: project.name,
          description: project.cwd,
        }))
      : targetKind === "employee"
        ? employees.map((employee) => ({
            value: employee.id,
            label: employee.name,
            description: employee.role,
          }))
        : [];

  const targetSegment: Array<{ kind: MemoryScopeKind; label: string }> = [
    { kind: "global", label: t("memory.dialog.target.global") },
    { kind: "project", label: t("memory.dialog.target.project") },
    { kind: "employee", label: t("memory.dialog.target.employee") },
  ];

  return (
    <Page>
      <PageHeader
        title={t("memory.pageTitle")}
        hue="blue"
        icon={<Brain className="h-4 w-4" />}
        count={totalCount}
        countSuffix={t("memory.countSuffix")}
        subtitle={t("memory.pageSubtitle")}
        actions={
          <>
            {memoryBuilding && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-md border border-accent/30 bg-accent-soft px-2 py-1 ui-type-note text-accent"
              >
                <Spinner className="h-3 w-3" />
                {t("memory.building")}
              </span>
            )}
            <RefreshButton
              loading={refreshing}
              onClick={() => void refresh()}
              size="sm"
              tone="muted"
              iconClassName="h-3.5 w-3.5"
            />
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              onClick={openCreate}
            >
              {t("memory.action.new")}
            </Button>
          </>
        }
      />

      <PageBody scroll={false} noPadding>
        <div className="flex h-full min-h-0">
          {/* 固定导航：总览 / 全局 / 项目 / 员工，不随工作区或员工数量增长 */}
          <aside
            aria-label={t("memory.pageTitle")}
            className="flex w-[228px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-surface-2/30 p-3"
          >
            <div className="px-2.5 pb-1.5 ui-type-sub font-semibold tracking-wider text-text-faint">
              {t("memory.nav.section")}
            </div>
            <RailItem
              icon={LayoutGrid}
              label={t("memory.nav.overview")}
              hint={t("memory.nav.overviewHint")}
              count={totalCount}
              active={view === "overview"}
              iconClass="bg-surface-hover text-text-secondary"
              onClick={() => setView("overview")}
            />
            <RailItem
              icon={Brain}
              label={t("memory.scope.global")}
              hint={t("memory.nav.globalHint")}
              count={globalStat.total}
              active={view === "global"}
              iconClass={SCOPE_TONES.global.icon}
              onClick={() => setView("global")}
            />
            <RailItem
              icon={FolderKanban}
              label={t("memory.scope.project")}
              hint={t("memory.nav.projectHint")}
              count={projectStat.total}
              active={view === "projects"}
              iconClass={SCOPE_TONES.project.icon}
              onClick={() => setView("projects")}
            />
            <RailItem
              icon={Briefcase}
              label={t("memory.scope.employee")}
              hint={t("memory.nav.employeeHint")}
              count={employeeStat.total}
              active={view === "employees"}
              iconClass={SCOPE_TONES.employee.icon}
              onClick={() => setView("employees")}
            />
            <div className="flex-1" />
            <div className="border-t border-border px-2 pt-3 ui-type-sub leading-relaxed text-text-faint">
              <div>
                {t("memory.nav.footCounts", {
                  projects: projects.length,
                  employees: employees.length,
                })}
              </div>
              <div>
                {t("memory.nav.footMemory", {
                  workspaces: projectsWithMemory,
                  employees: employeesWithMemory,
                })}
              </div>
            </div>
          </aside>

          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-section">
            {loading ? (
              <LoadingState className="h-full" />
            ) : error ? (
              <ErrorState message={error} onRetry={() => void loadAll(true)} />
            ) : view === "overview" ? (
              renderOverview()
            ) : (
              renderMemoryView()
            )}
          </div>
        </div>
      </PageBody>

      <Dialog
        open={editing !== null}
        onClose={closeDialog}
        title={dialogTitle}
        description={dialogDescription}
        width="lg"
      >
        <div className="flex flex-col gap-5">
          {/* 保存目标：新建时可切换作用域并选择具体工作区 / 员工 */}
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2.5 ui-type-note text-text-secondary">
            <div className="flex flex-wrap items-center gap-2">
              <span className="shrink-0">{t("memory.dialog.target")}</span>
              {editingItem ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-text">
                  {dialogScopeKind === "global" ? (
                    <Brain className="h-3.5 w-3.5 text-accent" />
                  ) : dialogScopeKind === "project" ? (
                    <FolderKanban className="h-3.5 w-3.5 text-hue-teal" />
                  ) : (
                    <Briefcase className="h-3.5 w-3.5 text-hue-amber" />
                  )}
                  {scopeTitleFor(t, dialogScopeKind)}
                  {dialogScopeName ? ` · ${dialogScopeName}` : ""}
                </span>
              ) : (
                <div className="inline-flex gap-0.5 rounded-lg border border-border bg-surface p-0.5">
                  {targetSegment.map((item) => {
                    const active = targetKind === item.kind;
                    const Icon = SCOPE_ICONS[item.kind];
                    return (
                      <button
                        key={item.kind}
                        type="button"
                        aria-pressed={active}
                        onClick={() => changeTargetKind(item.kind)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 ui-type-note transition-colors ${
                          active
                            ? "bg-accent-soft font-medium text-accent"
                            : "text-text-secondary hover:text-text"
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {!editingItem && targetKind !== "global" && (
              targetOptions.length === 0 ? (
                <p className="ui-type-note text-text-muted">
                  {targetKind === "project"
                    ? t("memory.scope.noProjects")
                    : t("memory.scope.noEmployees")}
                </p>
              ) : (
                <Select
                  value={targetScopeId}
                  onChange={setTargetScopeId}
                  options={targetOptions}
                  className="ui-ring ui-control w-full rounded-input bg-input-bg px-3 ui-type-note text-text"
                  minMenuWidth={300}
                  aria-label={scopeTitleFor(t, targetKind)}
                />
              )
            )}
          </div>

          {/* 内容：主输入区，标题行右侧直接展示字数 */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label
                htmlFor="memory-content-input"
                className="ui-type-label text-text-secondary"
              >
                {t("memory.field.content")}
                <span className="ml-0.5 text-error">*</span>
              </label>
              <span
                className={`ui-type-note tabular-nums ${
                  contentLength(draft.content) >= MEMORY_CONTENT_MAX_LENGTH
                    ? "text-warning"
                    : "text-text-muted"
                }`}
              >
                {contentLength(draft.content)} / {MEMORY_CONTENT_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="memory-content-input"
              rows={3}
              maxLength={MEMORY_CONTENT_MAX_LENGTH}
              autoFocus
              value={draft.content}
              placeholder={contentPlaceholder}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  content: event.target.value,
                }))
              }
              className="ui-ring w-full resize-none rounded-xl border border-input-border bg-input-bg px-3.5 py-3 ui-type-body leading-relaxed text-text outline-none transition-colors placeholder:text-placeholder focus:border-input-border-focus"
            />
            <p className="mt-1.5 ui-type-note text-text-muted">{contentTip}</p>
          </div>

          {/* 分类：卡片式单选，下方说明所选分类含义 */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="ui-type-label text-text-secondary">
                {t("memory.field.kind")}
                <span className="ml-0.5 text-error">*</span>
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label={t("memory.field.kind")}
              className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            >
              {dialogKinds.map((kind) => {
                const KindIcon = KIND_ICONS[kind] ?? MoreHorizontal;
                const active = dialogKindInScope === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      setDraft((current) => ({ ...current, kind }))
                    }
                    className={`group flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? "border-accent/50 bg-accent-soft text-accent"
                        : "border-border bg-surface-2 text-text-secondary hover:border-border-strong hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        active
                          ? "bg-accent/15 text-accent"
                          : "bg-surface-hover text-text-muted group-hover:text-text"
                      }`}
                    >
                      <KindIcon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate ui-type-note font-medium">
                      {kindLabelFor(t, dialogScopeKind, kind)}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 ui-type-note text-text-muted">
              {kindDescriptionFor(t, dialogScopeKind, dialogKindInScope)}
            </p>
          </div>

          {/* 重要度：5 档分段按钮 */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="ui-type-label text-text-secondary">
                {t("memory.field.importance")}
              </span>
              <span className="ui-type-note text-text-muted">
                {t("memory.field.importanceHint")}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label={t("memory.field.importance")}
              className="grid grid-cols-5 gap-1.5"
            >
              {[1, 2, 3, 4, 5].map((level) => {
                const active = draft.importance === level;
                return (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        importance: level,
                      }))
                    }
                    className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border ui-type-body font-medium tabular-nums transition-colors ${
                      active
                        ? "border-accent/50 bg-accent-soft text-accent"
                        : "border-border bg-surface-2 text-text-secondary hover:border-border-strong hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 置顶：整行开关卡片 */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 px-3.5 py-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-hover text-accent">
                <Pin className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="ui-type-body font-medium text-text">
                  {t("memory.field.pinned")}
                </div>
                <p className="mt-0.5 ui-type-note text-text-muted">
                  {t("memory.field.pinnedHint")}
                </p>
              </div>
            </div>
            <Toggle
              checked={draft.pinned}
              onChange={(checked) =>
                setDraft((current) => ({ ...current, pinned: checked }))
              }
              label={t("memory.field.pinned")}
            />
          </div>
        </div>

        <DialogActions>
          <Button onClick={closeDialog} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={!draft.content.trim() || targetMissing}
            onClick={() => void save()}
          >
            {t("common.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  );
}
