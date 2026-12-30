import { DEFAULT_PERMISSION_MODE } from "@shared/permission";
import type { ChatStateData } from "./types";

/** 构造对话 store 的初始状态；偏好类字段从持久化存储恢复 */
export function createInitialState(): ChatStateData {
  return {
    agents: [],
    projects: [],
    sessions: [],
    currentProjectId: null,
    currentSessionId: null,
    messagesBySession: {},
    hasMoreBySession: {},
    loadingEarlierBySession: {},
    usageBySession: {},
    draftsBySession: {},
    streamingBySession: {},
    routingMessageBySession: {},
    groupChainBySession: {},
    pendingGroupEventsBySession: {},
    stoppingBySession: {},
    queuedBySession: {},
    loadingHistoryFor: null,
    sessionsError: null,
    historyErrorBySession: {},
    earlierErrorBySession: {},
    selectedAgentId: "",
    selectedPermissionMode: DEFAULT_PERMISSION_MODE,
    selectedModel: null,
    selectedEffortLevel: null,
    viewMode: "chat",
    showSettings: false,
    // 启动默认收起；选择工作区后由调用方展开（不持久化）
    showWorkspace: false,
    projectsLoaded: false,
    sessionsLoaded: false,
    pendingPrompt: null,
    pendingFirstMessage: null,
  };
}
