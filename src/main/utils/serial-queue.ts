/**
 * 按 key 串行执行的任务队列
 *
 * 同一 key 上的任务按调用顺序依次执行，不同 key 互不阻塞。
 * 用于「先删后建同一目录」这类不能并发的运行时同步：
 *
 *   const enqueue = createSerialQueue<string>();
 *   await enqueue(employeeId, () => syncRuntime(employeeId));
 *
 * 前一个任务失败不会阻断后续任务（失败由调用方 await 自己的 run 拿到）；
 * 队列为空时自动清理 key，避免长期占用内存。
 */
export function createSerialQueue<K = string>() {
  const queues = new Map<K, Promise<unknown>>();

  return function enqueue<T>(key: K, task: () => Promise<T>): Promise<T> {
    const previous = queues.get(key);
    const run = (previous ?? Promise.resolve()).catch(() => undefined).then(task);
    queues.set(key, run);
    void run
      .finally(() => {
        if (queues.get(key) === run) queues.delete(key);
      })
      .catch(() => {
        // 队列清理不参与错误传播；真正的错误由调用方 await 的 run 拿到
      });
    return run;
  };
}
