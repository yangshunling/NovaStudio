import type { AgentEvent, DisplayReference, InputImage } from "@shared/types";
import { t } from "../../i18n";
import { ipc } from "../../lib/ipc";
import type { ChatActions, ChatStoreDeps } from "./types";
import { clearSessionMessagesFromState } from "./purgeSessions";

export function createConversationActions(
  deps: ChatStoreDeps,
): Pick<
  ChatActions,
  | "sendMessage"
  | "retryTurn"
  | "abort"
  | "beginAssistantTurn"
  | "endAssistantTurn"
  | "clearSessionMessages"
  | "removeQueuedMessage"
  | "resumeQueue"
> {
  const { get, set, getCoordinator, getEventBatcher } = deps;

  return {
    sendMessage: (prompt, display, images, references, groupTargets) =>
      getCoordinator().sendMessage(prompt, display, images, references, groupTargets),

    beginAssistantTurn: (sessionId) => {
      // 先落地上一轮缓冲中的尾事件，再声明下一条流式内容必须新建消息
      const batcher = getEventBatcher();
      batcher.flush();
      batcher.beginNewMessage(sessionId);
      set((s) => ({
        streamingBySession: { ...s.streamingBySession, [sessionId]: true },
      }));
    },

    endAssistantTurn: (sessionId) => {
      set((s) => {
        if (!s.streamingBySession[sessionId]) return s;
        return {
          streamingBySession: {
            ...s.streamingBySession,
            [sessionId]: false,
          },
        };
      });
    },

    clearSessionMessages: (sessionId) => {
      set((s) => clearSessionMessagesFromState(s, sessionId));
    },

    retryTurn: async (assistantMessageId) => {
      const state = get();
      const sessionId = state.currentSessionId;
      if (!sessionId) throw new Error(t("chat.store.error.noRetrySession"));
      if (
        state.streamingBySession[sessionId] ||
        state.stoppingBySession[sessionId]
      ) {
        throw new Error(t("chat.store.error.retryWhileRunning"));
      }

      const list = state.messagesBySession[sessionId] ?? [];
      const assistantIdx = list.findIndex(
        (item) => item.id === assistantMessageId,
      );
      if (assistantIdx < 0) {
        throw new Error(t("chat.store.error.retryReplyNotFound"));
      }

      // 这条失败回复所属的用户消息：向前找最近的一条 user，而不是整个会话的最后一条
      let userIdx = -1;
      for (let i = assistantIdx - 1; i >= 0; i -= 1) {
        if (list[i].role === "user") {
          userIdx = i;
          break;
        }
      }
      if (userIdx < 0) {
        throw new Error(t("chat.store.error.retryUserMessageNotFound"));
      }
      const userMsg = list[userIdx];

      const textParts: string[] = [];
      const references: DisplayReference[] = [];
      const imageEvents: Array<Extract<AgentEvent, { type: "image" }>> = [];
      for (const event of userMsg.content) {
        if (event.type === "text") {
          textParts.push(event.content);
        } else if (event.type === "reference") {
          references.push({
            kind: event.kind,
            name: event.name,
            detail: event.detail,
            promptText: event.promptText,
          });
        } else if (event.type === "image") {
          imageEvents.push(event);
        }
      }
      const text = textParts.join("");

      // 历史消息里的图片只存了 ref：重试前按需读回 base64；实时消息直接有 data
      const images: InputImage[] = [];
      for (const event of imageEvents) {
        if (event.data) {
          images.push({ mediaType: event.mediaType, data: event.data });
          continue;
        }
        if (event.ref) {
          try {
            const response = await fetch(`nova-attachment://${event.ref}`);
            if (!response.ok) continue;
            const bytes = new Uint8Array(await response.arrayBuffer());
            let binary = "";
            const chunk = 0x8000;
            for (let i = 0; i < bytes.length; i += chunk) {
              binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
            }
            images.push({ mediaType: event.mediaType, data: btoa(binary) });
          } catch {
            // 读取失败在下面统一提示
          }
        }
      }
      if (imageEvents.length > 0 && images.length === 0) {
        throw new Error(t("chat.store.error.retryImagesUnreadable"));
      }

      const prompt = [
        text,
        ...references
          .map((reference) => reference.promptText)
          .filter((value): value is string => Boolean(value)),
      ].join("\n");
      if (!prompt.trim() && images.length === 0) {
        throw new Error(t("chat.store.error.retryUserMessageNotFound"));
      }

      // 移除失败回复及之后的消息：保留原用户气泡，重试结果会接在它后面
      const kept = list.slice(0, userIdx + 1);
      set((s) => ({
        messagesBySession: { ...s.messagesBySession, [sessionId]: kept },
        streamingBySession: { ...s.streamingBySession, [sessionId]: false },
        stoppingBySession: { ...s.stoppingBySession, [sessionId]: false },
      }));

      const session = state.sessions.find((item) => item.id === sessionId);
      const isGroup = session?.source === "group";
      /*
       * 群聊重试沿用原用户消息上的指派结论（不重新路由）：
       * 多 @ 优先按完整目标列表重放；单目标 / 旧消息回退到 targetEmployeeId
       * （null 表示通用助手）；没有结论时按自动路由处理。
       * 普通会话固定由默认回答者回复。
       */
      const assignment = userMsg.meta?.groupAssignment;
      const employeeIds = isGroup
        ? assignment
          ? assignment.targetEmployeeIds && assignment.targetEmployeeIds.length > 0
            ? assignment.targetEmployeeIds
            : [assignment.targetEmployeeId]
          : undefined
        : undefined;

      await getCoordinator().dispatchPrompt(
        sessionId,
        prompt,
        employeeIds,
        images.length > 0 ? images : undefined,
        text,
        references.length > 0 ? references : undefined,
        { reuseUserMessageId: userMsg.id, skipUserRecord: true },
      );
    },

    abort: async (sessionId) => {
      const id = sessionId ?? get().currentSessionId;
      if (!id) return;

      /*
       * 先进入 stopping，等主进程把进程真正收尾（agent:aborted）后再回 idle。
       * 如果直接置 streaming=false，用户马上发下一条会撞上仍在写库的上一轮，
       * 主进程只能以「会话正在运行」拒绝。
       */
      set((s) => ({
        stoppingBySession: { ...s.stoppingBySession, [id]: true },
      }));

      try {
        const aborted = await ipc.abortAgent(id);
        if (!aborted) {
          // 没有命中运行中的会话（可能刚好自然结束）：立即恢复可发送状态
          set((s) => ({
            streamingBySession: { ...s.streamingBySession, [id]: false },
            stoppingBySession: { ...s.stoppingBySession, [id]: false },
          }));
        }
      } catch (err) {
        set((s) => ({
          stoppingBySession: { ...s.stoppingBySession, [id]: false },
        }));
        throw err;
      }

      // 暂存区保持不动、且不自动开跑：用户点「停止」是明确的刹车，
      // 不应该马上又启动下一条。队列由输入区的「继续发送」恢复。
    },

    removeQueuedMessage: (id, sessionId) => {
      const sid = sessionId ?? get().currentSessionId;
      if (!sid) return;
      set((s) => {
        const list = s.queuedBySession[sid];
        if (!list) return s;
        const remaining = list.filter((item) => item.id !== id);
        const queuedBySession = { ...s.queuedBySession };
        if (remaining.length > 0) queuedBySession[sid] = remaining;
        else delete queuedBySession[sid];
        return { queuedBySession };
      });
    },

    resumeQueue: (sessionId) => {
      getCoordinator().resumeQueue(sessionId);
    },
  };
}
