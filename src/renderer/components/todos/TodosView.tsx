/**
 * 待办事项页
 *
 * 版面是「工作台」而不是表格：
 * - 顶部一张概览卡：日期主视觉 + 一句话摘要 + 一条完成进度
 * - 中部按截止时间分组，每组是一张带表头的卡片，条目之间用细线分隔
 * - 右侧日历与统计各自独立成卡，与主列表形成主次关系
 *
 * 交互规则保持不变：
 * - 未完成按截止日期分组；已完成单独一栏，按完成时间倒序
 * - 手动排序时可同组拖动；跨组拖动会改变分组语义，因此不允许
 */

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowUpDown,
  Inbox,
  ListTodo,
  Plus,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import type { TodoDraft, TodoItem } from "@shared/types";
import type { TranslationKey } from "@shared/i18n";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useLoad } from "../../hooks/useLoad";
import { usePersistentState } from "../../hooks/usePersistentState";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { Page, PageBody, PageHeader } from "../ui/Page";
import { Button } from "../ui/Button";
import { SearchInput } from "../ui/SearchInput";
import { Select } from "../ui/Select";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import { TodoComposer } from "./TodoComposer";
import { TodoCalendar } from "./TodoCalendar";
import { WeeklyReportDialog } from "./WeeklyReportDialog";
import { TodoEditorDialog } from "./TodoEditorDialog";
import { TodoRow, type DragPosition } from "./TodoRow";
import { TodoStats } from "./TodoStats";
import {
  collectTags,
  dueBucket,
  formatDateLabel,
  groupTodos,
  isOverdue,
  sortOptions,
  sortTodos,
  type DueBucket,
  type TodoFilter,
  type TodoSort,
} from "./todoUtils";
import { startOfDay, weekdayShort } from "@shared/time";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";

const VIEW_TAB_IDS: TodoFilter[] = ["pending", "all", "done"];

/** 分组表头左侧的状态点：逾期红、今天蓝，其余随文本层级递减 */
const GROUP_TONE: Record<DueBucket, string> = {
  overdue: "bg-error",
  today: "bg-accent",
  week: "bg-text-secondary",
  later: "bg-text-muted/60",
  none: "bg-text-muted/30",
};

export function TodosView() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const {
    data: todos,
    loading,
    error,
    reload,
    setData,
  } = useLoad(() => ipc.listTodos(), [] as TodoItem[]);

  const [filter, setFilter] = usePersistentState<TodoFilter>(
    "nova-todo-filter",
    "pending",
    {
      parse: (raw) =>
        raw === "all" || raw === "done" ? raw : "pending",
      serialize: (value) => value,
    },
  );
  const [sort, setSort] = useState<TodoSort>("manual");
  const [query, setQuery] = useState("");
  const [activeTags, setActiveTags] = useState<string[]>([]);
  /** 日历选中的日期（本地 0 点）；null 表示不按日期筛选 */
  const [selectedDate, setSelectedDate] = useState<number | null>(null);
  const [editing, setEditing] = useState<TodoItem | "new" | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: DragPosition;
  } | null>(null);

  const pendingCount = todos.reduce(
    (count, item) => count + (item.done ? 0 : 1),
    0,
  );
  const doneCount = todos.length - pendingCount;
  const overdueCount = todos.filter((item) => isOverdue(item)).length;
  const todayDueCount = todos.filter(
    (item) => !item.done && dueBucket(item.dueAt) === "today",
  ).length;
  const allTags = useMemo(() => collectTags(todos), [todos]);

  const now = Date.now();
  const todayStart = startOfDay(now);
  const anchor = selectedDate ?? now;
  const dateLabel = formatDateLabel(anchor, now, locale);
  const weekdayLabel = weekdayShort(anchor, locale);

  const dayTodos = useMemo(
    () =>
      selectedDate === null
        ? []
        : todos.filter(
            (item) =>
              item.dueAt !== null && startOfDay(item.dueAt) === selectedDate,
          ),
    [todos, selectedDate],
  );
  const dayPending = dayTodos.filter((item) => !item.done).length;
  const dayDone = dayTodos.length - dayPending;

  const meterDone = selectedDate !== null ? dayDone : doneCount;
  const meterTotal = selectedDate !== null ? dayTodos.length : todos.length;
  const progress =
    meterTotal === 0 ? 0 : Math.round((meterDone / meterTotal) * 100);
 const meterLabel =
    selectedDate !== null
      ? t("todos.meter.dayProgress")
      : t("todos.meter.totalProgress");

  const summary = (() => {
    if (selectedDate !== null) {
      return dayTodos.length === 0
        ? t("todos.summary.dayEmpty")
        : t("todos.summary.dayCounts", {
            pending: dayPending,
            done: dayDone,
          });
    }
    if (filter === "done") {
      return doneCount > 0
        ? t("todos.summary.doneCount", { count: doneCount })
        : t("todos.summary.doneEmpty");
    }
    if (pendingCount === 0) {
      return todos.length === 0
        ? t("todos.summary.emptyList")
        : t("todos.summary.allDone");
    }
    if (overdueCount > 0) {
      return t("todos.summary.overdue", {
        pending: pendingCount,
        overdue: overdueCount,
      });
    }
    if (todayDueCount > 0) {
      return t("todos.summary.todayDue", {
        pending: pendingCount,
        today: todayDueCount,
      });
    }
    return t("todos.summary.pending", { pending: pendingCount });
  })();

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return todos.filter((item) => {
      if (filter === "pending" && item.done) return false;
      if (filter === "done" && !item.done) return false;

      if (
        selectedDate !== null &&
        (item.dueAt === null || startOfDay(item.dueAt) !== selectedDate)
      ) {
        return false;
      }

      if (activeTags.length > 0) {
        const keys = item.tags.map((tag) => tag.toLowerCase());
        if (!activeTags.some((tag) => keys.includes(tag.toLowerCase()))) {
          return false;
        }
      }

      if (!keyword) return true;
      return [item.title, item.note, ...item.tags]
        .join("\n")
        .toLowerCase()
        .includes(keyword);
    });
  }, [todos, filter, query, activeTags, selectedDate]);

  const pendingGroups = useMemo(() => {
    if (filter === "done" || selectedDate !== null) return [];
    if (filter === "all") {
      // 「全部」里已完成条目沉到各分组末尾，避免和未完成条目交错
      const pendingItems = sortTodos(
        visible.filter((item) => !item.done),
        sort,
      );
      const doneItems = visible
        .filter((item) => item.done)
        .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
      return groupTodos([...pendingItems, ...doneItems], Date.now(), locale);
    }
    return groupTodos(sortTodos(visible, sort), Date.now(), locale);
  }, [visible, filter, sort, selectedDate, locale]);

  /** 选中某天时，左侧只渲染这一天的条目 */
  const dayList = useMemo(() => {
    if (selectedDate === null) return [];
    if (filter === "done") {
      return [...visible].sort(
        (a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0),
      );
    }
    if (filter === "all") {
      const pendingItems = sortTodos(
        visible.filter((item) => !item.done),
        sort,
      );
      const doneItems = visible
        .filter((item) => item.done)
        .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
      return [...pendingItems, ...doneItems];
    }
    return sortTodos(visible, sort);
  }, [selectedDate, visible, filter, sort]);

  const doneList = useMemo(
    () =>
      filter === "done"
        ? [...visible].sort(
            (a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0),
          )
        : [],
    [visible, filter],
  );

  const patchTodo = (updated: TodoItem) => {
    setData((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
  };

  const toggleTodo = async (todo: TodoItem) => {
    try {
      const updated = await ipc.toggleTodo(todo.id, !todo.done);
      if (updated) patchTodo(updated);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const removeTodo = async (todo: TodoItem) => {
    try {
      await ipc.deleteTodo(todo.id);
      setData((prev) => prev.filter((item) => item.id !== todo.id));
           toast.success(t("todos.toast.deleted"));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const clearCompleted = async () => {
    const confirmed = await confirmDialog({
      title: t("todos.clearConfirm.title", { count: doneCount }),
      message: t("todos.clearConfirm.message"),
      confirmLabel: t("todos.clearConfirm.confirm"),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      const count = await ipc.clearCompletedTodos();
      setData((prev) => prev.filter((item) => !item.done));
           toast.success(t("todos.toast.cleared", { count }));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const createFromComposer = async (draft: TodoDraft) => {
    const created = await ipc.createTodo(draft);
    setData((prev) => [created, ...prev]);
  };

  const submitEditing = async (draft: TodoDraft) => {
    if (editing === "new") {
      const created = await ipc.createTodo(draft);
      setData((prev) => [created, ...prev]);
      toast.success(t("todos.toast.created"));
    } else if (editing) {
      const updated = await ipc.updateTodo(editing.id, draft);
      if (updated) {
        patchTodo(updated);
        toast.success(t("todos.toast.saved"));
      }
    }
    setEditing(null);
  };

  const toggleTagFilter = (tag: string) => {
    setActiveTags((prev) =>
      prev.includes(tag)
        ? prev.filter((item) => item !== tag)
        : [...prev, tag],
    );
  };

  const resetDrag = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  /** 同组：日视图按具体日期，普通视图按截止时间分组 */
  const isSameGroup = (a: TodoItem, b: TodoItem) =>
    selectedDate !== null
      ? a.dueAt !== null &&
        b.dueAt !== null &&
        startOfDay(a.dueAt) === startOfDay(b.dueAt)
      : dueBucket(a.dueAt) === dueBucket(b.dueAt);

  const handleDragOver = (targetId: string, position: DragPosition) => {
    if (!draggingId || targetId === draggingId) return;
    const dragged = todos.find((item) => item.id === draggingId);
    const target = todos.find((item) => item.id === targetId);
    if (!dragged || !target || dragged.done || target.done) return;
    // 跨组拖动会改变分组语义，直接不显示落点
    if (!isSameGroup(dragged, target)) {
      setDropTarget(null);
      return;
    }
    setDropTarget((prev) =>
      prev && prev.id === targetId && prev.position === position
        ? prev
        : { id: targetId, position },
    );
  };

  const handleDrop = async (targetId: string, position: DragPosition) => {
    const draggedId = draggingId;
    resetDrag();
    if (!draggedId || draggedId === targetId || sort !== "manual") return;

    const dragged = todos.find((item) => item.id === draggedId);
    const target = todos.find((item) => item.id === targetId);
    if (!dragged || !target || dragged.done || target.done) return;

    if (!isSameGroup(dragged, target)) return;

    // 只重排同组内的 id；组与组之间的 sort_order 互不干扰
    const ids = sortTodos(
      todos.filter((item) => !item.done && isSameGroup(item, target)),
      "manual",
    ).map((item) => item.id);

    const from = ids.indexOf(draggedId);
    if (from < 0) return;
    ids.splice(from, 1);

    let to = ids.indexOf(targetId);
    if (to < 0) return;
    if (position === "after") to += 1;
    ids.splice(to, 0, draggedId);

    setData((prev) =>
      prev.map((item) => {
        const index = ids.indexOf(item.id);
        return index >= 0 ? { ...item, sortOrder: index } : item;
      }),
    );

    try {
      await ipc.reorderTodos(ids);
    } catch (err) {
      toast.error(toMessage(err), 5000);
      reload();
    }
  };

  /** 键盘替代拖拽：Alt+↑/↓ 在当前分组内移动一格（复用拖拽落点逻辑） */
  const moveTodoByKeyboard = (
    id: string,
    direction: "up" | "down",
  ) => {
    if (sort !== "manual") return;
    const todo = todos.find((item) => item.id === id);
    if (!todo || todo.done) return;
    const siblings = sortTodos(
      todos.filter((item) => !item.done && isSameGroup(item, todo)),
      "manual",
    );
    const index = siblings.findIndex((item) => item.id === id);
    if (index < 0) return;
    const target = siblings[direction === "up" ? index - 1 : index + 1];
    if (!target) return;
    // 借用拖拽落点：上移放到前一项之前，下移放到后一项之后
    setDraggingId(id);
    void handleDrop(
      target.id,
      direction === "up" ? "before" : "after",
    );
  };

  const renderRow = (todo: TodoItem, manualSort: boolean) => (
    <TodoRow
      key={todo.id}
      todo={todo}
      manualSort={manualSort}
      dragActive={manualSort && draggingId !== null}
      dragging={draggingId === todo.id}
      dropPosition={dropTarget?.id === todo.id ? dropTarget.position : null}
      hideDue={selectedDate !== null}
      onToggle={(item) => void toggleTodo(item)}
      onEdit={(item) => setEditing(item)}
      onDelete={(item) => void removeTodo(item)}
      onTagClick={toggleTagFilter}
      onDragStart={(id) => {
        setDraggingId(id);
        setDropTarget(null);
      }}
      onDragOver={handleDragOver}
      onDrop={(id, position) => void handleDrop(id, position)}
      onDragEnd={resetDrag}
      onMove={moveTodoByKeyboard}
    />
  );

  const tabCount = (id: TodoFilter) => {
    if (selectedDate !== null) {
      if (id === "pending") return dayPending;
      if (id === "done") return dayDone;
      return dayTodos.length;
    }
    return id === "pending"
      ? pendingCount
      : id === "done"
        ? doneCount
        : todos.length;
  };

  const emptyTitle = query.trim()
    ? t("todos.empty.searchTitle", { query: query.trim() })
    : activeTags.length > 0
      ? t("todos.empty.filteredTitle")
      : filter === "done"
        ? selectedDate !== null
          ? t("todos.empty.dayDoneTitle")
          : t("todos.empty.doneTitle")
        : selectedDate !== null
          ? t("todos.empty.dayTitle")
          : t("todos.empty.listTitle");
  const emptyHint =
    query.trim() || activeTags.length > 0
      ? t("todos.empty.filteredHint")
      : filter === "done"
        ? selectedDate !== null
          ? t("todos.empty.dayDoneHint")
          : t("todos.empty.doneHint")
        : selectedDate !== null
          ? t("todos.empty.dayHint")
          : t("todos.empty.listHint");

  return (
    <Page>
      <PageHeader
        title={t("todos.title")}
        hue="blue"
        icon={<ListTodo className="h-4 w-4" />}
        count={pendingCount}
        countSuffix={t("todos.countSuffix")}
        actions={
          <>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={t("todos.searchPlaceholder")}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={<Sparkles className="h-4 w-4" />}
              disabled={loading || todos.length === 0}
              onClick={() => setReportOpen(true)}
 title={t("todos.report.buttonTitle")}
            >
              {t("todos.report.button")}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => setEditing("new")}
            >
                            {t("todos.new")}
            </Button>
          </>
        }
      />

      <PageBody>
        <div className="mx-auto w-full max-w-[1120px]">
          <div className="grid grid-cols-1 gap-6 min-[1080px]:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0">
              {/* 概览：日期主视觉 + 摘要 + 进度 */}
              <section className="relative overflow-hidden rounded-xl border border-border bg-surface-2/40 p-4">
                <div className="relative flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <h2 className="ui-type-hero font-medium text-accent">
                        {dateLabel}
                      </h2>
                      <span className="ui-type-sub text-text-muted">
                        {weekdayLabel}
                      </span>
                      {selectedDate !== null && (
                        <button
                          type="button"
                          onClick={() => setSelectedDate(null)}
                          className="ui-type-sub text-accent transition-colors hover:text-accent-hover"
                        >
                           {t("todos.backToAll")}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 max-w-md ui-type-body text-text-secondary">
                      {summary}
                    </p>
                  </div>

                  {meterTotal > 0 && (
                    <div className="hidden w-44 shrink-0 sm:block">
                      <div className="flex items-baseline justify-between">
                        <span className="ui-type-sub text-text-muted">
                          {meterLabel}
                        </span>
                        <span className="ui-type-note font-medium tabular-nums text-text">
                          {progress}%
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-hover">
                        <div
                          className="h-full rounded-full bg-[var(--c-progress-fill)] transition-[width] duration-500 ease-out motion-reduce:transition-none"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <div className="mt-1.5 ui-type-sub tabular-nums text-text-muted">
 {t("todos.completedCount", {
                          done: meterDone,
                          total: meterTotal,
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* 视图切换与排序 */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                               <SegmentedTabs
                  options={VIEW_TAB_IDS.map((id) => ({
                    id,
                    label: t(`todos.filter.${id}` as TranslationKey),
                    count: tabCount(id),
                  }))}
                  value={filter}
                  onChange={setFilter}
                />

                <div className="flex items-center gap-2">
                  {filter === "done" ? (
                    doneCount > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => void clearCompleted()}
                      >
                        {t("todos.clearCompleted")}
                      </Button>
                    )
                  ) : (
                    <div className="ui-ring flex h-8 items-center gap-1.5 rounded-md bg-input-bg px-3">
                      <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                      <Select
                        value={sort}
                        onChange={(value) => setSort(value as TodoSort)}
                        options={sortOptions(locale)}
                        className="ui-type-note text-text-secondary"
                        minMenuWidth={160}
                        aria-label={t("todos.sortAria")}
                      />
                    </div>
                  )}
                </div>
              </div>

              {loading ? (
                               <LoadingState text={t("todos.loading")} />
              ) : error ? (
                <ErrorState message={error} onRetry={reload} />
              ) : (
                <>
                  {/* 添加行 */}
                  {filter !== "done" && (
                    <div className="mt-4">
                      <TodoComposer
                        suggestions={allTags}
                        defaultDueAt={selectedDate}
                        onCreate={createFromComposer}
                      />
                    </div>
                  )}

                  {/* 标签筛选 */}
                  {allTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 inline-flex items-center gap-1 ui-type-sub text-text-muted">
                        <Tag className="h-3 w-3" />
                        {t("todos.tagsLabel")}
                      </span>
                      {allTags.map((tag) => {
                        const active = activeTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleTagFilter(tag)}
                            className={`rounded-md border px-2 py-0.5 ui-type-sub transition-colors ${
                              active
                                ? "border-accent/30 bg-accent-soft font-medium text-accent"
                                : "border-border bg-transparent text-text-muted hover:text-text"
                            }`}
                          >
                            #{tag}
                          </button>
                        );
                      })}
                      {activeTags.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTags([])}
                          className="ml-1 ui-type-sub text-text-muted underline underline-offset-2 transition-colors hover:text-text"
                        >
                          {t("todos.clear")}
                        </button>
                      )}
                    </div>
                  )}

                  {visible.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-border bg-surface-2/40">
                      <EmptyState
                        icon={<Inbox />}
                        title={emptyTitle}
                        description={emptyHint}
                        action={
                          (query.trim() ||
                            activeTags.length > 0 ||
                            selectedDate !== null) && (
                            <div className="flex items-center justify-center gap-4">
                              {(query.trim() || activeTags.length > 0) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuery("");
                                    setActiveTags([]);
                                  }}
                                  className="ui-type-note text-accent hover:underline"
                                >
                                  {t("todos.clearFilters")}
                                </button>
                              )}
                              {selectedDate !== null && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedDate(null)}
                                  className="ui-type-note text-accent hover:underline"
                                >
                                  {t("todos.backToAll")}
                                </button>
                              )}
                            </div>
                          )
                        }
                      />
                    </div>
                  ) : selectedDate !== null ? (
                    <div className="mt-4">
                      <TodoGroupCard
                        label={
 selectedDate === todayStart
                            ? t("todos.date.today")
                            : weekdayLabel
                        }
                        tone="today"
                        count={dayList.length}
                      >
                        {dayList.map((todo) =>
                          renderRow(todo, sort === "manual"),
                        )}
                      </TodoGroupCard>
                    </div>
                  ) : filter === "done" ? (
                    <div className="mt-4">
                      <TodoGroupCard
                        label={t("todos.filter.done")}
                        tone="done"
                        count={doneCount}
                      >
                        {doneList.map((todo) => renderRow(todo, false))}
                      </TodoGroupCard>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {pendingGroups.map((group) => (
                        <TodoGroupCard
                          key={group.bucket}
                          label={group.label}
                          tone={group.bucket}
                          count={group.items.length}
                        >
                          {group.items.map((todo) =>
                            renderRow(todo, sort === "manual"),
                          )}
                        </TodoGroupCard>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <aside className="min-w-0 space-y-4">
              {!loading && !error && (
                <>
                  <TodoCalendar
                    todos={todos}
                    selectedDate={selectedDate}
                    onSelectDate={setSelectedDate}
                  />
                  <TodoStats todos={todos} />
                </>
              )}
            </aside>
          </div>
        </div>
      </PageBody>

      <TodoEditorDialog
        open={editing !== null}
        todo={editing === "new" ? null : editing}
        suggestions={allTags}
        defaultDueAt={selectedDate}
        onClose={() => setEditing(null)}
        onSubmit={submitEditing}
      />

      <WeeklyReportDialog
        open={reportOpen}
        todos={todos}
        onClose={() => setReportOpen(false)}
      />
    </Page>
  );
}

/**
 * 分组卡片：表头（状态点 / 名称 / 计数）+ 条目列表。
 * 条目之间由 ul 的 divide 画细线，最后一条不再多一条边。
 */
function TodoGroupCard({
  label,
  tone,
  count,
  children,
}: {
  label: string;
  tone: DueBucket | "done";
  count: number;
  children: ReactNode;
}) {
  const dot =
    tone === "done" ? "bg-success" : GROUP_TONE[tone as DueBucket];
  const labelTone =
    tone === "overdue"
      ? "text-error"
      : tone === "done"
        ? "text-success"
        : "text-text-secondary";

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface-2/40">
      <header className="flex items-center gap-2 border-b border-border/60 bg-surface-hover/35 px-4 py-2.5">
        <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        <h3 className={`ui-type-note font-medium ${labelTone}`}>{label}</h3>
        <span className="ui-type-sub tabular-nums text-text-muted">
          {count}
        </span>
      </header>
      <ul className="divide-y divide-border/50">{children}</ul>
    </section>
  );
}
