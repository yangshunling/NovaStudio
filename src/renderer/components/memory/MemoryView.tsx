/**
 * 记忆管理 — 全局记忆（v1）
 *
 * 版面：
 * - 页头：标题、生效条数、新建入口
 * - 工具条：搜索 + 生效 / 归档切换 + 6+1 分类筛选
 * - 主体：按分类分组的记忆卡片；置顶记忆排在最前
 * - 新建 / 编辑使用对话框；删除统一走二次确认
 *
 * 仅展示与编辑全局作用域；契约与仓储已按 (scopeKind, scopeId) 设计，
 * 后续员工 / 工作区作用域复用同一套列表与卡片组件。
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Brain,
  FileText,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  ShieldAlert,
  Trash2,
  User,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@shared/i18n";
import {
  GLOBAL_MEMORY_KINDS,
  MEMORY_CONTENT_MAX_LENGTH,
} from "@shared/memory";
import type {
  MemoryDraft,
  MemoryItem,
  MemoryKind,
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
  PageToolbar,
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

/** 各分类的卡片视觉锚点 */
const KIND_ICONS: Record<MemoryKind, LucideIcon> = {
  identity: User,
  communication: MessageSquareText,
  collaboration: Users,
  feedback: ShieldAlert,
  output: FileText,
  environment: Wrench,
  other: MoreHorizontal,
};

const EMPTY_DRAFT: MemoryDraft = {
  kind: "feedback",
  content: "",
  importance: 3,
  pinned: false,
};

function kindLabel(t: (key: TranslationKey, params?: Record<string, string | number>) => string, kind: MemoryKind): string {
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

/** 内容长度按 Unicode 码点计，与主人校验规则一致 */
function contentLength(content: string): number {
  return Array.from(content).length;
}

export function MemoryView() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const memoryBuilding = useMemoryStatusStore((s) => s.building);
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (initial: boolean): Promise<void> => {
    try {
      const list = await ipc.listMemories({
        scopeKind: "global",
        scopeId: "",
      });
      setItems(list);
      setError(null);
    } catch (err) {
      if (initial) setError(toMessage(err));
    } finally {
      if (initial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  // 主进程推送：新增 / 修改 / 删除 / 置顶后静默刷新（不闪加载态）
  useIpcSubscription("memory:changed", () => {
    void load(false);
  });

  // 页头刷新按钮：重新拉取列表，按钮自身显示旋转态，不闪整页加载
  const refresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      const list = await ipc.listMemories({
        scopeKind: "global",
        scopeId: "",
      });
      setItems(list);
      setError(null);
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  const [kindFilter, setKindFilter] = useState<MemoryKind | "all">("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<
    { mode: "create" } | { mode: "edit"; item: MemoryItem } | null
  >(null);
  const [draft, setDraft] = useState<MemoryDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);

  const activeCount = items.length;

  // 搜索词下可筛选的记忆池（分类 chip 的计数也基于它）
  const baseItems = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return items.filter(
      (item) =>
        !keyword || item.content.toLowerCase().includes(keyword),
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
    return GLOBAL_MEMORY_KINDS.flatMap((kind) => {
      const list = groups.get(kind);
      return list && list.length > 0 ? [{ kind, items: list }] : [];
    });
  }, [visibleItems]);

  const openCreate = () => {
    setDraft(EMPTY_DRAFT);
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
          scopeKind: "global",
          scopeId: "",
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
      ...GLOBAL_MEMORY_KINDS.map((kind) => ({
        id: kind,
        label: kindLabel(t, kind),
        count: kindCounts.get(kind) ?? 0,
      })),
    ],
    [baseItems.length, kindCounts, t],
  );

  return (
    <Page>
      <PageHeader
        title={t("memory.pageTitle")}
        hue="blue"
        icon={<Brain className="h-4 w-4" />}
        count={activeCount}
        countSuffix={t("memory.countSuffix")}
        subtitle={t("memory.scopeHint")}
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

      <PageToolbar className="gap-2">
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
            {t("memory.scope.global")}
          </span>
        )}
      </PageToolbar>

      <PageBody>
        {loading ? (
          <LoadingState className="h-full" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void load(true)} />
        ) : items.length === 0 ? (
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
                <section key={kind} aria-labelledby={`memory-kind-${kind}`}>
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
                    <span aria-hidden className="h-px flex-1 bg-border" />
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
                                <span aria-hidden className="text-text-faint">
                                  ·
                                </span>
                              )}
                              <span>{sourceLabel(t, item.source)}</span>
                              <span aria-hidden className="text-text-faint">
                                ·
                              </span>
                              <span>
                                {t("memory.card.updatedAt", {
                                  time: formatAssetTime(item.updatedAt, locale),
                                })}
                              </span>
                              {item.sourceSessionTitle && (
                                <>
                                  <span aria-hidden className="text-text-faint">
                                    ·
                                  </span>
                                  <span className="max-w-[280px] truncate">
                                    {t("memory.card.fromSession", {
                                      title: item.sourceSessionTitle,
                                    })}
                                  </span>
                                </>
                              )}
                              <span aria-hidden className="text-text-faint">
                                ·
                              </span>
                              <span
                                className="inline-flex items-center gap-0.5"
                                aria-label={t("memory.card.importanceAria", {
                                  level: item.importance,
                                })}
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
      </PageBody>

      <Dialog
        open={editing !== null}
        onClose={closeDialog}
        title={
          editing?.mode === "edit"
            ? t("memory.dialog.editTitle")
            : t("memory.dialog.createTitle")
        }
        description={t("memory.dialog.description")}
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
              placeholder={t("memory.placeholder.content")}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  content: event.target.value,
                }))
              }
              className="ui-ring w-full resize-none rounded-xl border border-input-border bg-input-bg px-3.5 py-3 ui-type-body leading-relaxed text-text outline-none transition-colors placeholder:text-placeholder focus:border-input-border-focus"
            />
            <p className="mt-1.5 ui-type-note text-text-muted">
              {t("memory.field.contentTip")}
            </p>
          </div>

          {/* 分类：卡片式单选，带图标与选中态 */}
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
              {GLOBAL_MEMORY_KINDS.map((kind) => {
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
