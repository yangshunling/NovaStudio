/**
 * 文件 Tab：目录树浏览 + 预览
 *
 * 只做按需展开：进入页面只读根目录，展开哪个目录才读哪个目录。
 * 不做全盘文件索引 / 统计 —— 大仓库下逐个 stat 会明显拖慢页面。
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from "react";
import { AtSign, ChevronLeft, ChevronRight, FolderOpen, RefreshCw, Trash2, X, XCircle } from "lucide-react";
import type { FileEntry, GitStatusKind, Project } from "@shared/types";
import type { GitStatusDetail } from "@shared/git";
import type { FileTab } from "../../stores/fileViewer";
import { ipc } from "../../lib/ipc";
import {
  clearWatchSource,
  setWatchSource,
  subscribeWorkspaceChanges,
} from "../../lib/file-watch";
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
import {
  readExpandedPaths,
  writeExpandedPaths,
} from "../../lib/tree-expansion";
import { WorkspaceEmptyState } from "./workspaceUi";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import { FilePreview } from "../files/FilePreview";
import { displayStatus, GIT_STATUS_META } from "./gitUi";
import { Spinner } from "../ui/Spinner";
import { LoadingState } from "../ui/EmptyState";
import { SearchInput } from "../ui/SearchInput";
import { IconButton } from "../ui/IconButton";
import { useT } from "../../i18n";

const TREE_EXPANSION_SOURCE = "files-tab" as const;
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
  const [rootItems, setRootItems] = useState<FileEntry[]>([]);
  const [childrenByPath, setChildrenByPath] = useState<
    Record<string, FileEntry[]>
  >({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(new Set());
  /** 子目录级读取错误：局部显示在对应目录行下，不替换整棵树 */
  const [dirErrors, setDirErrors] = useState<Record<string, string>>({});
  const [treeError, setTreeError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");
  /** 文件树未保存标记：订阅 file-dirty 变化 */
  const dirtyVersion = useSyncExternalStore(
    subscribeFileDirty,
    getFileDirtyVersion,
  );
  void dirtyVersion;

  const [openTabs, setOpenTabs] = useState<FileTab[]>(() => {
    try {
      const raw = localStorage.getItem(`nova-files-open-tabs:${project.id}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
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
    } catch {
      return [];
    }
  });
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

  // 打开的文件标签按工作区持久化，切换工作区 / 重启后回来仍在
  useEffect(() => {
    try {
      localStorage.setItem(
        `nova-files-open-tabs:${project.id}`,
        JSON.stringify(
          openTabs.map(({ id, projectId, relativePath, name }) => ({
            kind: "file" as const,
            id,
            projectId,
            relativePath,
            name,
          })),
        ),
      );
    } catch {
      // localStorage 不可用时忽略
    }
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

  const projectIdRef = useRef(project.id);
  projectIdRef.current = project.id;
  const lastRequestNonce = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  /** 工作区页切走 / 切到 Git 标签时本组件仍在 DOM 里：隐藏时停掉监听 */
  const visible = useElementVisible(rootRef);

  /** 左侧文件树宽度：可拖拽调整并持久化（默认 340px） */
  const [treeWidth, setTreeWidth] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("nova-files-tree-width");
      const width = raw ? Number(raw) : NaN;
      return Number.isFinite(width)
        ? Math.min(560, Math.max(220, width))
        : 340;
    } catch {
      return 340;
    }
  });
  const treeResizeRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    latest: number;
  } | null>(null);
  const persistTreeWidth = (width: number) => {
    try {
      localStorage.setItem("nova-files-tree-width", String(Math.round(width)));
    } catch {
      // localStorage 不可用时忽略
    }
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

  // 根目录懒加载
  useEffect(() => {
    let cancelled = false;
    setRootItems([]);
    setChildrenByPath({});
    setDirErrors({});
    // 重载（Vite 热更新 / 视图重新挂载）后恢复上次展开的目录
    const restored = readExpandedPaths(project.id, TREE_EXPANSION_SOURCE);
    setExpanded(restored);
    setTreeError(null);
    setLoadingPaths(new Set([""]));

    ipc
      .listFiles(project.id)
      .then((entries) => {
        if (!cancelled) setRootItems(entries);
      })
      .catch((err) => {
        if (!cancelled) setTreeError(toMessage(err));
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingPaths((current) => {
          const next = new Set(current);
          next.delete("");
          return next;
        });
      });

    // 恢复展开状态时把子目录一并读回来，避免出现「展开但内容为空」
    for (const dir of restored) {
      setLoadingPaths((current) => new Set(current).add(dir));
      ipc
        .listFiles(project.id, dir)
        .then((entries) => {
          if (cancelled) return;
          setChildrenByPath((current) => ({ ...current, [dir]: entries }));
        })
        .catch((err) => {
          // 目录已不存在 / 无权限：移除展开标记并记录该目录的错误，避免展开但空白
          if (cancelled) return;
          setDirErrors((current) => ({ ...current, [dir]: toMessage(err) }));
          setExpanded((current) => {
            if (!current.has(dir)) return current;
            const next = new Set(current);
            next.delete(dir);
            writeExpandedPaths(project.id, next, TREE_EXPANSION_SOURCE);
            return next;
          });
        })
        .finally(() => {
          if (cancelled) return;
          setLoadingPaths((current) => {
            const next = new Set(current);
            next.delete(dir);
            return next;
          });
        });
    }

    return () => {
      cancelled = true;
    };
  }, [project.id, reloadKey, revision]);

  /** 文件变更回调读到的必须是最新展开状态 */
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;

  /** 只重拉发生变化、且仍然展开的目录；根目录始终重拉 */
  const refreshChangedDirs = useCallback(async (dirs: string[]) => {
    const requestProjectId = projectIdRef.current;
    await Promise.all(
      dirs.map(async (dir) => {
        if (dir !== "" && !expandedRef.current.has(dir)) return;
        try {
          const entries = await ipc.listFiles(
            requestProjectId,
            dir === "" ? undefined : dir,
          );
          if (projectIdRef.current !== requestProjectId) return;
          if (dir === "") setRootItems(entries);
          else setChildrenByPath((current) => ({ ...current, [dir]: entries }));
        } catch {
          // 目录可能在事件与刷新之间被删除：保留当前行，下次展开时重建
        }
      }),
    );
  }, []);

  /** 监听集合 = 根目录 + 已展开目录；标签页切走或页面隐藏时停止 */
  useEffect(() => {
    if (!visible) return;
    setWatchSource(project.id, "files-tab", ["", ...expanded]);
    return () => clearWatchSource(project.id, "files-tab");
  }, [project.id, expanded, visible]);

  useEffect(() => {
    return subscribeWorkspaceChanges(project.id, (dirs) => {
      void refreshChangedDirs(dirs);
    });
  }, [project.id, refreshChangedDirs]);

  const statusByPath = useMemo(() => {
    const map = new Map<string, GitStatusKind>();
    for (const file of git?.available ? git.files : []) {
      map.set(file.relativePath, displayStatus(file));
    }
    return map;
  }, [git]);

  const directoryChanges = useMemo(() => {
    const map = new Map<string, number>();
    for (const file of git?.available ? git.files : []) {
      let parent = file.relativePath;
      while (true) {
        const slash = parent.lastIndexOf("/");
        if (slash < 0) break;
        parent = parent.slice(0, slash);
        map.set(parent, (map.get(parent) ?? 0) + 1);
      }
    }
    return map;
  }, [git]);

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

    const slash = entry.relativePath.lastIndexOf("/");
    const parent = slash >= 0 ? entry.relativePath.slice(0, slash) : "";
    const without = (list: FileEntry[]) =>
      list.filter((item) => item.relativePath !== entry.relativePath);
    if (parent) {
      setChildrenByPath((current) =>
        current[parent] ? { ...current, [parent]: without(current[parent]) } : current,
      );
    } else {
      setRootItems(without);
    }
    if (entry.isDirectory) {
      setChildrenByPath((current) => {
        const next = { ...current };
        for (const key of Object.keys(next)) if (isUnder(key)) delete next[key];
        return next;
      });
      setExpanded((current) => {
        const next = new Set([...current].filter((path) => !isUnder(path)));
        if (next.size !== current.size) {
          writeExpandedPaths(project.id, next, TREE_EXPANSION_SOURCE);
        }
        return next;
      });
    }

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

  const toggleDirectory = async (entry: FileEntry) => {
    const path = entry.relativePath;
    if (expanded.has(path)) {
      const next = new Set(expanded);
      next.delete(path);
      setExpanded(next);
      writeExpandedPaths(project.id, next, TREE_EXPANSION_SOURCE);
      return;
    }

    const next = new Set(expanded).add(path);
    setExpanded(next);
    writeExpandedPaths(project.id, next, TREE_EXPANSION_SOURCE);
    if (childrenByPath[path]) return;

    const requestProjectId = projectIdRef.current;
    setDirErrors((current) => {
      if (!(path in current)) return current;
      const copy = { ...current };
      delete copy[path];
      return copy;
    });
    setLoadingPaths((current) => new Set(current).add(path));
    try {
      const entries = await ipc.listFiles(requestProjectId, path);
      if (projectIdRef.current !== requestProjectId) return;
      setChildrenByPath((current) => ({ ...current, [path]: entries }));
    } catch (err) {
      if (projectIdRef.current !== requestProjectId) return;
      // 只在该目录行下提示，不影响其它目录展开
      setDirErrors((current) => ({ ...current, [path]: toMessage(err) }));
    } finally {
      if (projectIdRef.current !== requestProjectId) return;
      setLoadingPaths((current) => {
        const next = new Set(current);
        next.delete(path);
        return next;
      });
    }
  };

  /** 目录读取失败后就地重试，成功后自动展开 */
  const retryDirectory = async (entry: FileEntry) => {
    const path = entry.relativePath;
    const requestProjectId = projectIdRef.current;
    setDirErrors((current) => {
      const copy = { ...current };
      delete copy[path];
      return copy;
    });
    setLoadingPaths((current) => new Set(current).add(path));
    try {
      const entries = await ipc.listFiles(requestProjectId, path);
      if (projectIdRef.current !== requestProjectId) return;
      setChildrenByPath((current) => ({ ...current, [path]: entries }));
      setExpanded((current) => {
        if (current.has(path)) return current;
        const next = new Set(current).add(path);
        writeExpandedPaths(requestProjectId, next, TREE_EXPANSION_SOURCE);
        return next;
      });
    } catch (err) {
      if (projectIdRef.current !== requestProjectId) return;
      setDirErrors((current) => ({ ...current, [path]: toMessage(err) }));
    } finally {
      if (projectIdRef.current !== requestProjectId) return;
      setLoadingPaths((current) => {
        const next = new Set(current);
        next.delete(path);
        return next;
      });
    }
  };

  /** 已加载节点搜索：按名称 / 路径过滤 */
  const searchResults = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return null;
    const all = new Map<string, FileEntry>();
    for (const entry of rootItems) all.set(entry.relativePath, entry);
    for (const list of Object.values(childrenByPath)) {
      for (const entry of list) {
        if (!all.has(entry.relativePath)) all.set(entry.relativePath, entry);
      }
    }
    return [...all.values()]
      .filter(
        (entry) =>
          entry.name.toLowerCase().includes(keyword) ||
          entry.relativePath.toLowerCase().includes(keyword),
      )
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  }, [query, rootItems, childrenByPath]);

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
                  className={`h-3.5 w-3.5 ${loadingPaths.has("") ? "animate-spin" : ""}`}
                />
              }
              label={t("workspaces.files.refreshTree")}
              size="sm"
              tone="muted"
              onClick={() => setReloadKey((value) => value + 1)}
            />
          </div>
          <div className="ws-tree min-h-0 flex-1 overflow-y-auto">
            {treeError ? (
              <div className="m-2 rounded-md border border-error/25 bg-error-bg px-2.5 py-2 ui-type-sub text-error">
                {treeError}
                <button
                  type="button"
                  onClick={() => setReloadKey((value) => value + 1)}
                  className="ml-2 font-medium underline"
                >
                  {t("common.retry")}
                </button>
              </div>
            ) : loadingPaths.has("") ? (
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
              <TreeNodes
                entries={rootItems}
                depth={0}
                childrenByPath={childrenByPath}
                expanded={expanded}
                loadingPaths={loadingPaths}
                dirErrors={dirErrors}
                statusByPath={statusByPath}
                directoryChanges={directoryChanges}
                activePath={activePath}
                projectId={project.id}
                isDirty={(relativePath) =>
                  isFileTabDirty(tabIdFor(project.id, relativePath))
                }
                onToggle={toggleDirectory}
                onRetry={retryDirectory}
                onOpen={openFile}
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
// 树
// ============================================================================

interface TreeSharedProps {
  childrenByPath: Record<string, FileEntry[]>;
  expanded: Set<string>;
  loadingPaths: Set<string>;
  dirErrors: Record<string, string>;
  statusByPath: Map<string, GitStatusKind>;
  directoryChanges: Map<string, number>;
  activePath: string | null;
  projectId: string;
  isDirty: (relativePath: string) => boolean;
  onToggle: (entry: FileEntry) => void;
  onRetry: (entry: FileEntry) => void;
  onOpen: (relativePath: string, name: string) => void;
  onReference: (entry: FileEntry) => void;
  onReveal: (entry: FileEntry) => void;
  onDelete: (entry: FileEntry) => void;
}

function TreeNodes({
  entries,
  depth,
  ...shared
}: {
  entries: FileEntry[];
  depth: number;
} & TreeSharedProps) {
  const t = useT();
  return (
    <div
      role={depth === 0 ? "tree" : "group"}
      aria-label={depth === 0 ? t("workspaces.files.treeAria") : undefined}
      className="space-y-0.5"
    >
      {entries.map((entry) => (
        <TreeNode
          key={entry.relativePath}
          entry={entry}
          depth={depth}
          {...shared}
        />
      ))}
    </div>
  );
}

const FILES_TREE_MENU_HEIGHT = 136;

function TreeNode({
  entry,
  depth,
  childrenByPath,
  expanded,
  loadingPaths,
  dirErrors,
  statusByPath,
  directoryChanges,
  activePath,
  projectId,
  isDirty,
  onToggle,
  onRetry,
  onOpen,
  onReference,
  onReveal,
  onDelete,
}: {
  entry: FileEntry;
  depth: number;
} & TreeSharedProps) {
  const t = useT();
  const {
    menu,
    closing: menuClosing,
    open,
    close: closeMenu,
    ref: menuRef,
  } = useContextMenu<null>(MENU_WIDTH, FILES_TREE_MENU_HEIGHT);

  const openMenuAt = (x: number, y: number) => {
    open(null, x, y, FILES_TREE_MENU_HEIGHT);
  };
  const handleContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    openMenuAt(event.clientX, event.clientY);
  };
  const handleMenuKey = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (
      event.key !== "ContextMenu" &&
      !(event.shiftKey && event.key === "F10")
    ) {
      return;
    }
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    openMenuAt(rect.right - MENU_WIDTH, rect.bottom + 4);
  };
  const handleTreeKey = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    handleMenuKey(event);
    if (event.defaultPrevented) return;
    const key = event.key;
    const row = event.currentTarget;
    const tree = row.closest('[role="tree"]');
    if (key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End") {
      if (!tree) return;
      const items = Array.from(
        tree.querySelectorAll<HTMLButtonElement>('[role="treeitem"]'),
      );
      const index = items.indexOf(row);
      if (index < 0) return;
      event.preventDefault();
      const next =
        key === "Home"
          ? 0
          : key === "End"
            ? items.length - 1
            : Math.min(
                items.length - 1,
                Math.max(0, index + (key === "ArrowDown" ? 1 : -1)),
              );
      items[next]?.focus();
      return;
    }
    if (
      key === "ArrowRight" &&
      entry.isDirectory &&
      !expanded.has(entry.relativePath)
    ) {
      event.preventDefault();
      onToggle(entry);
    } else if (
      key === "ArrowLeft" &&
      entry.isDirectory &&
      expanded.has(entry.relativePath)
    ) {
      event.preventDefault();
      onToggle(entry);
    }
  };

  const status = statusByPath.get(entry.relativePath);
  const directoryChangeCount = entry.isDirectory
    ? (directoryChanges.get(entry.relativePath) ?? 0)
    : 0;
  const dirty = !entry.isDirectory && isDirty(entry.relativePath);
  const active = !entry.isDirectory && activePath === entry.relativePath;
  const dirError = entry.isDirectory
    ? dirErrors[entry.relativePath]
    : undefined;

  const menuPanel = menu && (
    <MenuPanel
      x={menu.x}
      y={menu.y}
      menuRef={menuRef}
      closing={menuClosing}
    >
      <MenuItem
               icon={AtSign}
        label={t("workspaces.files.referenceToInput")}
        onClick={() => {
          closeMenu();
          onReference(entry);
        }}
      />
      <MenuItem
        icon={FolderOpen}
        label={t("workspaces.files.revealInFolder")}
        disabled={status === "deleted"}
        onClick={() => {
          closeMenu();
          onReveal(entry);
        }}
      />
      <MenuSeparator />
      <MenuItem
        icon={Trash2}
        label={
          entry.isDirectory
            ? t("workspaces.files.deleteFolder")
            : t("workspaces.files.deleteFile")
        }
        danger
        disabled={status === "deleted"}
        onClick={() => {
          closeMenu();
          onDelete(entry);
        }}
      />
    </MenuPanel>
  );

  if (entry.isDirectory) {
    const open = expanded.has(entry.relativePath);
    const loading = loadingPaths.has(entry.relativePath);

    return (
      <div>
        <button
          type="button"
          role="treeitem"
          aria-expanded={open}
          onClick={() => onToggle(entry)}
          onContextMenu={handleContextMenu}
          onKeyDown={handleTreeKey}
          title={entry.relativePath}
          className="ws-tree-row"
          style={{ paddingLeft: 8 + depth * 14 }}
        >
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform ${
              open ? "rotate-90" : ""
            }`}
          />
          <FolderTypeIcon open={open} />
          <span className="ws-tree-name">{entry.name}</span>
          {directoryChangeCount > 0 && (
            <span
              title={t("workspaces.files.dirChangeCount", {
                count: directoryChangeCount,
              })}
              className="ws-counter"
              data-tone="warning"
            >
              {directoryChangeCount}
            </span>
          )}
          {loading && (
            <Spinner className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          )}
        </button>

        {dirError && (
          <div
            className="flex items-center gap-1.5 py-1 pr-1.5 ui-type-sub text-error"
            style={{ paddingLeft: 24 + depth * 14 }}
          >
            <span className="min-w-0 flex-1 truncate" title={dirError}>
              {t("workspaces.files.readFailed", { error: dirError })}
            </span>
            <button
              type="button"
              onClick={() => onRetry(entry)}
              className="shrink-0 underline underline-offset-2"
            >
              {t("common.retry")}
            </button>
          </div>
        )}

        {open && (
          <TreeNodes
            entries={childrenByPath[entry.relativePath] ?? []}
            depth={depth + 1}
            childrenByPath={childrenByPath}
            expanded={expanded}
            loadingPaths={loadingPaths}
            dirErrors={dirErrors}
            statusByPath={statusByPath}
            directoryChanges={directoryChanges}
            activePath={activePath}
            projectId={projectId}
            isDirty={isDirty}
            onToggle={onToggle}
            onRetry={onRetry}
            onOpen={onOpen}
            onReference={onReference}
            onReveal={onReveal}
            onDelete={onDelete}
          />
        )}
        {menuPanel}
      </div>
    );
  }

  const statusMeta = status ? GIT_STATUS_META[status] : null;
  return (
    <>
      <button
        type="button"
        role="treeitem"
        aria-current={active ? "true" : undefined}
        disabled={status === "deleted"}
        onClick={() => onOpen(entry.relativePath, entry.name)}
        onContextMenu={handleContextMenu}
        onKeyDown={handleTreeKey}
        title={entry.relativePath}
        className={`ws-tree-row ${active ? "ui-row-active text-text" : ""}`}
        style={{ paddingLeft: 30 + depth * 14 }}
      >
        <FileTypeIcon
          name={entry.name}
          toneClassName={statusMeta?.textClass}
        />
        <span className="ws-tree-name">{entry.name}</span>
        {dirty && (
          <span
            aria-label={t("workspaces.files.unsaved")}
            title={t("workspaces.files.unsavedTitle")}
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
          />
        )}
        {statusMeta && (
          <span
                       title={t(statusMeta.textKey)}
            className="ws-status"
            data-status={status ?? "changed"}
          >
            {statusMeta.label}
          </span>
        )}
      </button>
      {menuPanel}
    </>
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
