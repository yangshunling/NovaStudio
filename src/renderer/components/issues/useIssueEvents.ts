/**
 * Issue 生命周期事件：首次加载 + 实时订阅追加。
 *
 * 由详情抽屉持有并同时提供给头部总耗时与时间线，
 * 避免两个组件各自拉取同一份事件。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { IssueEvent } from "@shared/types";
import { ipc } from "../../lib/ipc";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { toMessage } from "../../lib/utils";
import { mergeEvents } from "./issueTimelineHelpers";

export function useIssueEvents(issueId: string) {
  const [events, setEvents] = useState<IssueEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const fetched = await ipc.listIssueEvents(issueId);
      if (requestId !== loadSeq.current) return;
      setEvents((prev) => mergeEvents(prev, fetched));
    } catch (err) {
      if (requestId !== loadSeq.current) return;
      setError(toMessage(err));
    } finally {
      if (requestId === loadSeq.current) setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    setEvents([]);
    void load();
    return () => {
      loadSeq.current += 1;
    };
  }, [load]);

  // 实时追加：执行器 / 服务写入新事件时立即出现在时间线里
  useIpcSubscription("issues:event", (event) => {
    if (event.issueId !== issueId) return;
    setEvents((prev) => mergeEvents(prev, [event]));
  });

  return { events, loading, error, reload: load };
}
