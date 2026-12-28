import { DEFAULT_PERMISSION_MODE } from "@shared/permission";
import type { ChatStateData } from "./types";
import { readShowWorkspacePreference } from "./view";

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
    showWorkspace: readShowWorkspacePreference(),
    projectsLoaded: false,
    sessionsLoaded: false,
    pendingPrompt: null,
    pendingFirstMessage: null,
  };
}
