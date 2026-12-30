/**
 * 会话页左栏 — 按时间分组的会话列表
 *
 * 设计取舍：
 * - 不再展示「项目 → 会话」树。项目是会话的可选上下文（工作目录），
 *   在输入框旁按需绑定，而不是浏览会话的前置层级。
 * - 顶部「+」直接进入新会话态；首条消息时才真正落库，避免空会话堆积。
 * - 置顶会话固定在最上方的「置顶」组；其余按「今天 / 昨天 / 本周 / 更早」
 *   分组。每个分组标题可点击折叠，状态记在 localStorage。
 * - 每行给出标题、时间、消息数与绑定项目，让列表本身就能回答「这是哪次对话」。
 * - 置顶 / 重命名 / 分享 / 新建终端 / 多选 / 删除收进右键菜单；键盘可用
 *   菜单键或 Shift+F10 打开。行内不再有常驻操作按钮，标题因此能铺满整行。
 *   运行中不占正文：时间位替换为脉冲柱，第二行仍保持
 *   「项目 · 消息数 · 时间」的干净排版。
 * - 多选：右键「多选」进入选择态，点击行（Shift 连选）勾选，表头提供
 *   全选 / 批量删除 / 退出。批量删除复用单个删除的主进程流程，逐个中断
 *   运行并清理 CLI 数据，失败项保留在列表里。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  MENU_WIDTH,
  MenuItem,
  MenuPanel,
  MenuSeparator,
} from "../ui/Menu";
import { Input } from "../ui/Field";
import { TextButton } from "../ui/TextButton";
import { Checkbox } from "../ui/Checkbox";
import { IconAction } from "../ui/IconAction";
import {
  Check,
  ChevronRight,
  ListChecks,
  MessageSquare,
  PenLine,
  Plus,
  Pin,
  PinOff,
  Share2,
  SquareTerminal,
  Trash2,
  X,
} from "lucide-react";
import { parseJsonSafe } from "@shared/json";
import { useChatStore } from "../../stores/chat";
import { usePermissionPromptStore } from "../../stores/permissionPrompt";
import { useFileViewerStore } from "../../stores/fileViewer";
import { useTerminalStore } from "../../stores/terminal";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { translate, type Locale } from "@shared/i18n";
import { requestComposerFocus } from "../../lib/chat-events";
import { nextTerminalName } from "../terminal/terminal-name";
import { useContextMenu } from "../../hooks/useContextMenu";
import { usePersistentState } from "../../hooks/usePersistentState";
import { useStartNewSession } from "../../hooks/useStartNewSession";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { SearchInput } from "../ui/SearchInput";
import { IconButton } from "../ui/IconButton";
import { Collapsible } from "../ui/Collapsible";
import { ListPane } from "../ui/ListPane";
import { Spinner } from "../ui/Spinner";
import { Skeleton } from "../ui/Skeleton";
import type { Session } from "@shared/types";
import {
  DAY_MS,
  formatHm,
  startOfDay,
  startOfWeek,
} from "@shared/time";

/** 分组折叠状态：纯界面偏好，存 localStorage；不可用时退化为内存态 */
const COLLAPSED_KEY = "nova-session-groups-collapsed";

/** 每个分组默认渲染的行数；超出部分折叠到「显示更多」后面，避免大列表一次性全渲染 */
const GROUP_RENDER_STEP = 60;

/**
 * 行内时间。
 *
 * 分组已经写明「今天 / 昨天 / 本周」，行内再重复一遍没有信息量，
 * 因此这两组统一只显示 HH:mm；「更早」才需要完整日期。
 */
function sessionTimeLabel(
  ts: number,
  groupId: string,
  locale: Locale,
): string {
  if (groupId === "today" || groupId === "yesterday") return formatHm(ts);
  // 置顶组横跨所有时间：当天更新的仍显示时刻，其余显示日期
  if (groupId === "pinned" && startOfDay(ts) >= startOfDay(Date.now())) {
    return formatHm(ts);
  }
  return shortDate(ts, locale);
}

/** 组外时间：周三 / 11月3日 / 2025年11月3日 */
function shortDate(
  ts: number,
  locale: Locale,
  now = Date.now(),
): string {
  const date = new Date(ts);
  if (startOfDay(ts) >= startOfWeek(now)) {
    return translate(
      locale,
      `chat.weekday.${date.getDay()}` as `chat.weekday.${0 | 1 | 2 | 3 | 4 | 5 | 6}`,
    );
  }
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (date.getFullYear() === new Date(now).getFullYear()) {
    return translate(locale, "chat.session.date.withoutYear", { month, day });
  }
  return translate(locale, "chat.session.date.withYear", {
    year: date.getFullYear(),
    month,
    day,
  });
}

interface SessionGroup {
  id: string;
  label: string;
  items: Session[];
}

/**
 * 置顶组固定在最上方（按置顶时间倒序），其余按最近更新时间分组。
 * 置顶会话不再出现在时间组里，避免同一行同时出现在两个分组。
 */
function groupSessions(
  sessions: Session[],
  now = Date.now(),
  locale: Locale = "zh-CN",
): SessionGroup[] {
  const today = startOfDay(now);
  const weekStart = startOfWeek(now);

  const pinned = sessions
    .filter((session) => session.pinnedAt)
    .sort((a, b) => (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0));
  const groups: SessionGroup[] = pinned.length
    ? [
        {
          id: "pinned",
          label: translate(locale, "chat.session.group.pinned"),
          items: pinned,
        },
      ]
    : [];

  const timeGroups: SessionGroup[] = [
    {
      id: "today",
      label: translate(locale, "chat.session.group.today"),
      items: [],
    },
    {
      id: "yesterday",
      label: translate(locale, "chat.session.group.yesterday"),
      items: [],
    },
    {
      id: "week",
      label: translate(locale, "chat.session.group.week"),
      items: [],
    },
    {
      id: "earlier",
      label: translate(locale, "chat.session.group.earlier"),
      items: [],
    },
  ];

  for (const session of sessions
    .filter((item) => !item.pinnedAt)
    .sort((a, b) => b.updatedAt - a.updatedAt)) {
    const day = startOfDay(session.updatedAt);
    const bucket =
      day >= today
        ? timeGroups[0]
        : day >= today - DAY_MS
          ? timeGroups[1]
          : day >= weekStart
            ? timeGroups[2]
            : timeGroups[3];
    bucket.items.push(session);
  }

  return [
    ...groups,
    ...timeGroups.filter((group) => group.items.length > 0),
  ];
}

export function SessionListPanel({
  /** 窄屏覆盖层抽屉传入：在表头显示关闭按钮，选中 / 新建会话后自动收起 */
  onRequestClose,
}: {
  onRequestClose?: () => void;
} = {}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const allSessions = useChatStore((s) => s.sessions);
  // 群会话虽然也会进入 store（供群聊界面复用），但不出现在普通会话列表
  const sessions = useMemo(
    () => allSessions.filter((session) => session.source !== "group"),
    [allSessions],
  );
  const sessionsLoaded = useChatStore((s) => s.sessionsLoaded);
  const sessionsError = useChatStore((s) => s.sessionsError);
  const loadSessions = useChatStore((s) => s.loadSessions);
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  const streamingBySession = useChatStore((s) => s.streamingBySession);
  const queuedBySession = useChatStore((s) => s.queuedBySession);
  const permissionCountBySession = usePermissionPromptStore(
    (s) => s.countBySession,
  );
  const projects = useChatStore((s) => s.projects);
  // 逐项订阅 action：避免无 selector 的 useChatStore() 让整个面板
  // 在每次流式 token 到达时重渲染
  const selectSession = useChatStore((s) => s.selectSession);
  const deleteSession = useChatStore((s) => s.deleteSession);
  const deleteSessions = useChatStore((s) => s.deleteSessions);
  const renameSession = useChatStore((s) => s.renameSession);
  const pinSession = useChatStore((s) => s.pinSession);
  const openTerminal = useTerminalStore((s) => s.open);
  const terminals = useTerminalStore((s) => s.terminals);
  const activateCenterTab = useFileViewerStore((s) => s.activateTab);
  const startNewSession = useStartNewSession();

  /**
   * 新建会话 = 直接开始输入；窄屏抽屉里成功新建后顺手收起抽屉。
   * 完整流程与「+」入口收敛在 useStartNewSession。
   */
  const handleNewSession = () => {
    void startNewSession().then((started) => {
      if (started) onRequestClose?.();
    });
  };

  /** 会话搜索：按标题过滤（不区分大小写）；与分组折叠共用 visibleOrder */
  const [query, setQuery] = useState("");
  const filteredSessions = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return sessions;
    return sessions.filter((session) =>
      session.title.toLowerCase().includes(keyword),
    );
  }, [sessions, query]);
  const groups = useMemo(
    () => groupSessions(filteredSessions, Date.now(), locale),
    [filteredSessions, locale],
  );
  /** 各分组已展开的行数上限；搜索条件变化时重置，避免旧上限串到新结果 */
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    setVisibleCounts({});
  }, [query]);
  /** 实际要渲染到 DOM 的分组（每组的行数受上限约束） */
  const renderedGroups = useMemo(
    () =>
      groups.map((group) => {
        const limit = visibleCounts[group.id] ?? GROUP_RENDER_STEP;
        const visibleItems =
          group.items.length > limit
            ? group.items.slice(0, limit)
            : group.items;
        return {
          ...group,
          visibleItems,
          hiddenCount: group.items.length - visibleItems.length,
        };
      }),
    [groups, visibleCounts],
  );
  const showMoreInGroup = (groupId: string) => {
    setVisibleCounts((current) => ({
      ...current,
      [groupId]: (current[groupId] ?? GROUP_RENDER_STEP) + GROUP_RENDER_STEP,
    }));
  };
  /** 键盘导航的 roving 焦点：只有一行（或上次聚焦的那行）可 Tab 进入 */
  const [focusedSessionId, setFocusedSessionId] = useState<string | null>(null);
  const rowContainerRef = useRef<HTMLDivElement>(null);

  const [collapsedGroups, setCollapsedGroups] = usePersistentState<Set<string>>(
    COLLAPSED_KEY,
    () => new Set(),
    {
      parse: (raw) => {
        const parsed = parseJsonSafe<unknown>(raw, []);
        if (!Array.isArray(parsed)) return new Set();
        return new Set(
          parsed.filter((item): item is string => typeof item === "string"),
        );
      },
      serialize: (value) => JSON.stringify([...value]),
    },
  );

  /**
   * 多选态：null 表示普通浏览；Set 为空也仍是多选态（用户可能刚取消全选）。
   * 用 null / Set 区分「是否处于选择模式」，比单独一个 boolean 少一处同步。
   */
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** Shift 连选的锚点：上一次点过的行 */
  const selectionAnchorRef = useRef<string | null>(null);
  const selectionMode = selection !== null;

  /**
   * 可见行的顺序（已折叠的分组不参与）。
   * 只统计实际渲染出来的行：折叠组 / 被渲染上限隐藏的行不参与，
   * 避免 Shift 连选或「全选」静默选中看不见的会话。
   */
  const searching = query.trim().length > 0;
  const visibleOrder = useMemo(() => {
    const ids: string[] = [];
    for (const group of renderedGroups) {
      if (!searching && collapsedGroups.has(group.id)) continue;
      for (const item of group.visibleItems) ids.push(item.id);
    }
    return ids;
  }, [renderedGroups, collapsedGroups, searching]);

  /* 搜索或折叠后，把看不见的行移出选择集：批量删除不能删掉当前看不见的会话 */
  useEffect(() => {
    setSelection((current) => {
      if (!current) return current;
      const visible = new Set(visibleOrder);
      const next = new Set([...current].filter((id) => visible.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [visibleOrder]);
  /** 全选与 Shift 连选一样只覆盖当前可见的行（折叠组/被搜索过滤的不算） */
  const allSelected =
    visibleOrder.length > 0 &&
    selection !== null &&
    visibleOrder.every((id) => selection.has(id));
  /** roving tabindex 的当前停靠行：原本聚焦的行被过滤/删除后回退到首行 */
  const activeTabSessionId =
    focusedSessionId && visibleOrder.includes(focusedSessionId)
      ? focusedSessionId
      : (visibleOrder[0] ?? null);

  /** 外部删除（单删 / 其他入口）后，把已经不存在于列表里的 id 移出选择集 */
  useEffect(() => {
    setSelection((current) => {
      if (!current) return current;
      const alive = new Set(sessions.map((session) => session.id));
      const next = new Set([...current].filter((id) => alive.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [sessions]);

  /** Esc 退出多选；确认框打开着时交给它自己处理，避免一次按键关两层 */
  useEffect(() => {
    if (!selection) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      setSelection(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection]);

  const startSelection = (sessionId: string) => {
    setSelection((current) => {
      const next = new Set(current ?? []);
      next.add(sessionId);
      return next;
    });
    selectionAnchorRef.current = sessionId;
  };

  const exitSelection = () => {
    if (deleting) return;
    selectionAnchorRef.current = null;
    setSelection(null);
  };

  const toggleSelectAll = () => {
    if (!selection || deleting) return;
    // 只全选「当前可见」的行：折叠分组 / 被搜索过滤掉的会话不能被静默一起删掉
    setSelection(allSelected ? new Set() : new Set(visibleOrder));
  };

  const toggleSelected = (id: string, extend: boolean) => {
    if (deleting) return;
    setSelection((current) => {
      if (!current) return current;
      const next = new Set(current);

      // Shift 连选：从锚点到当前行整段选中（不取消已选项）
      if (extend && selectionAnchorRef.current) {
        const from = visibleOrder.indexOf(selectionAnchorRef.current);
        const to = visibleOrder.indexOf(id);
        if (from >= 0 && to >= 0) {
          for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) {
            next.add(visibleOrder[i]);
          }
          selectionAnchorRef.current = id;
          return next;
        }
      }

      if (next.has(id)) next.delete(id);
      else next.add(id);
      selectionAnchorRef.current = id;
      return next;
    });
  };

  /** 批量删除：确认后一次 IPC 删完；失败项保留选中状态，方便直接重试 */
  const requestBatchDelete = async () => {
    if (!selection || selection.size === 0 || deleting) return;
    const ids = [...selection];
    const count = ids.length;
    const confirmed = await confirmDialog({
      title: t("chat.session.batchDeleteTitle", { count }),
      message: t("chat.session.deleteIrreversible"),
      confirmLabel: t("chat.session.delete"),
      tone: "danger",
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      const deleted = await deleteSessions(ids);
      const deletedSet = new Set(deleted);
      const remaining = ids.filter((id) => !deletedSet.has(id));
      if (deleted.length > 0) {
        toast.success(t("chat.session.batchDeleted", { count: deleted.length }));
      }
      if (remaining.length > 0) {
        toast.error(
          t("chat.session.batchDeleteFailed", { count: remaining.length }),
          6000,
        );
        setSelection(new Set(remaining));
      } else {
        selectionAnchorRef.current = null;
        setSelection(null);
      }
    } catch (err) {
      toast.error(toMessage(err), 6000);
    } finally {
      setDeleting(false);
    }
  };

  const toggleGroup = (id: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** 置顶后会话会跳到「置顶」组：该组处于折叠态时自动展开，避免看起来像消失 */
  const togglePin = (session: Session) => {
    const pinning = !session.pinnedAt;
    if (pinning) {
      setCollapsedGroups((current) => {
        if (!current.has("pinned")) return current;
        const next = new Set(current);
        next.delete("pinned");
        return next;
      });
    }
    void pinSession(session.id, pinning).catch((err) => {
      toast.error(toMessage(err), 5000);
    });
  };

  /** 会话行键盘导航：↑↓ / Home / End 在可见行间移动焦点 */
  const handleRowKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== "ArrowDown" &&
      event.key !== "ArrowUp" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>("[data-session-row]");
    if (!row) return;
    const rows = Array.from(
      rowContainerRef.current?.querySelectorAll<HTMLElement>(
        "[data-session-row]",
      ) ?? [],
    );
    const current = rows.indexOf(row);
    if (current < 0) return;
    event.preventDefault();
    let next = current;
    if (event.key === "ArrowDown") next = Math.min(rows.length - 1, current + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, current - 1);
    else if (event.key === "Home") next = 0;
    else next = rows.length - 1;
    rows[next]?.focus();
  };

  /** 导出完整会话过程：原生另存为 + Markdown 转录 */
  const shareSession = async (session: Session) => {
    try {
      const path = await ipc.exportSession(session.id);
      if (path) toast.success(t("chat.session.exported", { path }), 5000);
    } catch (err) {
      toast.error(toMessage(err), 6000);
    }
  };

  /** 在会话工作目录里新建终端，并作为中心区域的新标签打开 */
  const openSessionTerminal = (session: Session) => {
    const id = openTerminal({
      workspaceId: session.projectId,
      cwd: session.cwd,
      name: nextTerminalName(terminals, t),
      forceNew: true,
    });
    activateCenterTab(id);
  };

  return (
    <ListPane
      title={
        selection
          ? t("chat.session.selectedCount", {
              selected: selection.size,
              total: sessions.length,
            })
          : t("chat.session.title")
      }
      count={selection ? undefined : sessions.length}
      action={
        <div className="flex items-center gap-0.5">
          {selection ? (
            <>
              {/*
               * 全选与行内复选框同一套控件：部分选中显示半选横杠，
               * 全选后再次点击即取消全选。
               */}
              <label
                title={
                  allSelected
                    ? t("chat.session.deselectAll")
                    : t("chat.session.selectAll")
                }
                className={`flex shrink-0 select-none items-center gap-1.5 px-1 py-1 ui-type-sub transition-colors ${
                  deleting
                    ? "cursor-not-allowed opacity-40"
                    : "cursor-pointer text-text-muted hover:text-text"
                }`}
              >
                <Checkbox
                  checked={allSelected}
                  indeterminate={!allSelected && selection.size > 0}
                  disabled={deleting}
                  onChange={toggleSelectAll}
                  aria-label={
                    allSelected
                      ? t("chat.session.deselectAll")
                      : t("chat.session.selectAll")
                  }
                />
                <span>{t("chat.session.selectAll")}</span>
              </label>
              <IconButton
                icon={
                  deleting ? (
                    <Spinner
                      label={t("chat.session.deleting")}
                      className="h-4 w-4"
                    />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )
                }
                label={t("chat.session.deleteSelected", {
                  count: selection.size,
                })}
                tone="danger"
                size="sm"
                disabled={selection.size === 0 || deleting}
                onClick={() => void requestBatchDelete()}
              />
              <IconButton
                icon={<X className="h-4 w-4" />}
                label={t("chat.session.exitSelection")}
                tone="muted"
                size="sm"
                disabled={deleting}
                onClick={exitSelection}
              />
            </>
          ) : (
            <IconButton
              icon={<Plus className="h-4 w-4" />}
              label={t("chat.session.newSession")}
              tone="accent"
              onClick={handleNewSession}
            />
          )}
          {onRequestClose && (
            <IconButton
              icon={<X className="h-4 w-4" />}
              label={t("chat.tabs.close")}
              tone="muted"
              size="sm"
              onClick={onRequestClose}
            />
          )}
        </div>
      }
      toolbar={
        sessions.length > 0 ? (
          <SearchInput
            widthClass="w-full"
            value={query}
            onChange={setQuery}
            placeholder={t("chat.session.searchPlaceholder")}
          />
        ) : undefined
      }
    >
      {sessions.length === 0 && !sessionsLoaded ? (
        <SessionListSkeleton />
      ) : sessions.length === 0 && sessionsError ? (
        <EmptyState
          size="compact"
          icon={<MessageSquare />}
          title={t("chat.session.loadFailed")}
          description={sessionsError}
          action={
            <Button
              size="sm"
              onClick={() => {
                void loadSessions().catch(() => {
                  // 失败原因已写入 sessionsError，由列表错误态展示
                });
              }}
            >
              {t("common.retry")}
            </Button>
          }
        />
      ) : sessions.length === 0 ? (
        <EmptyState
          size="compact"
          icon={<MessageSquare />}
          title={t("chat.session.emptyTitle")}
          description={t("chat.session.emptyDescription")}
        />
      ) : (
        <div
          ref={rowContainerRef}
          onKeyDown={handleRowKeyDown}
          className="space-y-0.5"
        >
          {filteredSessions.length === 0 ? (
            <EmptyState
              size="compact"
              icon={<MessageSquare />}
              title={t("chat.session.noMatchesTitle")}
              description={t("chat.session.noMatchesDescription", {
                query: query.trim(),
              })}
              action={
                <Button size="sm" onClick={() => setQuery("")}>
                  {t("chat.session.clearSearch")}
                </Button>
              }
            />
          ) : (
            renderedGroups.map((group) => {
              // 搜索时强制展开，避免命中结果被折叠分组藏起来
              const collapsed = !searching && collapsedGroups.has(group.id);
              // 折叠分组时也要能看出里面有没有在等授权 / 正在跑的会话
              const pendingCount = group.items.reduce(
                (sum, item) =>
                  sum + (permissionCountBySession[item.id] ?? 0),
                0,
              );
              const runningCount = group.items.filter(
                (item) => streamingBySession[item.id],
              ).length;
              return (
                <div key={group.id} className="pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!searching) toggleGroup(group.id);
                    }}
                    aria-expanded={!collapsed}
                    title={
                      collapsed
                        ? t("chat.session.expandGroup", { label: group.label })
                        : t("chat.session.collapseGroup", { label: group.label })
                    }
                    className="ui-group-seam group/header flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 pb-1 pt-1.5 text-left text-text-muted transition-colors hover:text-text"
                  >
                    <ChevronRight
                      className={`h-3 w-3 shrink-0 transition-transform ${
                        collapsed ? "" : "rotate-90"
                      }`}
                    />
                    <span className="ui-type-sub font-medium">
                      {group.label}
                    </span>
                    <span className="ui-count-badge">{group.items.length}</span>
                    {collapsed && pendingCount > 0 && (
                      <span className="ui-type-sub text-error">
                        {t("chat.session.pendingPermissionBadge", {
                          count: pendingCount,
                        })}
                      </span>
                    )}
                    {collapsed && runningCount > 0 && (
                      <span className="ui-type-sub text-accent">
                        {t("chat.session.runningBadge", { count: runningCount })}
                      </span>
                    )}
                  </button>
                  <Collapsible open={!collapsed}>
                    {/* 展开动画由 Collapsible 的高度过渡承担；不再叠 stagger，
                        否则每次展开都要等最长 280ms 的逐行延迟，列表会先空后满 */}
                    <div className="space-y-1">
                      {group.visibleItems.map((session) => (
                        <SessionRow
                          key={session.id}
                          group={group.id}
                          session={session}
                          projectName={
                            projects.find(
                              (project) => project.id === session.projectId,
                            )?.name
                          }
                          isActive={session.id === currentSessionId}
                          isStreaming={!!streamingBySession[session.id]}
                          queuedCount={
                            queuedBySession[session.id]?.length ?? 0
                          }
                          permissionCount={
                            permissionCountBySession[session.id] ?? 0
                          }
                          selectionMode={selectionMode}
                          selected={selection?.has(session.id) ?? false}
                          tabIndex={
                            session.id === activeTabSessionId ? 0 : -1
                          }
                          onFocus={() => setFocusedSessionId(session.id)}
                          onToggleSelected={toggleSelected}
                          onStartSelection={() => startSelection(session.id)}
                          onOpen={() => {
                            void selectSession(session.id);
                            // 点击会话即回到「对话」标签：否则文件预览 / 终端会盖住
                            // 输入框，焦点落在一个不可见的元素上。
                            activateCenterTab(null);
                            requestComposerFocus();
                            onRequestClose?.();
                          }}
                          onDelete={() => {
                            // 单删失败要明确告知，不能像批量删除那样静默保留
                            void deleteSession(session.id).catch((err) =>
                              toast.error(toMessage(err), 6000),
                            );
                          }}
                          onRename={(title) => {
                            void renameSession(session.id, title).catch(
                              (err) => {
                                toast.error(toMessage(err), 5000);
                              },
                            );
                          }}
                          onShare={() => void shareSession(session)}
                          onTogglePin={() => togglePin(session)}
                          onNewTerminal={() => openSessionTerminal(session)}
                        />
                      ))}
                      {group.hiddenCount > 0 && (
                        <TextButton
                          size="sm"
                          onClick={() => showMoreInGroup(group.id)}
                          className="w-full justify-start"
                        >
                          {t("chat.session.showMore", {
                            count: group.hiddenCount,
                          })}
                        </TextButton>
                      )}
                    </div>
                  </Collapsible>
                </div>
              );
            })
          )}
        </div>
      )}
    </ListPane>
  );
}

// ============================================================================
// 会话行：标题 + 时间 + 项目 / 消息数
// ============================================================================

function SessionRow({
  group,
  session,
  projectName,
  isActive,
  isStreaming,
  queuedCount,
  permissionCount,
  selectionMode,
  selected,
  tabIndex,
  onFocus,
  onToggleSelected,
  onStartSelection,
  onOpen,
  onDelete,
  onRename,
  onShare,
  onTogglePin,
  onNewTerminal,
}: {
  /** 所属分组：决定行内时间显示精度（组内不再重复「昨天」这类词） */
  group: string;
  session: Session;
  projectName?: string;
  isActive: boolean;
  isStreaming: boolean;
  /** 该会话暂存区里待发送的消息条数 */
  queuedCount: number;
  /** 该会话待回答的工具授权询问数量 */
  permissionCount: number;
  /** 是否处于多选态：行点击改为勾选，右键菜单收起 */
  selectionMode: boolean;
  selected: boolean;
  /** roving tabindex：只有当前停靠行是 0，其余为 -1 */
  tabIndex: number;
  onFocus: () => void;
  /** extend 为 true 时按 Shift 连选 */
  onToggleSelected: (id: string, extend: boolean) => void;
  /** 从右键菜单进入多选，并把当前行作为第一个选中项 */
  onStartSelection: () => void;
  onOpen: () => void;
  onDelete: () => void;
  onRename: (title: string) => void;
  /** 导出完整会话过程（Markdown） */
  onShare: () => void;
  /** 置顶 / 取消置顶 */
  onTogglePin: () => void;
  /** 在会话工作目录中打开终端 */
  onNewTerminal: () => void;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  /** Esc 取消时避免随后的 blur 又把内容提交出去 */
  const cancelEditRef = useRef(false);
  /** 菜单坐标（视口坐标）；null 表示关闭 */
  const {
    menu,
    open,
    close: closeMenu,
  } = useContextMenu<null>();

  const startEdit = () => {
    closeMenu();
    setEditTitle(session.title);
    setEditing(true);
  };

  /** 在视口坐标处打开菜单；坐标会被收拢到窗口内 */
  const openMenuAt = (x: number, y: number) => {
    open(null, x, y);
  };

  const requestDelete = async () => {
    closeMenu();
    const confirmed = await confirmDialog({
      title: t("chat.session.deleteTitle", { title: session.title }),
      message: t("chat.session.deleteIrreversible"),
      confirmLabel: t("chat.session.delete"),
      tone: "danger",
    });
    if (confirmed) onDelete();
  };

  const submitEdit = () => {
    const t = editTitle.trim();
    if (t && t !== session.title) onRename(t);
    setEditing(false);
  };

  /** 键盘确认 / 取消重命名后把焦点还给会话行，避免掉到 body */
  const finishEditFromKeyboard = (cancel: boolean) => {
    if (cancel) cancelEditRef.current = true;
    else submitEdit();
    setEditing(false);
    requestAnimationFrame(() => rowRef.current?.focus());
  };

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  if (editing) {
    return (
      <div
        className={`group flex min-h-13 items-center gap-2 rounded-lg px-3 py-2 ${
          isActive ? "ui-row-active" : ""
        }`}
      >
        <Input
          ref={inputRef}
          size="sm"
          autoFocus
          aria-label={t("chat.session.renameInputAria")}
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          onBlur={() => {
            // 点击别处即提交，避免一直停在编辑态；Esc 取消时不提交
            if (cancelEditRef.current) {
              cancelEditRef.current = false;
              return;
            }
            submitEdit();
          }}
          onKeyDown={(e) => {
            // 中文输入法选词的回车 / Esc 不能当确认 / 取消
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Enter") {
              e.preventDefault();
              finishEditFromKeyboard(false);
            } else if (e.key === "Escape") {
              e.preventDefault();
              finishEditFromKeyboard(true);
            }
          }}
          className="min-w-0 flex-1 rounded-md px-2 ui-type-body"
        />
        <IconAction
          icon={<Check className="h-3.5 w-3.5" />}
          label={t("chat.session.confirmRenameAria")}
          tone="success"
          onClick={submitEdit}
        />
      </div>
    );
  }

  const meta: string[] = [];
  if (projectName) meta.push(projectName);
  if (session.messageCount) {
    meta.push(t("chat.session.messageCount", { count: session.messageCount }));
  }

  const rowTone = selectionMode
    ? selected
      ? "bg-selected text-text"
      : "text-text-secondary hover:bg-surface-hover hover:text-text"
    : isActive
      ? "ui-row-active text-text"
      : "text-text-secondary hover:bg-surface-hover hover:text-text";

  return (
    <div
      ref={rowRef}
      role={selectionMode ? "checkbox" : "button"}
      tabIndex={tabIndex}
      data-session-row={session.id}
      onFocus={onFocus}
      aria-checked={selectionMode ? selected : undefined}
      aria-haspopup={selectionMode ? undefined : "menu"}
      aria-expanded={selectionMode ? undefined : Boolean(menu)}
      onClick={(event) => {
        // portal 渲染的菜单也会沿 React 树冒泡到这里：菜单里的点击不算“打开会话”
        if (!event.currentTarget.contains(event.target as Node)) return;
        // 多选态：点击行即勾选；Shift 在可见行之间连选
        if (selectionMode) {
          onToggleSelected(session.id, event.shiftKey);
          return;
        }
        onOpen();
      }}
      onContextMenu={(event) => {
        // 菜单本体通过 portal 渲染，事件仍会沿 React 树冒泡到这里：忽略它
        if (!event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopPropagation();
        // 多选态下不提供右键菜单：勾选与删除都在表头
        if (selectionMode) return;
        openMenuAt(event.clientX, event.clientY);
      }}
      onKeyDown={(e) => {
        // 只处理行自身获得焦点时的按键，避免菜单项 / 内部控件的按键被拦下
        if (e.target !== e.currentTarget) return;
        if (selectionMode) {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggleSelected(session.id, e.shiftKey);
          }
          return;
        }
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
          return;
        }
        // 键盘打开上下文菜单：菜单键或 Shift+F10，位置贴住行的右下角
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          openMenuAt(rect.right - MENU_WIDTH, rect.bottom + 4);
          return;
        }
        // 常用行操作快捷键：F2 重命名、Delete 删除
        if (e.key === "F2") {
          e.preventDefault();
          startEdit();
        } else if (e.key === "Delete") {
          e.preventDefault();
          void requestDelete();
        }
      }}
      className={`ui-cv-row ui-clickable relative flex min-h-13 items-center gap-2.5 rounded-lg px-3 py-2 [content-visibility:auto] [contain-intrinsic-size:auto_52px] ${rowTone}`}
    >
      {/* 多选态用复选框替代选中竖条；浏览态保留左侧细竖条，比整块变色更克制 */}
      {selectionMode ? (
        <Checkbox
          checked={selected}
          readOnly
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none"
        />
      ) : (
        <span
          aria-hidden
          className="ui-row-rail absolute left-0 top-1/2 h-5 w-indicator -translate-y-1/2 rounded-full"
        />
      )}

      <div className="min-w-0 flex-1">
        {/* 标题独占第一行并铺满整行宽度：行内没有常驻操作按钮，不需要预留右边距 */}
        <div
          className={`min-w-0 truncate ui-type-item ${
            isActive && !selectionMode ? "font-medium" : ""
          }`}
        >
          {session.title}
        </div>

        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 ui-type-sub text-text-muted">
          {permissionCount > 0 && (
            <span className="flex shrink-0 items-center gap-1.5 text-error">
              <span className="h-1.5 w-1.5 rounded-full bg-error" />
              {t("chat.session.waitingPermission")}
            </span>
          )}
          {queuedCount > 0 && (
            <span className="flex min-w-0 items-center gap-1.5">
              {permissionCount > 0 && (
                <span className="shrink-0 text-text-muted">·</span>
              )}
              <span className="shrink-0 text-accent">
                {t("chat.session.queuedCount", { count: queuedCount })}
              </span>
            </span>
          )}
          {meta.map((item, index) => (
            <span key={item} className="flex min-w-0 items-center gap-1.5">
              {(index > 0 || queuedCount > 0 || permissionCount > 0) && (
                <span className="shrink-0 text-text-muted">·</span>
              )}
              <span className="truncate">{item}</span>
            </span>
          ))}
          {isStreaming ? (
            <span
              role="status"
              aria-label={t("chat.session.runningLabel")}
              title={t("chat.session.runningLabel")}
              className="ui-running-pulse ml-auto flex h-2.5 shrink-0 items-end gap-[2px]"
            >
              <i aria-hidden />
              <i aria-hidden />
              <i aria-hidden />
            </span>
          ) : (
            <span className="ml-auto flex shrink-0 items-center tabular-nums">
              {sessionTimeLabel(session.updatedAt, group, locale)}
            </span>
          )}
        </div>
      </div>

      {/* 置顶 / 重命名 / 分享 / 终端 / 多选 / 删除统一收进右键菜单，保持列表清爽 */}
      {!selectionMode && menu && (
        <MenuPanel onClose={closeMenu}
          x={menu.x}
          y={menu.y}
        >
          <MenuItem
            icon={session.pinnedAt ? PinOff : Pin}
            label={
              session.pinnedAt
                ? t("chat.session.unpin")
                : t("chat.session.pin")
            }
            onClick={() => {
              closeMenu();
              onTogglePin();
            }}
          />
          <MenuItem icon={PenLine} label={t("chat.session.rename")} onClick={startEdit} />
          <MenuItem
            icon={Share2}
            label={t("chat.session.share")}
            onClick={() => {
              closeMenu();
              onShare();
            }}
          />
          <MenuItem
            icon={SquareTerminal}
            label={t("chat.tabs.newTerminal")}
            onClick={() => {
              closeMenu();
              onNewTerminal();
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={ListChecks}
            label={t("chat.session.multiSelect")}
            onClick={() => {
              closeMenu();
              onStartSelection();
            }}
          />
          <MenuItem
            icon={Trash2}
            label={t("chat.session.deleteSession")}
            danger
            onClick={requestDelete}
          />
        </MenuPanel>
      )}
    </div>
  );
}

/** 首屏加载占位：避免冷启动时先闪一下「还没有会话」 */
function SessionListSkeleton() {
  const t = useT();
  return (
    <div
      className="space-y-1.5 px-1 py-2"
      aria-label={t("chat.session.loadingAria")}
    >
      {[0, 1, 2, 3, 4].map((item) => (
               <Skeleton
          key={item}
          className="h-13 rounded-lg"
          style={{ animationDelay: `${item * 60}ms` }}
        />
      ))}
    </div>
  );
}
