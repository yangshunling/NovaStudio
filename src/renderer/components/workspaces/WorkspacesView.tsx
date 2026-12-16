/**
 * 工作区工作台
 *
 * 左侧工作区列表 + 右侧控制台（文件 / Git）。
 * 不做内容统计概览：页面只回答「这个目录里有哪些文件」和「Git 现在什么状态」。
 */

import { useEffect, useState } from "react";
import {
  Folder,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  GripVertical,
  SquareTerminal,
  Trash2,
} from "lucide-react";
import type { Project } from "@shared/types";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useContextMenu } from "../../hooks/useContextMenu";
import { moveKey, useListReorder } from "../../hooks/useListReorder";
import { useFilteredList } from "../../hooks/useFilteredList";
import { MENU_WIDTH, MenuItem, MenuPanel, MenuSeparator } from "../ui/Menu";
import { SortMenuItems } from "../ui/SortMenuItems";
import { useChatStore } from "../../stores/chat";
import { useFileViewerStore } from "../../stores/fileViewer";
import { useTerminalStore } from "../../stores/terminal";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { EmptyState, FilterEmpty } from "../ui/EmptyState";
import { SearchInput } from "../ui/SearchInput";
import { Skeleton, SkeletonHeader, SkeletonList } from "../ui/Skeleton";
import { Page } from "../ui/Page";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { ListItem, ListPane } from "../ui/ListPane";
import { WorkspaceConsole, type WorkspaceTab } from "./WorkspaceConsole";
import { Spinner } from "../ui/Spinner";
import { WorkspaceEmptyState } from "./workspaceUi";
import "./workspace.css";
import { useT } from "../../i18n";

/**
 * 路径比较：只用于「这个目录是不是已经登记过」的友好提示。
 *
 * 渲染进程没有 Node 的 `process`（contextIsolation），这里不能读 platform；
 * 统一按大小写不敏感比较即可 —— 主进程才是重复校验的最终来源，
 * 它的 normalize 同样是全平台小写。
 */
function samePath(a: string, b: string): boolean {
  const normalize = (value: string) =>
    value.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  return normalize(a) === normalize(b);
}

/** 工作区右键菜单尺寸：打开终端 / 打开工作区 / 排序三项 / 删除工作区 */
const WORKSPACE_MENU_HEIGHT = 240;

export function WorkspacesView() {
  const t = useT();
  const projects = useChatStore((s) => s.projects);
  const projectsLoaded = useChatStore((s) => s.projectsLoaded);
  const loadProjects = useChatStore((s) => s.loadProjects);
  const createProject = useChatStore((s) => s.createProject);
  const reorderProjects = useChatStore((s) => s.reorderProjects);
  const deleteProject = useChatStore((s) => s.deleteProject);
  const pickDirectory = useChatStore((s) => s.pickDirectory);
  const closeWorkspaceTerminals = useTerminalStore((s) => s.closeByWorkspace);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** 工作区列表搜索：按名称 / 路径筛选（不改变排序与后台顺序） */
  const [query, setQuery] = useState("");
  const filteredProjects = useFilteredList(projects, query, (project) => [
    project.name,
    project.cwd,
  ]);
  const searching = query.trim().length > 0;
  const [tabByProject, setTabByProject] = useState<
    Record<string, WorkspaceTab>
  >({});
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  /** 工作区右键菜单：同一时间只开一个 */
  const {
    menu: contextMenu,
    closing: contextMenuClosing,
    openAt: openContextMenu,
    close: closeContextMenu,
    ref: contextMenuRef,
  } = useContextMenu<Project>(MENU_WIDTH, WORKSPACE_MENU_HEIGHT);

  useEffect(() => {
    if (projectsLoaded) return;
    void loadProjects().catch((err) => toast.error(toMessage(err), 5000));
  }, [projectsLoaded, loadProjects]);

  // 选中的工作区被删除 / 首次进入时，自动落到第一个
  useEffect(() => {
    if (!projectsLoaded) return;
    if (selectedId && projects.some((project) => project.id === selectedId)) {
      return;
    }
    setSelectedId(projects[0]?.id ?? null);
  }, [projects, projectsLoaded, selectedId]);

  /**
   * 列表不再为每个工作区预读 Git 状态。
   *
   * 之前会在进入页面时为全部工作区各跑一次 `git status`，大仓库
   * （几万个未跟踪文件）下会明显卡顿；现在只有选中工作区的控制台
   * 读取一次，列表项只展示名称与路径。
   */
  const selectedProject =
    projects.find((project) => project.id === selectedId) ?? null;

  /** 右键菜单里的排序项按当前索引决定是否可用 */
  const contextMenuIndex = contextMenu
    ? projects.findIndex((project) => project.id === contextMenu.value.id)
    : -1;

  // ==========================================================================
  // 动作
  // ==========================================================================

  const createWorkspace = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const cwd = await pickDirectory();
      if (!cwd) return;

      const existing = projects.find((project) => samePath(project.cwd, cwd));
      if (existing) {
        toast.success(
          t("workspaces.list.alreadyExists", { name: existing.name }),
        );
        setSelectedId(existing.id);
        return;
      }

      const project = await createProject(
        dirNameOf(cwd, t("workspaces.list.defaultName")),
        cwd,
      );
      if (!project) throw new Error(t("workspaces.list.createFailed"));
      setSelectedId(project.id);
      toast.success(t("workspaces.list.created", { name: project.name }));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setCreating(false);
    }
  };

  const removeWorkspace = async (project: Project) => {
    if (deletingId) return;

    const confirmed = await confirmDialog({
      title: t("workspaces.list.deleteTitle", { name: project.name }),
      message: t("workspaces.list.deleteMessage"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;

    setDeletingId(project.id);
    try {
      await deleteProject(project.id);
      closeWorkspaceTerminals(project.id);
      setTabByProject((current) => removeKey(current, project.id));
      toast.success(t("workspaces.list.deleted", { name: project.name }));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setDeletingId(null);
    }
  };

  const openFolder = async (project: Project) => {
    try {
      const opened = await ipc.revealProject(project.id);
      if (!opened) throw new Error(t("workspaces.list.dirMissing"));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const openTerminal = (project: Project) => {
    const id = useTerminalStore.getState().open({
      workspaceId: project.id,
      cwd: project.cwd,
      name: project.name,
    });
    // 终端作为会话页中心区域的一个标签打开
    useFileViewerStore.getState().activateTab(id);
    useChatStore.getState().setViewMode("chat");
  };

  /** 打开工作区右键菜单，并顺带选中被右键的工作区 */
  const openWorkspaceMenu = (project: Project, event: React.MouseEvent) => {
    setSelectedId(project.id);
    openContextMenu(project, event);
  };

  // ==========================================================================
  // 拖动排序
  // ==========================================================================

  const { draggingKey, dropTarget, dragProps } = useListReorder({
    keys: projects.map((project) => project.id),
    onReorder: async (ids) => {
      try {
        await reorderProjects(ids);
      } catch (err) {
        toast.error(toMessage(err), 5000);
      }
    },
  });

  /** 右键菜单的键盘 / 点击排序：置顶、上移一格、下移一格 */
  const moveWorkspace = async (
    project: Project,
    target: "top" | "up" | "down",
  ) => {
    const next = moveKey(
      projects.map((item) => item.id),
      project.id,
      target,
    );
    if (!next) return;
    try {
      await reorderProjects(next);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  // ==========================================================================
  // 渲染
  // ==========================================================================

  if (!projectsLoaded) {
    return (
      <Page>
        {/* 骨架与真实布局同构：左侧工作区列表 + 右侧控制台，避免加载完成时整体跳动 */}
        <div className="ui-skeleton-delay flex min-h-0 flex-1">
          <ListPane title={t("workspaces.list.title")} hue="blue">
            <SkeletonList rows={7} label={t("workspaces.list.loading")} />
          </ListPane>
          <div className="flex min-w-0 flex-1 flex-col">
            <SkeletonHeader />
            <div className="min-h-0 flex-1 p-section">
              <Skeleton className="h-full min-h-40 w-full rounded-xl" />
            </div>
          </div>
        </div>
      </Page>
    );
  }

  if (projects.length === 0) {
    return (
      <Page>
        <EmptyWorkspaces
          creating={creating}
          onCreate={() => void createWorkspace()}
        />
      </Page>
    );
  }

  return (
    <Page>
      <div className="flex min-h-0 flex-1">
        {/* 左：工作区列表（与其他资产页共用 ListPane） */}
        <ListPane
          title={t("workspaces.list.title")}
          hue="blue"
          count={projects.length}
          action={
            <IconButton
              icon={
                creating ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <FolderPlus className="h-4 w-4" />
                )
              }
              label={t("workspaces.list.new")}
              tone="muted"
              disabled={creating}
              onClick={() => void createWorkspace()}
            />
          }
          footer={
            <div className="flex items-center justify-between ui-type-sub text-text-muted">
              <span>{t("workspaces.list.localDir")}</span>
              <span>{t("workspaces.list.lazyRead")}</span>
            </div>
          }
        >
          <div className="px-1 pb-2">
            <SearchInput
              size="sm"
              widthClass="w-full"
              value={query}
              onChange={setQuery}
              placeholder={t("workspaces.list.searchPlaceholder")}
            />
          </div>
          {filteredProjects.length === 0 ? (
            <FilterEmpty
              title={t("workspaces.list.filterEmpty", { query: query.trim() })}
              onClear={() => setQuery("")}
            />
          ) : (
            filteredProjects.map((project) => (
              <ListItem
                key={project.id}
                active={project.id === selectedId}
                icon={<Folder className="h-4 w-4" />}
                title={project.name}
                subtitle={project.cwd}
                monoSubtitle
                titleAttr={project.cwd}
                onClick={() => setSelectedId(project.id)}
                onContextMenu={(event) => openWorkspaceMenu(project, event)}
                {...(searching ? {} : dragProps(project.id))}
                dragging={!searching && draggingKey === project.id}
                dropPosition={
                  !searching && dropTarget?.key === project.id
                    ? dropTarget.position
                    : null
                }
                trailing={
                  searching ? undefined : (
                    <GripVertical
                      aria-hidden
                      className="pointer-events-none h-3.5 w-3.5 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-60"
                    />
                  )
                }
              />
            ))
          )}
        </ListPane>

        {/* 右：当前工作区控制台 */}
        <div className="flex min-w-0 flex-1 flex-col">
          {selectedProject ? (
            <WorkspaceConsole
              key={selectedProject.id}
              project={selectedProject}
              tab={tabByProject[selectedProject.id] ?? "files"}
              onTabChange={(tab) =>
                setTabByProject((current) => ({
                  ...current,
                  [selectedProject.id]: tab,
                }))
              }
            />
          ) : (
            <WorkspaceEmptyState
              icon={<FolderKanban className="h-5 w-5" />}
              title={t("workspaces.list.selectTitle")}
              description={t("workspaces.list.selectDesc")}
            />
          )}
        </div>
      </div>

      {/* 工作区右键菜单：与会话列表同一套样式 */}
      {contextMenu && (
        <MenuPanel
          x={contextMenu.x}
          y={contextMenu.y}
          menuRef={contextMenuRef}
          closing={contextMenuClosing}
        >
          <MenuItem
            icon={SquareTerminal}
            label={t("workspaces.list.openTerminal")}
            onClick={() => {
              const project = contextMenu.value;
              closeContextMenu();
              openTerminal(project);
            }}
          />
          <MenuItem
            icon={FolderOpen}
            label={t("workspaces.list.openWorkspace")}
            onClick={() => {
              const project = contextMenu.value;
              closeContextMenu();
              void openFolder(project);
            }}
          />
          <MenuSeparator />
          <SortMenuItems
            index={contextMenuIndex}
            count={projects.length}
            onMove={(target) => {
              const project = contextMenu.value;
              closeContextMenu();
              void moveWorkspace(project, target);
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={Trash2}
            label={t("workspaces.list.delete")}
            danger
            disabled={Boolean(deletingId)}
            onClick={() => {
              const project = contextMenu.value;
              closeContextMenu();
              void removeWorkspace(project);
            }}
          />
        </MenuPanel>
      )}
    </Page>
  );
}

// ============================================================================
// 空态 / 工具
// ============================================================================

function EmptyWorkspaces({
  creating,
  onCreate,
}: {
  creating: boolean;
  onCreate: () => void;
}) {
  const t = useT();
  return (
    <EmptyState
      hue="blue"
      icon={<FolderKanban />}
      title={t("workspaces.list.emptyTitle")}
      description={t("workspaces.list.emptyDesc")}
      action={
        <Button
          variant="primary"
          onClick={onCreate}
          disabled={creating}
          loading={creating}
          icon={<FolderPlus className="h-4 w-4" />}
        >
          {t("workspaces.list.emptyAction")}
        </Button>
      }
    />
  );
}

function dirNameOf(path: string, fallback: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || fallback;
}

function removeKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}
