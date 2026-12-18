import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentEvent, WorkflowNodeRunDetail } from "@shared/types";

export function useRunScroll(
  selectedLiveEvents: AgentEvent[] | null,
  nodeDetail: WorkflowNodeRunDetail | null,
  selectedNodeRunId: string | null,
) {
  /*
   * 详情区随实时 token 增长：贴近底部时自动跟随，用户上翻后暂停跟随，
   * 并显示「已暂停跟随 · 回到最新」浮动按钮，滚回底部自动恢复跟随。
   */
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [following, setFollowing] = useState(true);
  const followingRef = useRef(true);
  const setFollow = useCallback((next: boolean) => {
    if (followingRef.current === next) return;
    followingRef.current = next;
    setFollowing(next);
  }, []);
  /** 审核卡片点击「查看完整产物」后滚动到节点详情区域 */
  const detailAnchorRef = useRef<HTMLDivElement>(null);
  const [pendingDetailScroll, setPendingDetailScroll] = useState(0);
  /** 切换节点时重新开启跟随，否则继承上一个节点的“已上翻”状态 */
  const followedNodeId = useRef<string | null>(null);
  useEffect(() => {
    if (followedNodeId.current !== selectedNodeRunId) {
      followedNodeId.current = selectedNodeRunId;
      stickToBottom.current = true;
      followingRef.current = true;
      setFollowing(true);
    }
    if (!stickToBottom.current) return;
    // 滚动跟随合并到帧内：实时事件可能同一帧多次提交，避免反复强制布局
    const frame = requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el || !stickToBottom.current) return;
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedLiveEvents, nodeDetail, selectedNodeRunId]);
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    stickToBottom.current = nearBottom;
    setFollow(nearBottom);
  };
  const scrollToLatest = () => {
    stickToBottom.current = true;
    setFollow(true);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  useEffect(() => {
    if (pendingDetailScroll === 0) return;
    const frame = requestAnimationFrame(() => {
      detailAnchorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingDetailScroll, selectedNodeRunId]);

  return {
    scrollRef,
    detailAnchorRef,
    following,
    handleScroll,
    scrollToLatest,
    setPendingDetailScroll,
  };
}
