/**
 * 记忆管理 — 全局记忆 + 项目记忆
 *
 * 版面：
 * - 页头：标题、当前作用域生效条数、当前作用域说明、刷新 / 新建
 * - 主体双栏：
 *   · 左栏：作用域导航（全局记忆 / 各工作区项目记忆）
 *   · 右栏：工具条（搜索 + 分类筛选 + 构建状态）+ 分类分组的记忆卡片
 * - 新建 / 编辑使用对话框，分类选项随作用域切换；删除统一走二次确认
 *
 * 作用域通过 (scopeKind, scopeId) 传给主进程；项目记忆 scopeKind='project'、
 * scopeId=工作区 id（projects.id）。
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookA,
  BookOpen,
  Brain,
  FileText,
  FolderKanban,
  Heart,
  Lightbulb,
  ListChecks,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  User,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@shared/i18n";
import {
  GLOBAL_SCOPE,
  MEMORY_CONTENT_MAX_LENGTH,
  MEMORY_KINDS_BY_SCOPE,
  type MemoryScope,
} from "@shared/memory";
import type {
  MemoryDraft,
  MemoryItem,
  MemoryKind,
  MemoryScopeKind,
  Project,
} from "@shared/types";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { useT } from "../../i18n";
import { toast } from "../../stores/toast";
import { useMemoryStatusStore } from "../../stores/memoryStatus";
import { Spinner } from "../ui/Spinner";
import { confirmDialog } from "../../stores/confirm";
import {
  Page,
  PageBody,
  PageHeader,
} from "../ui/Page";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { RefreshButton } from "../ui/RefreshButton";
import { SearchInput } from "../ui/SearchInput";
import { OptionChips } from "../ui/OptionChips";
import {
  EmptyState,
  ErrorState,
  FilterEmpty,
  LoadingState,
} from "../ui/EmptyState";
import {
  Dialog,
  DialogActions,
} from "../ui/Dialog";
import { Toggle } from "../ui/Toggle";
import { CARD_BASE, formatAssetTime } from "../asset/AssetUi";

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

function emptyDraftFor(scopeKind: MemoryScopeKind): MemoryDraft {
  return {
    kind: scopeKind === "project" ? "convention" : "feedback",
    content: "",
    importance: 3,
    pinned: false,
  };
}

function kindLabel(
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
  kind: MemoryKind,
): string {
  return t(`memory.kind.${kind}` as TranslationKey);
}

function sourceLabel(
  t: (key: TranslationKey) => string,
  source: MemoryItem["source"],
): string {
  return t(`memory.source.${source}` as TranslationKey);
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

const RAIL_ITEM_BASE =
  "group flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors";
const RAIL_ITEM_ACTIVE = "border-accent/40 bg-accent-soft text-accent";
const RAIL_ITEM_IDLE =
  "border-transparent text-text-secondary hover:border-border hover:bg-surface-hover hover:text-text";

function railIconClass(active: boolean): string {
  return `flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
    active
      ? "bg-accent/15 text-accent"
      : "bg-surface-hover text-text-muted group-hover:text-text"
  }`;
}

export function MemoryView() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const memoryBuilding = useMemoryStatusStore((s) => s.building);

  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [scope, setScope] = useState<MemoryScope>(GLOBAL_SCOPE);

  const [items, setItems] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [kindFilter, setKindFilter] = useState<MemoryKind | "all">("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<
    { mode: "create" } | { mode: "edit"; item: MemoryItem } | null
  >(null);
  const [draft, setDraft] = useState<MemoryDraft>(() =>
    emptyDraftFor("global"),
  );
  const [saving, setSaving] = useState(false);

  const currentProject = useMemo(
    () =>
      scope.kind === "project"
        ? (projects.find((project) => project.id === scope.id) ?? null)
        : null,
    [projects, scope],
  );

  const scopeKinds = useMemo(
    () => MEMORY_KINDS_BY_SCOPE[scope.kind] as readonly MemoryKind[],
    [scope.kind],
  );

  // 加载工作区列表（作用域导航用）
  useEffect(() => {
    let alive = true;
    ipc
      .listProjects()
      .then((list) => {
        if (!alive) return;
        setProjects(list);
        setProjectsLoaded(true);
      })
      .catch(() => {
        if (alive) setProjectsLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // 选中的工作区被删除时回退全局记忆
  useEffect(() => {
    if (
      scope.kind === "project" &&
      projectsLoaded &&
      !projects.some((project) => project.id === scope.id)
    ) {
      setScope(GLOBAL_SCOPE);
    }
  }, [scope, projects, projectsLoaded]);

  const load = useCallback(
    async (initial: boolean): Promise<void> => {
      try {
        const list = await ipc.listMemories({
          scopeKind: scope.kind,
          scopeId: scope.id,
        });
        setItems(list);
        setError(null);
      } catch (err) {
        if (initial) setError(toMessage(err));
      } finally {
        if (initial) setLoading(false);
      }
    },
    [scope.kind, scope.id],
  );

  // 作用域切换：重置筛选并重新加载
  useEffect(() => {
    let cancelled = false;
    setKindFilter("all");
    setQuery("");
    setEditing(null);
    setItems([]);
    setError(null);
    setLoading(true);
    ipc
      .listMemories({ scopeKind: scope.kind, scopeId: scope.id })
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(toMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scope.kind, scope.id]);

  // 主进程推送：新增 / 修改 / 删除 / 置顶后静默刷新（不闪加载态）
  useIpcSubscription("memory:changed", () => {
    void load(false);
  });

  const refresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      const projectList = await ipc.listProjects().catch(() => null);
      if (projectList) {
        setProjects(projectList);
        setProjectsLoaded(true);
      }
      // 当前选中的工作区已被删除：回退到全局记忆，不再请求已失效的作用域
      if (
        scope.kind === "project" &&
        projectList &&
        !projectList.some((project) => project.id === scope.id)
      ) {
        setScope(GLOBAL_SCOPE);
        return;
      }
      const list = await ipc.listMemories({
        scopeKind: scope.kind,
        scopeId: scope.id,
      });
      setItems(list);
      setError(null);
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, [scope.kind, scope.id]);

  const activeCount = items.length;

  // 搜索词下可筛选的记忆池（分类 chip 的计数也基于它）
  const baseItems = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return items.filter(
      (item) => !keyword || item.content.toLowerCase().includes(keyword),
    );
  }, [items, query]);

  const kindCounts = useMemo(() => {
    const counts = new Map<MemoryKind, number>();
    for (const item of baseItems) {
      counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
    }
    return counts;
  }, [baseItems]);

  const visibleItems = useMemo(
    () =>
      kindFilter === "all"
        ? baseItems
        : baseItems.filter((item) => item.kind === kindFilter),
    [baseItems, kindFilter],
  );

  const grouped = useMemo(() => {
    const groups = new Map<MemoryKind, MemoryItem[]>();
    for (const item of visibleItems) {
      const list = groups.get(item.kind) ?? [];
      list.push(item);
      groups.set(item.kind, list);
    }
    return scopeKinds.flatMap((kind) => {
      const list = groups.get(kind);
      return list && list.length > 0 ? [{ kind, items: list }] : [];
    });
  }, [visibleItems, scopeKinds]);

  const openCreate = () => {
    setDraft(emptyDraftFor(scope.kind));
    setEditing({ mode: "create" });
  };

  const openEdit = (item: MemoryItem) => {
    setDraft(draftFromItem(item));
    setEditing({ mode: "edit", item });
  };

  const closeDialog = () => {
    if (saving) return;
    setEditing(null);
  };

  const save = async () => {
    if (!editing || saving) return;
    setSaving(true);
    try {
      if (editing.mode === "create") {
        const created = await ipc.createMemory({
          scopeKind: scope.kind,
          scopeId: scope.id,
          draft,
        });
        setItems((prev) => [created, ...prev]);
        toast.success(t("memory.toast.created"));
      } else {
        const updated = await ipc.updateMemory(editing.item.id, draft);
        if (!updated) throw new Error(t("memory.error.duplicate"));
        setItems((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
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
        setItems((prev) =>
          prev.map((current) =>
            current.id === updated.id ? updated : current,
          ),
        );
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
      setItems((prev) => prev.filter((current) => current.id !== item.id));
      toast.success(t("memory.toast.deleted"));
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const clearFilters = () => {
    setQuery("");
    setKindFilter("all");
  };

  const kindChips = useMemo(
    () => [
      {
        id: "all",
        label: t("memory.filter.all"),
        count: baseItems.length,
      },
      ...scopeKinds.map((kind) => ({
        id: kind,
        label: kindLabel(t, kind),
        count: kindCounts.get(kind) ?? 0,
      })),
    ],
    [baseItems.length, kindCounts, scopeKinds, t],
  );

  const isProjectScope = scope.kind === "project";
  const emptyTitle = isProjectScope
    ? t("memory.empty.title.project")
    : t("memory.empty.title");
  const emptyDescription = isProjectScope
    ? t("memory.empty.description.project")
    : t("memory.empty.description");
  const emptyAction = isProjectScope
    ? t("memory.empty.action.project")
    : t("memory.empty.action");
  const dialogDescription = isProjectScope
    ? t("memory.dialog.description.project")
    : t("memory.dialog.description");
  const contentPlaceholder = isProjectScope
    ? t("memory.placeholder.content.project")
    : t("memory.placeholder.content");
  const contentTip = isProjectScope
    ? t("memory.field.contentTip.project")
    : t("memory.field.contentTip");
  const dialogTitle =
    editing?.mode === "edit"
      ? isProjectScope
        ? t("memory.dialog.editTitle.project")
        : t("memory.dialog.editTitle")
      : isProjectScope
        ? t("memory.dialog.createTitle.project")
        : t("memory.dialog.createTitle");

  return (
    <Page>
      <PageHeader
        title={t("memory.pageTitle")}
        hue="blue"
        icon={<Brain className="h-4 w-4" />}
        count={activeCount}
        countSuffix={t("memory.countSuffix")}
        subtitle={
          currentProject
            ? t("memory.scopeHint.project", { name: currentProject.name })
            : t("memory.scopeHint")
        }
        actions={
          <>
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
          {/* 作用域导航：全局记忆 + 各工作区 */}
          <aside
            aria-label={t("memory.pageTitle")}
            className="flex w-56 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-surface-2/30 p-3"
          >
            <div className="flex flex-col gap-1">
              <div className="px-2 pb-1 ui-type-note font-medium text-text-muted">
                {t("memory.scope.section.global")}
              </div>
              <button
                type="button"
                aria-current={scope.kind === "global" ? "page" : undefined}
                onClick={() => setScope(GLOBAL_SCOPE)}
                className={`${RAIL_ITEM_BASE} ${
                  scope.kind === "global" ? RAIL_ITEM_ACTIVE : RAIL_ITEM_IDLE
                }`}
              >
                <span
                  aria-hidden
                  className={railIconClass(scope.kind === "global")}
                >
                  <Brain className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate ui-type-body font-medium">
                    {t("memory.scope.global")}
                  </span>
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between px-2 pb-1">
                <span className="ui-type-note font-medium text-text-muted">
                  {t("memory.scope.section.projects")}
                </span>
                <span className="ui-type-note tabular-nums text-text-faint">
                  {projects.length}
                </span>
              </div>
              {projects.length === 0 ? (
                <p className="px-2 py-1.5 ui-type-note leading-relaxed text-text-muted">
                  {t("memory.scope.noProjects")}
                </p>
              ) : (
                projects.map((project) => {
                  const active =
                    scope.kind === "project" && scope.id === project.id;
                  return (
                    <button
                      key={project.id}
                      type="button"
                      title={project.cwd}
                      aria-current={active ? "page" : undefined}
                      onClick={() =>
                        setScope({ kind: "project", id: project.id })
                      }
                      className={`${RAIL_ITEM_BASE} ${
                        active ? RAIL_ITEM_ACTIVE : RAIL_ITEM_IDLE
                      }`}
                    >
                      <span aria-hidden className={railIconClass(active)}>
                        <FolderKanban className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate ui-type-body font-medium">
                          {project.name}
                        </span>
                        <span className="block truncate ui-type-note text-text-muted">
                          {project.cwd}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* 右侧内容区：工具条 + 卡片列表 */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-card py-2">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={t("memory.search.placeholder")}
              />
              <OptionChips
                mode="single"
                items={kindChips}
                selected={kindFilter}
                onSelect={(id) => setKindFilter(id as MemoryKind | "all")}
              />
              {memoryBuilding ? (
                <span
                  role="status"
                  className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-accent/30 bg-accent-soft px-2 py-1 ui-type-note text-accent"
                >
                  <Spinner className="h-3 w-3" />
                  {t("memory.building")}
                </span>
              ) : (
                <span className="ml-auto hidden ui-type-note text-text-muted lg:inline">
                  {isProjectScope
                    ? `${t("memory.scope.project")} · ${currentProject?.name ?? ""}`
                    : t("memory.scope.global")}
                </span>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-section">
              {loading ? (
                <LoadingState className="h-full" />
              ) : error ? (
                <ErrorState message={error} onRetry={() => void load(true)} />
              ) : items.length === 0 ? (
                <EmptyState
                  icon={
                    isProjectScope ? (
                      <FolderKanban className="h-4 w-4" />
                    ) : (
                      <Brain className="h-4 w-4" />
                    )
                  }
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
              ) : visibleItems.length === 0 ? (
                <FilterEmpty
                  title={t("memory.filterEmpty.title")}
                  onClear={clearFilters}
                />
              ) : (
                <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6">
                  {grouped.map(({ kind, items: groupItems }) => {
                    const KindIcon = KIND_ICONS[kind];
                    return (
                      <section
                        key={kind}
                        aria-labelledby={`memory-kind-${kind}`}
                      >
                        <div className="mb-2 flex items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-hover text-text-secondary">
                            <KindIcon className="h-3.5 w-3.5" />
                          </span>
                          <h2
                            id={`memory-kind-${kind}`}
                            className="ui-type-label font-medium text-text-secondary"
                          >
                            {kindLabel(t, kind)}
                          </h2>
                          <span className="ui-type-note tabular-nums text-text-muted">
                            {groupItems.length}
                          </span>
                          <span
                            aria-hidden
                            className="h-px flex-1 bg-border"
                          />
                        </div>

                        <div className="flex flex-col gap-2">
                          {groupItems.map((item) => (
                            <article
                              key={item.id}
                              className={`${CARD_BASE} group transition-colors hover:border-border-strong`}
                            >
                              <div className="flex items-start gap-3">
                                <div className="min-w-0 flex-1">
                                  <p className="whitespace-pre-wrap break-words ui-type-body text-text">
                                    {item.content}
                                  </p>
                                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 ui-type-note text-text-muted">
                                    {item.pinned && (
                                      <span className="inline-flex items-center gap-1 text-accent">
                                        <Pin className="h-3 w-3" />
                                        {t("memory.card.pinned")}
                                      </span>
                                    )}
                                    {item.pinned && (
                                      <span
                                        aria-hidden
                                        className="text-text-faint"
                                      >
                                        ·
                                      </span>
                                    )}
                                    <span>{sourceLabel(t, item.source)}</span>
                                    <span
                                      aria-hidden
                                      className="text-text-faint"
                                    >
                                      ·
                                    </span>
                                    <span>
                                      {t("memory.card.updatedAt", {
                                        time: formatAssetTime(
                                          item.updatedAt,
                                          locale,
                                        ),
                                      })}
                                    </span>
                                    {item.sourceSessionTitle && (
                                      <>
                                        <span
                                          aria-hidden
                                          className="text-text-faint"
                                        >
                                          ·
                                        </span>
                                        <span className="max-w-[280px] truncate">
                                          {t("memory.card.fromSession", {
                                            title: item.sourceSessionTitle,
                                          })}
                                        </span>
                                      </>
                                    )}
                                    <span
                                      aria-hidden
                                      className="text-text-faint"
                                    >
                                      ·
                                    </span>
                                    <span
                                      className="inline-flex items-center gap-0.5"
                                      aria-label={t(
                                        "memory.card.importanceAria",
                                        { level: item.importance },
                                      )}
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
                                  </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-0.5">
                                  <IconButton
                                    icon={
                                      item.pinned ? (
                                        <Pin className="h-4 w-4" />
                                      ) : (
                                        <PinOff className="h-4 w-4" />
                                      )
                                    }
                                    label={
                                      item.pinned
                                        ? t("memory.action.unpin")
                                        : t("memory.action.pin")
                                    }
                                    size="sm"
                                    tone={item.pinned ? "accent" : "muted"}
                                    onClick={() => void togglePin(item)}
                                  />
                                  <IconButton
                                    icon={<Pencil className="h-4 w-4" />}
                                    label={t("memory.action.edit")}
                                    size="sm"
                                    tone="muted"
                                    onClick={() => openEdit(item)}
                                  />
                                  <IconButton
                                    icon={<Trash2 className="h-4 w-4" />}
                                    label={t("memory.action.delete")}
                                    size="sm"
                                    tone="danger"
                                    onClick={() => void remove(item)}
                                  />
                                </div>
                              </div>
                            </article>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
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

          {/* 分类：卡片式单选，选项随作用域切换 */}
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
              {scopeKinds.map((kind) => {
                const KindIcon = KIND_ICONS[kind];
                const active = draft.kind === kind;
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
                      {kindLabel(t, kind)}
                    </span>
                  </button>
                );
              })}
            </div>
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
            disabled={!draft.content.trim()}
            onClick={() => void save()}
          >
            {t("common.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  );
}
