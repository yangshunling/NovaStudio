/**
 * 对话状态管理
 *
 * 并发模型：每个会话有独立的消息桶与流式状态。
 * - messagesBySession / streamingBySession 按 sessionId 分桶
 * - 事件带 sessionId 到达，路由到对应桶（即便该会话不在前台也持续累积）
 * - 切换会话只换 currentSessionId，后台会话继续跑
 * - 同一会话同时只跑一轮；运行中再发送的消息进入 queuedBySession 暂存，
 *   本轮结束后（_onDone）按先来后到自动发送下一条
 *
 * 数据模型：会话(Session) → 消息(Message[]，带 role)。
 * 会话可选地绑定项目(Project = 工作目录)：项目不再出现在会话列表层级里，
 * 而是在会话输入框处按需绑定，因此 currentProjectId 表示「当前会话的工作目录」，
 * 未选中会话时表示「新会话将要绑定的项目」。
 * 流式 delta 通过 appendEvent 合并进对应会话当前 assistant 消息的块。
 *
 * 实现按领域拆分到 ./chat/* 模块（纯动作工厂，注入 { get, set, coordinator,
 * eventBatcher } 依赖后在此合成为单一 store）；本文件保留 store 实例、
 * 模块级协调器/合批器接线与公开选择器。
 */

import { create } from "zustand";
import type { Message } from "@shared/types";
import { createEventBatcher, type EventBatcher } from "./chat/eventBatcher";
import {
  QueueCoordinator,
  EMPTY_QUEUE,
} from "./chat/queueCoordinator";
import { createAgentActions } from "./chat/agents";
import { createComposerActions } from "./chat/composer";
import { createConversationActions } from "./chat/conversation";
import { createInitialState } from "./chat/initialState";
import { createProjectActions } from "./chat/projects";
import { createRuntimeActions } from "./chat/runtime";
import { createSessionActions } from "./chat/sessions";
import type { ChatState, ChatStoreDeps } from "./chat/types";
import { EMPTY } from "./chat/types";
import type { SessionUsage } from "./chat/usage";
import { createViewActions } from "./chat/view";
import {
  purgeSessionSideEffects,
  purgeSessionsFromState,
} from "./chat/purgeSessions";

export { EMPTY_QUEUE };
export type { SessionUsage };
export { NEW_SESSION_DRAFT_KEY } from "./chat/constants";

/**
 * 队列协调器与事件合批器在 store 创建后实例化（构造时需要注入 store 的
 * getState/setState），actions 通过闭包在调用时访问它们。
 */
let coordinator!: QueueCoordinator;
let eventBatcher!: EventBatcher;

export const useChatStore = create<ChatState>((set, get) => {
  const deps: ChatStoreDeps = {
    get,
    set,
    getCoordinator: () => coordinator,
    getEventBatcher: () => eventBatcher,
  };

  return {
    ...createInitialState(),
    ...createProjectActions(deps),
    ...createSessionActions(deps),
    ...createAgentActions(deps),
    ...createConversationActions(deps),
    ...createComposerActions(deps),
    ...createViewActions(deps),
    ...createRuntimeActions(deps),
    /*
     * 本轮回答者查询：界面渲染流式消息 / 乐观占位时按当前回答者取身份。
     * 协调器在 store 创建后才实例化，调用发生在渲染期，届时已就绪。
     */
    getActiveEmployeeId: (sessionId) => coordinator.getActiveEmployeeId(sessionId),
    getActiveEmployeeSnapshot: (sessionId) =>
      coordinator.getActiveEmployeeSnapshot(sessionId),
  };
});

coordinator = new QueueCoordinator({
  getState: () => useChatStore.getState(),
  setState: (update) => useChatStore.setState(update),
});
eventBatcher = createEventBatcher({
  getState: () => useChatStore.getState(),
  setState: (updater) => useChatStore.setState(updater),
  getActiveEmployeeId: (sessionId) => coordinator.getActiveEmployeeId(sessionId),
  getActiveEmployeeSnapshot: (sessionId) =>
    coordinator.getActiveEmployeeSnapshot(sessionId),
});

/**
 * 是否存在任意会话的未发送正文草稿。
 *
 * 按 draftsBySession 对象引用缓存结果：流式期间 store 高频通知时引用不变，
 * 不再每次遍历全部草稿。
 */
let hasAnyDraftCache: {
  map: ChatState["draftsBySession"];
  dirty: boolean;
} | null = null;

export function selectHasAnyDraft(s: ChatState): boolean {
  const map = s.draftsBySession;
  if (hasAnyDraftCache && hasAnyDraftCache.map === map) {
    return hasAnyDraftCache.dirty;
  }
  const dirty = Object.values(map).some((value) => value.trim().length > 0);
  hasAnyDraftCache = { map, dirty };
  return dirty;
}

/** 选择器：当前会话的消息（无会话时返回冻结空数组，避免无谓重渲染） */
export function selectCurrentMessages(s: ChatState): readonly Message[] {
  if (!s.currentSessionId) return EMPTY;
  return s.messagesBySession[s.currentSessionId] ?? EMPTY;
}

/** 选择器：当前会话是否在流式 */
export function selectCurrentStreaming(s: ChatState): boolean {
  if (!s.currentSessionId) return false;
  return !!s.streamingBySession[s.currentSessionId];
}

/**
 * 选择器：当前生效的 Agent id。
 * 已有会话时以会话记录的 Agent 为准（会话可能由自动化创建，未必等于当前选中项），
 * 否则用当前选中的 Agent。发送目标以此为准。
 */
/**
 * 删除会话后的完整内存清理（供群删除等外部 store 复用）。
 * 与 deleteSessions 共用同一套清理规则，避免漏表导致已删会话复活。
 */
export function purgeSessions(ids: Iterable<string>): void {
  const removed = new Set(ids);
  if (removed.size === 0) return;
  purgeSessionSideEffects(removed, {
    clearActiveEmployee: (id) => coordinator.clearActiveEmployee(id),
    dropBatchedEvents: (set) => eventBatcher.dropSessions(set),
    cancelReplay: (id) => coordinator.cancelReplayRequest(id),
  });
  useChatStore.setState((state) => purgeSessionsFromState(state, removed));
}

export function selectEffectiveAgentId(s: ChatState): string {
  if (s.currentSessionId) {
    const session = s.sessions.find((x) => x.id === s.currentSessionId);
    if (session) return session.agentId;
  }
  return s.selectedAgentId;
}
