/**
 * 渲染进程 IPC 客户端
 *
 * 方法名面向调用方，参数与返回值类型全部从 shared/contracts/ipc.ts 推导。
 * 通道改名或参数变化会在编译期暴露，不会出现「类型定义与实现各写一份」的静默漂移。
 */

import type {
  IpcArgs,
  IpcInvokeChannel,
  IpcPushChannel,
  IpcPushMap,
  IpcResult,
  SendAgentResult,
  UnsavedEntry,
} from "@shared/contracts/ipc";
import type { AgentAuthMode, AgentSettingsDraft } from "@shared/contracts/agent";
import type { WeeklyReportOptions } from "@shared/report";
import type { PermissionPromptDecision } from "@shared/permission-prompt";
import type {
  AppSettings,
  DigitalEmployeeDraft,
  DisplayReference,
  InputImage,
  McpServerDraft,
  PromptDraft,
  SkillImportKind,
  TodoDraft,
  WorkflowDraft,
  MemoryDraft,
  MemoryDraftUpdate,
  MemoryKind,
  MemoryScopeKind,
  WorkflowTriggerDraft,
} from "@shared/types";
import type { UsageQuery, UsageRange } from "@shared/usage";

/** preload 暴露的桥（运行时结构，类型在下面统一收敛） */
interface NovaBridge {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  subscribe: (channel: string, callback: (payload: unknown) => void) => () => void;
  /** 拖入文件 → 本机绝对路径（空串表示拿不到） */
  getPathForFile: (file: File) => string;
  /** Office 查看器的回环静态服务基址；开发模式为空串 */
  viewerBaseUrl: string;
  /** 当前运行平台（win32 / darwin / linux） */
  platform: string;
}

const bridge = (window as unknown as { nova?: NovaBridge }).nova;

/** preload 未注入时统一抛出可读错误，而不是在模块求值阶段 TypeError */
function requireBridge(): NovaBridge {
  if (!bridge) {
    throw new Error("Nova preload bridge 不可用，请重新安装或联系支持");
  }
  return bridge;
}

/** Office 查看器静态服务基址（生产环境由主进程回环服务提供） */
export function getViewerBaseUrl(): string {
  return bridge?.viewerBaseUrl ?? "";
}

/** 当前运行平台：Windows 需要渲染自绘标题栏 */
export const platform = bridge?.platform ?? "win32";

/** 唯一的类型收敛点：调用方拿到的类型由通道契约决定 */
function call<C extends IpcInvokeChannel>(
  channel: C,
  ...args: IpcArgs<C>
): Promise<IpcResult<C>> {
  if (!bridge) {
    return Promise.reject(
      new Error("Nova preload bridge 不可用，请重新安装或联系支持"),
    );
  }
  return requireBridge().invoke(channel, ...args) as Promise<IpcResult<C>>;
}

function on<C extends IpcPushChannel>(
  channel: C,
  callback: (payload: IpcPushMap[C]) => void,
): () => void {
  if (!bridge) return () => {};
  return bridge.subscribe(channel, callback as (payload: unknown) => void);
}

/**
 * 按通道名订阅推送。
 *
 * `ipc.on.*` 是给具体业务用的语义化入口；通用封装（useIpcSubscription）
 * 需要按通道变量订阅，走这里，类型仍由契约推导。
 */
export function subscribePush<C extends IpcPushChannel>(
  channel: C,
  callback: (payload: IpcPushMap[C]) => void,
): () => void {
  return on(channel, callback);
}

export const ipc = {
  // === Agent ===
  detectAgents: () => call("agent:detect"),
  openAgentConfigDir: (agentId: string) =>
    call("agent:openConfigDir", { agentId }),
  getAgentRuntimeConfig: (agentId: string) =>
    call("agent:runtimeConfig", { agentId }),
  getAgentSettings: (agentId: string) =>
    call("agent:settings:get", { agentId }),
  saveAgentSettings: (draft: AgentSettingsDraft) =>
    call("agent:settings:save", { draft }),
  listAgentModels: (input: {
    agentId: string;
    baseUrl: string;
    apiKey: string;
    authMode?: AgentAuthMode;
    customHeaders?: string;
  }) => call("agent:models:list", input),
  installAgent: (agentId: string) => call("agent:install:run", { agentId }),
  checkAgentUpgrade: (agentId: string) =>
    call("agent:upgrade:check", { agentId }),
  upgradeAgent: (agentId: string) => call("agent:upgrade:run", { agentId }),
  sendAgent: (
    sessionId: string,
    prompt: string,
    employeeIds?: Array<string | null>,
    images?: InputImage[],
    display?: string,
    references?: DisplayReference[],
    skipUserRecord?: boolean,
    userMessageId?: string,
  ): Promise<SendAgentResult> =>
    call("agent:send", {
      sessionId,
      prompt,
      display,
      images,
      references,
      // undefined = 群聊自动路由（不传该字段）；数组 = 按顺序 @ 的成员（null 为通用助手）
      ...(employeeIds && employeeIds.length > 0 ? { employeeIds } : {}),
      ...(skipUserRecord ? { skipUserRecord: true } : {}),
      ...(userMessageId ? { userMessageId } : {}),
    }),
  abortAgent: (sessionId: string) => call("agent:abort", { sessionId }),
  respondPermission: (
    sessionId: string,
    requestId: string,
    decision: PermissionPromptDecision,
  ) => call("agent:permission:respond", { sessionId, requestId, decision }),
  listPendingPermissions: () => call("agent:permission:list"),

  // === 项目 ===
  listProjects: () => call("project:list"),
  createProject: (name: string, cwd: string) => call("project:create", { name, cwd }),
  reorderProjects: (ids: string[]) => call("project:reorder", { ids }),
  deleteProject: (id: string) => call("project:delete", { id }),
  revealProject: (id: string) => call("project:reveal", { id }),
  listFiles: (projectId: string, subPath?: string) =>
    call("project:listFiles", { projectId, subPath }),
  /** 删除工作区内的单个文件（移入系统回收站） */
  deleteProjectFile: (projectId: string, relativePath: string) =>
    call("project:deleteFile", { projectId, relativePath }),
  /** 声明要监听的目录集合（空数组 = 关闭）；目录变化后由 workspace:changed 推送 */
  watchWorkspace: (projectId: string, dirs: string[]) =>
    call("workspace:watch", { projectId, dirs }),
  onWorkspaceChanged: (
    callback: (payload: IpcPushMap["workspace:changed"]) => void,
  ) => on("workspace:changed", callback),
  getGitStatus: (projectId: string) => call("project:gitStatus", { projectId }),
  getGitStatusDetail: (projectId: string) =>
    call("git:statusDetail", { projectId }),
  listGitBranches: (projectId: string) => call("git:branches", { projectId }),
  listGitLog: (projectId: string, limit?: number) =>
    call("git:log", { projectId, limit }),
  listGitCommitFiles: (projectId: string, hash: string) =>
    call("git:commitFiles", { projectId, hash }),
  getGitDiff: (
    projectId: string,
    relativePath: string,
    staged: boolean,
    originalPath?: string,
  ) =>
    call("git:diff", {
      projectId,
      relativePath,
      staged,
      ...(originalPath ? { originalPath } : {}),
    }),
  getGitCommitFileDiff: (
    projectId: string,
    hash: string,
    relativePath: string,
    oldPath?: string,
  ) =>
    call("git:commitFileDiff", { projectId, hash, relativePath, oldPath }),
  stageGitPaths: (projectId: string, paths: string[]) =>
    call("git:stage", { projectId, paths }),
  unstageGitPaths: (projectId: string, paths: string[], originalPaths?: string[]) =>
    call("git:unstage", {
      projectId,
      paths,
      ...(originalPaths && originalPaths.length > 0 ? { originalPaths } : {}),
    }),
  commitGit: (projectId: string, message: string) =>
    call("git:commit", { projectId, message }),
  generateGitCommitMessage: (projectId: string) =>
    call("git:generateCommitMessage", { projectId }),
  checkoutGitBranch: (projectId: string, branch: string) =>
    call("git:checkoutBranch", { projectId, branch }),
  createGitBranch: (projectId: string, name: string) =>
    call("git:createBranch", { projectId, name }),
  initGitRepository: (projectId: string) =>
    call("git:init", { projectId }),
  pushGitBranch: (projectId: string, branch: string) =>
    call("git:push", { projectId, branch }),
  pullGitBranch: (projectId: string) =>
    call("git:pull", { projectId }),
  discardGitPaths: (projectId: string, paths: string[]) =>
    call("git:discard", { projectId, paths }),
  continueGitOperation: (projectId: string) =>
    call("git:continueOperation", { projectId }),
  abortGitOperation: (projectId: string) =>
    call("git:abortOperation", { projectId }),
  readFile: (projectId: string, relativePath: string) =>
    call("file:read", { projectId, relativePath }),
  writeFile: (
    projectId: string,
    relativePath: string,
    content: string,
    expectedMtimeMs?: number,
  ) =>
    call("file:write", {
      projectId,
      relativePath,
      content,
      ...(expectedMtimeMs !== undefined ? { expectedMtimeMs } : {}),
    }),
  readEmbeddedImage: (projectId: string, markdownPath: string, src: string) =>
    call("file:readEmbeddedImage", { projectId, markdownPath, src }),
  openFileExternal: (projectId: string, relativePath: string) =>
    call("file:openExternal", { projectId, relativePath }),
  revealFile: (projectId: string, relativePath: string) =>
    call("file:reveal", { projectId, relativePath }),

  // === 系统终端 ===
  createTerminal: (id: string, cwd?: string, cols?: number, rows?: number) =>
    call("terminal:create", { id, cwd, cols, rows }),
  writeTerminal: (id: string, data: string) =>
    call("terminal:write", { id, data }),
  resizeTerminal: (id: string, cols: number, rows: number) =>
    call("terminal:resize", { id, cols, rows }),
  killTerminal: (id: string) => call("terminal:kill", { id }),

  // === 会话 ===
  createSession: (
    projectId: string | null,
    agentId: string,
    permissionMode?: string | null,
    model?: string | null,
    effortLevel?: string | null,
  ) =>
    call("session:create", {
      projectId,
      agentId,
      permissionMode,
      model,
      effortLevel,
    }),
  setSessionPermissionMode: (sessionId: string, permissionMode: string) =>
    call("session:setPermissionMode", { sessionId, permissionMode }),
  setSessionModel: (sessionId: string, model: string | null) =>
    call("session:setModel", { sessionId, model }),
  setSessionEffort: (sessionId: string, effortLevel: string | null) =>
    call("session:setEffort", { sessionId, effortLevel }),
  listSessions: () => call("session:list"),
  getDefaultCwd: () => call("session:defaultCwd"),
  getSession: (
    id: string,
    options?: { limit?: number; before?: number; beforeId?: string },
  ) => call("session:get", { id, ...options }),
  getSubagentTranscript: (sessionId: string, agentId: string) =>
    call("session:subagentTranscript", { sessionId, agentId }),
  renameSession: (id: string, title: string) => call("session:rename", { id, title }),
  /** 导出完整会话过程为 Markdown；返回保存路径，取消返回 null */
  exportSession: (id: string) => call("session:export", { id }),
  /** 取会话原始存储文件路径，供 `@` 引用交给 Agent 自己读取 */
  getSessionFilePath: (id: string) => call("session:filePath", { id }),
  /** 批量删除；返回实际删除与失败的会话 id，失败的保留在列表里 */
  deleteSessions: (ids: string[]) => call("session:deleteMany", { ids }),
  setSessionPinned: (id: string, pinned: boolean) =>
    call("session:setPinned", { id, pinned }),
  setSessionProject: (sessionId: string, projectId: string | null) =>
    call("session:setProject", { sessionId, projectId }),

  // === AI 团队（群组协作） ===
  listGroups: () => call("group:list"),
  createGroup: (input: {
    name: string;
    projectId: string;
    agentId: string;
    employeeIds: string[];
    charter?: string;
    groupType?: "company" | "department" | "internal";
  }) => call("group:create", input),
  renameGroup: (groupId: string, name: string) =>
    call("group:rename", { groupId, name }),
  updateGroup: (
    groupId: string,
    patch: { name?: string; charter?: string },
  ) => call("group:update", { groupId, ...patch }),
  addGroupMembers: (groupId: string, employeeIds: string[]) =>
    call("group:addMembers", { groupId, employeeIds }),
  removeGroupMember: (groupId: string, employeeId: string) =>
    call("group:removeMember", { groupId, employeeId }),
  clearGroupHistory: (groupId: string) =>
    call("group:clearHistory", { groupId }),
  deleteGroup: (groupId: string) => call("group:delete", { groupId }),
  setGroupPinned: (groupId: string, pinned: boolean) =>
    call("group:setPinned", { groupId, pinned }),

  // === 智能组织 ===
  getOrg: () => call("org:get"),
  createOrgCompany: (name: string) => call("org:createCompany", { name }),
  updateOrgCompany: (input: { name: string }) =>
    call("org:updateCompany", input),
  createOrgUnit: (name: string, parentId: string) =>
    call("org:createUnit", { name, parentId }),
  updateOrgUnit: (input: { id: string; name: string; parentId: string }) =>
    call("org:updateUnit", input),
  deleteOrgUnit: (id: string) => call("org:deleteUnit", { id }),
  placeOrgEmployee: (
    employeeId: string,
    orgUnitId: string | null,
    managerId: string | null,
  ) =>
    call("org:placeEmployee", { employeeId, orgUnitId, managerId }),

  // === 原生对话框 ===
  pickDirectory: () => call("dialog:pickDirectory"),
  pickFiles: () => call("dialog:pickFiles"),

  // === 设置 ===
  getSettings: () => call("settings:get"),
  setSettings: (patch: Partial<AppSettings>) => call("settings:set", patch),
  /** 系统已安装字体族；枚举失败时返回空数组 */
  listSystemFonts: () => call("settings:fonts"),
  setWindowAppearance: (appearance: "light" | "dark") =>
    call("window:setAppearance", { appearance }),

  // === 窗口控制（Windows 自绘标题栏） ===
  minimizeWindow: () => call("window:minimize"),
  toggleMaximizeWindow: () => call("window:toggleMaximize"),
  closeWindow: () => call("window:close"),
  getWindowState: () => call("window:state"),
  /** 对当前聚焦的输入框执行原生编辑命令（自定义右键菜单） */
  editCommand: (command: "paste" | "copy" | "cut" | "selectAll") =>
    call("window:editCommand", { command }),
  /** 最大化状态推送：双击拖拽区 / Win+↑ / 贴边分屏都会触发 */
  onWindowMaximized: (callback: (payload: { maximized: boolean }) => void) =>
    on("window:maximized", callback),

  // === 应用信息 / 更新 ===
  getAppInfo: () => call("app:info"),
  /** 上报渲染层错误到主进程 lifecycle.log */
  logRendererError: (message: string, detail?: string) =>
    call("app:logRendererError", {
      message,
      ...(detail ? { detail } : {}),
    }),
  getUpdaterState: () => call("updater:state"),
  checkForUpdates: () => call("updater:check"),
  downloadUpdate: () => call("updater:download"),
  installUpdate: () => call("updater:install"),

  // === Issues ===
  listIssues: () => call("issues:list"),
  listIssueEvents: (id: string) => call("issues:events", { id }),
  listIssueComments: (id: string) => call("issues:comments", { id }),
  addIssueComment: (id: string, content: string) =>
    call("issues:comment", { id, content }),
  createIssue: (
    prompt: string,
    projectId: string,
    agentId: string,
    employeeId?: string | null,
  ) => call("issues:create", { prompt, projectId, agentId, employeeId }),
  updateIssue: (
    id: string,
    prompt: string,
    projectId: string,
    employeeId?: string | null,
  ) => call("issues:update", { id, prompt, projectId, employeeId }),
  assignIssue: (id: string, employeeId: string) =>
    call("issues:assign", { id, employeeId }),
  deleteIssue: (id: string) => call("issues:delete", { id }),
  retryIssue: (id: string) => call("issues:retry", { id }),
  stopIssue: (id: string) => call("issues:stop", { id }),
  verifyIssue: (id: string) => call("issues:verify", { id }),

  // === 数字员工 ===
  listEmployees: () => call("employees:list"),
  createEmployee: (draft: DigitalEmployeeDraft) =>
    call("employees:create", { draft }),
  updateEmployee: (id: string, draft: DigitalEmployeeDraft) =>
    call("employees:update", { id, draft }),
  deleteEmployee: (id: string) => call("employees:delete", { id }),

  // === MCP 资产 ===
  listMcpServers: () => call("mcp:list"),
  createMcpServer: (draft: McpServerDraft) => call("mcp:create", { draft }),
  saveMcpDefinition: (id: string | null, name: string, definition: string) =>
    call("mcp:saveDefinition", { id, name, definition }),
  deleteMcpServer: (id: string) => call("mcp:delete", { id }),
  importMcpServers: (json: string) => call("mcp:import", { json }),
  importMcpFile: () => call("mcp:importFile"),
  revealMcpServer: (id: string) => call("mcp:reveal", { id }),
  testMcpServer: (name: string, definition: string) =>
    call("mcp:test", { name, definition }),

  // === 技能资产 ===
  listSkills: () => call("skills:list"),
  importSkills: (kind: SkillImportKind) => call("skills:import", { kind }),
  deleteSkill: (id: string) => call("skills:delete", { id }),
  listSkillFiles: (id: string) => call("skills:listFiles", { id }),
  readSkillFile: (id: string, relativePath: string) =>
    call("skills:readFile", { id, relativePath }),
  writeSkillFile: (id: string, relativePath: string, content: string) =>
    call("skills:writeFile", { id, relativePath, content }),
  revealSkill: (id: string) => call("skills:reveal", { id }),

  // === 知识库 ===
  listKnowledgeBases: () => call("knowledge:list"),
  createKnowledgeBase: (name: string, description: string) =>
    call("knowledge:create", { name, description }),
  updateKnowledgeBase: (id: string, name: string, description: string) =>
    call("knowledge:update", { id, name, description }),
  reorderKnowledgeBases: (ids: string[]) => call("knowledge:reorder", { ids }),
  deleteKnowledgeBase: (id: string) => call("knowledge:delete", { id }),
  listKnowledgeDocuments: (id: string, subPath?: string) =>
    call("knowledge:listDocuments", { id, subPath }),
  createKnowledgeFolder: (id: string, parentPath: string, name: string) =>
    call("knowledge:createFolder", { id, parentPath, name }),
  uploadKnowledgeDocuments: (id: string, parentPath: string) =>
    call("knowledge:upload", { id, parentPath }),
  uploadKnowledgeFolder: (id: string, parentPath: string) =>
    call("knowledge:uploadFolder", { id, parentPath }),
  deleteKnowledgeDocuments: (id: string, paths: string[]) =>
    call("knowledge:deleteDocuments", { id, paths }),
  readKnowledgeDocument: (id: string, relativePath: string) =>
    call("knowledge:readDocument", { id, relativePath }),
  writeKnowledgeDocument: (id: string, relativePath: string, content: string) =>
    call("knowledge:writeDocument", { id, relativePath, content }),
  revealKnowledgeBase: (id: string) => call("knowledge:reveal", { id }),
  openKnowledgeDocument: (id: string, relativePath: string) =>
    call("knowledge:openDocument", { id, relativePath }),

  // === 工作流 ===
  listWorkflows: () => call("workflows:list"),
  createWorkflow: (draft: WorkflowDraft) => call("workflows:create", { draft }),
  updateWorkflow: (id: string, draft: WorkflowDraft) =>
    call("workflows:update", { id, draft }),
  deleteWorkflow: (id: string) => call("workflows:delete", { id }),

  // === 工作流运行 ===
  startWorkflowRun: (
    workflowId: string,
    options?: { label?: string; input?: string; rerunOf?: string },
  ) =>
    call("workflow:run:start", {
      workflowId,
      label: options?.label,
      input: options?.input,
      rerunOf: options?.rerunOf,
    }),
  getWorkflowRun: (runId: string) => call("workflow:run:get", { runId }),
  listWorkflowRuns: (workflowId: string) =>
    call("workflow:run:list", { workflowId }),
  listWorkspaceRuns: (workspaceId: string) =>
    call("workflow:run:listByWorkspace", { workspaceId }),
  listActiveWorkflowRuns: () => call("workflow:run:listActive"),
  resumeWorkflowRun: (runId: string, nodeRunId?: string) =>
    call("workflow:run:resume", { runId, nodeRunId }),
  deleteWorkflowRun: (runId: string) =>
    call("workflow:run:delete", { runId }),
  cancelWorkflowRun: (runId: string) =>
    call("workflow:run:cancel", { runId }),
  approveWorkflowNode: (
    runId: string,
    nodeRunId: string,
    action: "approve" | "reject" | "revise",
    note?: string,
  ) => call("workflow:run:approve", { runId, nodeRunId, action, note }),
  getWorkflowNodeDetail: (runId: string, nodeRunId: string) =>
    call("workflow:run:nodeDetail", { runId, nodeRunId }),
  openWorkflowNodeArtifacts: (runId: string, nodeRunId: string) =>
    call("workflow:run:openNodeArtifacts", { runId, nodeRunId }),
  openWorkflowNodeFile: (
    runId: string,
    nodeRunId: string,
    relativePath: string,
  ) =>
    call("workflow:run:openNodeFile", { runId, nodeRunId, relativePath }),
  readWorkflowNodeFile: (
    runId: string,
    nodeRunId: string,
    relativePath: string,
  ) =>
    call("workflow:run:readNodeFile", { runId, nodeRunId, relativePath }),

  // === 工作流触发器 ===
  listTriggers: () => call("triggers:list"),
  createTrigger: (draft: WorkflowTriggerDraft) =>
    call("triggers:create", { draft }),
  updateTrigger: (id: string, draft: WorkflowTriggerDraft) =>
    call("triggers:update", { id, draft }),
  deleteTrigger: (id: string) => call("triggers:delete", { id }),
  listTriggerBindings: () => call("triggers:bindings"),
  listWorkflowTriggerIds: (workflowId: string) =>
    call("triggers:bindingsForWorkflow", { workflowId }),
  setWorkflowTriggers: (workflowId: string, triggerIds: string[]) =>
    call("triggers:setForWorkflow", { workflowId, triggerIds }),

  // === 待办事项 ===
  listTodos: () => call("todos:list"),
  createTodo: (draft: TodoDraft) => call("todos:create", { draft }),
  updateTodo: (id: string, draft: TodoDraft) =>
    call("todos:update", { id, draft }),
  toggleTodo: (id: string, done: boolean) =>
    call("todos:toggle", { id, done }),
  deleteTodo: (id: string) => call("todos:delete", { id }),
  reorderTodos: (ids: string[]) => call("todos:reorder", { ids }),

  // === 周报 ===
  generateWeeklyReport: (
    requestId: string,
    start: number,
    end: number,
    options: WeeklyReportOptions,
  ) => call("report:generate", { requestId, start, end, options }),
  abortWeeklyReport: (requestId: string) =>
    call("report:abort", { requestId }),
  exportReport: (content: string, defaultName: string) =>
    call("report:export", { content, defaultName }),

  // === 未保存改动（关窗 / 退出确认） ===
  answerUnsavedQuery: (payload: { requestId: string; entries: UnsavedEntry[] }) =>
    call("app:unsaved:answer", payload),
  reportUnsavedSave: (payload: {
    requestId: string;
    ok: boolean;
    error: string | null;
  }) => call("app:unsaved:saveResult", payload),

  // === 常用提示词 ===
  listPrompts: () => call("prompts:list"),
  createPrompt: (draft: PromptDraft) => call("prompts:create", { draft }),
  reorderPrompts: (ids: string[]) => call("prompts:reorder", { ids }),
  updatePrompt: (id: string, draft: PromptDraft) =>
    call("prompts:update", { id, draft }),
  deletePrompt: (id: string) => call("prompts:delete", { id }),

  // === 记忆管理（全局 / 项目 / 员工三类作用域） ===
  createMemory: (args: {
    scopeKind: MemoryScopeKind;
    scopeId: string;
    draft: MemoryDraft;
  }) => call("memory:create", args),
  updateMemory: (id: string, draft: MemoryDraftUpdate) =>
    call("memory:update", { id, draft }),
  deleteMemory: (id: string) => call("memory:delete", { id }),
  setMemoryPinned: (id: string, pinned: boolean) =>
    call("memory:setPinned", { id, pinned }),
  refreshMemorySnapshots: () => call("memory:refreshSnapshots"),
  listAllMemories: (args: {
    scopeKind: MemoryScopeKind;
    scopeId?: string;
    kind?: MemoryKind | "all";
    query?: string;
  }) => call("memory:listAll", args),

  // === 用量统计 ===
  getUsageSummary: (query: UsageQuery) => call("usage:summary", query),
  getUsageFacets: (range: UsageRange) => call("usage:facets", { range }),
  /** 导出 xlsx：主进程弹保存框并写盘；取消返回 null */
  exportUsageWorkbook: (fileName: string, data: Uint8Array) =>
    call("usage:export", { fileName, data }),

  // === 主进程推送订阅（返回取消订阅函数） ===
  on: {
    unsavedQuery: (cb: (payload: IpcPushMap["app:unsaved:query"]) => void) =>
      on("app:unsaved:query", cb),
    unsavedSaveAll: (
      cb: (payload: IpcPushMap["app:unsaved:saveAll"]) => void,
    ) => on("app:unsaved:saveAll", cb),
    agentEvent: (cb: (payload: IpcPushMap["agent:event"]) => void) =>
      on("agent:event", cb),
    agentDone: (cb: (payload: IpcPushMap["agent:done"]) => void) => on("agent:done", cb),
    agentAborted: (cb: (payload: IpcPushMap["agent:aborted"]) => void) =>
      on("agent:aborted", cb),
    sessionTitle: (cb: (payload: IpcPushMap["session:title"]) => void) =>
      on("session:title", cb),
    groupRouting: (cb: (payload: IpcPushMap["group:routing"]) => void) =>
      on("group:routing", cb),
    groupTurn: (cb: (payload: IpcPushMap["group:turn"]) => void) =>
      on("group:turn", cb),
    groupChain: (cb: (payload: IpcPushMap["group:chain"]) => void) =>
      on("group:chain", cb),
    permissionRequest: (
      cb: (payload: IpcPushMap["agent:permission:request"]) => void,
    ) => on("agent:permission:request", cb),
    permissionResolved: (
      cb: (payload: IpcPushMap["agent:permission:resolved"]) => void,
    ) => on("agent:permission:resolved", cb),
    agentsDetected: (cb: (payload: IpcPushMap["agents:detected"]) => void) =>
      on("agents:detected", cb),
    agentInstallProgress: (
      cb: (payload: IpcPushMap["agent:install:progress"]) => void,
    ) => on("agent:install:progress", cb),
    agentUpgradeProgress: (
      cb: (payload: IpcPushMap["agent:upgrade:progress"]) => void,
    ) => on("agent:upgrade:progress", cb),
    issuesUpdated: (cb: (payload: IpcPushMap["issues:updated"]) => void) =>
      on("issues:updated", cb),
    issuesEvent: (cb: (payload: IpcPushMap["issues:event"]) => void) =>
      on("issues:event", cb),
    issueCommentAdded: (
      cb: (payload: IpcPushMap["issues:comment:added"]) => void,
    ) => on("issues:comment:added", cb),
    terminalData: (cb: (payload: IpcPushMap["terminal:data"]) => void) =>
      on("terminal:data", cb),
    terminalExit: (cb: (payload: IpcPushMap["terminal:exit"]) => void) =>
      on("terminal:exit", cb),
    workflowRunEvent: (
      cb: (payload: IpcPushMap["workflow:run:event"]) => void,
    ) => on("workflow:run:event", cb),
    workflowRunAgentEvent: (
      cb: (payload: IpcPushMap["workflow:run:agentEvent"]) => void,
    ) => on("workflow:run:agentEvent", cb),
    triggersUpdated: (cb: (payload: IpcPushMap["triggers:updated"]) => void) =>
      on("triggers:updated", cb),
    todosChanged: (cb: (payload: IpcPushMap["todos:changed"]) => void) =>
      on("todos:changed", cb),
    memoryChanged: (cb: (payload: IpcPushMap["memory:changed"]) => void) =>
      on("memory:changed", cb),
    memoryArchiveStatus: (
      cb: (payload: IpcPushMap["memory:archiveStatus"]) => void,
    ) => on("memory:archiveStatus", cb),
    usageChanged: (cb: (payload: IpcPushMap["usage:changed"]) => void) =>
      on("usage:changed", cb),
    reportChunk: (cb: (payload: IpcPushMap["report:chunk"]) => void) =>
      on("report:chunk", cb),
    updaterChanged: (cb: (payload: IpcPushMap["updater:changed"]) => void) =>
      on("updater:changed", cb),
  },
};
