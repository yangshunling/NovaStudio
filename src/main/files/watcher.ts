/**
 * 工作区文件变动监听
 *
 * 监听集合由渲染层声明：根目录 + 当前展开的目录（相对路径，空串表示根）。
 * 只对这些目录各建一个非递归 watch，而不是递归监听整棵树 —— 递归监听
 * 无法在系统层排除 node_modules，装一次依赖就会产生数万次回调。
 *
 * 事件在主进程按项目合并：250ms 内同一目录的多次变化只上报一次，
 * 渲染层据此只重拉脏目录，展开状态与滚动位置都不受影响。
 *
 * 失败处理原则：拿不到目录、没有权限、inotify 到上限，一律静默跳过，
 * 由手动刷新兜底；不轮询、不重试。
 *
 * 本模块不直接依赖数据库单例与 IPC 推送：项目路径查询与事件出口
 * 由装配层注入，便于单测用假实现验证监听行为。
 */

import { watch, type FSWatcher } from "node:fs";
import { basename } from "node:path";
import { realpath } from "node:fs/promises";
import { resolveInsideReal } from "../utils/paths";
import { isIgnoredName } from "./ignore";

/** 同一目录事件的合并窗口 */
const DEBOUNCE_MS = 250;

export interface WorkspaceWatcherEvent {
  projectId: string;
  dirs: string[];
}

export interface WorkspaceWatcherDeps {
  /** 按项目 id 查询工作区根目录；项目不存在返回 null */
  getProjectCwd: (projectId: string) => string | null;
  /** 推送目录变化事件（由装配层接入 IPC 推送） */
  emit: (event: WorkspaceWatcherEvent) => void;
}

export interface WorkspaceWatcher {
  setWatchDirs(projectId: string, dirs: string[]): Promise<void>;
  closeAllWorkspaceWatchers(): void;
}

interface WatchedProject {
  /** 项目根目录的真实路径：watch / 越界校验都以它为准 */
  cwd: string;
  /** 相对目录 → watch 句柄 */
  watchers: Map<string, FSWatcher>;
  /** 本批次已变化、等待上报的目录 */
  pending: Set<string>;
  timer: NodeJS.Timeout | null;
}

/** 统一成 `/` 分隔、无首尾斜杠；根目录保持空串 */
function normalizeDir(relativePath: string): string {
  return relativePath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

/** 创建工作区监听器实例；每个实例持有独立的监听状态 */
export function createWorkspaceWatcher(
  deps: WorkspaceWatcherDeps,
): WorkspaceWatcher {
  const projects = new Map<string, WatchedProject>();
  /** 每个项目最近一次 setWatchDirs 的调用序号：并发调用时旧调用主动让位 */
  const watchGenerations = new Map<string, number>();

  function closeProject(projectId: string): void {
    const state = projects.get(projectId);
    if (!state) return;
    if (state.timer) clearTimeout(state.timer);
    for (const watcher of state.watchers.values()) watcher.close();
    projects.delete(projectId);
  }

  function scheduleFlush(projectId: string, state: WatchedProject): void {
    if (state.timer) return;
    state.timer = setTimeout(() => {
      state.timer = null;
      // 期间可能已经切换项目 / 关闭监听：旧状态不能再推给渲染层
      if (projects.get(projectId) !== state) return;
      const dirs = [...state.pending];
      state.pending.clear();
      if (dirs.length > 0) deps.emit({ projectId, dirs });
    }, DEBOUNCE_MS);
    // 不阻止进程退出
    state.timer.unref?.();
  }

  function watchDir(
    projectId: string,
    state: WatchedProject,
    dir: string,
    absolutePath: string,
  ): FSWatcher | null {
    try {
      const watcher = watch(absolutePath, { persistent: false }, (_event, filename) => {
        // 忽略项的变化不反映在文件树上（依赖 / 构建目录 / 系统文件）
        if (filename && isIgnoredName(basename(String(filename)))) return;
        if (projects.get(projectId) !== state) return;
        state.pending.add(dir);
        scheduleFlush(projectId, state);
      });
      watcher.on("error", () => {
        // 目录被删除 / 权限变化：关掉这一个，父目录的事件会触发重新列目录
        watcher.close();
        if (state.watchers.get(dir) === watcher) state.watchers.delete(dir);
      });
      return watcher;
    } catch {
      return null;
    }
  }

  /**
   * 用新的目录集合替换某个项目的监听集合。
   * 传空数组等同于关闭该项目监听。
   */
  async function setWatchDirs(
    projectId: string,
    dirs: string[],
  ): Promise<void> {
    const generation = (watchGenerations.get(projectId) ?? 0) + 1;
    watchGenerations.set(projectId, generation);
    const isCurrentCall = () => watchGenerations.get(projectId) === generation;
    const wanted = new Set(dirs.map(normalizeDir));
    if (wanted.size === 0) {
      closeProject(projectId);
      return;
    }

    const projectCwd = deps.getProjectCwd(projectId);
    if (!projectCwd) {
      closeProject(projectId);
      return;
    }
    if (!isCurrentCall()) return;

    let cwd: string;
    try {
      cwd = await realpath(projectCwd);
    } catch {
      if (isCurrentCall()) closeProject(projectId);
      return;
    }
    if (!isCurrentCall()) return;

    let state = projects.get(projectId);
    if (state && state.cwd !== cwd) {
      // 工作区换了位置：旧句柄全部作废
      closeProject(projectId);
      state = undefined;
    }
    if (!state) {
      state = { cwd, watchers: new Map(), pending: new Set(), timer: null };
      projects.set(projectId, state);
    }
    const current = state;

    // 收起 / 切换项目后不再需要的目录
    for (const [dir, watcher] of current.watchers) {
      if (wanted.has(dir)) continue;
      watcher.close();
      current.watchers.delete(dir);
    }

    for (const dir of wanted) {
      if (current.watchers.has(dir)) continue;
      // 渲染层传参不作数：必须真实存在于工作区内
      const absolutePath = await resolveInsideReal(cwd, dir);
      // 等待期间项目可能已被关闭 / 换过工作区 / 发起更新的调用，旧调用不能再塞句柄
      if (!isCurrentCall()) return;
      if (projects.get(projectId) !== current) return;
      // 并发的另一次调用可能刚建好同一个目录的监听
      if (current.watchers.has(dir)) continue;
      if (!absolutePath) continue;
      const watcher = watchDir(projectId, current, dir, absolutePath);
      if (watcher) current.watchers.set(dir, watcher);
    }
  }

  /** 关闭全部监听（应用退出 / 测试清理） */
  function closeAllWorkspaceWatchers(): void {
    for (const projectId of [...projects.keys()]) closeProject(projectId);
  }

  return { setWatchDirs, closeAllWorkspaceWatchers };
}

// ----------------------------------------------------------------------------
// 默认实例（装配层注入依赖后供既有调用方使用）
// ----------------------------------------------------------------------------

let defaultWatcher: WorkspaceWatcher | null = null;

/** 装配默认工作区监听器；重复调用会关闭旧实例后重建 */
export function configureWorkspaceWatcher(
  deps: WorkspaceWatcherDeps,
): WorkspaceWatcher {
  defaultWatcher?.closeAllWorkspaceWatchers();
  defaultWatcher = createWorkspaceWatcher(deps);
  return defaultWatcher;
}

/** 替换某个项目的监听目录集合（兼容既有调用方，依赖装配层已配置） */
export function setWatchDirs(
  projectId: string,
  dirs: string[],
): Promise<void> {
  if (!defaultWatcher) {
    return Promise.reject(
      new Error("工作区监听器尚未配置：请先调用 configureWorkspaceWatcher"),
    );
  }
  return defaultWatcher.setWatchDirs(projectId, dirs);
}

/** 关闭全部监听（应用退出 / 测试清理） */
export function closeAllWorkspaceWatchers(): void {
  defaultWatcher?.closeAllWorkspaceWatchers();
}
