/**
 * 文件树状态、懒加载与 Git 状态索引
 *
 * 两套文件树（工作区页 FilesTab 与右侧 WorkspacePanel）共用同一套逻辑：
 * - 根目录懒加载，展开哪个目录才读哪个目录；
 * - 展开状态按工作区 + 入口来源持久化（tree-expansion）；
 * - 监听「根目录 + 已展开目录」的文件变动，只重拉发生变化的目录；
 * - 目录级读取错误只显示在对应目录行下，不替换整棵树；
 * - 已加载节点搜索与文件 / 目录的 Git 状态聚合也在本模块。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { FileEntry, GitStatusKind } from "@shared/types";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import {
  clearWatchSource,
  setWatchSource,
  subscribeWorkspaceChanges,
} from "../../../lib/file-watch";
import {
  readExpandedPaths,
  writeExpandedPaths,
  type TreeExpansionSource,
} from "../../../lib/tree-expansion";

/** 恢复展开目录时同时读取的最大目录数 */
const RESTORE_CONCURRENCY = 4;

/** 搜索结果最多渲染的条数（超出时界面给出截断提示） */
export const SEARCH_RESULT_LIMIT = 300;

interface UseFileTreeOptions {
  projectId: string;
  /** 展开状态持久化来源，同时作为文件监听来源标识 */
  source: TreeExpansionSource;
  /** 元素当前在屏幕上可见；隐藏时停掉目录监听 */
  visible: boolean;
  /** 外部信号（如分支切换）变化时整棵树重新加载 */
  reloadSignal?: number;
}

interface FileTreeController {
  rootItems: FileEntry[];
  childrenByPath: Record<string, FileEntry[]>;
  expandedPaths: Set<string>;
  loadingPaths: Set<string>;
  dirErrors: Record<string, string>;
  error: string | null;
  query: string;
  isLoadingRoot: boolean;
  setQuery: (query: string) => void;
  reload: () => void;
  toggleDirectory: (entry: FileEntry) => Promise<void>;
  /**
   * 定位并展开某个目录（含全部祖先），按需补读缺失的子目录。
   * 用于搜索结果跳转：不能用 toggle，否则已展开目录反而会被收起、
   * 祖先未展开时清空搜索后仍看不到目标。
   */
  revealDirectory: (relativePath: string) => Promise<void>;
  retryDirectory: (entry: FileEntry) => Promise<void>;
  /** 删除成功后同步剔除已缓存的节点、子目录与展开记录 */
  removeEntryFromTree: (entry: FileEntry) => void;
}

export function useFileTree({
  projectId,
  source,
  visible,
  reloadSignal,
}: UseFileTreeOptions): FileTreeController {
  const [rootItems, setRootItems] = useState<FileEntry[]>([]);
  const [childrenByPath, setChildrenByPath] = useState<Record<string, FileEntry[]>>({});
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(new Set());
  const [dirErrors, setDirErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");

  const projectIdRef = useRef(projectId);
  // 同步赋值：异步回调 / 事件里读到的必须是当前项目
  projectIdRef.current = projectId;

  /** 文件变更回调里读到的必须是最新展开状态，不能是订阅那一刻的闭包 */
  const expandedPathsRef = useRef(expandedPaths);
  expandedPathsRef.current = expandedPaths;

  /** 定位展开时避免重复读取已经缓存的目录 */
  const childrenByPathRef = useRef(childrenByPath);
  childrenByPathRef.current = childrenByPath;

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  // 根目录懒加载
  useEffect(() => {
    let cancelled = false;
    setRootItems([]);
    setChildrenByPath({});
    setDirErrors({});
    // 重载（Vite 热更新 / 视图重新挂载）后恢复上次展开的目录
    const restoredSet = readExpandedPaths(projectId, source);
    const restored = [...restoredSet];
    setExpandedPaths(restoredSet);
    setError(null);

    if (!projectId) {
      setLoadingPaths(new Set());
      return;
    }

    setLoadingPaths(new Set([""]));
    ipc
      .listFiles(projectId)
      .then((entries) => {
        if (!cancelled) setRootItems(entries);
      })
      .catch((err) => {
        if (!cancelled) setError(toMessage(err));
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingPaths((current) => {
          const next = new Set(current);
          next.delete("");
          return next;
        });
      });

    // 恢复展开状态时把子目录一并读回来，避免出现「展开但内容为空」。
    // 分批读取，每批最多 RESTORE_CONCURRENCY 个，避免瞬时并发过多。
    void (async () => {
      for (
        let start = 0;
        start < restored.length;
        start += RESTORE_CONCURRENCY
      ) {
        if (cancelled) return;
        const batch = restored.slice(start, start + RESTORE_CONCURRENCY);
        await Promise.all(
          batch.map(async (dir) => {
            setLoadingPaths((current) => new Set(current).add(dir));
            try {
              const entries = await ipc.listFiles(projectId, dir);
              if (cancelled) return;
              setChildrenByPath((current) => ({ ...current, [dir]: entries }));
            } catch (err) {
              // 目录已不存在 / 无权限：移除展开标记并记录该目录的错误，避免展开但空白
              if (cancelled) return;
              setDirErrors((current) => ({ ...current, [dir]: toMessage(err) }));
              setExpandedPaths((current) => {
                if (!current.has(dir)) return current;
                const next = new Set(current);
                next.delete(dir);
                writeExpandedPaths(projectId, next, source);
                return next;
              });
            } finally {
              if (!cancelled) {
                setLoadingPaths((current) => {
                  const next = new Set(current);
                  next.delete(dir);
                  return next;
                });
              }
            }
          }),
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [projectId, reloadKey, reloadSignal, source]);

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

  /** 监听集合 = 根目录 + 已展开目录；切项目、收起目录或隐藏时同步收缩 */
  useEffect(() => {
    if (!projectId || !visible) return;
    setWatchSource(projectId, source, ["", ...expandedPaths]);
    return () => clearWatchSource(projectId, source);
  }, [projectId, expandedPaths, visible, source]);

  useEffect(() => {
    if (!projectId) return;
    return subscribeWorkspaceChanges(projectId, (dirs) => {
      void refreshChangedDirs(dirs);
    });
  }, [projectId, refreshChangedDirs]);

  const toggleDirectory = async (entry: FileEntry) => {
    const path = entry.relativePath;
    const activeProjectId = projectIdRef.current;
    if (expandedPaths.has(path)) {
      const next = new Set(expandedPaths);
      next.delete(path);
      setExpandedPaths(next);
      writeExpandedPaths(activeProjectId, next, source);
      return;
    }

    const next = new Set(expandedPaths).add(path);
    setExpandedPaths(next);
    writeExpandedPaths(activeProjectId, next, source);
    if (childrenByPath[path]) return;

    setDirErrors((current) => {
      if (!(path in current)) return current;
      const copy = { ...current };
      delete copy[path];
      return copy;
    });
    setLoadingPaths((current) => new Set(current).add(path));
    try {
      const entries = await ipc.listFiles(activeProjectId, path);
      if (projectIdRef.current !== activeProjectId) return;
      setChildrenByPath((current) => ({ ...current, [path]: entries }));
    } catch (err) {
      if (projectIdRef.current !== activeProjectId) return;
      // 只在该目录行下提示，不影响其它目录展开
      setDirErrors((current) => ({ ...current, [path]: toMessage(err) }));
    } finally {
      if (projectIdRef.current !== activeProjectId) return;
      setLoadingPaths((current) => {
        const next = new Set(current);
        next.delete(path);
        return next;
      });
    }
  };

  /** 展开目标目录及其所有祖先，并加载尚未缓存的目录内容 */
  const revealDirectory = useCallback(
    async (relativePath: string) => {
      const activeProjectId = projectIdRef.current;
      if (!activeProjectId) return;
      const segments = relativePath.split("/").filter(Boolean);
      if (segments.length === 0) return;

      const chain: string[] = [];
      let accumulated = "";
      for (const segment of segments) {
        accumulated = accumulated ? `${accumulated}/${segment}` : segment;
        chain.push(accumulated);
      }

      const previous = expandedPathsRef.current;
      const next = new Set(previous);
      for (const dir of chain) next.add(dir);
      if (next.size !== previous.size) {
        expandedPathsRef.current = next;
        setExpandedPaths(next);
        writeExpandedPaths(activeProjectId, next, source);
      }

      setDirErrors((current) => {
        let changed = false;
        const copy = { ...current };
        for (const dir of chain) {
          if (dir in copy) {
            delete copy[dir];
            changed = true;
          }
        }
        return changed ? copy : current;
      });

      for (const dir of chain) {
        if (childrenByPathRef.current[dir]) continue;
        setLoadingPaths((current) => new Set(current).add(dir));
        try {
          const entries = await ipc.listFiles(activeProjectId, dir);
          if (projectIdRef.current !== activeProjectId) return;
          childrenByPathRef.current = {
            ...childrenByPathRef.current,
            [dir]: entries,
          };
          setChildrenByPath((current) => ({ ...current, [dir]: entries }));
        } catch (err) {
          if (projectIdRef.current !== activeProjectId) return;
          setDirErrors((current) => ({
            ...current,
            [dir]: toMessage(err),
          }));
        } finally {
          if (projectIdRef.current === activeProjectId) {
            setLoadingPaths((current) => {
              const nextLoading = new Set(current);
              nextLoading.delete(dir);
              return nextLoading;
            });
          }
        }
      }
    },
    [source],
  );

  /** 目录读取失败后就地重试，成功后自动展开 */
  const retryDirectory = async (entry: FileEntry) => {
    const path = entry.relativePath;
    const activeProjectId = projectIdRef.current;
    if (!activeProjectId) return;
    setDirErrors((current) => {
      const copy = { ...current };
      delete copy[path];
      return copy;
    });
    setLoadingPaths((current) => new Set(current).add(path));
    try {
      const entries = await ipc.listFiles(activeProjectId, path);
      if (projectIdRef.current !== activeProjectId) return;
      setChildrenByPath((current) => ({ ...current, [path]: entries }));
      setExpandedPaths((current) => {
        if (current.has(path)) return current;
        const next = new Set(current).add(path);
        writeExpandedPaths(activeProjectId, next, source);
        return next;
      });
    } catch (err) {
      if (projectIdRef.current !== activeProjectId) return;
      setDirErrors((current) => ({ ...current, [path]: toMessage(err) }));
    } finally {
      if (projectIdRef.current !== activeProjectId) return;
      setLoadingPaths((current) => {
        const next = new Set(current);
        next.delete(path);
        return next;
      });
    }
  };

  /** 删除成功后：父目录列表里摘掉这一行；目录再丢弃后代缓存与展开记录 */
  const removeEntryFromTree = useCallback(
    (entry: FileEntry) => {
      const activeProjectId = projectIdRef.current;
      const prefix = `${entry.relativePath}/`;
      const isUnder = (path: string) =>
        path === entry.relativePath || path.startsWith(prefix);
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
        setChildrenByPath((current) => {
          const next = { ...current };
          for (const key of Object.keys(next)) if (isUnder(key)) delete next[key];
          return next;
        });
        setExpandedPaths((current) => {
          const next = new Set([...current].filter((path) => !isUnder(path)));
          if (next.size !== current.size) {
            writeExpandedPaths(activeProjectId, next, source);
          }
          return next;
        });
      }
    },
    [source],
  );

  return {
    rootItems,
    childrenByPath,
    expandedPaths,
    loadingPaths,
    dirErrors,
    error,
    query,
    isLoadingRoot: loadingPaths.has(""),
    setQuery,
    reload,
    toggleDirectory,
    revealDirectory,
    retryDirectory,
    removeEntryFromTree,
  };
}

// ============================================================================
// 已加载节点搜索（不触发额外扫描）
// ============================================================================

/** 返回 null 表示没有搜索关键字（调用方展示正常树） */
export function searchLoadedTree(
  query: string,
  rootEntries: readonly FileEntry[],
  childrenByPath: Record<string, FileEntry[]>,
): FileEntry[] | null {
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
  const walk = (entries: readonly FileEntry[]) => {
    for (const entry of entries) {
      push(entry);
      if (entry.isDirectory) {
        const children = childrenByPath[entry.relativePath];
        if (children) walk(children);
      }
    }
  };
  walk(rootEntries);
  return result.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.relativePath.localeCompare(b.relativePath);
  });
}

// ============================================================================
// Git 状态索引
// ============================================================================

export interface DirectoryStatus {
  status: GitStatusKind;
  count: number;
}

/** 目录聚合时状态优先级：冲突 > 删除 > 新增 / 未跟踪 > 重命名 > 复制 > 修改 > 其它 */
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

interface GitStatusIndex {
  statusByPath: Map<string, GitStatusKind>;
  directoryStatusByPath: Map<string, DirectoryStatus>;
}

export function buildGitStatusIndex(
  files: readonly { relativePath: string; status: GitStatusKind }[] | null | undefined,
): GitStatusIndex {
  const statusByPath = new Map<string, GitStatusKind>();
  const directoryStatusByPath = new Map<string, DirectoryStatus>();
  if (!files) return { statusByPath, directoryStatusByPath };

  for (const file of files) {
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

/**
 * 把被 Git 标记删除的路径按「出现位置所在的目录」预分组。
 *
 * 例如 `src/a/b.ts` 会同时在根目录产生目录占位 `src`、在 `src` 下产生
 * 目录占位 `a`、在 `src/a` 下产生文件占位 `b.ts`。一次遍历算出所有占位，
 * 渲染每个展开目录时只取自己那一组，复杂度从 O(行数 × 删除数) 降到线性。
 */
export function buildDeletedEntriesByDir(
  deletedPaths: readonly string[],
): Map<string, FileEntry[]> {
  const byDir = new Map<string, Map<string, FileEntry>>();
  const add = (dir: string, entry: FileEntry) => {
    let bucket = byDir.get(dir);
    if (!bucket) {
      bucket = new Map();
      byDir.set(dir, bucket);
    }
    if (!bucket.has(entry.relativePath)) bucket.set(entry.relativePath, entry);
  };

  for (const deletedPath of deletedPaths) {
    const parts = deletedPath.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let parent = "";
    for (let i = 0; i < parts.length; i += 1) {
      const name = parts[i];
      const relativePath = parent ? `${parent}/${name}` : name;
      const isDirectory = i < parts.length - 1;
      add(parent, {
        name,
        relativePath,
        isDirectory,
      });
      if (!isDirectory) break;
      parent = relativePath;
    }
  }

  const result = new Map<string, FileEntry[]>();
  for (const [dir, bucket] of byDir) {
    result.set(dir, [...bucket.values()]);
  }
  return result;
}

/** 把某个目录下的删除占位合并进目录列表（去重 + 目录优先排序） */
export function mergeDeletedEntries(
  entries: FileEntry[],
  additions: readonly FileEntry[],
): FileEntry[] {
  if (additions.length === 0) return entries;

  const existingPaths = new Set(entries.map((entry) => entry.relativePath));
  const extra: FileEntry[] = [];
  for (const addition of additions) {
    if (existingPaths.has(addition.relativePath)) continue;
    existingPaths.add(addition.relativePath);
    extra.push(addition);
  }
  if (extra.length === 0) return entries;
  return [...entries, ...extra].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
