/**
 * 工作区文件面板
 *
 * 右侧第三栏，按当前项目 cwd 懒加载目录树。
 * 根目录与每个展开的目录分别走 project:listFiles，避免一次扫描整个工程。
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AtSign,
  ChevronRight,
  FolderOpen,
  PanelRightClose,
  RotateCw,
  Trash2,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import {
  confirmDiscardFileChanges,
  dirtyFileNamesUnder,
  forgetFileTabsUnder,
} from "../../lib/file-dirty";
import {
  clearWatchSource,
  setWatchSource,
  subscribeWorkspaceChanges,
} from "../../lib/file-watch";
import { useElementVisible } from "../../hooks/useElementVisible";
import { useContextMenu } from "../../hooks/useContextMenu";
import { useGitStatusRefresh } from "../../hooks/useGitStatusRefresh";
import {
  readExpandedPaths,
  writeExpandedPaths,
} from "../../lib/tree-expansion";
import {
  requestComposerFocus,
  requestComposerReference,
} from "../../lib/chat-events";
import { MENU_WIDTH, MenuItem, MenuPanel, MenuSeparator } from "../ui/Menu";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import { EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import { PageHeader } from "../ui/Page";
import { IconButton } from "../ui/IconButton";
import type {
  FileEntry,
  GitStatusKind,
  GitStatusSummary,
  Project,
} from "@shared/types";
import { clamp } from "@shared/math";
import { Spinner } from "../ui/Spinner";
import { SearchInput } from "../ui/SearchInput";
import { useT } from "../../i18n";
import { KEY_WORKSPACE_WIDTH, readNumber, writeNumber, remove as removeStorage } from "../../storage";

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

/** 文件树右键菜单尺寸：引用 + 在文件夹中显示 + 分割线 + 删除 */
const TREE_MENU_HEIGHT = 168;
const TREE_EXPANSION_SOURCE = "workspace-panel" as const;

function readStoredWidth(): number | null {
  const raw = readNumber(WORKSPACE_WIDTH_KEY);
  if (raw === null) return null;
  return clampWidth(raw);
}

interface GitStatusMeta {
  label: string;
  textClass: string;
  /** 行尾状态胶囊的底色 + 文字色 */
  badge: string;
}

interface DirectoryGitStatus {
  status: GitStatusKind;
  count: number;
}

const GIT_STATUS_META: Record<GitStatusKind, GitStatusMeta> = {
  untracked: {
    label: "U",
    textClass: "text-git-added",
    badge: "text-git-added",
  },
  added: {
    label: "A",
    textClass: "text-git-added",
    badge: "text-git-added",
  },
  modified: {
    label: "M",
    textClass: "text-git-modified",
    badge: "text-git-modified",
  },
  deleted: {
    label: "D",
    textClass: "text-git-deleted",
    badge: "text-git-deleted",
  },
  renamed: {
    label: "R",
    textClass: "text-git-renamed",
    badge: "text-git-renamed",
  },
  copied: {
    label: "C",
    textClass: "text-git-copied",
    badge: "text-git-copied",
  },
  conflicted: {
    label: "!",
    textClass: "text-git-conflicted",
    badge: "text-git-conflicted",
  },
  changed: {
    label: "M",
    textClass: "text-text-secondary",
    badge: "bg-surface-hover text-text-muted",
  },
};

const GIT_STATUS_PRIORITY: Record<GitStatusKind, number> = {
  changed: 0,
  modified: 1,
  copied: 2,
  renamed: 3,
  added: 4,
  untracked: 4,
  deleted: 5,
  conflicted: 6,
};

function buildGitStatusIndex(status: GitStatusSummary | null): {
  statusByPath: Map<string, GitStatusKind>;
  directoryStatusByPath: Map<string, DirectoryGitStatus>;
} {
  const statusByPath = new Map<string, GitStatusKind>();
  const directoryStatusByPath = new Map<string, DirectoryGitStatus>();
  if (!status?.available) return { statusByPath, directoryStatusByPath };

  for (const file of status.files) {
    statusByPath.set(file.relativePath, file.status);

    let parent = file.relativePath;
    while (true) {
      const slash = parent.lastIndexOf("/");
      if (slash < 0) break;
      parent = parent.slice(0, slash);

      const current = directoryStatusByPath.get(parent);
      if (!current) {
        directoryStatusByPath.set(parent, { status: file.status, count: 1 });
      } else {
        directoryStatusByPath.set(parent, {
          status:
            GIT_STATUS_PRIORITY[file.status] > GIT_STATUS_PRIORITY[current.status]
              ? file.status
              : current.status,
          count: current.count + 1,
        });
      }
    }
  }

  return { statusByPath, directoryStatusByPath };
}

function overlayDeletedEntries(
  entries: FileEntry[],
  directoryPath: string,
  deletedPaths: string[],
): FileEntry[] {
  if (deletedPaths.length === 0) return entries;

  const existingPaths = new Set(entries.map((entry) => entry.relativePath));
  const additions = new Map<string, FileEntry>();
  const prefix = directoryPath ? `${directoryPath}/` : "";

  for (const deletedPath of deletedPaths) {
    if (!deletedPath.startsWith(prefix)) continue;
    const remainder = deletedPath.slice(prefix.length);
    if (!remainder) continue;

    const slash = remainder.indexOf("/");
    const isDirectory = slash >= 0;
    const relativePath = isDirectory
      ? `${prefix}${remainder.slice(0, slash)}`
      : deletedPath;
    if (existingPaths.has(relativePath) || additions.has(relativePath)) continue;

    additions.set(relativePath, {
      name: relativePath.slice(relativePath.lastIndexOf("/") + 1),
      relativePath,
      isDirectory,
    });
  }

  if (additions.size === 0) return entries;
  return [...entries, ...additions.values()].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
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
  const [rootItems, setRootItems] = useState<FileEntry[]>([]);
  const [childrenByPath, setChildrenByPath] = useState<Record<string, FileEntry[]>>({});
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(new Set());
  /** 单个未展开 / 已展开目录的读取错误：只在该目录行下提示，不替换整棵树 */
  const [dirErrors, setDirErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  /** 根目录错误态的重试触发器：自增后重新执行项目加载 effect */
  const [reloadKey, setReloadKey] = useState(0);
  /** 树内搜索关键字：仅在已加载的目录节点中过滤 */
  const [query, setQuery] = useState("");
  const [gitStatus, setGitStatus] = useState<GitStatusSummary | null>(null);
  const [panelWidth, setPanelWidth] = useState<number | null>(readStoredWidth);
  const [resizing, setResizing] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  /** 切到别的页面时面板被隐藏：此时不保留目录监听 */
  const panelVisible = useElementVisible(panelRef);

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

  /** 文件变更回调里读到的必须是最新展开状态，不能是订阅那一刻的闭包 */
  const expandedPathsRef = useRef(expandedPaths);
  expandedPathsRef.current = expandedPaths;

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

  useEffect(() => {
    let cancelled = false;

    setRootItems([]);
    setChildrenByPath({});
    setDirErrors({});
    // 重载（Vite 热更新 / 视图重新挂载）后恢复上次展开的目录
    const restored = readExpandedPaths(projectId, TREE_EXPANSION_SOURCE);
    setExpandedPaths(restored);
    setError(null);
    setGitStatus(null);

    if (!projectId) {
      setLoadingPaths(new Set());
      return;
    }

    setLoadingPaths(new Set([""]));
    ipc
      .listFiles(projectId)
      .then((entries) => {
        if (cancelled) return;
        setRootItems(entries);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(toMessage(err));
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingPaths((current) => {
          const next = new Set(current);
          next.delete("");
          return next;
        });
      });

    /*
     * 恢复展开状态时必须把子目录一起读回来，否则重载后会出现
     * 「箭头是展开的、内容却是空的」。
     */
    for (const dir of restored) {
      setLoadingPaths((current) => new Set(current).add(dir));
      ipc
        .listFiles(projectId, dir)
        .then((entries) => {
          if (cancelled) return;
          setChildrenByPath((current) => ({ ...current, [dir]: entries }));
        })
        .catch((err) => {
          /*
           * 目录已不存在 / 无权限：从展开集合里移除并记录出错目录，
           * 避免出现「箭头展开但内容空白」的假状态。
           */
          if (cancelled) return;
          setDirErrors((current) => ({ ...current, [dir]: toMessage(err) }));
          setExpandedPaths((current) => {
            if (!current.has(dir)) return current;
            const next = new Set(current);
            next.delete(dir);
            writeExpandedPaths(projectId, next, TREE_EXPANSION_SOURCE);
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
  }, [projectId, reloadKey]);

  /** 只重拉发生变化、且仍然展开的目录；根目录始终重拉 */
  const refreshChangedDirs = useCallback(async (dirs: string[]) => {
    const requestProjectId = projectIdRef.current;
    if (!requestProjectId) return;
    await Promise.all(
      dirs.map(async (dir) => {
        if (dir !== "" && !expandedPathsRef.current.has(dir)) return;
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

  /** 监听集合 = 根目录 + 已展开目录；收起目录、切项目或面板隐藏时同步收缩 */
  useEffect(() => {
    if (!projectId || !panelVisible) return;
    setWatchSource(projectId, "workspace-panel", ["", ...expandedPaths]);
    return () => clearWatchSource(projectId, "workspace-panel");
  }, [projectId, expandedPaths, panelVisible]);

  useEffect(() => {
    if (!projectId) return;
    return subscribeWorkspaceChanges(projectId, (dirs) => {
      void refreshChangedDirs(dirs);
    });
  }, [projectId, refreshChangedDirs]);

  const toggleDirectory = async (entry: FileEntry) => {
    if (expandedPaths.has(entry.relativePath)) {
      const next = new Set(expandedPaths);
      next.delete(entry.relativePath);
      setExpandedPaths(next);
      writeExpandedPaths(projectId, next, TREE_EXPANSION_SOURCE);
      return;
    }

    const next = new Set(expandedPaths).add(entry.relativePath);
    setExpandedPaths(next);
    writeExpandedPaths(projectId, next, TREE_EXPANSION_SOURCE);
    if (childrenByPath[entry.relativePath]) return;

    const requestProjectId = projectId;
    setDirErrors((current) => {
      if (!(entry.relativePath in current)) return current;
      const next = { ...current };
      delete next[entry.relativePath];
      return next;
    });
    setLoadingPaths((current) => new Set(current).add(entry.relativePath));
    try {
      const entries = await ipc.listFiles(requestProjectId, entry.relativePath);
      if (projectIdRef.current !== requestProjectId) return;
      setChildrenByPath((current) => ({
        ...current,
        [entry.relativePath]: entries,
      }));
    } catch (err) {
      if (projectIdRef.current !== requestProjectId) return;
      // 目录级错误：只在该目录下提示，不替换整棵树
      setDirErrors((current) => ({
        ...current,
        [entry.relativePath]: toMessage(err),
      }));
    } finally {
      if (projectIdRef.current !== requestProjectId) return;
      setLoadingPaths((current) => {
        const next = new Set(current);
        next.delete(entry.relativePath);
        return next;
      });
    }
  };

  /** 展开目录失败后原地重试：重新拉取该目录，成功后清除错误状态 */
  const retryDirectory = async (entry: FileEntry) => {
    const requestProjectId = projectId;
    if (!requestProjectId) return;
    setDirErrors((current) => {
      const next = { ...current };
      delete next[entry.relativePath];
      return next;
    });
    setLoadingPaths((current) => new Set(current).add(entry.relativePath));
    try {
      const entries = await ipc.listFiles(requestProjectId, entry.relativePath);
      if (projectIdRef.current !== requestProjectId) return;
      setChildrenByPath((current) => ({
        ...current,
        [entry.relativePath]: entries,
      }));
      setExpandedPaths((current) => {
        if (current.has(entry.relativePath)) return current;
        const next = new Set(current).add(entry.relativePath);
        writeExpandedPaths(requestProjectId, next, TREE_EXPANSION_SOURCE);
        return next;
      });
    } catch (err) {
      if (projectIdRef.current !== requestProjectId) return;
      setDirErrors((current) => ({
        ...current,
        [entry.relativePath]: toMessage(err),
      }));
    } finally {
      if (projectIdRef.current !== requestProjectId) return;
      setLoadingPaths((current) => {
        const next = new Set(current);
        next.delete(entry.relativePath);
        return next;
      });
    }
  };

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

    /** 自身与全部后代（文件树路径统一以 / 分隔） */
    const prefix = `${entry.relativePath}/`;
    const isUnder = (path: string) =>
      path === entry.relativePath || path.startsWith(prefix);

    // 父目录列表里摘掉这一行
    const slash = entry.relativePath.lastIndexOf("/");
    const parent = slash >= 0 ? entry.relativePath.slice(0, slash) : "";
    const without = (list: FileEntry[]) =>
      list.filter((item) => item.relativePath !== entry.relativePath);
    if (parent) {
      setChildrenByPath((current) =>
        current[parent]
          ? { ...current, [parent]: without(current[parent]) }
          : current,
      );
    } else {
      setRootItems(without);
    }

    if (entry.isDirectory) {
      // 已缓存的后代目录列表与展开记录一并丢弃：目录已不存在，留着会挡住重建
      setChildrenByPath((current) => {
        const next = { ...current };
        for (const key of Object.keys(next)) if (isUnder(key)) delete next[key];
        return next;
      });
      const current = expandedPathsRef.current;
      const next = new Set([...current].filter((path) => !isUnder(path)));
      if (next.size !== current.size) {
        setExpandedPaths(next);
        writeExpandedPaths(owner.id, next, TREE_EXPANSION_SOURCE);
      }
    }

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
  }, [t, fileTabs, activeTabId, closeTabs, activateTab]);

  const isLoadingRoot = loadingPaths.has("");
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
    () => buildGitStatusIndex(gitStatus),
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
  const searchResults = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return null;
    const seen = new Set<string>();
    const result: FileEntry[] = [];
    const push = (entry: FileEntry) => {
      if (seen.has(entry.relativePath)) return;
      seen.add(entry.relativePath);
      if (
        entry.name.toLowerCase().includes(keyword) ||
        entry.relativePath.toLowerCase().includes(keyword)
      ) {
        result.push(entry);
      }
    };
    const walk = (entries: FileEntry[]) => {
      for (const entry of entries) {
        push(entry);
        if (entry.isDirectory) {
          const children = childrenByPath[entry.relativePath];
          if (children) walk(children);
        }
      }
    };
    walk(displayRootItems);
    return result.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.relativePath.localeCompare(b.relativePath);
    });
  }, [query, displayRootItems, childrenByPath]);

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
                onClick={() => setReloadKey((value) => value + 1)}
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
              onRetry={() => setReloadKey((value) => value + 1)}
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
            <TreeNodes
              entries={displayRootItems}
              depth={0}
              childrenByPath={childrenByPath}
              expandedPaths={expandedPaths}
              loadingPaths={loadingPaths}
              dirErrors={dirErrors}
              statusByPath={statusByPath}
              directoryStatusByPath={directoryStatusByPath}
              deletedPaths={deletedPaths}
              projectId={project?.id ?? ""}
              activeTabId={activeTabId}
              activePath={activePath}
              allowReference={allowReference}
              onOpenFile={(entry) => {
                if (project) void handleOpenFile(entry, project);
              }}
              onToggleDirectory={toggleDirectory}
              onRetryDirectory={(entry) => void retryDirectory(entry)}
              onReferenceFile={(entry) => {
                if (project) referenceFile(entry, project);
              }}
              onRevealFile={(entry) => {
                if (project) void revealFile(entry, project);
              }}
              onDeleteFile={(entry) => {
                if (project) void deleteFile(entry, project);
              }}
            />
          )}
        </div>
      </aside>
    </>
  );
});

function TreeNodes({
  entries,
  depth,
  childrenByPath,
  expandedPaths,
  loadingPaths,
  dirErrors,
  statusByPath,
  directoryStatusByPath,
  deletedPaths,
  projectId,
  activeTabId,
  activePath,
  allowReference,
  onOpenFile,
  onToggleDirectory,
  onRetryDirectory,
  onReferenceFile,
  onRevealFile,
  onDeleteFile,
}: {
  entries: FileEntry[];
  depth: number;
  childrenByPath: Record<string, FileEntry[]>;
  expandedPaths: Set<string>;
  loadingPaths: Set<string>;
  dirErrors: Record<string, string>;
  statusByPath: Map<string, GitStatusKind>;
  directoryStatusByPath: Map<string, DirectoryGitStatus>;
  deletedPaths: string[];
  projectId: string;
  activeTabId: string | null;
  /** 外部指定的活动文件；undefined 时跟随 activeTabId */
  activePath?: string | null;
  allowReference: boolean;
  onOpenFile: (entry: FileEntry) => void;
  onToggleDirectory: (entry: FileEntry) => void;
  onRetryDirectory: (entry: FileEntry) => void;
  /** 右键：把文件 / 目录路径引用到输入框 */
  onReferenceFile: (entry: FileEntry) => void;
  /** 右键：在系统文件管理器中显示 */
  onRevealFile: (entry: FileEntry) => void;
  /** 右键：删除文件 / 文件夹（移入系统回收站） */
  onDeleteFile: (entry: FileEntry) => void;
}) {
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
          childrenByPath={childrenByPath}
          expandedPaths={expandedPaths}
          loadingPaths={loadingPaths}
          dirErrors={dirErrors}
          statusByPath={statusByPath}
          directoryStatusByPath={directoryStatusByPath}
          deletedPaths={deletedPaths}
          projectId={projectId}
          activeTabId={activeTabId}
          activePath={activePath}
          allowReference={allowReference}
          onOpenFile={onOpenFile}
          onToggleDirectory={onToggleDirectory}
          onRetryDirectory={onRetryDirectory}
          onReferenceFile={onReferenceFile}
          onRevealFile={onRevealFile}
          onDeleteFile={onDeleteFile}
        />
      ))}
    </div>
  );
}

function TreeNode({
  entry,
  depth,
  childrenByPath,
  expandedPaths,
  loadingPaths,
  dirErrors,
  statusByPath,
  directoryStatusByPath,
  deletedPaths,
  projectId,
  activeTabId,
  activePath,
  allowReference,
  onOpenFile,
  onToggleDirectory,
  onRetryDirectory,
  onReferenceFile,
  onRevealFile,
  onDeleteFile,
}: {
  entry: FileEntry;
  depth: number;
  childrenByPath: Record<string, FileEntry[]>;
  expandedPaths: Set<string>;
  loadingPaths: Set<string>;
  dirErrors: Record<string, string>;
  statusByPath: Map<string, GitStatusKind>;
  directoryStatusByPath: Map<string, DirectoryGitStatus>;
  deletedPaths: string[];
  projectId: string;
  activeTabId: string | null;
  activePath?: string | null;
  allowReference: boolean;
  onOpenFile: (entry: FileEntry) => void;
  onToggleDirectory: (entry: FileEntry) => void;
  onRetryDirectory: (entry: FileEntry) => void;
  onReferenceFile: (entry: FileEntry) => void;
  onRevealFile: (entry: FileEntry) => void;
  onDeleteFile: (entry: FileEntry) => void;
}) {
  const t = useT();
  /** 右键菜单坐标（视口坐标）；null 表示关闭 */
  const {
    menu,
    closing: menuClosing,
    open,
    close: closeMenu,
    ref: menuRef,
  } = useContextMenu<null>(MENU_WIDTH, TREE_MENU_HEIGHT);

  const openMenuAt = (x: number, y: number) => {
    // 没有「引用到输入框」时少一项，收拢高度避免菜单浮在半空
    open(null, x, y, allowReference ? TREE_MENU_HEIGHT : TREE_MENU_HEIGHT - 36);
  };

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    openMenuAt(event.clientX, event.clientY);
  };

  /** 键盘打开菜单：菜单键或 Shift+F10，位置贴住行的右下角 */
  const handleMenuKey = (event: React.KeyboardEvent) => {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
      return;
    }
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    openMenuAt(rect.right - MENU_WIDTH, rect.bottom + 4);
  };

  /** 树键盘导航：方向键上下移动、左右折叠展开、Home / End 到首尾 */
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
    if (key === "ArrowRight" && entry.isDirectory && !expandedPaths.has(entry.relativePath)) {
      event.preventDefault();
      onToggleDirectory(entry);
    } else if (key === "ArrowLeft" && entry.isDirectory && expandedPaths.has(entry.relativePath)) {
      event.preventDefault();
      onToggleDirectory(entry);
    }
  };

  const expanded = expandedPaths.has(entry.relativePath);
  const loading = loadingPaths.has(entry.relativePath);
  const children = useMemo(
    () =>
      overlayDeletedEntries(
        childrenByPath[entry.relativePath] ?? [],
        entry.relativePath,
        deletedPaths,
      ),
    [childrenByPath, deletedPaths, entry.relativePath],
  );
  const status = statusByPath.get(entry.relativePath);
  const statusMeta = status ? GIT_STATUS_META[status] : null;
  const directoryStatus = entry.isDirectory
    ? directoryStatusByPath.get(entry.relativePath)
    : null;
  const directoryMeta = directoryStatus
    ? GIT_STATUS_META[directoryStatus.status]
    : null;
  const fileTabId = `${projectId}:${entry.relativePath}`;
  const isActiveFile =
    !entry.isDirectory &&
    (activePath !== undefined
      ? activePath === entry.relativePath
      : activeTabId === fileTabId);
  /*
   * 树行与变更行共用同一套几何：
   * 6px 起始内边距 + 14px 展开槽 + 16px 图标，目录与文件图标始终对齐；
   * 每层缩进 12px，窄栏里深层目录也不会把文件名挤没。
   */
  const rowClass =
    "ui-cv-row ui-tree-row relative flex h-control-sm w-full items-center gap-1.5 rounded-md pr-1.5 text-left ui-type-body transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

  return (
    <div>
      {entry.isDirectory ? (
        <button
          type="button"
          role="treeitem"
          aria-expanded={expanded}
          onClick={() => onToggleDirectory(entry)}
          onContextMenu={handleContextMenu}
          onKeyDown={handleTreeKey}
          title={entry.relativePath}
          className={`${rowClass} ${
            expanded ? "text-text" : "text-text-secondary"
          } hover:bg-surface-hover hover:text-text`}
          style={{ paddingLeft: 6 + depth * 12 }}
        >
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform duration-150 ${
              expanded ? "rotate-90" : ""
            }`}
          />
          <FolderTypeIcon open={expanded} />
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          {directoryStatus && (
            <span
              title={t("workspaces.files.dirChangeCount", {
                count: directoryStatus.count,
              })}
              className={`shrink-0 ui-type-sub tabular-nums leading-4 ${
                directoryMeta?.textClass ?? "text-text-muted"
              }`}
            >
              {directoryStatus.count}
            </span>
          )}
          {loading && <Spinner className="h-3.5 w-3.5 shrink-0 text-text-muted" />}
        </button>
      ) : (
        <button
          type="button"
          role="treeitem"
          aria-current={isActiveFile ? "true" : undefined}
          disabled={status === "deleted"}
          onClick={() => onOpenFile(entry)}
          onContextMenu={handleContextMenu}
          onKeyDown={handleTreeKey}
          title={entry.relativePath}
          className={`${rowClass} ${
            isActiveFile
              ? "ui-row-active text-text"
              : status === "deleted"
                ? "cursor-not-allowed text-text-muted"
                : "text-text-secondary hover:bg-surface-hover hover:text-text"
          }`}
          style={{ paddingLeft: 6 + depth * 12 }}
        >
          {isActiveFile && (
            <span
              aria-hidden
              className="ui-row-rail absolute left-0 top-1/2 h-4 w-indicator -translate-y-1/2 rounded-full"
            />
          )}
          {/* 与目录的展开箭头同宽：文件图标和文件夹图标落在同一条竖线上 */}
          <span aria-hidden className="w-3.5 shrink-0" />
          <FileTypeIcon name={entry.name} />
          <span
            className={`min-w-0 flex-1 truncate ${
              status === "deleted" ? "line-through" : ""
            }`}
          >
            {entry.name}
          </span>
          {statusMeta && (
            <span
              title={status}
              className={`w-4 shrink-0 text-center ui-type-sub font-medium leading-4 ${statusMeta.badge}`}
            >
              {statusMeta.label}
            </span>
          )}
        </button>
      )}

      {entry.isDirectory && dirErrors[entry.relativePath] && (
        <div
          className="flex items-center gap-1.5 py-1 pr-1.5 ui-type-sub text-error"
          style={{ paddingLeft: 30 + depth * 12 }}
        >
          <span
            className="min-w-0 flex-1 truncate"
            title={dirErrors[entry.relativePath]}
          >
            {t("workspaces.files.readFailed", {
              error: dirErrors[entry.relativePath],
            })}
          </span>
          <button
            type="button"
            onClick={() => onRetryDirectory(entry)}
            className="shrink-0 underline underline-offset-2"
          >
            {t("common.retry")}
          </button>
        </div>
      )}

      {/*
        右键菜单挂在行的外层，而不是按钮内部：portal 里的点击会沿 React 树
        冒泡回来，外层没有 onClick，不会误触「展开目录 / 打开文件」。
      */}
      {menu && (
        <MenuPanel
          x={menu.x}
          y={menu.y}
          menuRef={menuRef}
          closing={menuClosing}
        >
          {allowReference && (
            <MenuItem
              icon={AtSign}
              label={t("workspaces.files.referenceToInput")}
              onClick={() => {
                closeMenu();
                onReferenceFile(entry);
              }}
            />
          )}
          <MenuItem
            icon={FolderOpen}
            label={t("workspaces.files.revealInFolder")}
            disabled={status === "deleted"}
            onClick={() => {
              closeMenu();
              onRevealFile(entry);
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
              onDeleteFile(entry);
            }}
          />
        </MenuPanel>
      )}

      {entry.isDirectory && expanded && children && (
        <TreeNodes
          entries={children}
          depth={depth + 1}
          childrenByPath={childrenByPath}
          expandedPaths={expandedPaths}
          loadingPaths={loadingPaths}
          dirErrors={dirErrors}
          statusByPath={statusByPath}
          directoryStatusByPath={directoryStatusByPath}
          deletedPaths={deletedPaths}
          projectId={projectId}
          activeTabId={activeTabId}
          activePath={activePath}
          allowReference={allowReference}
          onOpenFile={onOpenFile}
          onToggleDirectory={onToggleDirectory}
          onRetryDirectory={onRetryDirectory}
          onReferenceFile={onReferenceFile}
          onRevealFile={onRevealFile}
          onDeleteFile={onDeleteFile}
        />
      )}
    </div>
  );
}
