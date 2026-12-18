import { errorMessage } from "@shared/error";
import { t } from "../../i18n";
import { ipc } from "../../lib/ipc";
import { useComposerDraftsStore } from "../composerDrafts";
import { usePermissionPromptStore } from "../permissionPrompt";
import { NEW_SESSION_DRAFT_KEY, SESSION_PAGE_SIZE } from "./constants";
import { rememberedProjectId } from "./projects";
import type { ChatActions, ChatStoreDeps } from "./types";
import { summarizeUsage } from "./usage";

export function createSessionActions(
  deps: ChatStoreDeps,
): Pick<
  ChatActions,
  | "loadSessions"
  | "selectSession"
  | "loadEarlierMessages"
  | "renameSession"
  | "pinSession"
  | "deleteSession"
  | "deleteSessions"
  | "newSession"
> {
  const { get, set, getCoordinator, getEventBatcher } = deps;

  return {
    loadSessions: async () => {
      try {
        const fetched = await ipc.listSessions();
        // 群会话不出现在普通会话列表，但当前选中的群会话需要留在 store 里
        // 供 ChatArea / 标题 / 工作区等读取，刷新列表时不能把它丢掉
        const groupSessions = get().sessions.filter(
          (session) => session.source === "group",
        );
        const fetchedIds = new Set(fetched.map((session) => session.id));
        const sessions = [
          ...fetched,
          ...groupSessions.filter((session) => !fetchedIds.has(session.id)),
        ];
        set({ sessions, sessionsLoaded: true, sessionsError: null });
      } catch (err) {
        // 失败也要结束加载态，否则会话列表会永远停在骨架屏；
        // 同时记下错误，让列表区分「加载失败」与「还没有会话」
        set({ sessionsLoaded: true, sessionsError: errorMessage(err) });
        throw err;
      }
    },

    selectSession: async (id) => {
      // 点会话时立刻同步该项目绑定态，不等历史回放 —— 否则冷切换期间
      // 输入框旁的项目标签仍是上一个会话的，看起来"没联动"。
      // projectId 从 store 里已持有的 sessions 查，不必等 ipc.getSession。
      const known = get().sessions.find((s) => s.id === id);
      if (known) {
        set({
          currentSessionId: id,
          currentProjectId: known.projectId,
        });
      } else {
        set({ currentSessionId: id });
      }
      /*
       * 回放期间用户可能刚选过工作区（bindProject 会立刻改 currentProjectId）。
       * 记下进入回放时的绑定值，回放结果回来时据此判断绑定态有没有被用户改过——
       * 不能用「选择之前」的旧快照把刚绑定的工作区覆盖掉。
       * known 不存在时沿用 store 里的现有值，保证旧会话残留的绑定也能被回放结果纠正。
       */
      const replayBaseProjectId = known
        ? known.projectId
        : get().currentProjectId;

      // 已有实时桶：直接切换，无需回放历史。
      // 但如果用量还没建立（例如刚重启后第一次点开），从消息里补建一次。
      if (get().messagesBySession[id]) {
        if (!get().usageBySession[id]) {
          const usage = summarizeUsage(get().messagesBySession[id]);
          if (usage) {
            set((s) => ({
              usageBySession: { ...s.usageBySession, [id]: usage },
            }));
          }
        }
        return;
      }
      const coordinator = getCoordinator();
      // 同一会话的回放仍在途（例如 A → B → A）：复用请求，只恢复加载指示
      if (coordinator.hasReplayRequest(id)) {
        set({ loadingHistoryFor: id });
        return;
      }

      // 乐观切换：先亮起选中态并进入"历史回放中"状态，历史到达后再填充消息。
      // 否则 await 期间界面毫无反馈，用户会误以为没点上而反复点击。
      const token = coordinator.beginReplayRequest(id);
      set((s) => {
        const historyErrorBySession = { ...s.historyErrorBySession };
        delete historyErrorBySession[id];
        return { loadingHistoryFor: id, historyErrorBySession };
      });
      try {
        const session = await ipc.getSession(id, { limit: SESSION_PAGE_SIZE });
        if (!coordinator.isReplayCurrent(id, token)) return;
        set((s) => {
          const historyErrorBySession = { ...s.historyErrorBySession };
          delete historyErrorBySession[id];
          const history = session?.messages ?? [];
          const existing = s.messagesBySession[id];
          // 回放期间用户可能已经发出了消息：保留这些新消息，避免被历史覆盖
          // 用 Set 查重：回放期间新发出的消息很少，但历史可能有上千条，
          // 逐条 some() 是 O(历史 × 新消息)，长会话下会拖慢切换。
          const historyIds = new Set(history.map((message) => message.id));
          const merged = existing
            ? [
                ...history,
                ...existing.filter((message) => !historyIds.has(message.id)),
              ]
            : history;
          const usage = summarizeUsage(merged);
          return {
            historyErrorBySession,
            messagesBySession: { ...s.messagesBySession, [id]: merged },
            hasMoreBySession: {
              ...s.hasMoreBySession,
              [id]: session?.hasMoreMessages ?? false,
            },
            usageBySession: usage
              ? { ...s.usageBySession, [id]: usage }
              : s.usageBySession,
            /*
             * 历史回放返回最新的绑定态（会话可能在别处被改过）。
             * 但如果回放期间用户自己选了工作区，bindProject 已经把
             * currentProjectId 改掉，此时 getSession 的返回值是「选择之前」
             * 的快照，直接写回会把刚绑定的工作区打回「指定工作区」。
             * 因此只在绑定态仍是乐观值时采用回放结果。
             */
            currentProjectId:
              s.currentSessionId !== id
                ? s.currentProjectId
                : s.currentProjectId === replayBaseProjectId
                  ? (session?.projectId ?? null)
                  : s.currentProjectId,
            // 注意：不回写 selectedAgentId。selectedAgentId 现在唯一的语义是
            // 「新会话默认用谁」，只应由输入框旁的 Agent 选择器显式修改 ——
            // 浏览历史会话不应该悄悄改掉它（这正是旧侧栏选择器令人困惑的根源）。
            // 已开会话实际用哪个 Agent 由 selectEffectiveAgentId 从会话本身推导。
          };
        });
      } catch (err) {
        // 回放失败不写入空桶：记住错误供消息区展示错误态与重试，而不是回落成空态
        console.error("[chat] 历史回放失败", err);
        set((s) => ({
          historyErrorBySession: {
            ...s.historyErrorBySession,
            [id]: errorMessage(err),
          },
        }));
      } finally {
        // 只清理本轮请求与标记（期间用户可能已切到别的会话）
        if (coordinator.finishReplayRequest(id, token)) {
          if (get().loadingHistoryFor === id) set({ loadingHistoryFor: null });
        }
      }
    },

    loadEarlierMessages: async (sessionId) => {
      if (get().loadingEarlierBySession[sessionId]) return 0;
      const list = get().messagesBySession[sessionId] ?? [];
      const oldest = list[0];
      if (!oldest) return 0;

      set((s) => {
        const earlierErrorBySession = { ...s.earlierErrorBySession };
        delete earlierErrorBySession[sessionId];
        return {
          loadingEarlierBySession: {
            ...s.loadingEarlierBySession,
            [sessionId]: true,
          },
          earlierErrorBySession,
        };
      });
      try {
        const session = await ipc.getSession(sessionId, {
          limit: SESSION_PAGE_SIZE,
          before: oldest.timestamp,
          beforeId: oldest.id,
        });
        const older = session?.messages ?? [];
        /*
         * 必须在函数式 set 里读取最新消息桶再合并：等待 IPC 返回期间，
         * 流式增量或新发的用户消息可能已经追加到该会话；若沿用 await 前的
         * 旧数组，这些新增内容会被整体覆盖丢失。
         */
        let added = 0;
        set((s) => {
          const currentList = s.messagesBySession[sessionId] ?? [];
          const existingIds = new Set(
            currentList.map((message) => message.id),
          );
          const prefix = older.filter(
            (message) => !existingIds.has(message.id),
          );
          added = prefix.length;
          const nextHasMore = {
            ...s.hasMoreBySession,
            [sessionId]: session?.hasMoreMessages ?? false,
          };
          if (prefix.length === 0) {
            return { hasMoreBySession: nextHasMore };
          }
          const merged = [...prefix, ...currentList];
          const usage = summarizeUsage(merged);
          return {
            messagesBySession: { ...s.messagesBySession, [sessionId]: merged },
            hasMoreBySession: nextHasMore,
            ...(usage
              ? { usageBySession: { ...s.usageBySession, [sessionId]: usage } }
              : {}),
          };
        });
        return added;
      } catch (err) {
        console.error("[chat] 载入更早消息失败", err);
        set((s) => ({
          earlierErrorBySession: {
            ...s.earlierErrorBySession,
            [sessionId]: errorMessage(err),
          },
        }));
        return 0;
      } finally {
        set((s) => ({
          loadingEarlierBySession: {
            ...s.loadingEarlierBySession,
            [sessionId]: false,
          },
        }));
      }
    },

    renameSession: async (id, title) => {
      await ipc.renameSession(id, title);
      set((s) => ({
        sessions: s.sessions.map((se) => (se.id === id ? { ...se, title } : se)),
      }));
    },

    pinSession: async (id, pinned) => {
      const ok = await ipc.setSessionPinned(id, pinned);
      if (!ok) throw new Error(t("chat.store.error.pinFailed"));
      set((s) => ({
        sessions: s.sessions.map((se) =>
          se.id === id ? { ...se, pinnedAt: pinned ? Date.now() : null } : se,
        ),
      }));
    },

    deleteSession: async (id) => {
      const deleted = await get().deleteSessions([id]);
      // 主进程逐条返回结果；失败时让调用方拿到错误并提示用户，
      // 而不是像批量删除那样静默保留在列表里。
      if (!deleted.includes(id)) {
        throw new Error(t("chat.store.error.deleteFailed"));
      }
    },

    deleteSessions: async (ids) => {
      const unique = [...new Set(ids)];
      if (unique.length === 0) return [];

      const { deleted } = await ipc.deleteSessions(unique);
      if (deleted.length === 0) return [];

      const coordinator = getCoordinator();
      const eventBatcher = getEventBatcher();
      const removed = new Set(deleted);
      for (const id of deleted) {
        usePermissionPromptStore.getState().clearSession(id);
        coordinator.clearActiveEmployee(id);
      }
      /*
       * 删除后可能还有最后一批流式事件在途。_onEvent 会把未知会话当成
       * 「运行中重连」恢复消息桶，若不在这里丢弃，已删会话会在内存里复活。
       */
      eventBatcher.dropSessions(removed);

      set((s) => {
        // 逐表清掉被删除会话的运行时状态：只保留未删除的键
        const drop = <T,>(map: Record<string, T>) => {
          const next = { ...map };
          for (const id of removed) delete next[id];
          return next;
        };
        const draftsBySession = drop(s.draftsBySession);
        const wasCurrent =
          s.currentSessionId !== null && removed.has(s.currentSessionId);
        // 删除当前会话后输入区回到「新会话」态：不要翻出更早遗留的新会话草稿
        if (wasCurrent) delete draftsBySession[NEW_SESSION_DRAFT_KEY];
        return {
          sessions: s.sessions.filter((se) => !removed.has(se.id)),
          messagesBySession: drop(s.messagesBySession),
          streamingBySession: drop(s.streamingBySession),
          stoppingBySession: drop(s.stoppingBySession),
          usageBySession: drop(s.usageBySession),
          hasMoreBySession: drop(s.hasMoreBySession),
          loadingEarlierBySession: drop(s.loadingEarlierBySession),
          draftsBySession,
          queuedBySession: drop(s.queuedBySession),
          routingMessageBySession: drop(s.routingMessageBySession),
          currentSessionId: wasCurrent ? null : s.currentSessionId,
          currentProjectId: wasCurrent ? null : s.currentProjectId,
          // 被删会话若正在回放历史，进度标记也要一起清掉
          loadingHistoryFor:
            s.loadingHistoryFor !== null && removed.has(s.loadingHistoryFor)
              ? null
              : s.loadingHistoryFor,
        };
      });

      // 同步清掉被删会话的未发送图片 / 引用；删除当前会话时新会话草稿桶一并清空
      const composerDrafts = useComposerDraftsStore.getState();
      for (const id of removed) composerDrafts.clearDraft(id);
      if (get().currentSessionId === null) {
        composerDrafts.clearDraft(NEW_SESSION_DRAFT_KEY);
      }

      return deleted;
    },

    newSession: () => {
      // 只清空当前视图，不预建会话；首条消息时才 createSession，
      // 避免产生大量空会话。
      // 工作区默认沿用本次进程内上次选中的那个（重启后内存为空，回到不绑定）；
      // 目的是让连续新建会话时不必每次重新选目录，直接提问就能用对上下文。
      // 显式「新建」意味着放弃上一份未发送草稿，避免下次进来又看到旧内容；
      // 草稿正文之外，待发送图片 / 引用也要一起清掉，避免串到下一个新会话。
      useComposerDraftsStore.getState().clearDraft(NEW_SESSION_DRAFT_KEY);
      set((state) => {
        /*
         * 每次新建会话都回到「跟随 Agent 默认模型」，
         * 避免上一个任务的临时选择被无声地带到不相关的任务里。
         */
        const cleared = {
          currentSessionId: null,
          currentProjectId: rememberedProjectId(state.projects),
          selectedModel: null,
        };
        if (!(NEW_SESSION_DRAFT_KEY in state.draftsBySession)) {
          return cleared;
        }
        const draftsBySession = { ...state.draftsBySession };
        delete draftsBySession[NEW_SESSION_DRAFT_KEY];
        return {
          ...cleared,
          draftsBySession,
        };
      });
    },
  };
}
