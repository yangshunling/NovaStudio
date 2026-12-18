/**
 * 值防抖
 *
 * 用于搜索框等「频繁变化但不需要每次输入都立刻重算」的场景：
 * 停止变化 delayMs 后才提交最新值；卸载或再次变化时取消未触发的定时器。
 *
 *   const debouncedQuery = useDebouncedValue(query, 150);
 */

import { useEffect, useState } from "react";

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    if (debounced === value) return;
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, debounced]);

  return debounced;
}
