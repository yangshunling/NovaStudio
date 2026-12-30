/**
 * 左侧导航栏 — 品牌 / 分组入口（工作台、自动化、资产、Agent）/ 设置
 *
 * 项目与会话列表已迁到「会话管理」页面（SessionListPanel），
 * 这里只保留全局功能入口；新建会话在会话列表右上角。
 *
 * 支持收起为图标模式：窗口窄于 1280px 时自动收起为 64px 图标栏，
 * 把宽度让给会话列表与对话区；手动收起偏好持久化，窄屏自动收起不写入。
 * 分组标题改为分割线，数量徽标改为小圆点，名称通过 hover title 提示。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useChatStore } from "../../stores/chat";
import { useFileViewerStore } from "../../stores/fileViewer";
import { ipc } from "../../lib/ipc";
import { requestComposerFocus } from "../../lib/chat-events";
import {
  refreshWorkflowRuns,
  registerWorkflowRunLoader,
} from "../../lib/workflow-run-sync";
import { hasUpdateNotice, useUpdaterStore } from "../../stores/updater";
import { toast } from "../../stores/toast";
import { usePermissionPromptStore } from "../../stores/permissionPrompt";
import { useMemoryStatusStore } from "../../stores/memoryStatus";
import { useIssueStore } from "../../stores/issues";
import { Spinner } from "../ui/Spinner";
import type { WorkflowRun } from "@shared/types";
import { IconButton } from "../ui/IconButton";
import { StatusDot } from "../ui/StatusDot";
import { Tooltip } from "../ui/Tooltip";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { t, useT } from "../../i18n";
import { usePersistentState } from "../../hooks/usePersistentState";
import { useIsNarrowViewport } from "../../hooks/useMediaQuery";
import {
  AlarmClock,
  Bot,
  Brain,
  ChartNoAxesCombined,
  Library,
  FolderKanban,
  ListChecks,
  ListTodo,
  MessageSquare,
  MessagesSquare,
  MessageSquareText,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Settings,
  Sparkles,
  Users,
  Waypoints,
} from "lucide-react";

/** 导航项字号 */
const FONT_BODY = "ui-type-item";
/** 收起状态持久化键 */
const COLLAPSED_KEY = "nova-sidebar-collapsed";
/** 侧栏宽度持久化键 */
const WIDTH_KEY = "nova-sidebar-width";
/** 默认宽度 */
const DEFAULT_WIDTH = 208;
/** 收起后的图标栏宽度（w-16） */
const COLLAPSED_WIDTH = 64;
/** 拖拽可调的展开宽度区间 */
const MIN_WIDTH = 168;
const MAX_WIDTH = 360;
/** 展开态拖到该宽度以下直接收起；收起态拖过该宽度重新展开 */
const COLLAPSE_WIDTH = 120;
const EXPAND_WIDTH = 140;

function clampSidebarWidth(width: number): number {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));
}

/** 收起时文字 / 控件的过渡：统一属性与时长，避免多处漂移 */
const COLLAPSE_TEXT =
  "overflow-hidden text-ellipsis whitespace-nowrap transition-[max-width,opacity] duration-[var(--c-motion-base)]";
const COLLAPSE_CONTROL =
  "overflow-hidden transition-[max-width,opacity] duration-[var(--c-motion-base)]";
const PAD_TRANSITION = "transition-[padding] duration-[var(--c-motion-base)]";

/** 收起 / 展开时可折叠内容的宽度上限与透明度 */
function collapseState(collapsed: boolean, expandedMax: string): string {
  return collapsed ? "max-w-0 opacity-0" : `${expandedMax} opacity-100`;
}


interface SidebarItemProps {
  icon: ReactNode;
  label: string;
  collapsed: boolean;
  active?: boolean;
  onClick: () => void;
  /** 展开时尾部内容（数量 / 运行状态） */
  trailing?: ReactNode;
  /** 收起时尾部的替代圆点；没有则不显示 */
  dot?: "accent" | "muted" | "error";
  /** 收起时 title / aria-label 里补充的说明 */
  hint?: string;
  /** 有任务正在运行时显示跳动的运行指示（展开为三柱脉冲，收起为呼吸圆点） */
  running?: boolean;
}

function SidebarItem({
  icon,
  label,
  collapsed,
  active = false,
  onClick,
  trailing,
  dot,
  hint,
  running = false,
}: SidebarItemProps) {
  const tr = useT();
  const accessibleLabel = hint ? tr("sidebar.accessibleLabel", { label, hint }) : label;
  return (
    /* 收起成图标栏后，名称只能靠提示：这里用自绘 Tooltip 取代原生 title */
    <Tooltip
      content={accessibleLabel}
      disabled={!collapsed}
      side={collapsed ? "right" : "top"}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={accessibleLabel}
        aria-current={active ? "page" : undefined}
        className={`ui-nav-item relative flex h-[34px] w-full items-center overflow-hidden rounded-lg ${FONT_BODY} ${
          collapsed ? "gap-0 px-4" : "gap-2.5 px-2"
        } ${
          active
            ? "ui-nav-item-active font-medium"
            : "text-text-secondary hover:bg-surface-hover hover:text-text"
        }`}
      >
        {/* 选中竖脉：常驻挂载，只过渡透明度与纵向缩放 */}
        <span aria-hidden className="ui-nav-rail" />
        {icon}
        {/* 标签常驻挂载：收起时用宽度 + 透明度过渡，避免文字瞬间消失、图标横跳 */}
        <span
          className={`min-w-0 flex-1 text-left ${COLLAPSE_TEXT} ${collapseState(collapsed, "max-w-full")}`}
        >
          {label}
        </span>
        {trailing && (
          <span
            className={`ml-auto shrink-0 ${COLLAPSE_CONTROL} ${collapseState(collapsed, "max-w-24")}`}
          >
            {trailing}
          </span>
        )}
        {running && !collapsed && (
          <span
            aria-hidden
            className="ui-running-pulse ml-auto flex h-2.5 shrink-0 items-end gap-[2px]"
          >
            <i />
            <i />
            <i />
          </span>
        )}
        {collapsed && (running || dot) && (
          <span
            aria-hidden
            className={`absolute right-2 top-1 rounded-full ${
              running && dot !== "error"
                ? "ui-breathe h-2 w-2 bg-accent"
                : dot === "accent"
                  ? "h-1.5 w-1.5 bg-accent"
                  : dot === "error"
                    ? "h-1.5 w-1.5 bg-error"
                    : "h-1.5 w-1.5 bg-text-muted"
            }`}
          />
        )}
      </button>
    </Tooltip>
  );
}

interface SidebarGroupProps {
  label: string;
  color: string;
  collapsed: boolean;
  /** 第一组紧贴头部，不再额外画分割线 */
  first?: boolean;
}

function SidebarGroup({
  label,
  color,
  collapsed,
  first = false,
}: SidebarGroupProps) {
  /*
   * 分组标题不整块换 DOM：收起时标题本身用高度 + 透明度收起，
   * 分组之间的分割线同时淡入。否则 4 组标题会在收起的瞬间一起塌掉，
   * 宽度动画还没走完，列表已经整体上移了一截。
   */
  return (
    <div
      className={`px-3 ${PAD_TRANSITION} ${
        collapsed
          ? "pt-2"
          : first
            ? /* 第一组上方没有上一组的内容，单独补足与组间一致的 24px 呼吸 */
              "pb-1 pt-3"
            : "pb-1 pt-2.5"
      }`}
    >
      {collapsed && !first && (
        <div className="mx-auto h-px w-8 bg-border" />
      )}
      <span
        className={`ui-nav-group-label overflow-hidden px-1 ui-type-sub font-medium text-text-muted transition-[max-height,opacity] duration-[var(--c-motion-base)] ${
          collapsed ? "max-h-0 opacity-0" : "max-h-5 opacity-100"
        }`}
      >
        <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${color}`} />
        {label}
        {/* 分组发丝线：把标题的节奏延伸到边缘，收起时随标题一起隐藏 */}
        <span aria-hidden className="ui-nav-group-rule" />
      </span>
    </div>
  );
}

export function Sidebar({
  /** Windows 的状态栏已展示品牌标语，侧栏头部只保留收起按钮，避免重复 */
  brandInTitleBar = false,
}: {
  brandInTitleBar?: boolean;
}) {
  const viewMode = useChatStore((s) => s.viewMode);
  const setViewMode = useChatStore((s) => s.setViewMode);
  const setShowSettings = useChatStore((s) => s.setShowSettings);
  const showSettings = useChatStore((s) => s.showSettings);
  const memoryBuilding = useMemoryStatusStore((s) => s.building);
  const updateNotice = useUpdaterStore((s) => hasUpdateNotice(s.state));
  /** 任意会话待处理的工具授权总数：即使会话分组折叠 / 不在当前会话也能看到 */
  const pendingPermissions = usePermissionPromptStore((s) =>
    Object.values(s.countBySession).reduce((sum, count) => sum + count, 0),
  );
  /** 正在工作的群组数量：群聊切到别的页面仍在后台运行，菜单上也要有运行指示 */
  const runningGroupCount = useChatStore((s) => {
    let count = 0;
    for (const session of s.sessions) {
      if (session.source === "group" && s.streamingBySession[session.id]) {
        count += 1;
      }
    }
    return count;
  });
  /** 正在执行的 Issue 数量：切到别的页面后仍在后台跑，菜单上也要有运行指示 */
  const runningIssueCount = useIssueStore((s) => {
    let count = 0;
    for (const issue of s.issues) {
      if (issue.status === "running") count += 1;
    }
    return count;
  });
  /** 正在运行的普通会话数量（不含数字团队群聊），同样在侧栏「会话管理」上显示运行指示 */
  const runningSessionCount = useChatStore((s) => {
    let count = 0;
    for (const session of s.sessions) {
      if (session.source !== "group" && s.streamingBySession[session.id]) {
        count += 1;
      }
    }
    return count;
  });

  /*
   * 收起状态分两层：
   * - manualCollapsed：用户手动收起 / 展开，持久化到 localStorage；
   * - 窄屏自动收起（< 1280px）：由视口派生，不写入持久化偏好；窄屏下
   *   点击展开按钮或向右拖拽是本次临时展开，窗口拉宽后回到手动偏好。
   */
  const [manualCollapsed, setManualCollapsed] = usePersistentState(
    COLLAPSED_KEY,
    false,
    {
      parse: (raw) => raw === "1",
      serialize: (value) => (value ? "1" : "0"),
    },
  );
  const isNarrow = useIsNarrowViewport();
  const [narrowExpanded, setNarrowExpanded] = useState(false);
  useEffect(() => {
    if (!isNarrow) setNarrowExpanded(false);
  }, [isNarrow]);
  const collapsed = isNarrow ? !narrowExpanded : manualCollapsed;

  /* 侧栏展开宽度：持久化，支持拖动右缘调整 */
  const [width, setWidth] = usePersistentState(WIDTH_KEY, DEFAULT_WIDTH, {
    parse: (raw) => {
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? clampSidebarWidth(parsed) : DEFAULT_WIDTH;
    },
    serialize: (value) => String(clampSidebarWidth(value)),
  });
  const [resizing, setResizing] = useState(false);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const dragWidthRef = useRef<number | null>(null);

  /** 拖拽 / 按钮共用的收起写回：窄屏写临时展开态，宽屏写持久化偏好 */
  const setCollapsed = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const nextCollapsed =
        typeof next === "function" ? next(collapsedRef.current) : next;
      if (isNarrow) setNarrowExpanded(!nextCollapsed);
      else setManualCollapsed(nextCollapsed);
    },
    [isNarrow, setManualCollapsed],
  );
  const toggleCollapsed = () => setCollapsed((prev) => !prev);

  const startResizing = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragWidthRef.current = null;
    setResizing(true);
  };

  useEffect(() => {
    if (!resizing) return;
    const left = asideRef.current?.getBoundingClientRect().left ?? 0;
    let isCollapsed = collapsedRef.current;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (event: PointerEvent) => {
      const raw = event.clientX - left;
      if (isCollapsed) {
        if (raw < EXPAND_WIDTH) return;
        isCollapsed = false;
        setCollapsed(false);
        const next = clampSidebarWidth(raw);
        dragWidthRef.current = next;
        setDragWidth(next);
        return;
      }
      if (raw < COLLAPSE_WIDTH) {
        isCollapsed = true;
        setCollapsed(true);
        dragWidthRef.current = null;
        setDragWidth(null);
        return;
      }
      const next = clampSidebarWidth(raw);
      dragWidthRef.current = next;
      setDragWidth(next);
    };

    const finish = () => {
      if (dragWidthRef.current !== null) {
        setWidth(dragWidthRef.current);
        dragWidthRef.current = null;
      }
      setDragWidth(null);
      setResizing(false);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("blur", finish);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", finish);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
    };
  }, [resizing, setCollapsed, setWidth]);

  /*
   * 全局活跃运行提示。
   * 工作流/触发器页面按需挂载，切走后就收不到运行事件；侧栏常驻，
   * 在这里维护一份活跃运行快照，至少保证“正在跑 / 等待审核”不会被藏起来。
   */
  const [activeRuns, setActiveRuns] = useState<WorkflowRun[]>([]);
  const activeRunsRef = useRef<WorkflowRun[]>([]);
  activeRunsRef.current = activeRuns;
  const knownAwaiting = useRef<Set<string> | null>(null);
  /** 刷新失败只提示一次：否则 3 秒一次的轮询会不断刷屏 */
  const errorReported = useRef(false);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const runs = await ipc.listActiveWorkflowRuns();
        if (!alive) return;
        setActiveRuns(runs);
        errorReported.current = false;

        const awaiting = new Set(
          runs
            .filter((run) => run.status === "awaiting_approval")
            .map((run) => run.id),
        );
        if (knownAwaiting.current === null) {
          knownAwaiting.current = awaiting;
        } else {
          const hasNew = [...awaiting].some(
            (id) => !knownAwaiting.current!.has(id),
          );
          const firstAwaiting = runs.find(
            (run) =>
              run.status === "awaiting_approval" &&
              !knownAwaiting.current!.has(run.id),
          );
          knownAwaiting.current = awaiting;
          if (hasNew) {
            // 多个实例可能同时待审核，提示里带上实例标识，避免分不清是谁
            toast.info(
              firstAwaiting
                ? firstAwaiting.label
                  ? t("sidebar.toast.workflowAwaiting", {
                      name: firstAwaiting.workflowName,
                      label: ` · ${firstAwaiting.label}`,
                    })
                  : t("sidebar.toast.workflowAwaitingPlain", {
                      name: firstAwaiting.workflowName,
                    })
                : t("sidebar.toast.anyWorkflowAwaiting"),
            );
          }
        }
      } catch {
        // 状态刷新失败不能静默：用户会以为没有运行中的工作流
        if (!errorReported.current) {
          errorReported.current = true;
          toast.error(t("sidebar.toast.workflowRefreshFailed"), 5000);
        }
      }
    };

    // 推送订阅与兜底轮询统一由 workflow-run-sync 持有，这里只登记刷新器
    const off = registerWorkflowRunLoader({
      run: load,
      isActive: () => activeRunsRef.current.length > 0,
    });
    void refreshWorkflowRuns();

    return () => {
      alive = false;
      off();
    };
  }, []);

  /* 待办未完成数量：进入应用时拉一次，之后由主进程推送更新 */
  const [pendingTodos, setPendingTodos] = useState(0);

  useEffect(() => {
    let alive = true;
    ipc
      .listTodos()
      .then((items) => {
        if (alive) setPendingTodos(items.filter((item) => !item.done).length);
      })
      .catch(() => {
        // 角标失败不影响导航
      });
    return () => {
      alive = false;
    };
  }, []);

  useIpcSubscription("todos:changed", ({ pending }) =>
    setPendingTodos(pending),
  );

  const awaitingCount = activeRuns.filter(
    (run) => run.status === "awaiting_approval",
  ).length;

  const navPad = collapsed ? "px-2" : "px-2.5";
  const tr = useT();
  const sessionsHint =
    [
      pendingPermissions > 0
        ? tr("sidebar.hints.toolPermissions", { count: pendingPermissions })
        : null,
      runningSessionCount > 0
        ? tr("sidebar.hints.sessionsRunning", { count: runningSessionCount })
        : null,
    ]
      .filter(Boolean)
      .join(" · ") || undefined;
  const runHint =
    activeRuns.length === 0
      ? undefined
      : awaitingCount > 0
        ? tr("sidebar.hints.awaitingReview", { count: awaitingCount })
        : tr("sidebar.hints.running", { count: activeRuns.length });

  const renderedWidth = collapsed
    ? COLLAPSED_WIDTH
    : (dragWidth ?? width);

  return (
    <aside
      ref={asideRef}
      style={{ width: renderedWidth }}
      className={`ui-sidebar relative flex h-full shrink-0 flex-col border-r-0 ${
        resizing ? "" : "transition-[width] duration-[var(--c-motion-base)]"
      }`}
    >
      {/*
        头部：品牌标语 + 收起 / 展开按钮。
        Windows 的状态栏已经承载品牌，这一整行不再渲染，把高度让给导航区；
        收起 / 展开按钮移到下方设置入口旁（见底部）。
      */}
      {!brandInTitleBar && (
        <div
          className={`relative z-30 flex h-[var(--c-layout-header)] shrink-0 items-center justify-between overflow-hidden border-b border-border transition-[padding,gap] duration-[var(--c-motion-base)] ${
            collapsed ? "gap-0 px-4" : "gap-2 px-4"
          }`}
        >
          <div
            className={`min-w-0 ui-type-wordmark text-text-muted ${COLLAPSE_TEXT} ${collapseState(collapsed, "max-w-full")}`}
          >
            <span className="font-normal">Work is</span>{" "}
            <span className="font-bold text-accent">Agentic</span>
          </div>
          <IconButton
            icon={
              collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )
            }
            label={
              collapsed
                ? tr("sidebar.toggle.expand")
                : tr("sidebar.toggle.collapse")
            }
            size="xs"
            tone="muted"
            aria-expanded={!collapsed}
            onClick={toggleCollapsed}
          />
        </div>
      )}

      {/* 导航区：窗口较矮时可滚动，保证底部设置入口始终可见 */}
      <div
        className={`min-h-0 flex-1 overflow-y-auto ${
          collapsed ? "ui-scroll-hidden" : ""
        }`}
      >
        {/* 个人分组：日常直接使用的对话与工作入口 */}
        <SidebarGroup
          label={tr("sidebar.groups.workbench")}
          color="bg-hue-amber"
          collapsed={collapsed}
          first
        />
        <div
          className={`space-y-0.5 pb-1.5 ${PAD_TRANSITION} ${navPad}`}
        >
          <SidebarItem
            icon={<MessageSquare className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.sessions")}
            collapsed={collapsed}
            active={viewMode === "chat"}
            onClick={() => {
              // 点「会话管理」就是为了输入：切回会话页后把焦点交给输入框
              void (async () => {
                await setViewMode("chat");
                // 切页可能因未保存确认被取消，只有确实停在会话页才聚焦
                if (useChatStore.getState().viewMode !== "chat") return;
                // 如果中心区正停在文件 / 终端标签，先切回「对话」标签
                useFileViewerStore.getState().activateTab(null);
                requestComposerFocus();
              })();
            }}
            running={runningSessionCount > 0}
            dot={
              pendingPermissions > 0
                ? "error"
                : runningSessionCount > 0
                  ? "accent"
                  : undefined
            }
            hint={sessionsHint}
            trailing={
              pendingPermissions > 0 ? (
                <span className="ui-count-badge bg-error-bg text-error">
                  {pendingPermissions}
                </span>
              ) : null
            }
          />
          <SidebarItem
            icon={<ListTodo className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.todos")}
            collapsed={collapsed}
            active={viewMode === "todos"}
            onClick={() => setViewMode("todos")}
            dot={pendingTodos > 0 ? "accent" : undefined}
            hint={
              pendingTodos > 0
                ? tr("sidebar.hints.todosPending", { count: pendingTodos })
                : undefined
            }
            trailing={
              pendingTodos > 0 ? (
                <span className="ui-count-badge" data-tone="accent">
                  {pendingTodos}
                </span>
              ) : null
            }
          />
        </div>

        {/* 组织分组：员工、团队与组织结构互相联动 */}
        <SidebarGroup
          label={tr("sidebar.groups.org")}
          color="bg-hue-teal"
          collapsed={collapsed}
        />
        <div
          className={`space-y-0.5 pb-1.5 ${PAD_TRANSITION} ${navPad}`}
        >
          <SidebarItem
            icon={<Users className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.employees")}
            collapsed={collapsed}
            active={viewMode === "employees"}
            onClick={() => setViewMode("employees")}
          />
          <SidebarItem
            icon={<MessagesSquare className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.groups")}
            collapsed={collapsed}
            active={viewMode === "groups"}
            onClick={() => {
              // 与「会话管理」一致：切回群聊后直接落到输入框
              void (async () => {
                await setViewMode("groups");
                if (useChatStore.getState().viewMode !== "groups") return;
                useFileViewerStore.getState().activateTab(null);
                requestComposerFocus();
              })();
            }}
            running={runningGroupCount > 0}
            hint={
              runningGroupCount > 0
                ? tr("sidebar.hints.groupsRunning", {
                    count: runningGroupCount,
                  })
                : undefined
            }
          />
          <SidebarItem
            icon={<Network className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.organization")}
            collapsed={collapsed}
            active={viewMode === "organization"}
            onClick={() => setViewMode("organization")}
          />
        </div>

        {/* 自动化分组：编排与无人值守执行 */}
        <SidebarGroup
          label={tr("sidebar.groups.orchestration")}
          color="bg-accent"
          collapsed={collapsed}
        />
        <div
          className={`space-y-0.5 pb-1.5 ${PAD_TRANSITION} ${navPad}`}
        >
          <SidebarItem
            icon={<ListChecks className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.issues")}
            collapsed={collapsed}
            active={viewMode === "issues"}
            onClick={() => setViewMode("issues")}
            running={runningIssueCount > 0}
            hint={
              runningIssueCount > 0
                ? tr("sidebar.hints.issuesRunning", {
                    count: runningIssueCount,
                  })
                : undefined
            }
          />
          <SidebarItem
            icon={<Waypoints className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.workflows")}
            collapsed={collapsed}
            active={viewMode === "workflow"}
            onClick={() => setViewMode("workflow")}
            dot={
              activeRuns.length > 0
                ? awaitingCount > 0
                  ? "accent"
                  : "muted"
                : undefined
            }
            hint={runHint}
            trailing={
              activeRuns.length > 0 ? (
                <span
                  className="ui-count-badge"
                  data-tone={awaitingCount > 0 ? "accent" : "muted"}
                >
                  {awaitingCount > 0
                    ? tr("sidebar.badge.awaiting", { count: awaitingCount })
                    : tr("sidebar.badge.running", {
                        count: activeRuns.length,
                      })}
                </span>
              ) : null
            }
          />
          <SidebarItem
            icon={<AlarmClock className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.triggers")}
            collapsed={collapsed}
            active={viewMode === "triggers"}
            onClick={() => setViewMode("triggers")}
          />
        </div>

        {/* 资产分组：可复用的能力，供组织分组里的数字员工拼装使用 */}
        <SidebarGroup
          label={tr("sidebar.groups.assets")}
          color="bg-hue-moss"
          collapsed={collapsed}
        />
        <div
          className={`space-y-0.5 pb-1.5 ${PAD_TRANSITION} ${navPad}`}
        >
          <SidebarItem
            icon={<FolderKanban className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.workspaces")}
            collapsed={collapsed}
            active={viewMode === "workspaces"}
            onClick={() => setViewMode("workspaces")}
          />
          <SidebarItem
            icon={<Plug className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.mcp")}
            collapsed={collapsed}
            active={viewMode === "mcp"}
            onClick={() => setViewMode("mcp")}
          />
          <SidebarItem
            icon={<Sparkles className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.skills")}
            collapsed={collapsed}
            active={viewMode === "skills"}
            onClick={() => setViewMode("skills")}
          />
          <SidebarItem
            icon={<MessageSquareText className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.prompts")}
            collapsed={collapsed}
            active={viewMode === "prompts"}
            onClick={() => setViewMode("prompts")}
          />
          <SidebarItem
            icon={<Library className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.knowledge")}
            collapsed={collapsed}
            active={viewMode === "knowledge"}
            onClick={() => setViewMode("knowledge")}
          />
        </div>

        {/* Agent 分组：Agent 自身的配置、记忆与用量 */}
        <SidebarGroup
          label={tr("sidebar.groups.agent")}
          color="bg-hue-sky"
          collapsed={collapsed}
        />
        <div
          className={`space-y-0.5 pb-1.5 ${PAD_TRANSITION} ${navPad}`}
        >
          <SidebarItem
            icon={
              memoryBuilding ? (
                <Spinner className="h-4 w-4 shrink-0 text-accent" />
              ) : (
                <Brain className="h-4 w-4 shrink-0" />
              )
            }
            label={tr("sidebar.items.memory")}
            collapsed={collapsed}
            active={viewMode === "memory"}
            onClick={() => setViewMode("memory")}
            dot={memoryBuilding ? "accent" : undefined}
            hint={memoryBuilding ? tr("memory.building") : undefined}
            trailing={
              memoryBuilding ? (
                <span className="inline-flex items-center gap-1 ui-type-note text-accent">
                  <StatusDot status="streaming" size="xs" />
                  {tr("memory.building.short")}
                </span>
              ) : null
            }
          />
          <SidebarItem
            icon={<ChartNoAxesCombined className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.usage")}
            collapsed={collapsed}
            active={viewMode === "usage"}
            onClick={() => setViewMode("usage")}
          />
          <SidebarItem
            icon={<Bot className="h-4 w-4 shrink-0" />}
            label={tr("sidebar.items.agents")}
            collapsed={collapsed}
            active={viewMode === "agents"}
            onClick={() => setViewMode("agents")}
          />
        </div>
      </div>

      {/* 底部：设置入口；Windows 上收起 / 展开按钮也放在这里，避免再占顶部一行 */}
      <div
        className={`relative flex shrink-0 gap-1 border-t border-border ${
          collapsed ? "flex-col-reverse items-center p-2" : "items-center p-2"
        }`}
      >
        <div className={collapsed ? "w-full" : "min-w-0 flex-1"}>
          <Tooltip
            content={
              updateNotice
                ? tr("sidebar.bottom.settingsUpdate")
                : tr("sidebar.bottom.settings")
            }
            disabled={!collapsed}
            side={collapsed ? "right" : "top"}
          >
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-expanded={showSettings}
              aria-label={
                updateNotice
                  ? tr("sidebar.bottom.settingsUpdate")
                  : tr("sidebar.bottom.settings")
              }
              className={`ui-nav-item group relative flex h-[34px] w-full items-center overflow-hidden rounded-lg ${
                collapsed ? "gap-0 px-4" : "gap-2.5 px-2 text-left"
              } ${
                showSettings
                  ? "ui-nav-item-active font-medium"
                  : "text-text-secondary hover:bg-surface-hover hover:text-text"
              }`}
            >
              <span aria-hidden className="ui-nav-rail" />
              <Settings className="h-4 w-4 shrink-0" />
              <span
                className={`min-w-0 flex-1 ui-type-item font-medium text-text ${COLLAPSE_TEXT} ${collapseState(collapsed, "max-w-full")}`}
              >
                {tr("sidebar.bottom.settings")}
              </span>
              {!collapsed && updateNotice && (
                <Tooltip content={tr("sidebar.updateAvailable")}>
                  <span
                    role="img"
                    aria-label={tr("sidebar.updateAvailable")}
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-error"
                  />
                </Tooltip>
              )}
              {collapsed && updateNotice && (
                <Tooltip content={tr("sidebar.updateAvailable")}>
                  <span
                    role="img"
                    aria-label={tr("sidebar.updateAvailable")}
                    className="absolute right-2 top-1 h-1.5 w-1.5 rounded-full bg-error"
                  />
                </Tooltip>
              )}
            </button>
          </Tooltip>
        </div>

        {brandInTitleBar && (
          <IconButton
            icon={
              collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )
            }
            label={
              collapsed
                ? tr("sidebar.toggle.expand")
                : tr("sidebar.toggle.collapse")
            }
            size="xs"
            tone="muted"
            aria-expanded={!collapsed}
            onClick={toggleCollapsed}
          />
        )}
      </div>

      {/* 右缘拖拽手柄：拖动调整宽度，拖窄到阈值以下自动收起；双击恢复默认宽度 */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={tr("sidebar.resize.label")}
        aria-valuemin={COLLAPSED_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={renderedWidth}
        className="ui-sidebar-resize-handle"
        data-dragging={resizing ? "true" : undefined}
        onPointerDown={startResizing}
        onDoubleClick={() => {
          if (!collapsed) setWidth(DEFAULT_WIDTH);
        }}
      />
    </aside>
  );
}
