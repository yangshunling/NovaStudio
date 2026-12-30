/**
 * 删除会话后的内存清理（单删 / 批量删 / 删项目 / 删群共用）。
 *
 * 只保留未删除会话的键；被删会话的流式桶、队列、草稿、错误、路由状态
 * 必须一起清掉，否则在途事件或旧状态会让已删会话重新出现。
 */

import { useComposerDraftsStore } from "../composerDrafts";
import { usePermissionPromptStore } from "../permissionPrompt";
import { NEW_SESSION_DRAFT_KEY } from "./constants";
import type { ChatStateData } from "./types";

function dropKeys<T>(
  map: Record<string, T>,
  removed: ReadonlySet<string>,
): Record<string, T> {
  const next = { ...map };
  for (const id of removed) delete next[id];
  return next;
}

/** 纯 state 部分：从 ChatState 里统一剔除被删会话相关的所有桶 */
export function purgeSessionsFromState(
  state: ChatStateData,
  removed: ReadonlySet<string>,
): Partial<ChatStateData> {
  const draftsBySession = dropKeys(state.draftsBySession, removed);
  const wasCurrent =
    state.currentSessionId !== null && removed.has(state.currentSessionId);
  // 删除当前会话后输入区回到「新会话」态：不要翻出更早遗留的新会话草稿
  if (wasCurrent) delete draftsBySession[NEW_SESSION_DRAFT_KEY];
  return {
    sessions: state.sessions.filter((session) => !removed.has(session.id)),
    messagesBySession: dropKeys(state.messagesBySession, removed),
    streamingBySession: dropKeys(state.streamingBySession, removed),
    stoppingBySession: dropKeys(state.stoppingBySession, removed),
    usageBySession: dropKeys(state.usageBySession, removed),
    hasMoreBySession: dropKeys(state.hasMoreBySession, removed),
    loadingEarlierBySession: dropKeys(state.loadingEarlierBySession, removed),
    routingMessageBySession: dropKeys(state.routingMessageBySession, removed),
    groupChainBySession: dropKeys(state.groupChainBySession, removed),
    pendingGroupEventsBySession: dropKeys(
      state.pendingGroupEventsBySession,
      removed,
    ),
    draftsBySession,
    queuedBySession: dropKeys(state.queuedBySession, removed),
    historyErrorBySession: dropKeys(state.historyErrorBySession, removed),
    earlierErrorBySession: dropKeys(state.earlierErrorBySession, removed),
    currentSessionId: wasCurrent ? null : state.currentSessionId,
    currentProjectId: wasCurrent ? null : state.currentProjectId,
    loadingHistoryFor:
      state.loadingHistoryFor !== null && removed.has(state.loadingHistoryFor)
        ? null
        : state.loadingHistoryFor,
  };
}

/**
 * 会话外的副作用：权限提示、活动员工快照、事件合批缓冲、输入区草稿。
 * 调用方注入协调器 / 合批器的清理方法，避免这里反向依赖 chat store。
 */
export function purgeSessionSideEffects(
  removed: ReadonlySet<string>,
  hooks?: {
    clearActiveEmployee?: (sessionId: string) => void;
    dropBatchedEvents?: (sessionIds: ReadonlySet<string>) => void;
    cancelReplay?: (sessionId: string) => void;
  },
): void {
  for (const id of removed) {
    usePermissionPromptStore.getState().clearSession(id);
    hooks?.clearActiveEmployee?.(id);
    hooks?.cancelReplay?.(id);
  }
  hooks?.dropBatchedEvents?.(removed);
  const composerDrafts = useComposerDraftsStore.getState();
  for (const id of removed) composerDrafts.clearDraft(id);
}
