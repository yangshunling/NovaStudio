/**
 * 流式事件的渲染层合批器
 *
 * 主进程按 16ms 窗口推送，但每个事件仍是独立的 IPC 消息；渲染进程里每个 IPC
 * 回调都是独立任务，React 无法跨任务自动合批。于是一个 token 一个事件时，
 * 就变成每秒几十次完整渲染（每次还要重解析 Markdown）。
 *
 * 这里把窗口内到达的事件合并成**一次** store 更新。
 *
 * 文本批次用 48ms（约 20Hz）而不是 16ms：
 * - 可见文本由 AnswerPart 再按 80–200ms 节流，16ms 的 store 更新并不能让
 *   文字更早出现，只会让 assistant-ui 每帧重建一次线程快照、跑一遍
 *   convertMessage 缓存检查；
 * - 结构性事件（工具调用 / 结果 / 错误 / 收敛）立即 flush，不受该窗口影响。
 */

import { appendEvent } from "@shared/agent-events";
import { newId } from "../../lib/utils";
import type {
  AgentEvent,
  GroupHandoffMeta,
  GroupMemberSnapshot,
  Message,
} from "@shared/types";
import { applyUsage, type SessionUsage } from "./usage";

const TEXT_FLUSH_MS = 48;

/** 批处理只关心 store 中与事件流相关的三个切片 */
interface EventBatcherState {
  messagesBySession: Record<string, Message[]>;
  streamingBySession: Record<string, boolean>;
  usageBySession: Record<string, SessionUsage>;
}

interface EventBatcherDeps {
  getState: () => EventBatcherState;
  setState: (
    updater: (state: EventBatcherState) => Partial<EventBatcherState>,
  ) => void;
  /** 某会话当前这一轮的回答者；新建 assistant 消息时打归属 */
  getActiveEmployeeId: (sessionId: string) => string | null;
  /** 回答者的展示快照：随消息带上，目录不可用时仍能显示发言人 */
  getActiveEmployeeSnapshot?: (sessionId: string) => GroupMemberSnapshot | null;
  /** 智能组织：本轮层级流转标签（委派 / 汇报 / 交还） */
  getActiveHandoff?: (sessionId: string) => GroupHandoffMeta | null;
}

export interface EventBatcher {
  /** 推入一条事件：结构性事件立即 flush，文本/usage 合并到 48ms 窗口 */
  enqueue: (sessionId: string, event: AgentEvent) => void;
  /** 立即冲掉缓冲中的事件（done / 回填前调用，保证不丢内容） */
  flush: () => void;
  /**
   * 标记该会话下一条 assistant 流式内容要新建消息，而不是并入上一条。
   * 群聊多轮协作里换人发言时调用（调用前应先 flush 上一轮尾事件）。
   */
  beginNewMessage: (sessionId: string) => void;
  /** 会话删除后丢弃尚未落地的该会话事件，防止已删会话在内存里复活 */
  dropSessions: (sessionIds: ReadonlySet<string>) => void;
  /** 清理定时器与队列 */
  dispose: () => void;
}

/**
 * 结构性事件：工具调用 / 结果 / 错误 / 整轮收敛。
 * 这类事件数量少、必须及时落到界面，不跟文本一起等 48ms。
 * usage 是纯元数据，归入文本批次即可。
 */
function isStructuralEvent(event: AgentEvent): boolean {
  return (
    event.type !== "text_delta" &&
    event.type !== "thinking_delta" &&
    event.type !== "usage"
  );
}

export function createEventBatcher(deps: EventBatcherDeps): EventBatcher {
  let pendingEvents: Array<{ sessionId: string; event: AgentEvent }> = [];
  let pendingFlushTimer: ReturnType<typeof setTimeout> | null = null;
  /** 已登记「下一条必须新建消息」的会话（群聊多轮换人边界） */
  const newMessageSessions = new Set<string>();

  function flush(): void {
    if (pendingFlushTimer) {
      clearTimeout(pendingFlushTimer);
      pendingFlushTimer = null;
    }
    if (pendingEvents.length === 0) return;

    // 先摘出队列再处理：处理过程中新到达的事件留到下一批
    const batch = pendingEvents;
    pendingEvents = [];

    deps.setState((state) => {
      /* 同一会话的事件合并到一次 appendEvent 链上，避免逐事件复制数组 */
      const bySession = new Map<string, AgentEvent[]>();
      for (const { sessionId, event } of batch) {
        const list = bySession.get(sessionId);
        if (list) list.push(event);
        else bySession.set(sessionId, [event]);
      }

      /*
       * 只有真正变化的切片才换新对象。
       *
       * 每 16ms 无条件复制 streamingBySession / usageBySession 时，订阅整个
       * 切片的地方（会话列表订阅 streamingBySession）会被迫以 60fps 重渲染
       * —— 哪怕流式状态一个字都没变。Zustand 以 Object.is 判断选择器结果，
       * 保持未变切片的引用就是最直接的重渲染屏障。
       */
      const messagesBySession = { ...state.messagesBySession };
      let streamingBySession: Record<string, boolean> | null = null;
      let usageBySession: Record<string, SessionUsage> | null = null;

      for (const [sessionId, events] of bySession) {
        // 用量与消息分开累计：上下文快照只改 contextUsed，
        // 整轮 result 才累加 input/output/cost 与上下文上限。
        let usage = usageBySession?.[sessionId] ?? state.usageBySession[sessionId];
        let usageChanged = false;
        for (const event of events) {
          if (event.type !== "usage") continue;
          usage = applyUsage(usage, event);
          usageChanged = true;
        }
        if (usageChanged && usage) {
          if (!usageBySession) usageBySession = { ...state.usageBySession };
          usageBySession[sessionId] = usage;
        }

        const msgs = messagesBySession[sessionId] ?? [];
        const last = msgs[msgs.length - 1];

        if (
          last &&
          last.role === "assistant" &&
          !newMessageSessions.has(sessionId)
        ) {
          let content = last.content;
          for (const event of events) content = appendEvent(content, event);
          messagesBySession[sessionId] = [...msgs.slice(0, -1), { ...last, content }];
          continue;
        }
        newMessageSessions.delete(sessionId);

        let content: AgentEvent[] = [];
        for (const event of events) content = appendEvent(content, event);
        const snapshot = deps.getActiveEmployeeSnapshot?.(sessionId) ?? null;
        const handoff = deps.getActiveHandoff?.(sessionId) ?? null;
        messagesBySession[sessionId] = [
          ...msgs,
          {
            id: newId(),
            role: "assistant",
            content,
            timestamp: Date.now(),
            employeeId: deps.getActiveEmployeeId(sessionId),
            ...(snapshot || handoff
              ? {
                  meta: {
                    ...(snapshot ? { groupActor: snapshot } : {}),
                    ...(handoff ? { groupHandoff: handoff } : {}),
                  },
                }
              : {}),
          },
        ];
        // 未知会话收到事件（例如运行中刷新）：恢复“正在执行”状态
        if (!streamingBySession) {
          streamingBySession = { ...state.streamingBySession };
        }
        streamingBySession[sessionId] = true;
      }

      return {
        messagesBySession,
        ...(streamingBySession ? { streamingBySession } : {}),
        ...(usageBySession ? { usageBySession } : {}),
      };
    });
  }

  function enqueue(sessionId: string, event: AgentEvent): void {
    pendingEvents.push({ sessionId, event });
    // 工具/错误/收敛事件立刻落地；文本与 usage 合并到 48ms 窗口
    if (isStructuralEvent(event)) {
      flush();
      return;
    }
    if (!pendingFlushTimer) {
      pendingFlushTimer = setTimeout(flush, TEXT_FLUSH_MS);
    }
  }

  function beginNewMessage(sessionId: string): void {
    newMessageSessions.add(sessionId);
  }

  function dropSessions(sessionIds: ReadonlySet<string>): void {
    /*
     * 删除后可能还有最后一批流式事件在途。_onEvent 会把未知会话当成
     * 「运行中重连」恢复消息桶，若不在这里丢弃，已删会话会在内存里复活。
     */
    if (pendingEvents.length > 0) {
      pendingEvents = pendingEvents.filter(
        (item) => !sessionIds.has(item.sessionId),
      );
    }
    for (const sessionId of sessionIds) newMessageSessions.delete(sessionId);
  }

  function dispose(): void {
    if (pendingFlushTimer) {
      clearTimeout(pendingFlushTimer);
      pendingFlushTimer = null;
    }
    pendingEvents = [];
    newMessageSessions.clear();
  }

  return { enqueue, flush, beginNewMessage, dropSessions, dispose };
}
