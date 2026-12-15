/**
 * 资产列表的短缓存
 *
 * 目录扫描（技能 / MCP / 知识库）在页面切换、员工绑定、@ 提及等入口会被
 * 连续调用；TTL 内复用同一次扫描结果，写操作后主动失效。
 *
 * 缓存的是 Promise 而不是结果：
 * - 扫描尚未结束时到达的调用共享同一个 Promise，不会重复扫盘；
 * - 扫描失败时立即丢弃缓存，下一次调用会真正重试，而不是继续拿到旧错误。
 */

export interface CachedList<T> {
  /** 取列表；TTL 内直接复用上一次扫描 */
  get: () => Promise<T>;
  /** 写操作后调用：下一次 get 重新扫描 */
  invalidate: () => void;
}

export function createCachedList<T>(
  ttlMs: number,
  loader: () => Promise<T>,
): CachedList<T> {
  let entry: { at: number; promise: Promise<T> } | null = null;

  return {
    get: () => {
      if (entry && Date.now() - entry.at < ttlMs) return entry.promise;

      const promise = loader();
      entry = { at: Date.now(), promise };
      void promise.catch(() => {
        // 失败不进缓存：短时间内的重试应当重新扫描
        if (entry?.promise === promise) entry = null;
      });
      return promise;
    },
    invalidate: () => {
      entry = null;
    },
  };
}
