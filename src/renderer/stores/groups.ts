/**
 * AI 团队（群组协作）状态
 *
 * 群会话本身是一条普通 session：消息、流式、队列、权限提示全部复用
 * chat store 的按 sessionId 分桶管线。这里只负责群列表、当前群与群元数据。
 */

import { create } from "zustand";
import type { GroupSummary, Message } from "@shared/types";
import { t } from "../i18n";
import { ipc } from "../lib/ipc";
import { newId, toMessage } from "../lib/utils";
import { purgeSessions, useChatStore } from "./chat";
import { useFileViewerStore } from "./fileViewer";

interface CreateGroupPayload {
  name: string;
  projectId: string;
  agentId: string;
  employeeIds: string[];
  charter?: string;
  groupType?: "company" | "department" | "internal";
}

interface GroupsState {
  groups: GroupSummary[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
  /** 进入团队页之前停留的普通会话 id（null = 新会话态），用于切回会话页时恢复 */
  lastChatSessionId: string | null;
  load: (force?: boolean) => Promise<void>;
  selectGroup: (groupId: string) => Promise<void>;
  /**
   * 进入「数字团队」视图：记住普通会话并选中当前 / 第一个群。
   * 「当前群」由 chat store 的 currentSessionId（群会话）唯一决定，
   * 本店不再单独保存一份选中态，避免页面重载 / store 重置后两边不一致。
   */
  enterGroupsView: () => Promise<void>;
  /** 离开「数字团队」视图：若当前停在群会话，恢复之前的普通会话 */
  leaveGroupsView: () => Promise<void>;
  createGroup: (input: CreateGroupPayload) => Promise<GroupSummary>;
  renameGroup: (groupId: string, name: string) => Promise<void>;
  updateGroup: (
    groupId: string,
    patch: { name?: string; charter?: string },
  ) => Promise<void>;
  addMembers: (groupId: string, employeeIds: string[]) => Promise<void>;
  removeMember: (groupId: string, employeeId: string) => Promise<void>;
  clearHistory: (groupId: string) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  /** 置顶 / 取消置顶群：只影响列表顺序，失败时抛出错误供界面提示 */
  setGroupPinned: (groupId: string, pinned: boolean) => Promise<void>;
  refresh: () => Promise<void>;
}

/** 群列表排序：置顶群在前（按置顶时间倒序），其余按会话最近活动倒序 */
function sortGroups(groups: GroupSummary[]): GroupSummary[] {
  return [...groups].sort((a, b) => {
    const pinDiff = (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0);
    if (pinDiff !== 0) return pinDiff;
    return b.session.updatedAt - a.session.updatedAt;
  });
}

/** 把群摘要里的会话同步进 chat store（ChatArea / 标题 / 工作区都从那里读） */
function upsertSession(summary: GroupSummary): void {
  useChatStore.setState((s) => ({
    sessions: [
      summary.session,
      ...s.sessions.filter((item) => item.id !== summary.session.id),
    ],
  }));
}

/**
 * 立即把群事件（成员加入 / 移出）追加到当前消息流，不等下次回放。
 *
 * 如果该会话正在流式输出，不能直接插进消息流：那样会把正在增长的助手
 * 消息从中间切开，后续事件会新建一条助手消息，看起来像运行被打断了。
 * 此时先暂存，等本轮 done / aborted 后由 chat store 补到末尾。
 */
function appendGroupEvent(
  sessionId: string,
  text: string,
  meta: NonNullable<Message["meta"]>,
): void {
  const message: Message = {
    id: newId(),
    role: "system",
    content: [{ type: "text", content: text }],
    timestamp: Date.now(),
    meta,
  };
  useChatStore.setState((s) => {
    if (s.streamingBySession[sessionId]) {
      return {
        pendingGroupEventsBySession: {
          ...s.pendingGroupEventsBySession,
          [sessionId]: [
            ...(s.pendingGroupEventsBySession[sessionId] ?? []),
            message,
          ],
        },
      };
    }
    return {
      messagesBySession: {
        ...s.messagesBySession,
        [sessionId]: [...(s.messagesBySession[sessionId] ?? []), message],
      },
    };
  });
}

/** 用最新摘要替换列表中的同一群，并同步 chat store 里的会话快照 */
function replaceSummary(summary: GroupSummary): void {
  upsertSession(summary);
  useGroupsStore.setState((s) => ({
    groups: s.groups.map((item) => (item.id === summary.id ? summary : item)),
  }));
}

export const useGroupsStore = create<GroupsState>((set, get) => {
  let inFlight: Promise<void> | null = null;
  /** 进入团队页的对齐流程进行中：避免自愈 effect 与切页 effect 并发重复加载 */
  let enterInFlight: Promise<void> | null = null;

  const doLoad = async (): Promise<void> => {
    set({ loading: true });
    try {
      const groups = await ipc.listGroups();
      set({ groups: sortGroups(groups), loaded: true, error: null, loading: false });
    } catch (err) {
      set({ error: toMessage(err), loaded: true, loading: false });
      throw err;
    }
  };

  return {
    groups: [],
    loaded: false,
    loading: false,
    error: null,
    lastChatSessionId: null,

    load: (force = false) => {
      if (inFlight) return inFlight;
      if (get().loaded && !force) return Promise.resolve();
      const run = doLoad().finally(() => {
        if (inFlight === run) inFlight = null;
      });
      inFlight = run;
      return run;
    },

    refresh: async () => {
      try {
        await doLoad();
      } catch {
        // 刷新失败保留旧列表，错误已写入 error
      }
    },

    selectGroup: async (groupId) => {
      const summary = get().groups.find((item) => item.id === groupId);
      if (!summary) return;
      upsertSession(summary);
      await useChatStore.getState().selectSession(summary.session.id);
      // 绑定了工作区时自动展开右侧文件树，产物可以直接看到
      if (summary.session.projectId) {
        useChatStore.getState().setShowWorkspace(true);
      }
      useFileViewerStore.getState().activateTab(null);
    },

    enterGroupsView: async () => {
      const chat = useChatStore.getState();
      const current = chat.sessions.find(
        (item) => item.id === chat.currentSessionId,
      );
      if (!current || current.source !== "group") {
        set({ lastChatSessionId: current ? current.id : null });
      }
      /*
       * 列表加载始终走共享的 load（带 inFlight 去重），不受 enterInFlight 影响：
       * 即使上一次选中流程还卡在历史回放，再次进入团队页也要能重新拉取列表。
       */
      try {
        // 每次进入都重新拉取：成员 / 最后一条消息 / 排序可能已在别处变化
        await get().load(true);
      } catch {
        // 加载失败由群列表展示错误态
      }
      const groups = get().groups;
      if (groups.length === 0) return;
      // 选中流程串行化：避免重复触发历史回放与选中态切换
      if (enterInFlight) return enterInFlight;
      const run = (async () => {
        // 目标群以 chat store 当前选中的群会话为准；没有则回退到第一个群
        const latest = useChatStore.getState();
        const active = latest.sessions.find(
          (item) => item.id === latest.currentSessionId,
        );
        const activeGroupId =
          active?.source === "group" ? (active.groupId ?? null) : null;
        const target =
          groups.find((item) => item.id === activeGroupId) ?? groups[0];
        await get().selectGroup(target.id);
      })().finally(() => {
        if (enterInFlight === run) enterInFlight = null;
      });
      enterInFlight = run;
      return run;
    },

    leaveGroupsView: async () => {
      const chat = useChatStore.getState();
      const current = chat.sessions.find((item) => item.id === chat.currentSessionId);
      if (!current || current.source !== "group") return;
      const previous = get().lastChatSessionId;
      if (previous && chat.sessions.some((item) => item.id === previous)) {
        await chat.selectSession(previous);
      } else {
        // 回到「新会话」草稿态：保留 __new__ 桶里的草稿，不清空
        useChatStore.setState({ currentSessionId: null, currentProjectId: null });
      }
    },

    createGroup: async (input) => {
      const summary = await ipc.createGroup(input);
      set((s) => ({
        groups: sortGroups([summary, ...s.groups]),
        loaded: true,
      }));
      await get().selectGroup(summary.id);
      return summary;
    },

    renameGroup: async (groupId, name) => {
      const summary = await ipc.renameGroup(groupId, name);
      replaceSummary(summary);
    },

    updateGroup: async (groupId, patch) => {
      const summary = await ipc.updateGroup(groupId, patch);
      replaceSummary(summary);
    },

    addMembers: async (groupId, employeeIds) => {
      const before = new Set(
        get().groups.find((item) => item.id === groupId)?.members.map((m) => m.id) ?? [],
      );
      const summary = await ipc.addGroupMembers(groupId, employeeIds);
      replaceSummary(summary);
      for (const member of summary.members) {
        if (before.has(member.id)) continue;
        appendGroupEvent(
          summary.session.id,
          t("groups.event.memberAdded", { name: member.name }),
          { groupEvent: { type: "member_added", employeeId: member.id } },
        );
      }
    },

    removeMember: async (groupId, employeeId) => {
      const previous = get().groups.find((item) => item.id === groupId);
      const removed = previous?.members.find((m) => m.id === employeeId);
      const summary = await ipc.removeGroupMember(groupId, employeeId);
      replaceSummary(summary);
      if (removed) {
        appendGroupEvent(
          summary.session.id,
          t("groups.event.memberRemoved", { name: removed.name }),
          { groupEvent: { type: "member_removed", employeeId } },
        );
      }
    },

    clearHistory: async (groupId) => {
      const summary = await ipc.clearGroupHistory(groupId);
      replaceSummary(summary);
      const sid = summary.session.id;
      // 清空内存里的消息桶 / 用量 / 暂存队列，界面立即回到空白群聊
      useChatStore.setState((s) => {
        const usage = { ...s.usageBySession };
        delete usage[sid];
        const queued = { ...s.queuedBySession };
        delete queued[sid];
        const routing = { ...s.routingMessageBySession };
        delete routing[sid];
        const pendingGroupEvents = { ...s.pendingGroupEventsBySession };
        delete pendingGroupEvents[sid];
        const groupChain = { ...s.groupChainBySession };
        delete groupChain[sid];
        const hasMore = { ...s.hasMoreBySession };
        delete hasMore[sid];
        const earlier = { ...s.loadingEarlierBySession };
        delete earlier[sid];
        const historyError = { ...s.historyErrorBySession };
        delete historyError[sid];
        return {
          messagesBySession: { ...s.messagesBySession, [sid]: [] },
          usageBySession: usage,
          queuedBySession: queued,
          routingMessageBySession: routing,
          pendingGroupEventsBySession: pendingGroupEvents,
          groupChainBySession: groupChain,
          hasMoreBySession: hasMore,
          loadingEarlierBySession: earlier,
          historyErrorBySession: historyError,
        };
      });
    },

    setGroupPinned: async (groupId, pinned) => {
      const ok = await ipc.setGroupPinned(groupId, pinned);
      if (!ok) throw new Error(t("groups.store.error.pinFailed"));
      set((s) => ({
        groups: sortGroups(
          s.groups.map((item) =>
            item.id === groupId
              ? { ...item, pinnedAt: pinned ? Date.now() : null }
              : item,
          ),
        ),
      }));
    },

    deleteGroup: async (groupId) => {
      const target = get().groups.find((item) => item.id === groupId);
      const wasCurrent =
        Boolean(target) &&
        useChatStore.getState().currentSessionId === target!.session.id;
      await ipc.deleteGroup(groupId);
      const remaining = get().groups.filter((item) => item.id !== groupId);
      set({ groups: remaining });

      if (target) {
        purgeSessions([target.session.id]);
      }

      if (wasCurrent) {
        const next = remaining[0];
        if (next) await get().selectGroup(next.id);
      }
    },
  };
});
