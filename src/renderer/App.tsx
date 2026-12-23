/**
 * Nova — 应用根组件
 *
 * 布局：
 * - 左侧 Sidebar：全局功能入口
 * - 右侧 SessionsView / AutomationView 等：按 viewMode 切换
 * - 会话页内部再分左右：扁平会话列表 + 对话区
 * - 设置弹框按需挂载
 *
 * 皮肤是横切关注点：这里不再把 themeId 往下传，需要皮肤信息的组件
 * 自行从 useTheme / useSkin 取值。
 */

import { lazy, Suspense, useEffect, useState } from "react";
import { useChatStore } from "./stores/chat";
import { useFileViewerStore } from "./stores/fileViewer";
import { useTerminalStore } from "./stores/terminal";
import { useAutomationStore } from "./stores/automation";
import { preloadAssets } from "./stores/assets";
import { initUpdaterSync } from "./stores/updater";
import { useAgentStream } from "./hooks/useAgentStream";
import { useIpcSubscription } from "./hooks/useIpcSubscription";
import { useMemoryStatusStore } from "./stores/memoryStatus";
import { useGroupViewSync } from "./hooks/useGroupViewSync";
import { useEverOpened } from "./hooks/useEverOpened";
import { loadSkinSettings } from "./hooks/useTheme";
import { platform } from "./lib/ipc";
import { loadAppSettings, useAppSettingsStore } from "./hooks/useAppSettings";
import { t, useT } from "./i18n";
import type { TranslationKey } from "@shared/i18n";
import { Sidebar } from "./components/app/Sidebar";
/*
 * 设置弹窗不做懒加载：它本身只有十几 KB，依赖（Modal / Radix / 设置面板）
 * 都已在首屏包里；做成 lazy 反而在首次打开时 suspend，若 Suspense 边界
 * 落在主布局里，fallback 会瞬间挤进 flex 布局把页面撑乱。静态引入后
 * 首次点击只做一次普通渲染，不再有占位闪现。
 */
import { SettingsModal } from "./components/app/SettingsModal";
import { WindowTitleBar } from "./components/app/WindowTitleBar";
import { SessionsView } from "./components/chat/SessionsView";
import { WorkspacePanelContainer } from "./components/workspaces/WorkspacePanelContainer";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { ToastViewport } from "./components/ui/ToastViewport";
import { TooltipProvider } from "./components/ui/Tooltip";
import { ConfirmDialog } from "./components/ui/ConfirmDialog";
import { CommandPalette } from "./components/app/CommandPalette";
import { Spinner } from "./components/ui/Spinner";
import { validateSkins } from "./skins/validate";
import { toast } from "./stores/toast";

/** Windows 需要自绘窗口外壳；macOS 保留 hiddenInset 的原生交通灯 */
const IS_WINDOWS = platform === "win32";

/*
 * 非首屏页面按需加载：它们本来就在 viewMode 切换时才挂载，改成 lazy 只改变
 * 代码何时下载/解析，不改变挂载语义。首屏只保留侧栏、会话、工作流（常驻）
 * 与工作区面板。
 */
const AutomationView = lazy(() =>
  import("./components/automation/AutomationView").then((m) => ({
    default: m.AutomationView,
  })),
);
const EmployeesView = lazy(() =>
  import("./components/employees/EmployeesView").then((m) => ({
    default: m.EmployeesView,
  })),
);
const AgentsView = lazy(() =>
  import("./components/agents/AgentsView").then((m) => ({
    default: m.AgentsView,
  })),
);
const UsageView = lazy(() =>
  import("./components/usage/UsageView").then((m) => ({
    default: m.UsageView,
  })),
);
const MemoryView = lazy(() =>
  import("./components/memory/MemoryView").then((m) => ({
    default: m.MemoryView,
  })),
);
const SkillsView = lazy(() =>
  import("./components/skills/SkillsView").then((m) => ({
    default: m.SkillsView,
  })),
);
const McpView = lazy(() =>
  import("./components/mcp/McpView").then((m) => ({ default: m.McpView })),
);
const PromptsView = lazy(() =>
  import("./components/prompts/PromptsView").then((m) => ({
    default: m.PromptsView,
  })),
);
const KnowledgeView = lazy(() =>
  import("./components/knowledge/KnowledgeView").then((m) => ({
    default: m.KnowledgeView,
  })),
);
const WorkspacesView = lazy(() =>
  import("./components/workspaces/WorkspacesView").then((m) => ({
    default: m.WorkspacesView,
  })),
);
const WorkflowsView = lazy(() =>
  import("./components/workflows/WorkflowsView").then((m) => ({
    default: m.WorkflowsView,
  })),
);
const TriggersView = lazy(() =>
  import("./components/triggers/TriggersView").then((m) => ({
    default: m.TriggersView,
  })),
);
const TodosView = lazy(() =>
  import("./components/todos/TodosView").then((m) => ({
    default: m.TodosView,
  })),
);
const OrganizationView = lazy(() =>
  import("./components/organization/OrganizationView").then((m) => ({
    default: m.OrganizationView,
  })),
);

/** 页面 chunk 加载中的占位：保持现有壳层，不闪整屏白 */
function ViewFallback() {
  return (
    <div className="flex h-full min-h-0 flex-1 items-center justify-center text-text-muted">
      <Spinner className="h-5 w-5" />
    </div>
  );
}

/**
 * 右侧工作区停靠面板。
 *
 * 单独成组件订阅标签 / 终端 / 工作区状态：终端输出与标签切换只重渲染
 * 这块面板，不再带动整个应用壳重渲染。
 */
function WorkspaceDock() {
  const showWorkspace = useChatStore((s) => s.showWorkspace);
  const projects = useChatStore((s) => s.projects);
  const activeTabId = useFileViewerStore((s) => s.activeTabId);
  const fileTabs = useFileViewerStore((s) => s.tabs);
  const terminals = useTerminalStore((s) => s.terminals);

  /** 终端标签激活时，右侧工作区面板跟随终端所属工作区 */
  const activeTerminal =
    terminals.find((tab) => tab.id === activeTabId) ?? null;
  const workspacePanelProject = activeTerminal
    ? (projects.find((project) => project.id === activeTerminal.workspaceId) ??
      null)
    : undefined;

  /*
   * 窄窗口下工作区面板是覆盖层。对话页头的右侧放着工作区开关与群设置，
   * 不能被面板盖住，所以对话可见时让面板从页头下方开始；打开文件 / 终端
   * 标签后页头隐藏，面板恢复铺满整列。
   */
  const activeTabExists =
    activeTabId !== null &&
    (fileTabs.some((tab) => tab.id === activeTabId) ||
      terminals.some((tab) => tab.id === activeTabId));
  const chatVisible = activeTabId === null || !activeTabExists;
  const hasCenterTabsRow = fileTabs.length > 0 || terminals.length > 0;
  const workspaceDockTop = chatVisible
    ? `calc(var(--c-page-inset, 0px) + var(--c-layout-header)${
        hasCenterTabsRow ? " + 2.5rem" : ""
      })`
    : "0px";

  if (!showWorkspace) return null;
  return (
    /*
     * 窄窗口下工作区改为覆盖层：否则 1024 宽时侧栏 + 会话列表 +
     * 工作区会把对话正文压到 300px 左右，输入区几乎不可用。
     */
    <div
      className="ui-workspace-dock ui-panel-shadow flex shrink-0 max-[1400px]:absolute max-[1400px]:right-0 max-[1400px]:z-40"
      style={{
        ["--nova-workspace-dock-top" as string]: workspaceDockTop,
      }}
    >
      <WorkspacePanelContainer project={workspacePanelProject} />
    </div>
  );
}

export default function App() {
  useAgentStream();
  useGroupViewSync();
  useIpcSubscription("memory:archiveStatus", ({ building, activeSessions }) =>
    useMemoryStatusStore.getState().setBuilding(building, activeSessions ?? 0),
  );
  const tr = useT();
  const language = useAppSettingsStore((s) => s.language);

  const detectAgents = useChatStore((s) => s.detectAgents);
  const viewMode = useChatStore((s) => s.viewMode);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // 全局命令面板：Ctrl/Cmd + K 打开，再按一次关闭
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
        return;
      }
      if (event.key.toLowerCase() !== "k") return;
      if (event.isComposing) return;
      event.preventDefault();
      setPaletteOpen((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const currentSessionTitle = useChatStore(
    (s) => s.sessions.find((item) => item.id === s.currentSessionId)?.title,
  );
  /*
   * 窗口标题统一在这里维护（所有平台生效）：
   * 会话页显示当前会话标题，其它页面显示功能名；页面组件不再各自改写。
   */
  useEffect(() => {
    const VIEW_TITLES: Partial<Record<string, TranslationKey>> = {
      groups: "app.views.groups",
      organization: "app.views.organization",
      todos: "app.views.todos",
      automation: "app.views.automation",
      employees: "app.views.employees",
      workflow: "app.views.workflow",
      triggers: "app.views.triggers",
      skills: "app.views.skills",
      mcp: "app.views.mcp",
      prompts: "app.views.prompts",
      knowledge: "app.views.knowledge",
      workspaces: "app.views.workspaces",
      agents: "app.views.agents",
      memory: "app.views.memory",
      usage: "app.views.usage",
    };
    const titleKey = VIEW_TITLES[viewMode];
    const pageTitle =
      viewMode === "chat"
        ? currentSessionTitle || ""
        : titleKey
          ? tr(titleKey)
          : "";
    document.title = pageTitle ? `${pageTitle} — NovaStudio` : "NovaStudio";
  }, [viewMode, currentSessionTitle, tr]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const loadSessions = useChatStore((s) => s.loadSessions);
  const loadProjects = useChatStore((s) => s.loadProjects);
  const showSettings = useChatStore((s) => s.showSettings);
  const loadTasks = useAutomationStore((s) => s.loadTasks);

  /*
   * 四个「首次进入才挂载、之后常驻」的页面 / 弹窗：
   * - 工作区：避免启动时扫描所有目录，切走时保留文件标签与 Git 草稿；
   * - 工作流：避免启动时为从未打开的页面付 IPC，切走时保留画布草稿；
   * - 知识库：切走时保留选中的知识库、目录与正在预览的文件；
   * - 设置：关闭时由 Modal 自己播退场，不能随 showSettings 直接卸载。
   */
  const workspacesMounted = useEverOpened(viewMode === "workspaces");
  const workflowMounted = useEverOpened(viewMode === "workflow");
  const knowledgeMounted = useEverOpened(viewMode === "knowledge");
  const settingsMounted = useEverOpened(showSettings);

  useEffect(() => {
    // 运行设置（含界面语言）在首屏加载：语言切换后所有使用 useT() 的组件自动重渲染
    void loadAppSettings();

    // 更新状态全局常驻：侧栏红点不依赖关于页是否打开过
    initUpdaterSync();

    // 开发期检查皮肤 token 完整性，避免新增皮肤时漏定义导致静默失效
    if (import.meta.env.DEV) validateSkins();

    detectAgents().catch((err) => {
      console.error("[nova] Agent 检测失败：", err);
      toast.error(t("app.errors.agentDetect"), 5000);
    });
    void loadSkinSettings().catch((err) => {
      console.error("[nova] 皮肤设置加载失败：", err);
    });
    // 工作区与会话互不依赖：并行加载，任一失败都不能拖垮另一个
    void Promise.allSettled([loadProjects(), loadSessions()]).then((results) => {
      if (results.some((result) => result.status === "rejected")) {
        const failed = results.find(
          (result) => result.status === "rejected",
        ) as PromiseRejectedResult | undefined;
        console.error("[nova] 工作区 / 会话加载失败：", failed?.reason);
        toast.error(t("app.errors.loadWorkspaceOrSessions"), 5000);
      }
    });
    loadTasks().catch((err) => {
      console.error("[nova] 自动化任务加载失败：", err);
      toast.error(t("app.errors.loadAutomationTasks"), 5000);
    });
    /*
     * 资产目录扫描一次即可：后续页面切换读缓存，外部变更由刷新按钮触发重扫。
     * 不在首屏同步发出：页面自身的 useAssetCatalog 会按需加载，这里延后到
     * 首帧绘制后的空闲期（约 1.5s）再预热，避免和首屏数据争抢 IPC / 主线程。
     */
    let assetsTimer: ReturnType<typeof setTimeout> | null = null;
    let assetsIdleId: number | null = null;
    const scheduleAssetsPreload = (): void => {
      assetsTimer = setTimeout(() => {
        assetsTimer = null;
        preloadAssets();
      }, 1500);
    };
    const assetsFrame = requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === "function") {
        assetsIdleId = window.requestIdleCallback(
          () => {
            assetsIdleId = null;
            scheduleAssetsPreload();
          },
          { timeout: 2000 },
        );
      } else {
        scheduleAssetsPreload();
      }
    });
    /*
     * Shiki（2.7MB 语言包 + 622KB wasm）不在启动后无条件预热：
     * 没有代码块需求的用户不应为它付出解析与常驻内存成本。
     * 代码块 / 代码文件预览首次出现时由 MarkdownRenderer / FilePreview
     * 按需动态加载（见 lib/shiki.ts）。
     */
    return () => {
      cancelAnimationFrame(assetsFrame);
      if (assetsIdleId !== null) window.cancelIdleCallback(assetsIdleId);
      if (assetsTimer !== null) clearTimeout(assetsTimer);
    };
  }, [detectAgents, loadProjects, loadSessions, loadTasks]);

  return (
    <ErrorBoundary>
      <TooltipProvider delayDuration={400} skipDelayDuration={300}>
        <div className="flex h-screen w-screen flex-col overflow-hidden bg-bg text-text">
        {/* Windows 自绘窗口外壳；macOS 继续使用原生交通灯 */}
        {IS_WINDOWS && <WindowTitleBar />}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar brandInTitleBar={IS_WINDOWS} />
          <Suspense fallback={<ViewFallback />}>
            {viewMode === "todos" ? (
              <TodosView />
            ) : viewMode === "organization" ? (
              <OrganizationView />
            ) : viewMode === "automation" ? (
              <AutomationView />
            ) : viewMode === "employees" ? (
              <EmployeesView />
            ) : viewMode === "skills" ? (
              <SkillsView />
            ) : viewMode === "mcp" ? (
              <McpView />
            ) : viewMode === "prompts" ? (
              <PromptsView />
            ) : viewMode === "knowledge" ? (
              null
            ) : viewMode === "triggers" ? (
              <TriggersView />
            ) : viewMode === "agents" ? (
              <AgentsView />
            ) : viewMode === "memory" ? (
              <MemoryView />
            ) : viewMode === "usage" ? (
              <UsageView />
            ) : null}
          </Suspense>

          {/*
            会话页常驻挂载：切换侧栏菜单时只隐藏、不卸载。
            否则 ChatArea 的输入草稿、@ 引用与滚动位置等局部状态会随卸载丢失。
            终端标签也挂在这里，因此切换侧栏页面不会重启 PTY。
            「数字团队」与「会话管理」共用同一套中间对话区与右侧工作区面板，
            只是左栏列表不同；群聊绑定工作区时右侧展示该工作区的文件树。
          */}
          <div
            className={
              viewMode === "chat" || viewMode === "groups"
                ? "relative flex min-w-0 flex-1 overflow-hidden"
                : "hidden"
            }
          >
            <SessionsView />
            <WorkspaceDock />
          </div>
          {/*
            工作流页常驻挂载：编辑器的画布草稿与未保存状态都是组件内部
            状态。切到别的侧栏再回来不应该把它们清空。
          */}
          {workflowMounted && (
            <div className={viewMode === "workflow" ? "contents" : "hidden"}>
              <Suspense fallback={<ViewFallback />}>
                <WorkflowsView />
              </Suspense>
            </div>
          )}

          {/*
            工作区页常驻挂载：文件预览标签、Git 提交草稿、选中的工作区
            都是组件内部状态。切到终端 / 会话再回来不应该被清空。
          */}
          {workspacesMounted && (
            <div className={viewMode === "workspaces" ? "contents" : "hidden"}>
              <Suspense fallback={<ViewFallback />}>
                <WorkspacesView />
              </Suspense>
            </div>
          )}

          {knowledgeMounted && (
            <div className={viewMode === "knowledge" ? "contents" : "hidden"}>
              <Suspense fallback={<ViewFallback />}>
                <KnowledgeView />
              </Suspense>
            </div>
          )}

          {settingsMounted && <SettingsModal open={showSettings} />}
          {/* 全局命令面板：Ctrl/Cmd+K 跨页跳转与高频动作 */}
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
          />
          {/* 全局确认框：替代 window.confirm，避免原生对话框抢走键盘焦点 */}
          <ConfirmDialog />
          {/* 全局提醒：顶部居中，所有页面共用同一套 */}
          <ToastViewport />
        </div>
      </div>
      </TooltipProvider>
    </ErrorBoundary>
  );
}
