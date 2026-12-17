/**
 * 知识库索引的事件驱动同步
 *
 * 知识库目录在 ~/.novastudio/knowledge/<slug>/，系统里没有 chokidar 依赖，
 * 这里直接用 fs.watch 递归监听每个已注册知识库目录：
 * - 文件新增 / 修改 / 删除 → 该知识库 750ms 去抖后触发一次增量同步
 *   （syncKnowledgeIndex(kbId) 只读 mtime / size 有变化的文件）；
 * - 所有同步（单库 + 全量）经过同一个串行队列，同一时刻只有一次同步在跑；
 *   同步进行中到达的新事件会在队列中排队补跑，不会被吞掉；
 * - 知识库新建 / 删除由 catalog 的事件回调通知，重新对齐监听目标；
 * - 每 24 小时兜底一次全量扫描（并顺带修复丢失的监听），覆盖监听失效、
 *   平台不支持递归监听、或外部直接新建知识库目录等情况。
 *
 * 失败处理原则：监听失败 / 监听出错只记 warning 并放弃该目录的监听，
 * 绝不抛到主进程；兜底全量扫描会重试挂载监听。
 *
 * 本模块不直接依赖 catalog：列表查询、变更订阅与索引同步由装配层注入，
 * 便于测试时替换为假实现。
 */

import { watch, type FSWatcher } from "node:fs";
import { errorMessage } from "../../shared/error";
import { createSerialQueue } from "../utils/serial-queue";

/** 同一知识库连续文件事件的合并窗口 */
export const KNOWLEDGE_SYNC_DEBOUNCE_MS = 750;

/** 兜底全量扫描周期：覆盖监听遗漏 / 不可用的情况 */
export const KNOWLEDGE_FALLBACK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** 监听目标只需 id 与磁盘目录 */
export interface KnowledgeBaseTarget {
  id: string;
  path: string;
}

export interface KnowledgeWatcherDeps {
  /** 列出当前全部知识库（id + 磁盘路径） */
  listKnowledgeBases: () => Promise<readonly KnowledgeBaseTarget[]>;
  /** 订阅知识库新建 / 删除；返回取消订阅函数 */
  onKnowledgeBasesChanged: (listener: () => void) => () => void;
  /** 同步知识库全文索引；不传 kbId 为全量 */
  syncKnowledgeIndex: (kbId?: string) => Promise<void>;
}

export interface KnowledgeWatcher {
  requestKnowledgeSync(kbId?: string): Promise<void>;
  startKnowledgeWatcher(): void;
  stopKnowledgeWatcher(): Promise<void>;
}

interface WatchedKnowledgeBase {
  kbId: string;
  path: string;
  watcher: FSWatcher | null;
  /** 该知识库等待执行去抖同步的定时器 */
  debounceTimer: NodeJS.Timeout | null;
}

/** 创建知识库监听器实例；每个实例持有独立的定时器、队列与监听句柄 */
export function createKnowledgeWatcher(
  deps: KnowledgeWatcherDeps,
): KnowledgeWatcher {
  const watched = new Map<string, WatchedKnowledgeBase>();

  let started = false;
  let unsubscribeCatalog: (() => void) | null = null;
  let fallbackTimer: NodeJS.Timeout | null = null;

  // --------------------------------------------------------------------------
  // 单飞 / 串行同步调度
  // --------------------------------------------------------------------------

  const enqueueSync = createSerialQueue<"knowledge">();
  /** 最近一次排队的全量同步；重复请求共享同一个 Promise */
  let queuedFull: Promise<void> | null = null;
  /** 各知识库最近一次排队的单库同步 */
  const queuedKb = new Map<string, Promise<void>>();
  /** 已排队 + 正在执行的同步，退出时等待它们收尾 */
  const inFlight = new Set<Promise<void>>();

  function trackSync(task: Promise<void>): Promise<void> {
    inFlight.add(task);
    void task.then(
      () => inFlight.delete(task),
      () => inFlight.delete(task),
    );
    return task;
  }

  /**
   * 请求一次索引同步（不传 kbId 为全量）。
   *
   * 同一时刻只允许一个同步任务执行；排队期间重复请求会合并到同一个任务，
   * 正在执行时到达的新请求会排到队尾补跑（不会与当前任务并发写索引）。
   */
  function requestKnowledgeSync(kbId?: string): Promise<void> {
    if (!kbId) {
      if (queuedFull) return queuedFull;
      const task = trackSync(
        enqueueSync("knowledge", () => {
          if (queuedFull === task) queuedFull = null;
          return deps.syncKnowledgeIndex();
        }),
      );
      queuedFull = task;
      return task;
    }

    const existing = queuedKb.get(kbId);
    if (existing) return existing;
    const task = trackSync(
      enqueueSync("knowledge", () => {
        if (queuedKb.get(kbId) === task) queuedKb.delete(kbId);
        return deps.syncKnowledgeIndex(kbId);
      }),
    );
    queuedKb.set(kbId, task);
    return task;
  }

  function logSyncFailure(err: unknown): void {
    console.warn("[knowledge] 后台索引同步失败：", errorMessage(err));
  }

  // --------------------------------------------------------------------------
  // 目录监听
  // --------------------------------------------------------------------------

  /** 隐藏文件 / 隐藏目录（含 .kb.json 与临时文件）不触发同步 */
  function isHiddenEventName(filename: string): boolean {
    return filename
      .split(/[\\/]/)
      .some((segment) => segment.startsWith("."));
  }

  function closeEntry(entry: WatchedKnowledgeBase): void {
    if (entry.debounceTimer) {
      clearTimeout(entry.debounceTimer);
      entry.debounceTimer = null;
    }
    if (entry.watcher) {
      try {
        entry.watcher.close();
      } catch {
        // 关闭句柄失败不影响后续清理
      }
      entry.watcher = null;
    }
  }

  function scheduleKbDebounce(entry: WatchedKnowledgeBase): void {
    if (entry.debounceTimer) return;
    entry.debounceTimer = setTimeout(() => {
      entry.debounceTimer = null;
      if (!started || watched.get(entry.kbId) !== entry) return;
      void requestKnowledgeSync(entry.kbId).catch(logSyncFailure);
    }, KNOWLEDGE_SYNC_DEBOUNCE_MS);
    // 不阻止进程退出
    entry.debounceTimer.unref?.();
  }

  function watchKnowledgeBase(
    kbId: string,
    dirPath: string,
  ): WatchedKnowledgeBase | null {
    const entry: WatchedKnowledgeBase = {
      kbId,
      path: dirPath,
      watcher: null,
      debounceTimer: null,
    };

    try {
      const watcher = watch(
        dirPath,
        { recursive: true, persistent: false },
        (_event, filename) => {
          if (!started || watched.get(kbId) !== entry) return;
          // 部分平台事件不带文件名：保守地按「有变化」处理
          if (filename && isHiddenEventName(String(filename))) return;
          scheduleKbDebounce(entry);
        },
      );
      watcher.on("error", (err) => {
        if (!started || watched.get(kbId) !== entry) return;
        console.warn(
          `[knowledge] 监听知识库目录失败（${dirPath}）：`,
          errorMessage(err),
        );
        watched.delete(kbId);
        closeEntry(entry);
      });
      entry.watcher = watcher;
      watched.set(kbId, entry);
      return entry;
    } catch (err) {
      console.warn(
        `[knowledge] 无法监听知识库目录（${dirPath}）：`,
        errorMessage(err),
      );
      return null;
    }
  }

  let refreshPromise: Promise<void> | null = null;
  let refreshPending = false;

  async function refreshTargets(): Promise<void> {
    const assets = await deps.listKnowledgeBases();
    const wanted = new Map(assets.map((asset) => [asset.id, asset.path]));

    // 已删除或路径变化的旧监听先关掉
    for (const [kbId, entry] of [...watched]) {
      if (wanted.get(kbId) === entry.path) continue;
      closeEntry(entry);
      watched.delete(kbId);
    }

    for (const [kbId, dirPath] of wanted) {
      if (!started) return;
      if (watched.has(kbId)) continue;
      const entry = watchKnowledgeBase(kbId, dirPath);
      if (!entry) continue;
      // 监听刚挂载时的同步补跑：覆盖挂载前已经落盘的变化
      void requestKnowledgeSync(kbId).catch(logSyncFailure);
    }
  }

  /** 重新对齐监听集合；并发调用合并为一次，期间再来请求会再跑一轮 */
  function scheduleRefresh(): void {
    if (!started) return;
    if (refreshPromise) {
      refreshPending = true;
      return;
    }
    const run = (async () => {
      do {
        refreshPending = false;
        try {
          await refreshTargets();
        } catch (err) {
          console.warn("[knowledge] 刷新知识库监听失败：", errorMessage(err));
        }
      } while (refreshPending && started);
    })();
    refreshPromise = run;
    const finish = (): void => {
      if (refreshPromise === run) refreshPromise = null;
      if (refreshPending && started) scheduleRefresh();
    };
    void run.then(finish, finish);
  }

  // --------------------------------------------------------------------------
  // 启停
  // --------------------------------------------------------------------------

  /** 启动知识库目录监听与每日兜底同步；重复调用无副作用 */
  function startKnowledgeWatcher(): void {
    if (started) return;
    started = true;

    unsubscribeCatalog = deps.onKnowledgeBasesChanged(() => {
      scheduleRefresh();
    });

    refreshPromise = null;
    refreshPending = false;
    scheduleRefresh();

    fallbackTimer = setInterval(() => {
      // 顺带重建丢失 / 失效的监听，再全量扫描一次吸收所有遗漏
      scheduleRefresh();
      void requestKnowledgeSync().catch(logSyncFailure);
    }, KNOWLEDGE_FALLBACK_INTERVAL_MS);
    fallbackTimer.unref?.();
  }

  /** 关闭全部监听、取消兜底定时器，并等待在途同步收尾 */
  async function stopKnowledgeWatcher(): Promise<void> {
    if (!started) return;
    started = false;

    if (fallbackTimer) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
    if (unsubscribeCatalog) {
      unsubscribeCatalog();
      unsubscribeCatalog = null;
    }
    for (const entry of watched.values()) closeEntry(entry);
    watched.clear();
    refreshPending = false;

    const pending = [...inFlight];
    if (pending.length > 0) {
      await Promise.allSettled(pending);
    }
  }

  return {
    requestKnowledgeSync,
    startKnowledgeWatcher,
    stopKnowledgeWatcher,
  };
}

// ----------------------------------------------------------------------------
// 默认实例（装配层注入 catalog 协作者后供既有调用方使用）
// ----------------------------------------------------------------------------

let defaultWatcher: KnowledgeWatcher | null = null;

/** 装配默认知识库监听器；重复调用会先停止旧实例后重建 */
export function configureKnowledgeWatcher(
  deps: KnowledgeWatcherDeps,
): KnowledgeWatcher {
  const previous = defaultWatcher;
  defaultWatcher = createKnowledgeWatcher(deps);
  if (previous) {
    void previous.stopKnowledgeWatcher().catch(() => {
      // 旧实例停止失败不影响新实例装配
    });
  }
  return defaultWatcher;
}

/** 请求一次索引同步（兼容既有调用方，依赖装配层已配置） */
export function requestKnowledgeSync(kbId?: string): Promise<void> {
  if (!defaultWatcher) return Promise.resolve();
  return defaultWatcher.requestKnowledgeSync(kbId);
}

/** 启动知识库目录监听与每日兜底同步；重复调用无副作用 */
export function startKnowledgeWatcher(): void {
  defaultWatcher?.startKnowledgeWatcher();
}

/** 关闭全部监听、取消兜底定时器，并等待在途同步收尾 */
export async function stopKnowledgeWatcher(): Promise<void> {
  if (!defaultWatcher) return;
  await defaultWatcher.stopKnowledgeWatcher();
}
