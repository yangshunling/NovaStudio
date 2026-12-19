/**
 * 对话线程共享信息：由 AssistantMessageList 一次性派生，消息组件从 context
 * 读取，避免每条消息各自扫描整个 sessions 数组。
 */
import { createContext, useContext } from "react";

export interface ChatThreadInfo {
  isGroupChat: boolean;
  groupId: string | null;
  sessionTitle: string;
}

export const ChatThreadContext = createContext<ChatThreadInfo>({
  isGroupChat: false,
  groupId: null,
  sessionTitle: "",
});

export function useChatThread(): ChatThreadInfo {
  return useContext(ChatThreadContext);
}
