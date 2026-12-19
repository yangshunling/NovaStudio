/**
 * 行级异步操作的忙态管理。
 *
 * 每行操作独立：ref 承担同步防重入（同一事件循环内连续点击也能挡住），
 * state 驱动按钮 loading / disabled。自动化、运行历史、触发器三处共用。
 */

import { useCallback, useRef, useState } from "react";

export function usePendingActions<K extends string>() {
  const pendingRef = useRef<Record<string, K>>({});
  const [pending, setPending] = useState<Record<string, K>>({});

  /** 开始一项操作；该行已有操作在途时返回 false */
  const begin = useCallback((id: string, kind: K): boolean => {
    if (pendingRef.current[id]) return false;
    pendingRef.current[id] = kind;
    setPending((current) => ({ ...current, [id]: kind }));
    return true;
  }, []);

  const end = useCallback((id: string) => {
    delete pendingRef.current[id];
    setPending((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }, []);

  const isPending = useCallback(
    (id: string) => Boolean(pendingRef.current[id]),
    [],
  );

  return { pending, pendingRef, begin, end, isPending };
}
