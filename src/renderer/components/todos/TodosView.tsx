/**
 * 待办事项页
 *
 * 两栏工作台：
 * - 左侧是待办清单：日期主视觉 + 搜索 / 新建，筛选胶囊与日历视图，
 *   主体按截止日分组展示条目卡片；
 * - 右侧是可收起的周报侧栏：时间范围与文风配置、生成按钮、预览与导出。
 *
 * 交互规则：
 * - 未完成按截止日分组，同组内可手动拖动排序；跨组拖动会改变分组语义，因此不允许
 * - 已完成视图按完成日倒序分组
 * - 日历选中某天后只展示该日事项，筛选自动切回「全部」
 */

import { useMemo, useState } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import {
  CalendarDays,
  Inbox,
  ListTodo,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { TodoDraft, TodoItem } from "@shared/types";
import { startOfDay, weekdayShort } from "@shared/time";
import type { TranslationKey } from "@shared/i18n";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useLoad } from "../../hooks/useLoad";
import { usePersistentState } from "../../hooks/usePersistentState";
import { useIsNarrowViewport } from "../../hooks/useMediaQuery";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { Page } from "../ui/Page";
import { Button } from "../ui/Button";
import { SearchInput } from "../ui/SearchInput";
import { OptionChips } from "../ui/OptionChips";
import { IconAction } from "../ui/IconAction";
import { MenuItem, MenuPanel, MENU_WIDTH } from "../ui/Menu";
import { FLOATING_SURFACE_CLASS } from "../ui/floatingStyles";
import { cn } from "../../lib/cn";
import { TextButton } from "../ui/TextButton";
import { AccentIconTile, ACCENT_TONES } from "../ui/AccentSurface";
import { EmptyBlock, ErrorState, LoadingState } from "../ui/EmptyState";
import { TodoCalendar } from "./TodoCalendar";
import { WeeklyReportPanel } from "./WeeklyReportPanel";
import { TodoEditorDialog } from "./TodoEditorDialog";
import { TodoRow, type DragPosition } from "./TodoRow";
import {
  collectTags,
  filterTodos,
  formatDateLabel,
  groupTodos,
  sortManual,
  type TodoFilter,
} from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";

const FILTER_IDS: TodoFilter[] = ["all", "today", "week", "done"];

/** 两个条目是否属于同一个截止日分组（无日期同属一组） */
function sameDueDay(a: TodoItem, b: TodoItem): boolean {
  if (a.dueAt === null && b.dueAt === null) return true;
  if (a.dueAt === null || b.dueAt === null) return false;
  return startOfDay(a.dueAt) === startOfDay(b.dueAt);
}

function isValidFilter(value: string): value is TodoFilter {
  return FILTER_IDS.includes(value as TodoFilter);
}

interface RowMenuState {
  todo: TodoItem;
  x: number;
  y: number;
}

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
    "today",
    {
      parse: (raw) => (isValidFilter(raw) ? raw : "today"),
      serialize: (value) => value,
    },
  );
  const [reportOpen, setReportOpen] = usePersistentState(
    "nova-todo-report-open",
    true,
    {
      parse: (raw) => raw !== "false",
      serialize: (value) => (value ? "true" : "false"),
    },
  );
  /*
   * 窄屏下周报默认收起、按需以覆盖层打开：否则 320px 的侧栏会把待办行
   * 挤到只剩复选框与徽标。宽屏仍沿用持久化的展开偏好。
   */
  const isNarrow = useIsNarrowViewport();
  const [narrowReportOpen, setNarrowReportOpen] = useState(false);
  const showReport = isNarrow ? narrowReportOpen : reportOpen;
  const openReport = () =>
    isNarrow ? setNarrowReportOpen(true) : setReportOpen(true);
  const closeReport = () =>
    isNarrow ? setNarrowReportOpen(false) : setReportOpen(false);
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  /** 日历选中的日期（本地 0 点）；null 表示不按日期筛选 */
  const [selectedDate, setSelectedDate] = useState<number | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [editing, setEditing] = useState<TodoItem | "new" | null>(null);
  const [menu, setMenu] = useState<RowMenuState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: DragPosition;
  } | null>(null);

  const now = Date.now();
  const todayStart = startOfDay(now);
  const anchor = selectedDate ?? now;
  const dateLabel = formatDateLabel(anchor, now, locale);
  const weekdayLabel = weekdayShort(anchor, locale);

  const countScope = useMemo(
    () =>
      selectedDate === null
        ? todos
        : todos.filter(
            (item) =>
              item.dueAt !== null && startOfDay(item.dueAt) === selectedDate,
          ),
    [todos, selectedDate],
  );
  const pendingCount = countScope.reduce(
    (count, item) => count + (item.done ? 0 : 1),
    0,
  );
  const doneCount = countScope.length - pendingCount;

  const allTags = useMemo(() => collectTags(todos), [todos]);

  const visible = useMemo(
    () =>
      filterTodos(todos, {
        filter,
        query,
        activeTag,
        selectedDate,
        now: Date.now(),
      }),
    [todos, filter, query, activeTag, selectedDate],
  );

  const groups = useMemo(
    () => groupTodos(visible, filter, Date.now(), locale),
    [visible, filter, locale],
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
    const confirmed = await confirmDialog({
      title: t("todos.deleteConfirm.title"),
      message: t("todos.deleteConfirm.message"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await ipc.deleteTodo(todo.id);
      setData((prev) => prev.filter((item) => item.id !== todo.id));
      toast.success(t("todos.toast.deleted"));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const submitEditing = async (draft: TodoDraft) => {
    if (editing === "new") {
      const created = await ipc.createTodo(draft);
      setData((prev) => [created, ...prev]);
      toast.success(t("todos.toast.created"));
    } else if (editing) {
      const updated = await ipc.updateTodo(editing.id, draft);
      if (!updated) {
        // 让 TodoEditorDialog 捕获并提示，保持弹窗打开，避免编辑内容静默丢失
        throw new Error(t("common.recordGone"));
      }
      patchTodo(updated);
      toast.success(t("todos.toast.saved"));
    }
    setEditing(null);
  };

  const toggleTagFilter = (tag: string) => {
    setActiveTag((prev) =>
      prev !== null && prev.toLowerCase() === tag.toLowerCase() ? null : tag,
    );
  };

  const handleFilterChange = (id: string | number) => {
    if (!isValidFilter(String(id))) return;
    setFilter(String(id) as TodoFilter);
    setSelectedDate(null);
  };

  const handleSelectDate = (date: number | null) => {
    setSelectedDate(date);
    if (date !== null) setFilter("all");
    setCalendarOpen(false);
  };

  const openRowMenu = (todo: TodoItem, anchorEl: HTMLElement) => {
    const rect = anchorEl.getBoundingClientRect();
    setMenu({
      todo,
      x: Math.max(8, rect.right - MENU_WIDTH),
      y: rect.bottom + 4,
    });
  };

  const resetDrag = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleDragOver = (targetId: string, position: DragPosition) => {
    if (!draggingId || targetId === draggingId) return;
    const dragged = todos.find((item) => item.id === draggingId);
    const target = todos.find((item) => item.id === targetId);
    if (!dragged || !target || dragged.done || target.done) return;
    // 跨组拖动会改变分组语义，直接不显示落点
    if (!sameDueDay(dragged, target)) {
      setDropTarget(null);
      return;
    }
    setDropTarget((prev) =>
      prev && prev.id === targetId && prev.position === position
        ? prev
        : { id: targetId, position },
    );
  };

  const handleDrop = async (
    targetId: string,
    position: DragPosition,
    explicitDraggedId?: string,
  ) => {
    const draggedId = explicitDraggedId ?? draggingId;
    resetDrag();
    if (!draggedId || draggedId === targetId) return;

    const dragged = todos.find((item) => item.id === draggedId);
    const target = todos.find((item) => item.id === targetId);
    if (!dragged || !target || dragged.done || target.done) return;
    if (!sameDueDay(dragged, target)) return;

    // 只重排同组内的 id；组与组之间的 sort_order 互不干扰
    const ids = sortManual(
      todos.filter((item) => !item.done && sameDueDay(item, target)),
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
  const moveTodoByKeyboard = (id: string, direction: "up" | "down") => {
    const todo = todos.find((item) => item.id === id);
    if (!todo || todo.done) return;
    const siblings = sortManual(
      todos.filter((item) => !item.done && sameDueDay(item, todo)),
    );
    const index = siblings.findIndex((item) => item.id === id);
    if (index < 0) return;
    const target = siblings[direction === "up" ? index - 1 : index + 1];
    if (!target) return;
    setDraggingId(id);
    void handleDrop(target.id, direction === "up" ? "before" : "after", id);
  };

  const renderRow = (todo: TodoItem, manualSort: boolean) => (
    <TodoRow
      key={todo.id}
      todo={todo}
      manualSort={manualSort}
      dragActive={manualSort && draggingId !== null}
      dragging={draggingId === todo.id}
      dropPosition={dropTarget?.id === todo.id ? dropTarget.position : null}
      onToggle={(item) => void toggleTodo(item)}
      onOpenMenu={openRowMenu}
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

  const hasClearableFilters = query.trim() !== "" || activeTag !== null;
  const emptyTitle = query.trim()
    ? t("todos.empty.searchTitle", { query: query.trim() })
    : activeTag !== null
      ? t("todos.empty.filteredTitle")
      : filter === "done"
        ? t("todos.empty.doneTitle")
        : selectedDate !== null
          ? t("todos.empty.dayTitle")
          : todos.length === 0
            ? t("todos.empty.listTitle")
            : t("todos.empty.filteredTitle");
  const emptyHint = hasClearableFilters
    ? t("todos.empty.filteredHint")
    : filter === "done"
      ? t("todos.empty.doneHint")
      : t("todos.empty.createHint");

  return (
    <Page>
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* ========== 左：待办清单 ========== */}
        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-6 py-3.5">
            <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
              <AccentIconTile
                tone={ACCENT_TONES.accent}
                icon={ListTodo}
                className="h-9 w-9 rounded-lg"
                iconClassName="h-4 w-4"
              />
              <span className="shrink-0 ui-type-hero text-text">
                {dateLabel}
              </span>
              <span className="min-w-0 truncate ui-type-body text-text-muted">
                {t("todos.header.subtitle", {
                  weekday: weekdayLabel,
                  pending: pendingCount,
                  done: doneCount,
                })}
              </span>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <SearchInput
                widthClass="w-36 2xl:w-48"
                value={query}
                onChange={setQuery}
                placeholder={t("todos.searchPlaceholder")}
              />
              {!showReport && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Sparkles className="h-4 w-4" />}
                  disabled={loading || todos.length === 0}
                  onClick={() => openReport()}
                >
                  {t("todos.report.button")}
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setEditing("new")}
              >
                {t("todos.newTodo")}
              </Button>
            </div>
          </header>

          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-6 py-2.5">
            <OptionChips
              mode="single"
              variant="filter"
              className="gap-2"
              items={FILTER_IDS.map((id) => ({
                id,
                label: t(`todos.filter.${id}` as TranslationKey),
              }))}
              selected={filter}
              onSelect={handleFilterChange}
            />

            {activeTag !== null && (
              <span className="inline-flex h-7 items-center gap-0.5 rounded-full border border-accent/40 bg-accent-soft pl-3 pr-0.5 ui-type-note text-accent">
                <Tag className="mr-1 h-3 w-3 shrink-0" />
                #{activeTag}
                <IconAction
                  icon={<X className="h-3 w-3" />}
                  label={t("todos.clear")}
                  size="xs"
                  tone="plain"
                  onClick={() => setActiveTag(null)}
                  className="text-accent hover:bg-accent/15"
                />
              </span>
            )}

            {selectedDate !== null && (
              <span className="inline-flex h-7 items-center gap-0.5 rounded-full border border-accent/40 bg-accent-soft pl-3 pr-0.5 ui-type-note text-accent">
                <CalendarDays className="mr-1 h-3 w-3 shrink-0" />
                {formatDateLabel(selectedDate, now, locale)}
                <IconAction
                  icon={<X className="h-3 w-3" />}
                  label={t("todos.backToAll")}
                  size="xs"
                  tone="plain"
                  onClick={() => setSelectedDate(null)}
                  className="text-accent hover:bg-accent/15"
                />
              </span>
            )}

            <span className="ml-auto" />

            <PopoverPrimitive.Root
              open={calendarOpen}
              onOpenChange={setCalendarOpen}
            >
              <PopoverPrimitive.Trigger asChild>
                <TextButton
                  size="sm"
                  icon={<CalendarDays className="h-3.5 w-3.5" />}
                  className={
                    selectedDate !== null
                      ? "text-accent"
                      : undefined
                  }
                >
                  {t("todos.calendar.view")}
                </TextButton>
              </PopoverPrimitive.Trigger>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                  align="end"
                  sideOffset={8}
                  collisionPadding={8}
                  className={cn(FLOATING_SURFACE_CLASS, "p-4")}
                >
                  <TodoCalendar
                    todos={todos}
                    selectedDate={selectedDate}
                    onSelectDate={handleSelectDate}
                  />
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4 pt-3">
            {loading ? (
              <LoadingState text={t("todos.loading")} />
            ) : error ? (
              <ErrorState message={error} onRetry={reload} />
            ) : visible.length === 0 ? (
              <EmptyBlock
                className="mt-2"
                icon={<Inbox />}
                title={emptyTitle}
                description={emptyHint}
                action={
                  hasClearableFilters || selectedDate !== null ? (
                    <div className="flex items-center justify-center gap-2">
                      {hasClearableFilters && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setQuery("");
                            setActiveTag(null);
                          }}
                        >
                          {t("todos.clearFilters")}
                        </Button>
                      )}
                      {selectedDate !== null && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setSelectedDate(null)}
                        >
                          {t("todos.backToAll")}
                        </Button>
                      )}
                    </div>
                  ) : todos.length === 0 ? (
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Plus className="h-4 w-4" />}
                      onClick={() => setEditing("new")}
                    >
                      {t("todos.newTodo")}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {groups.map((group, index) => (
                  <section key={group.key}>
                    <h2
                      className={`ui-type-note font-semibold text-text-secondary ${
                        index === 0 ? "mb-2" : "mb-2 mt-4"
                      }`}
                    >
                      {group.label}
                    </h2>
                    <ul className="flex flex-col gap-1.5">
                      {group.items.map((todo) =>
                        renderRow(todo, filter !== "done"),
                      )}
                    </ul>
                  </section>
                ))}
                <p className="mt-4 flex items-start gap-2 px-1 ui-type-note text-text-muted">
                  <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{t("todos.note")}</span>
                </p>
              </>
            )}
          </div>
        </section>

        {/* ========== 右：周报侧栏 ========== */}
        {showReport && (
          <div
            className={
              isNarrow
                ? "absolute inset-y-0 right-0 z-30 flex bg-surface shadow-[var(--c-shadow)]"
                : "contents"
            }
          >
            <WeeklyReportPanel todos={todos} onClose={closeReport} />
          </div>
        )}
      </div>

      <TodoEditorDialog
        open={editing !== null}
        todo={editing === "new" ? null : editing}
        suggestions={allTags}
        defaultDueAt={selectedDate ?? todayStart}
        onClose={() => setEditing(null)}
        onSubmit={submitEditing}
      />

      {menu && (
        <MenuPanel
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
        >
          <MenuItem
            icon={Pencil}
            label={t("common.edit")}
            onClick={() => {
              const target = menu.todo;
              setMenu(null);
              setEditing(target);
            }}
          />
          <MenuItem
            icon={Trash2}
            label={t("common.delete")}
            danger
            onClick={() => {
              const target = menu.todo;
              setMenu(null);
              void removeTodo(target);
            }}
          />
        </MenuPanel>
      )}
    </Page>
  );
}
