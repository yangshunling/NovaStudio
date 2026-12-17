/**
 * 文件 Tab：目录树浏览 + 预览
 *
 * 只做按需展开：进入页面只读根目录，展开哪个目录才读哪个目录。
 * 不做全盘文件索引 / 统计 —— 大仓库下逐个 stat 会明显拖慢页面。
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from "react";
import { ChevronLeft, ChevronRight, FolderOpen, RefreshCw, Trash2, X, XCircle } from "lucide-react";
import type { FileEntry, Project } from "@shared/types";
import type { GitStatusDetail } from "@shared/git";
import type { FileTab } from "../../stores/fileViewer";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import {
  confirmDiscardFileChanges,
  dirtyFileNamesUnder,
  forgetFileTab,
  forgetFileTabsUnder,
  getFileDirtyVersion,
  isFileTabDirty,
  subscribeFileDirty,
} from "../../lib/file-dirty";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { requestComposerReference } from "../../lib/chat-events";
import { useElementVisible } from "../../hooks/useElementVisible";
import { useContextMenu } from "../../hooks/useContextMenu";
import { MENU_WIDTH, MenuItem, MenuPanel, MenuSeparator } from "../ui/Menu";
import { WorkspaceEmptyState } from "./workspaceUi";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import { FilePreview } from "../files/FilePreview";
import { displayStatus } from "./gitUi";
import { LoadingState } from "../ui/EmptyState";
import { SearchInput } from "../ui/SearchInput";
import { IconButton } from "../ui/IconButton";
import { useT } from "../../i18n";
import {
  KEY_FILES_TREE_WIDTH,
  KEY_PREFIX_FILES_OPEN_TABS,
  readJson,
  readNumber,
  writeJson,
  writeNumber,
} from "../../storage";
import { FileTree } from "./file-tree/FileTree";
import {
  buildGitStatusIndex,
  searchLoadedTree,
  useFileTree,
} from "./file-tree/useFileTree";

const FILES_TAB_ID_PREFIX = "files:";

/** 工作区页文件标签 id：加 `files:` 前缀，与中心区标签栏的同名文件实例隔离 */
function tabIdFor(projectId: string, relativePath: string): string {
  return `${FILES_TAB_ID_PREFIX}${projectId}:${relativePath}`;
}

export interface FilesRequest {
  nonce: number;
  relativePath?: string;
}

interface FilesTabProps {
  project: Project;
  git: GitStatusDetail | null;
  request: FilesRequest | null;
  /** 分支切换等会改变工作区文件内容：值变化时重新加载 */
  revision: number;
}

export function FilesTab({ project, git, request, revision }: FilesTabProps) {
  const t = useT();
  // 订阅文件未保存状态：文件树行尾的未保存圆点随之更新
  useSyncExternalStore(subscribeFileDirty, getFileDirtyVersion);
  const rootRef = useRef<HTMLDivElement>(null);
  /** 工作区页切走 / 切到 Git 标签时本组件仍在 DOM 里：隐藏时停掉监听 */
  const visible = useElementVisible(rootRef);
  const {
    rootItems,
    childrenByPath,
    expandedPaths,
    loadingPaths,
    dirErrors,
    error: treeError,
    query,
    isLoadingRoot,
    setQuery,
    reload,
    toggleDirectory,
    retryDirectory,
    removeEntryFromTree,
  } = useFileTree({
    projectId: project.id,
    source: "files-tab",
    visible,
    reloadSignal: revision,
  });

  const [openTabs, setOpenTabs] = useState<FileTab[]>(() => {
    const parsed = readJson<unknown>(
      `${KEY_PREFIX_FILES_OPEN_TABS}:${project.id}`,
      null,
    );
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FileTab =>
          Boolean(item) &&
          typeof item === "object" &&
          (item as FileTab).kind === "file" &&
          typeof (item as FileTab).id === "string" &&
          typeof (item as FileTab).relativePath === "string" &&
          typeof (item as FileTab).name === "string",
      )
      .map((tab) => ({
        ...tab,
        projectId: project.id,
        id: tabIdFor(project.id, tab.relativePath),
      }));
  });
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

  // 打开的文件标签按工作区持久化，切换工作区 / 重启后回来仍在
  useEffect(() => {
    writeJson(
      `${KEY_PREFIX_FILES_OPEN_TABS}:${project.id}`,
      openTabs.map(({ id, projectId, relativePath, name }) => ({
        kind: "file" as const,
        id,
        projectId,
        relativePath,
        name,
      })),
    );
  }, [openTabs, project.id]);

  // 恢复的标签默认激活第一个，避免出现「标签都在但中间是空态」
  useEffect(() => {
    if (openTabs.length > 0 && activeTabIdRef.current === null) {
      setActiveTabId(openTabs[0].id);
    }
    // 仅挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;

  const lastRequestNonce = useRef(0);

  /** 左侧文件树宽度：可拖拽调整并持久化（默认 340px） */
  const [treeWidth, setTreeWidth] = useState<number>(() => {
    const raw = readNumber(KEY_FILES_TREE_WIDTH);
    if (raw === null || !Number.isFinite(raw)) return 340;
    return Math.min(560, Math.max(220, raw));
  });
  const treeResizeRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    latest: number;
  } | null>(null);
  const persistTreeWidth = (width: number) => {
    writeNumber(KEY_FILES_TREE_WIDTH, Math.round(width));
  };
  const startTreeResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    treeResizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: treeWidth,
      latest: treeWidth,
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };
  const moveTreeResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = treeResizeRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = Math.min(
      560,
      Math.max(220, drag.startWidth + (event.clientX - drag.startX)),
    );
    drag.latest = next;
    setTreeWidth(next);
  };
  const endTreeResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = treeResizeRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    treeResizeRef.current = null;
    persistTreeWidth(drag.latest);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };
  const nudgeTreeWidth = (delta: number) => {
    const next = Math.min(560, Math.max(220, treeWidth + delta));
    setTreeWidth(next);
    persistTreeWidth(next);
  };

  const { statusByPath, directoryStatusByPath } = useMemo(
    () =>
      buildGitStatusIndex(
        git?.available
          ? git.files.map((file) => ({
              relativePath: file.relativePath,
              status: displayStatus(file),
            }))
          : null,
      ),
    [git],
  );

  const openFile = useCallback(
    async (relativePath: string, name: string) => {
      const tab: FileTab = {
        kind: "file",
        id: tabIdFor(project.id, relativePath),
        projectId: project.id,
        relativePath,
        name,
      };
      // 切到另一个文件前先确认：活动文件可能还有未保存的草稿
      const currentId = activeTabIdRef.current;
      if (
        currentId &&
        currentId !== tab.id &&
        !(await confirmDiscardFileChanges([currentId]))
      ) {
        return;
      }
      setOpenTabs((current) =>
        current.some((item) => item.id === tab.id)
          ? current
          : [...current, tab],
      );
      setActiveTabId(tab.id);
    },
    [project.id],
  );

  /** 切换预览标签：离开当前标签前确认未保存的修改 */
  const activateTab = async (id: string) => {
    const currentId = activeTabIdRef.current;
    if (id === currentId) return;
    if (currentId && !(await confirmDiscardFileChanges([currentId]))) return;
    setActiveTabId(id);
  };

  const closeTab = async (id: string) => {
    if (!(await confirmDiscardFileChanges([id]))) return;
    const index = openTabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    forgetFileTab(id);
    const next = openTabs.filter((tab) => tab.id !== id);
    setOpenTabs(next);
    if (activeTabId === id) {
      setActiveTabId(next[Math.min(index, next.length - 1)]?.id ?? null);
    }
  };

  /** 关闭一组标签（右键关闭其他 / 左侧 / 右侧），活动标签被关时挑后继 */
  const closeMany = async (ids: string[]) => {
    if (ids.length === 0) return;
    const closing = new Set(ids);
    if (!(await confirmDiscardFileChanges(ids))) return;
    for (const id of closing) forgetFileTab(id);
    const remaining = openTabs.filter((tab) => !closing.has(tab.id));
    setOpenTabs(remaining);
    if (activeTabId && closing.has(activeTabId)) {
      const index = openTabs.findIndex((tab) => tab.id === activeTabId);
      const after = openTabs
        .slice(index + 1)
        .find((tab) => !closing.has(tab.id));
      const before = [...openTabs.slice(0, index)]
        .reverse()
        .find((tab) => !closing.has(tab.id));
      setActiveTabId((after ?? before)?.id ?? null);
    }
  };

  /** 右键：引用到对话输入框（工作区内用相对路径） */
  const referenceEntry = (entry: FileEntry) => {
    requestComposerReference({
      key: `file:${entry.relativePath}`,
      category: "file",
      name: entry.name,
      detail: entry.relativePath,
      promptText: `@${entry.relativePath}`,
      isDirectory: entry.isDirectory,
    });
    toast.success(t("workspaces.files.referenced"), 2500);
  };

  /** 右键：在文件夹中显示 */
  const revealEntry = async (entry: FileEntry) => {
    const result = await ipc.revealFile(project.id, entry.relativePath);
    if (!result.ok) {
      toast.error(
        result.error ?? t("workspaces.files.revealFailed"),
        5000,
      );
    }
  };

  /** 右键：删除文件 / 文件夹（移入回收站），删除前检查未保存草稿 */
  const deleteEntry = async (entry: FileEntry) => {
    const target = entry.isDirectory
      ? t("workspaces.common.folder")
      : t("workspaces.common.file");
    const dirtyNames = dirtyFileNamesUnder(project.id, entry.relativePath);
    const dirtyList = dirtyNames
      .slice(0, 3)
      .map((name) => t("workspaces.files.deleteDirtyName", { name }))
      .join(t("common.joiner"));
    const dirty = dirtyNames.length > 0
      ? t("workspaces.files.deleteDirtyNote", {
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
      await ipc.deleteProjectFile(project.id, entry.relativePath);
    } catch (err) {
      toast.error(toMessage(err), 5000);
      return;
    }

    const prefix = `${entry.relativePath}/`;
    const isUnder = (path: string) =>
      path === entry.relativePath || path.startsWith(prefix);
    forgetFileTabsUnder(project.id, entry.relativePath);
    removeEntryFromTree(entry);

    // 关闭指向该文件 / 目录的预览标签
    const closing = openTabs.filter((tab) => isUnder(tab.relativePath)).map((tab) => tab.id);
    if (closing.length > 0) {
      const closingSet = new Set(closing);
      const remaining = openTabs.filter((tab) => !closingSet.has(tab.id));
      setOpenTabs(remaining);
      if (activeTabId && closingSet.has(activeTabId)) {
        setActiveTabId(remaining[remaining.length - 1]?.id ?? null);
      }
    }
    toast.success(t("workspaces.files.deleted", { name: entry.name }), 4000);
  };

  // Git 页「打开文件」等外部跳转
  useEffect(() => {
    if (!request || request.nonce === lastRequestNonce.current) return;
    lastRequestNonce.current = request.nonce;

    if (request.relativePath) {
      const name =
        request.relativePath.split("/").pop() ?? request.relativePath;
      void openFile(request.relativePath, name);
    }
  }, [request, openFile]);

  const searchResults = useMemo(
    () => searchLoadedTree(query, rootItems, childrenByPath),
    [query, rootItems, childrenByPath],
  );

  const activeTab = openTabs.find((tab) => tab.id === activeTabId) ?? null;
  const activePath = activeTab?.relativePath ?? null;
  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1">
        {/* 树 */}
        <div
          className="flex shrink-0 flex-col"
          style={{ width: treeWidth }}
        >
          <div className="flex shrink-0 items-center gap-1.5 border-b border-border px-2 py-1.5">
            <SearchInput
              size="sm"
              widthClass="min-w-0 flex-1"
              value={query}
              onChange={setQuery}
              placeholder={t("workspaces.files.filterPlaceholder")}
            />
            <IconButton
              icon={
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoadingRoot ? "animate-spin" : ""}`}
                />
              }
              label={t("workspaces.files.refreshTree")}
              size="sm"
              tone="muted"
              onClick={reload}
            />
          </div>
          <div className="ws-tree min-h-0 flex-1 overflow-y-auto">
            {treeError ? (
              <div className="m-2 rounded-md border border-error/25 bg-error-bg px-2.5 py-2 ui-type-sub text-error">
                {treeError}
                <button
                  type="button"
                  onClick={reload}
                  className="ml-2 font-medium underline"
                >
                  {t("common.retry")}
                </button>
              </div>
            ) : isLoadingRoot ? (
              <LoadingState
                size="compact"
                text={t("workspaces.files.loadingDir")}
                className="h-40"
              />
            ) : searchResults ? (
              searchResults.length === 0 ? (
                <div className="px-3 py-8 text-center ui-type-sub text-text-muted">
                  {t("workspaces.files.filterEmpty", { query: query.trim() })}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {searchResults.slice(0, 300).map((entry) => (
                    <button
                      key={entry.relativePath}
                      type="button"
                      title={entry.relativePath}
                      onClick={() => {
                        if (entry.isDirectory) {
                          setQuery("");
                          void toggleDirectory(entry);
                        } else {
                          void openFile(entry.relativePath, entry.name);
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
            ) : rootItems.length === 0 ? (
              <div className="px-3 py-8 text-center ui-type-note text-text-muted">
                {t("workspaces.files.emptyDir")}
              </div>
            ) : (
              <FileTree
                variant="console"
                entries={rootItems}
                depth={0}
                childrenByPath={childrenByPath}
                expanded={expandedPaths}
                loadingPaths={loadingPaths}
                dirErrors={dirErrors}
                statusByPath={statusByPath}
                directoryStatusByPath={directoryStatusByPath}
                activePath={activePath}
                isDirty={(relativePath) =>
                  isFileTabDirty(tabIdFor(project.id, relativePath))
                }
                onToggle={(entry) => void toggleDirectory(entry)}
                onRetry={(entry) => void retryDirectory(entry)}
                onOpen={(entry) => void openFile(entry.relativePath, entry.name)}
                onReference={referenceEntry}
                onReveal={(entry) => void revealEntry(entry)}
                onDelete={(entry) => void deleteEntry(entry)}
              />
            )}
          </div>
        </div>

        {/* 宽度拖拽分隔条 */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("workspaces.files.resizeTreeAria")}
          aria-valuemin={220}
          aria-valuemax={560}
          aria-valuenow={Math.round(treeWidth)}
          tabIndex={0}
          title={t("workspaces.files.resizeTreeTitle")}
          onPointerDown={startTreeResize}
          onPointerMove={moveTreeResize}
          onPointerUp={endTreeResize}
          onPointerCancel={endTreeResize}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              nudgeTreeWidth(-24);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              nudgeTreeWidth(24);
            } else if (event.key === "Home") {
              event.preventDefault();
              setTreeWidth(340);
              persistTreeWidth(340);
            }
          }}
          className="group relative -ml-px w-1 shrink-0 cursor-col-resize bg-border/60 outline-none transition-colors hover:bg-accent focus-visible:bg-accent"
        />

        {/* 预览 */}
        <div className="flex min-w-0 flex-1 flex-col">
          <PreviewTabs
            tabs={openTabs}
            activeId={activeTabId}
            onActivate={activateTab}
            onClose={closeTab}
            onCloseMany={(ids) => void closeMany(ids)}
            onCloseAll={() => void closeMany(openTabs.map((tab) => tab.id))}
          />
          <div className="min-h-0 flex-1 overflow-hidden">
            {activeTab ? (
              <FilePreview
                key={activeTab.id}
                tab={activeTab}
                onClose={() => closeTab(activeTab.id)}
              />
            ) : (
              <WorkspaceEmptyState
                icon={<FolderOpen className="h-5 w-5" />}
                title={t("workspaces.files.emptyPreviewTitle")}
                description={t("workspaces.files.emptyPreviewDesc")}
                className="h-full"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 预览标签
// ============================================================================

function PreviewTabs({
  tabs,
  activeId,
  onActivate,
  onClose,
  onCloseMany,
  onCloseAll,
}: {
  tabs: FileTab[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onCloseMany: (ids: string[]) => void;
  onCloseAll: () => void;
}) {
  const {
    menu,
    closing: menuClosing,
    openAt: openMenu,
    close: closeMenu,
    ref: menuRef,
  } = useContextMenu<FileTab>(MENU_WIDTH, 200);

  // 订阅脏状态：标签上的未保存圆点随之更新
  useSyncExternalStore(subscribeFileDirty, getFileDirtyVersion);
  const t = useT();

  if (tabs.length === 0) return null;
  const menuIndex = menu ? tabs.findIndex((tab) => tab.id === menu.value.id) : -1;
  const tabHandlers = (tab: FileTab) => ({
    onContextMenu: (event: ReactMouseEvent) => openMenu(tab, event),
    onMouseDown: (event: ReactMouseEvent) => {
      if (event.button === 1) event.preventDefault();
    },
    onAuxClick: (event: ReactMouseEvent) => {
      if (event.button === 1) {
        event.preventDefault();
        onClose(tab.id);
      }
    },
  });

  return (
    <div className="ws-preview-tabs">
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const dirty = isFileTabDirty(tab.id);
        return (
          <span
            key={tab.id}
            className="ws-preview-tab"
            data-active={active}
            {...tabHandlers(tab)}
          >
            <button
              type="button"
              onClick={() => onActivate(tab.id)}
              title={tab.relativePath}
              className="flex min-w-0 items-center gap-1.5"
            >
              <FileTypeIcon name={tab.name} size={14} />
              <span className="ws-preview-name">{tab.name}</span>
              {dirty && (
                <span
                  aria-label={t("workspaces.files.unsaved")}
                  title={t("workspaces.files.unsavedTitle")}
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => onClose(tab.id)}
              title={t("workspaces.files.close")}
              aria-label={t("workspaces.files.closeTabAria", {
                name: tab.name,
              })}
              className="shrink-0 rounded-sm p-0.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}
      <button
        type="button"
        onClick={onCloseAll}
        className="ml-auto shrink-0 px-1.5 ui-type-sub text-text-muted hover:text-text"
      >
        {t("workspaces.files.closeAll")}
      </button>

      {menu && menuIndex >= 0 && (
        <MenuPanel
          x={menu.x}
          y={menu.y}
          menuRef={menuRef}
          closing={menuClosing}
        >
          <MenuItem
            icon={X}
            label={t("workspaces.files.close")}
            onClick={() => {
              onClose(menu.value.id);
              closeMenu();
            }}
          />
          <MenuItem
            icon={XCircle}
            label={t("workspaces.files.closeOthers")}
            disabled={tabs.length <= 1}
            onClick={() => {
              onCloseMany(
                tabs.filter((tab) => tab.id !== menu.value.id).map((tab) => tab.id),
              );
              closeMenu();
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={ChevronLeft}
            label={t("workspaces.files.closeLeft")}
            disabled={menuIndex === 0}
            onClick={() => {
              onCloseMany(tabs.slice(0, menuIndex).map((tab) => tab.id));
              closeMenu();
            }}
          />
          <MenuItem
            icon={ChevronRight}
            label={t("workspaces.files.closeRight")}
            disabled={menuIndex === tabs.length - 1}
            onClick={() => {
              onCloseMany(tabs.slice(menuIndex + 1).map((tab) => tab.id));
              closeMenu();
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={Trash2}
            label={t("workspaces.files.closeAll")}
            danger
            onClick={() => {
              onCloseAll();
              closeMenu();
            }}
          />
        </MenuPanel>
      )}
    </div>
  );
}
