/**
 * 工作区文件面板
 *
 * 右侧第三栏，按当前项目 cwd 懒加载目录树。
 * 根目录与每个展开的目录分别走 project:listFiles，避免一次扫描整个工程。
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, PanelRightClose, RotateCw } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import {
  confirmDiscardFileChanges,
  dirtyFileNamesUnder,
  forgetFileTabsUnder,
} from "../../lib/file-dirty";
import { useElementVisible } from "../../hooks/useElementVisible";
import { useGitStatusRefresh } from "../../hooks/useGitStatusRefresh";
import {
  requestComposerFocus,
  requestComposerReference,
} from "../../lib/chat-events";
import { EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import { PageHeader } from "../ui/Page";
import { IconButton } from "../ui/IconButton";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import type { FileEntry, GitStatusSummary, Project } from "@shared/types";
import { clamp } from "@shared/math";
import { SearchInput } from "../ui/SearchInput";
import { useT } from "../../i18n";
import { KEY_WORKSPACE_WIDTH, readNumber, writeNumber, remove as removeStorage } from "../../storage";
import { FileTree } from "./file-tree/FileTree";
import {
  buildGitStatusIndex,
  overlayDeletedEntries,
  searchLoadedTree,
  useFileTree,
} from "./file-tree/useFileTree";

const WORKSPACE_WIDTH_KEY = KEY_WORKSPACE_WIDTH;
const DEFAULT_WORKSPACE_WIDTH = 320;
const MIN_WORKSPACE_WIDTH = 240;
const MAX_WORKSPACE_WIDTH = 560;

function clampWidth(width: number): number {
  return clamp(width, MIN_WORKSPACE_WIDTH, MAX_WORKSPACE_WIDTH);
}

/**
 * 头部路径只保留尾部：`E:/Project/Personal/NovaStudio` → `E:/…/Personal/NovaStudio`。
 * 窄栏里目录名的尾部才是有辨识度的信息；完整路径放在 title 里。
 */
function compactWorkspacePath(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length <= 3) return path;
  const root = /^[A-Za-z]:$/.test(parts[0]) ? `${parts[0]}/…` : "…";
  return `${root}/${parts.slice(-2).join("/")}`;
}

function readStoredWidth(): number | null {
  const raw = readNumber(WORKSPACE_WIDTH_KEY);
  if (raw === null) return null;
  return clampWidth(raw);
}

/** 文件预览标签的最小结构：删除文件 / 目录时用于清理指向它的标签 */
export interface WorkspacePanelFileTab {
  id: string;
  projectId: string;
  relativePath: string;
}

export interface WorkspacePanelProps {
  /**
   * 要展示的工作区。对话标签不传，取当前会话绑定的工作区；
   * 终端标签由外层传入终端所属的工作区。
   */
  project?: Project | null;
  /**
   * 自定义「打开文件」行为。工作流运行详情没有文件标签栏，
   * 传入后由页面自己打开预览弹窗，不再写入文件查看器状态。
   */
  onOpenFile?: (entry: FileEntry, project: Project) => void;
  /**
   * 是否显示面板头部的收起按钮。
   * 嵌在没有重新打开入口的页面（如工作流运行详情）时传 false，
   * 否则用户收起后无法再恢复。
   */
  closable?: boolean;
  /**
   * 当前打开文件的相对路径，用于行高亮。
   * 不传时跟随文件查看器的活动标签（activeTabId）。
   */
  activePath?: string | null;
  /** 是否提供右键「引用到输入框」；没有输入框的页面传 false */
  allowReference?: boolean;
  /**
   * 运行中页面的实时刷新：文件监听只覆盖已展开目录，节点长时间执行时
   * 深层目录的改动不会产生事件。开启后按固定间隔重拉一次 Git 状态，
   * 让目录行尾的变更计数始终是新的。
   */
  liveRefresh?: boolean;
  /**
   * 对话当前绑定的工作区 id：右键引用时据此决定用相对路径还是绝对路径。
   * 面板跟随终端时可能与会话绑定的工作区不同；不传时视为与当前工作区一致。
   */
  chatProjectId?: string;
  /** 点击头部收起按钮时回调，由外层更新工作区显示状态 */
  onShowWorkspaceChange?: (show: boolean) => void;
  /** 文件查看器：当前活动标签 id，用于文件树行高亮 */
  activeTabId?: string | null;
  /** 文件查看器：打开文件标签（未传 onOpenFile 时使用） */
  openFile?: (projectId: string, relativePath: string, name: string) => void;
  /** 文件查看器：激活标签；引用到输入框时传 null 切回对话 */
  activateTab?: (id: string | null) => void;
  /** 文件查看器：当前全部文件标签，删除文件 / 目录时用于定位并清理 */
  fileTabs?: readonly WorkspacePanelFileTab[];
  /** 文件查看器：批量关闭标签，删除文件 / 目录时用于清理 */
  closeTabs?: (ids: string[]) => void;
}

export const WorkspacePanel = memo(function WorkspacePanel({
  project: projectProp,
  onOpenFile,
  closable = true,
  activePath,
  allowReference = true,
  liveRefresh = false,
  chatProjectId,
  onShowWorkspaceChange,
  activeTabId = null,
  openFile,
  activateTab,
  fileTabs,
  closeTabs,
}: WorkspacePanelProps = {}) {
  const t = useT();
  const project = projectProp ?? null;

  const handleOpenFile = async (entry: FileEntry, owner: Project) => {
    if (onOpenFile) {
      onOpenFile(entry, owner);
      return;
    }
    if (!openFile) return;
    const id = `${owner.id}:${entry.relativePath}`;
    if (
      activeTabId &&
      activeTabId !== id &&
      !(await confirmDiscardFileChanges([activeTabId]))
    ) {
      return;
    }
    openFile(owner.id, entry.relativePath, entry.name);
  };

  const cwd = project?.cwd ?? "";
  const projectId = project?.id ?? "";
  /** 对话当前绑定的工作区：面板跟随终端时可能与展示的工作区不同 */
  const chatProjectIdValue = chatProjectId ?? projectId;
  const projectIdRef = useRef(projectId);
  // 同步赋值（而非 effect）：Git 刷新 hook 在 effect 里会立即读取它，
  // 必须保证项目切换后的第一个 effect 就能看到新值。
  projectIdRef.current = projectId;
  const [gitStatus, setGitStatus] = useState<GitStatusSummary | null>(null);
  const [panelWidth, setPanelWidth] = useState<number | null>(readStoredWidth);
  const [resizing, setResizing] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  /** 切到别的页面时面板被隐藏：此时不保留目录监听 */
  const panelVisible = useElementVisible(panelRef);

  const {
    rootItems,
    childrenByPath,
    expandedPaths,
    loadingPaths,
    dirErrors,
    error,
    query,
    isLoadingRoot,
    setQuery,
    reload,
    toggleDirectory,
    retryDirectory,
    removeEntryFromTree,
  } = useFileTree({
    projectId,
    source: "workspace-panel",
    visible: panelVisible,
  });

  // 切换工作区时清掉上一个工作区的 Git 状态，避免短暂显示旧标记
  useEffect(() => {
    setGitStatus(null);
  }, [projectId]);

  /*
   * Git 状态独立于目录树刷新：文件监听只覆盖已展开目录，Agent 在深层
   * 目录写文件不会产生事件。这里合并 Agent 结束 / 工作流结束 / 文件变化
   * 三类信号，并在面板重新可见时补一次。
   */
  const gitStatusInflight = useRef(false);
  const refreshGitStatus = useCallback(() => {
    const id = projectIdRef.current;
    if (!id || gitStatusInflight.current) return;
    gitStatusInflight.current = true;
    void ipc
      .getGitStatus(id)
      .then((status) => {
        if (projectIdRef.current === id) setGitStatus(status);
      })
      .catch(() => {
        // 保留旧值：一次失败不应把标记清空
      })
      .finally(() => {
        gitStatusInflight.current = false;
      });
  }, []);
  useGitStatusRefresh(
    projectId || null,
    panelVisible,
    refreshGitStatus,
    "git-status-panel",
  );

  /*
   * 工作流运行期间的兜底刷新：
   * 目录监听是非递归的，Agent 在未展开的深层目录写文件不会触发事件。
   * 只在「运行中 + 面板可见」时轮询一次 git status，结束后自动停止。
   */
  useEffect(() => {
    if (!liveRefresh || !panelVisible || !projectId) return;
    // 真正的实时性由 @workspace/changed 推送保证；这层只是兜底。
    // 放慢到 30 秒，避免大仓库长时间运行时频繁 spawn git。
    const timer = setInterval(refreshGitStatus, 30_000);
    return () => clearInterval(timer);
  }, [liveRefresh, panelVisible, projectId, refreshGitStatus]);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
  } | null>(null);

  /** 拖动期间的宽度只在 rAF 中提交，localStorage 松手后写一次 */
  const resizeFrameRef = useRef<number | null>(null);
  const pendingWidthRef = useRef<number | null>(null);

  const persistWidth = (width: number | null) => {
    if (width === null) removeStorage(WORKSPACE_WIDTH_KEY);
    else writeNumber(WORKSPACE_WIDTH_KEY, Math.round(width));
  };

  useEffect(() => {
    return () => {
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current);
      }
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, []);

  /**
   * 右键「引用到输入框」。
   *
   * 面板与对话绑定同一工作区时用相对路径（与 `#` 文件引用一致）；
   * 跟随终端展示别的工作区时改用绝对路径，避免 Agent 按错误根目录解析。
   * 引用标签挂在对话输入框上方，因此顺手把中心区切回对话并聚焦。
   */
  const referenceFile = useCallback(
    (entry: FileEntry, owner: Project) => {
      const sameWorkspace = owner.id === chatProjectIdValue;
      const path = sameWorkspace
        ? entry.relativePath
        : `${owner.cwd.replace(/\\/g, "/").replace(/\/+$/, "")}/${entry.relativePath}`;
      requestComposerReference({
        key: `file:${path}`,
        category: "file",
        name: entry.name,
        detail: path,
        promptText: `@${path}`,
        isDirectory: entry.isDirectory,
      });
      activateTab?.(null);
      requestComposerFocus();
    },
    [chatProjectIdValue, activateTab],
  );

  /**
   * 右键「删除文件 / 文件夹」。
   *
   * 删除前必须二次确认；文件和文件夹都移入系统回收站（整棵子树可整体找回）。
   * 成功后先本地摘除该行（监听事件随后触发的重拉是幂等的），并清理指向它的
   * 预览标签与展开状态，避免留下打不开的页签和点不开的目录。
   */
  const deleteFile = useCallback(async (entry: FileEntry, owner: Project) => {
    const target = entry.isDirectory
      ? t("workspaces.common.folder")
      : t("workspaces.common.file");
    const dirtyNames = dirtyFileNamesUnder(owner.id, entry.relativePath);
    const dirtyList = dirtyNames
      .slice(0, 3)
      .map((name) => t("workspaces.files.deleteDirtyName", { name }))
      .join(t("common.joiner"));
    const dirty = dirtyNames.length > 0
      ? t("workspaces.files.deleteDirtyNotePanel", {
          names:
            dirtyList +
            (dirtyNames.length > 3
              ? t("workspaces.files.deleteMoreSuffix")
              : ""),
        })
      : "";
    const confirmed = await confirmDialog({
      title: t("workspaces.files.deleteTitle", {
        target,
        name: entry.name,
      }),
      message: t("workspaces.files.deleteMessage", {
        path: entry.relativePath,
        target: entry.isDirectory
          ? t("workspaces.files.deleteDirContents")
          : t("workspaces.common.file"),
        dirty,
      }),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      await ipc.deleteProjectFile(owner.id, entry.relativePath);
    } catch (err) {
      toast.error(toMessage(err), 5000);
      return;
    }
    // 已删除文件的未保存草稿与脏登记一并清理
    forgetFileTabsUnder(owner.id, entry.relativePath);
    removeEntryFromTree(entry);

    /** 自身与全部后代（文件树路径统一以 / 分隔） */
    const prefix = `${entry.relativePath}/`;
    const isUnder = (path: string) =>
      path === entry.relativePath || path.startsWith(prefix);

    // 该文件 / 该目录下的预览标签统一关掉
    const currentTabs = fileTabs ?? [];
    const closing = currentTabs
      .filter(
        (tab) => tab.projectId === owner.id && isUnder(tab.relativePath),
      )
      .map((tab) => tab.id);
    if (closing.length > 0 && closeTabs) {
      const wasActive =
        activeTabId !== null && closing.includes(activeTabId);
      closeTabs(closing);
      if (wasActive) {
        const closingSet = new Set(closing);
        const remaining = currentTabs.filter((tab) => !closingSet.has(tab.id));
        activateTab?.(remaining[remaining.length - 1]?.id ?? null);
      }
    }

    toast.success(t("workspaces.files.deleted", { name: entry.name }), 4000);
  }, [t, fileTabs, activeTabId, closeTabs, activateTab, removeEntryFromTree]);

  const hasWorkspace = Boolean(cwd);

  /** 右键「在文件夹中显示」 */
  const revealFile = useCallback(async (entry: FileEntry, owner: Project) => {
    const result = await ipc.revealFile(owner.id, entry.relativePath);
    if (!result.ok) {
      toast.error(
        result.error ?? t("workspaces.files.revealFailed"),
        5000,
      );
    }
  }, []);

  /** 在系统资源管理器中打开当前工作区目录 */
  const openInExplorer = useCallback(async () => {
    if (!project) return;
    try {
      const opened = await ipc.revealProject(project.id);
      if (!opened) throw new Error(t("workspaces.list.dirMissing"));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  }, [project]);
  const effectiveWidth = panelWidth ?? DEFAULT_WORKSPACE_WIDTH;
  const { statusByPath, directoryStatusByPath } = useMemo(
    () => buildGitStatusIndex(gitStatus?.available ? gitStatus.files : null),
    [gitStatus],
  );
  const deletedPaths = useMemo(
    () =>
      gitStatus?.available
        ? gitStatus.files
            .filter((file) => file.status === "deleted")
            .map((file) => file.relativePath)
        : [],
    [gitStatus],
  );
  const displayRootItems = useMemo(
    () => overlayDeletedEntries(rootItems, "", deletedPaths),
    [rootItems, deletedPaths],
  );

  /** 在已加载节点中按路径 / 名称过滤（含 Git 删除占位） */
  const searchResults = useMemo(
    () => searchLoadedTree(query, displayRootItems, childrenByPath),
    [query, displayRootItems, childrenByPath],
  );

  const stopResize = () => {
    if (resizeFrameRef.current !== null) {
      cancelAnimationFrame(resizeFrameRef.current);
      resizeFrameRef.current = null;
    }
    const pending = pendingWidthRef.current;
    pendingWidthRef.current = null;
    if (pending !== null) {
      setPanelWidth(pending);
      persistWidth(pending);
    }
    dragRef.current = null;
    setResizing(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !panelRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: panelRef.current.getBoundingClientRect().width,
    };
    setResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleResizeMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    pendingWidthRef.current = clampWidth(
      drag.startWidth - (event.clientX - drag.startX),
    );
    if (resizeFrameRef.current !== null) return;
    resizeFrameRef.current = requestAnimationFrame(() => {
      resizeFrameRef.current = null;
      if (pendingWidthRef.current !== null) {
        setPanelWidth(pendingWidthRef.current);
      }
    });
  };

  const resetWorkspaceWidth = () => {
    setPanelWidth(null);
    pendingWidthRef.current = null;
    persistWidth(null);
  };

  /** 活动文件路径：优先外部传入；未传时跟随文件查看器的活动标签 */
  const resolvedActivePath =
    activePath !== undefined
      ? activePath
      : activeTabId && projectId && activeTabId.startsWith(`${projectId}:`)
        ? activeTabId.slice(projectId.length + 1)
        : null;

  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("workspaces.panel.resizeAria")}
        aria-valuemin={MIN_WORKSPACE_WIDTH}
        aria-valuemax={MAX_WORKSPACE_WIDTH}
        aria-valuenow={Math.round(effectiveWidth)}
        tabIndex={0}
        title={t("workspaces.panel.resizeTitle")}
        onPointerDown={handleResizeStart}
        onPointerMove={handleResizeMove}
        onPointerUp={stopResize}
        onPointerCancel={stopResize}
        onDoubleClick={resetWorkspaceWidth}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            const next = clampWidth(effectiveWidth + 24);
            setPanelWidth(next);
            persistWidth(next);
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            const next = clampWidth(effectiveWidth - 24);
            setPanelWidth(next);
            persistWidth(next);
          } else if (event.key === "Home") {
            event.preventDefault();
            resetWorkspaceWidth();
          }
        }}
        className="group relative -ml-px w-1 shrink-0 cursor-col-resize outline-none"
      >
        <span
          className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors ${
            resizing ? "bg-accent" : "bg-border group-hover:bg-accent group-focus-visible:bg-accent"
          }`}
        />
      </div>

      <aside
        ref={panelRef}
        style={{
          width: panelWidth === null ? undefined : `${panelWidth}px`,
          minWidth: MIN_WORKSPACE_WIDTH,
          maxWidth: MAX_WORKSPACE_WIDTH,
        }}
        className="ui-glass flex h-full w-[var(--c-layout-workspace)] shrink-0 flex-col"
      >
        <PageHeader
          compact
          leading={
            closable ? (
              <IconButton
                icon={<PanelRightClose className="h-4 w-4" />}
                label={t("workspaces.panel.hide")}
                size="sm"
                onClick={() => onShowWorkspaceChange?.(false)}
              />
            ) : undefined
          }
          title={project?.name ?? t("workspaces.list.title")}
          subtitle={
            <span title={cwd || undefined}>
              {cwd
                ? compactWorkspacePath(cwd)
                : t("workspaces.panel.noWorkspace")}
            </span>
          }
          actions={
            <>
              <IconButton
                icon={
                  <RotateCw
                    className={`h-4 w-4 ${isLoadingRoot ? "animate-spin" : ""}`}
                  />
                }
                label={t("workspaces.files.refreshTree")}
                size="sm"
                tone="muted"
                disabled={!project}
                onClick={reload}
              />
              <IconButton
                icon={<FolderOpen className="h-4 w-4" />}
                label={t("workspaces.panel.openExplorer")}
                size="sm"
                tone="muted"
                disabled={!project}
                onClick={() => void openInExplorer()}
              />
            </>
          }
        />

        {hasWorkspace && !isLoadingRoot && !error && (
          <div className="shrink-0 px-1.5 pb-1.5 pt-2">
            <SearchInput
              size="sm"
              widthClass="w-full"
              value={query}
              onChange={setQuery}
              placeholder={t("workspaces.files.filterPlaceholder")}
            />
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {!hasWorkspace ? (
            <EmptyState
              size="compact"
              hue="blue"
              icon={<FolderTypeIcon size={16} />}
              title={t("workspaces.panel.noWorkspace")}
              description={t("workspaces.panel.noWorkspaceDesc")}
            />
          ) : isLoadingRoot ? (
            <LoadingState size="compact" text={t("workspaces.panel.loading")} />
          ) : error ? (
            <ErrorState
              size="compact"
              title={t("workspaces.panel.loadFailed")}
              message={error}
              retryLabel={t("common.retry")}
              onRetry={reload}
            />
          ) : searchResults ? (
            searchResults.length === 0 ? (
              <div className="px-3 py-8 text-center ui-type-sub text-text-muted">
                {t("workspaces.files.filterEmpty", { query: query.trim() })}
              </div>
            ) : (
              <div role="list" className="space-y-0.5">
                {searchResults.slice(0, 300).map((entry) => (
                  <button
                    key={entry.relativePath}
                    type="button"
                    role="listitem"
                    title={entry.relativePath}
                    onClick={() => {
                      if (entry.isDirectory) {
                        setQuery("");
                        void toggleDirectory(entry);
                      } else if (project) {
                        void handleOpenFile(entry, project);
                      }
                    }}
                    className="flex h-control-sm w-full items-center gap-1.5 rounded-md px-2 text-left ui-type-body text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
                  >
                    {entry.isDirectory ? (
                      <FolderTypeIcon />
                    ) : (
                      <FileTypeIcon name={entry.name} />
                    )}
                    <span className="min-w-0 shrink-0 max-w-[45%] truncate">
                      {entry.name}
                    </span>
                    <span className="min-w-0 flex-1 truncate ui-type-sub text-text-muted">
                      {entry.relativePath}
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : displayRootItems.length === 0 ? (
            <EmptyState
              size="compact"
              hue="blue"
              icon={<FolderTypeIcon open size={16} />}
              title={t("workspaces.panel.empty")}
            />
          ) : (
            <FileTree
              variant="panel"
              entries={displayRootItems}
              depth={0}
              childrenByPath={childrenByPath}
              expanded={expandedPaths}
              loadingPaths={loadingPaths}
              dirErrors={dirErrors}
              statusByPath={statusByPath}
              directoryStatusByPath={directoryStatusByPath}
              deletedPaths={deletedPaths}
              activePath={resolvedActivePath}
              allowReference={allowReference}
              onToggle={(entry) => void toggleDirectory(entry)}
              onRetry={(entry) => void retryDirectory(entry)}
              onOpen={(entry) => {
                if (project) void handleOpenFile(entry, project);
              }}
              onReference={(entry) => {
                if (project) referenceFile(entry, project);
              }}
              onReveal={(entry) => {
                if (project) void revealFile(entry, project);
              }}
              onDelete={(entry) => {
                if (project) void deleteFile(entry, project);
              }}
            />
          )}
        </div>
      </aside>
    </>
  );
});
