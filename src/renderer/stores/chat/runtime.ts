import type { Session } from "@shared/types";
import { ipc } from "../../lib/ipc";
import { usePermissionPromptStore } from "../permissionPrompt";
import { SESSION_PAGE_SIZE } from "./constants";
import type { ChatActions, ChatStoreDeps } from "./types";
import { summarizeUsage } from "./usage";

export function createRuntimeActions(
  deps: ChatStoreDeps,
): Pick<
  ChatActions,
  | "_onEvent"
  | "_onDone"
  | "_onAborted"
  | "_onSessionTitle"
  | "_onGroupRouting"
  | "_onGroupTurn"
  | "_onGroupChain"
> {
  const { get, set, getCoordinator, getEventBatcher } = deps;

  /**
   * 就地更新单个会话的列表摘要（updatedAt / messageCount / title），
   * 避免每轮结束都整表重载全部会话；排序仍由列表按 updatedAt 自行完成。
   */
  const patchSessionSummary = (
    sessionId: string,
    metadata?: Partial<Pick<Session, "title" | "messageCount" | "updatedAt">>,
  ): void => {
    set((s) => {
      const index = s.sessions.findIndex((session) => session.id === sessionId);
      if (index < 0) return s;
      const current = s.sessions[index];
      const localCount = s.messagesBySession[sessionId]?.length;
      /*
       * 本地桶只装了最近一页消息：还有更早历史未加载时，不能用本地长度
       * 覆盖服务端的真实 messageCount，否则长会话跑完一轮后消息数会骤降为
       * 页大小（200）。此时保留原值，等完整加载后再校准。
       */
      const hasEarlierPages = Boolean(s.hasMoreBySession[sessionId]);
      const sessions = s.sessions.slice();
      sessions[index] = {
        ...current,
        title: metadata?.title ?? current.title,
        messageCount:
          metadata?.messageCount ??
          (hasEarlierPages ? current.messageCount : localCount ?? current.messageCount),
        updatedAt: metadata?.updatedAt ?? Date.now(),
      };
      return { sessions };
    });
  };

  /** 把运行期间暂存的群事件（成员加入 / 移出）补到消息流末尾 */
  const flushPendingGroupEvents = (sessionId: string): void => {
    set((s) => {
      const pending = s.pendingGroupEventsBySession[sessionId];
      if (!pending || pending.length === 0) return s;
      const pendingGroupEventsBySession = { ...s.pendingGroupEventsBySession };
      delete pendingGroupEventsBySession[sessionId];
      return {
        messagesBySession: {
          ...s.messagesBySession,
          [sessionId]: [...(s.messagesBySession[sessionId] ?? []), ...pending],
        },
        pendingGroupEventsBySession,
      };
    });
  };

  return {
    _onEvent: ({ sessionId, event }) => {
      /*
       * 事件先入缓冲，短窗口内合并成一次 store 更新。
       * 合并规则与原先逐事件处理一致：只要最后一条是 assistant 就并入它，
       * 否则新建一条 assistant 消息（刷新后 store 为空时用这个分支恢复流状态）。
       * 运行结束/中断由 agent:done / agent:aborted 推送到 _onDone / _onAborted 处理。
       */
      getEventBatcher().enqueue(sessionId, event);
    },

    _onDone: (data: { sessionId: string }) => {
      const eventBatcher = getEventBatcher();
      const coordinator = getCoordinator();
      // 落库回填前必须先把缓冲里的增量应用完，否则会读到旧状态
      eventBatcher.flush();
      // 主进程应先推 resolved；这里兜底，避免丢推送时弹窗残留
      usePermissionPromptStore.getState().clearSession(data.sessionId);
      coordinator.clearActiveEmployee(data.sessionId);
      set((s) => {
        const routingMessageBySession = { ...s.routingMessageBySession };
        delete routingMessageBySession[data.sessionId];
        return {
          streamingBySession: { ...s.streamingBySession, [data.sessionId]: false },
          stoppingBySession: { ...s.stoppingBySession, [data.sessionId]: false },
          routingMessageBySession,
        };
      });

      /*
       * 正常情况下不再回读整个会话。
       *
       * 主进程与渲染层消费的是同一串事件、同一套 appendEvent 收敛规则，
       * 内存里的结果与落库内容一致。旧实现每轮都 ipc.getSession 重读全量历史
       * 并整体替换数组 —— 全部消息对象都换了引用，转换缓存与 React 渲染全部
       * 失效，长会话在回复结束的瞬间会卡一下。
       *
       * 只有「内存里看不到完整一轮」时（窗口刷新 / 运行中重连 / 首次订阅，
       * 此时桶里只有一条孤立的 assistant 消息）才回读落库结果兜底。
       */
      const memory = get().messagesBySession[data.sessionId] ?? [];
      const last = memory[memory.length - 1];
      const hasUserMessage = memory.some((message) => message.role === "user");
      const complete = last?.role === "assistant" && hasUserMessage;
      // 运行期间到达的群事件统一补在助手消息之后，不打断流式过程
      flushPendingGroupEvents(data.sessionId);

      if (complete) {
        // 仅就地更新本会话的 updatedAt / messageCount，不整表重载
        patchSessionSummary(data.sessionId);
        // 本轮收尾后继续消费暂存区（运行中的消息在这里接力）
        coordinator.drainQueue(data.sessionId);
        return;
      }

      void (async () => {
        let metadata:
          | Partial<Pick<Session, "title" | "messageCount" | "updatedAt">>
          | undefined;
        try {
          const session = await ipc.getSession(data.sessionId, {
            limit: SESSION_PAGE_SIZE,
          });
          if (session) {
            metadata = {
              title: session.title,
              messageCount: session.messageCount,
              updatedAt: session.updatedAt,
            };
          }
          // 期间用户可能已经发出下一条消息：此时不能覆盖新运行的实时状态
          if (session && !get().streamingBySession[data.sessionId]) {
            const history = session.messages ?? [];
            /*
             * 回填的是落库后的完整事件流，用量也必须一起重建：
             * 否则刷新 / 重连后仪表会停在 0 或上一轮的旧值，而消息桶已存在，
             * selectSession 不会再为它重算（只有 usage 为空时才会补）。
             */
            const usage = summarizeUsage(history);
            set((s) => ({
              messagesBySession: {
                ...s.messagesBySession,
                [data.sessionId]: history,
              },
              hasMoreBySession: {
                ...s.hasMoreBySession,
                [data.sessionId]: session.hasMoreMessages ?? false,
              },
              usageBySession: usage
                ? { ...s.usageBySession, [data.sessionId]: usage }
                : s.usageBySession,
            }));
          }
        } catch {
          // 回填失败保留内存中的消息，不影响继续使用
        }
        // 只就地更新本会话的列表摘要（标题 / 消息数 / 排序），不整表重载
        patchSessionSummary(data.sessionId, metadata);
      })().finally(() => {
        /*
         * 回填完成后再消费暂存区：这样下一条的用户消息追加在「已回填的历史」
         * 之后，而不是被回填结果覆盖。回填函数自身也会在检测到新运行
         * （streaming 已置位）时跳过覆盖。
         */
        coordinator.drainQueue(data.sessionId);
      });
    },

    _onAborted: (data: { sessionId: string }) => {
      /*
       * 用户中断的运行已经真正收尾（进程退出 + 消息落库完成）。
       * 只复位运行态，不消费暂存队列：点「停止」是明确的刹车，
       * 队列要等用户点「继续发送」才恢复。
       */
      getEventBatcher().flush();
      usePermissionPromptStore.getState().clearSession(data.sessionId);
      getCoordinator().clearActiveEmployee(data.sessionId);
      set((s) => {
        const routingMessageBySession = { ...s.routingMessageBySession };
        delete routingMessageBySession[data.sessionId];
        return {
          streamingBySession: { ...s.streamingBySession, [data.sessionId]: false },
          stoppingBySession: { ...s.stoppingBySession, [data.sessionId]: false },
          routingMessageBySession,
        };
      });
      patchSessionSummary(data.sessionId);
      flushPendingGroupEvents(data.sessionId);
    },

    _onSessionTitle: (data) => {
      /*
       * 后台总结完成：只改这一条的标题。
       * 不整表重载，避免列表排序 / 滚动位置在用户阅读时跳动。
       */
      set((s) => ({
        sessions: s.sessions.map((session) =>
          session.id === data.sessionId
            ? { ...session, title: data.title }
            : session,
        ),
      }));
    },

    _onGroupRouting: (data) => {
      const routingMessageBySession = { ...get().routingMessageBySession };
      if (data.phase === "start") {
        routingMessageBySession[data.sessionId] = data.userMessageId;
        set({ routingMessageBySession });
        return;
      }
      if (routingMessageBySession[data.sessionId] === data.userMessageId) {
        delete routingMessageBySession[data.sessionId];
      }
      if (!data.assignment) {
        set({ routingMessageBySession });
        return;
      }
      const assignment = data.assignment;
      // 路由结论先于执行到达：立即给本轮打上回答者，流式事件才能归属到正确头像
      getCoordinator().setActiveEmployee(
        data.sessionId,
        assignment.targetEmployeeId,
        assignment.targetSnapshot ?? null,
      );
      set((s) => ({
        routingMessageBySession,
        messagesBySession: {
          ...s.messagesBySession,
          [data.sessionId]: (s.messagesBySession[data.sessionId] ?? []).map(
            (message) =>
              message.id === data.userMessageId && message.role === "user"
                ? { ...message, meta: { ...message.meta, groupAssignment: assignment } }
                : message,
          ),
        },
      }));
    },

    _onGroupTurn: (data) => {
      const eventBatcher = getEventBatcher();
      // 上一轮缓冲的尾事件先落到上一条消息，再切出新消息
      eventBatcher.flush();
      getCoordinator().setActiveEmployee(
        data.sessionId,
        data.employeeId,
        data.snapshot ?? null,
      );
      eventBatcher.beginNewMessage(data.sessionId);
    },

    _onGroupChain: (data) => {
      set((s) => ({
        groupChainBySession: {
          ...s.groupChainBySession,
          [data.sessionId]: data,
        },
      }));
    },
  };
}
