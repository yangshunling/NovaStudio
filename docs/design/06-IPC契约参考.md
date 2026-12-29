# 06 IPC 契约参考

## 1. 设计原则

- **唯一真相来源**：`src/shared/contracts/ipc.ts` 定义所有通道、参数元组与返回值类型（Agent 相关类型在 `src/shared/contracts/agent.ts`）。
- **四处消费**：
  1. 主进程 `handle()` 注册；
  2. `src/main/ipc/handlerRegistry.ts` 的 `HANDLER_REGISTRY` 归属登记（`satisfies Record<IpcInvokeChannel, string>`）；
  3. preload 的 `invoke` / `subscribe`；
  4. 渲染层 `ipc` 客户端。
- **编译期约束**：任何一方改通道名或参数形状，其余几方立即报错；`tests/ipc-contract.test.ts` 再静态核对契约、handler 实际 `handle()` 调用与 `HANDLER_REGISTRY` 归属、main 入口装配、preload 转发、renderer 客户端覆盖及 push 发送点。
- **通道命名**：`<域>:<动作>`，域与目录 / 业务模块对应。
- **参数形式**：invoke 统一“一个对象参数”（少数无参通道为空元组），避免位置参数漂移。
- **推送**：主进程 → 渲染进程，统一通过 `IpcPushMap`。

### 1.1 类型推导

```ts
export type IpcInvokeChannel = keyof IpcInvokeMap;
export type IpcPushChannel = keyof IpcPushMap;
export type IpcArgs<C extends IpcInvokeChannel> = IpcInvokeMap[C]["args"];
export type IpcResult<C extends IpcInvokeChannel> = IpcInvokeMap[C]["result"];
```

### 1.2 preload 桥

```ts
const api = { invoke, subscribe, viewerBaseUrl, platform, getPathForFile };
contextBridge.exposeInMainWorld("nova", api);
```

- `invoke(channel, ...args)` → `ipcRenderer.invoke`；
- `subscribe(channel, callback)` → `ipcRenderer.on`，返回取消订阅函数；
- `viewerBaseUrl` → 主进程通过 `additionalArguments` 注入的 Office 查看器回环服务基址（开发模式为空串）；
- `platform` → 当前运行平台（`process.platform`），窗口外壳按平台分流（Windows 渲染自绘标题栏，macOS 使用原生交通灯）；
- `getPathForFile(file)` → `webUtils.getPathForFile`，用于拖入文件时取真实路径（Electron 32 起 `File.path` 已移除）；失败时返回空串。

### 1.3 主进程注册

```ts
type Handler<C extends IpcInvokeChannel> = (
  ...args: IpcArgs<C>
) => Promise<IpcResult<C>> | IpcResult<C>;

export function handle<C extends IpcInvokeChannel>(channel: C, handler: Handler<C>): void {
  ipcMain.handle(channel, (_event, ...args: unknown[]) =>
    (handler as (...a: unknown[]) => unknown)(...args),
  );
}
```

**错误约定**：handler 抛错 → `ipcRenderer.invoke` reject。渲染层用 `try/catch` 捕获，不要把业务失败包装成 `{ok:false}`（只有本来就返回联合类型的通道例外，如 `agent:send`）。

**契约一致性测试**（`tests/ipc-contract.test.ts`，只做源码静态分析）校验：

- 契约中 invoke / push 通道无重复、互不重叠；
- 契约中每个 invoke 通道都被 handler 实现且只注册一次，handler 中不应出现契约外的通道；
- 主进程只通过 `src/main/ipc/register.ts` 的 `handle()` 注册，禁止绕过契约直接调用 `ipcMain.handle`；
- `HANDLER_REGISTRY` 与契约及 handler 实际 `handle()` 归属文件一致；
- 每个 handler 模块导出的 `registerXxxHandlers()` 都在 `src/main/ipc/index.ts` 导入并调用；
- preload 只通过泛型 `invoke` / `subscribe` 透传 `channel`，不写死字面量通道；
- renderer 的 `src/renderer/lib/ipc.ts` 覆盖契约全部 invoke / push 通道且无未登记通道；
- 主进程所有 `push` / `emit` / `webContents.send` 的通道与 `IpcPushMap` 一致。

---

## 2. 推送通道（主进程 → 渲染进程）

| 通道 | payload | 说明 | 聚合 |
|---|---|---|---|
| `agent:event` | `{ sessionId, event: AgentEvent }` | 聊天流式事件 | 16ms |
| `agent:done` | `{ sessionId, exitCode, duration }` | 一轮聊天结束 | 立即 |
| `agent:aborted` | `{ sessionId }` | 被中断的运行已真正收尾（不触发“完成”语义） | 立即 |
| `session:title` | `{ sessionId, title }` | 首条消息后的后台标题总结完成（团队群聊不自动总结） | 立即 |
| `group:routing` | `{ sessionId, userMessageId, phase: "start" \| "end", assignment? }` | 群聊自动路由阶段：start 显示「正在分析」，end 附带指派结论（同时随用户消息落库） | 立即 |
| `group:turn` | `{ sessionId, employeeId: string \| null, snapshot? }` | 群聊多轮协作换人：本轮即将由通用助手（`null`）或某位数字员工发言，渲染层切出新消息 | 立即 |
| `agent:permission:request` | `PermissionPromptView` | 工具授权询问（必须即时送达） | 立即 |
| `agent:permission:resolved` | `PermissionPromptResolved` | 授权请求已失效（已回答 / 超时 / 中断） | 立即 |
| `agents:detected` | `AgentInfo[]` | Agent 检测结果 | 立即 |
| `agent:install:progress` | `{ agentId, chunk }` | 安装过程文本（已去除控制序列） | 立即 |
| `agent:upgrade:progress` | `{ agentId, chunk }` | 升级过程文本（已去除控制序列） | 立即 |
| `app:unsaved:query` | `{ requestId }` | 关窗 / 退出前询问渲染层是否有未保存改动 | 立即 |
| `app:unsaved:saveAll` | `{ requestId }` | 请求渲染层保存全部未保存改动 | 立即 |
| `issues:updated` | `Issue` | 任务状态变更 | 立即 |
| `terminal:data` | `{ id, data }` | PTY 输出 | 立即 |
| `terminal:exit` | `{ id, exitCode, signal? }` | PTY 退出 | 立即 |
| `workflow:run:event` | `WorkflowRunEvent` | 运行状态事件（已落库） | 立即 |
| `workflow:run:agentEvent` | `{ runId, nodeRunId, attempt, round, seq, event }` | 节点实时对话（不落库） | 16ms |
| `triggers:updated` | `WorkflowTrigger` | 触发器状态变更 | 立即 |
| `todos:changed` | `{ pending: number }` | 待办增删改后推送未完成数量 | 立即 |
| `memory:changed` | `{ at: number, origin?: "manual" \| "archive" }` | 记忆条目新增 / 修改 / 删除 / 置顶（含自动归档变更）后推送；`manual` 表示来自管理页自身操作可跳过重拉，`archive` 表示自动归档写入 | 立即 |
| `memory:archiveStatus` | `{ building: boolean, activeSessions?: number }` | 自动归档开始（命中关键词后）/ 全部结束时的全局状态；`activeSessions` 为当前正在归档的会话数 | 立即 |
| `usage:changed` | `{ at: number }` | 新一轮用量入账，统计页据此就地刷新 | 立即 |
| `workspace:changed` | `{ projectId, dirs: string[] }` | 已监听目录内有文件变化 | 立即 |
| `report:chunk` | `{ requestId, chunk }` | 周报生成增量文本 | 立即 |
| `updater:changed` | `UpdaterState` | 更新状态 | 立即 |
| `window:maximized` | `{ maximized: boolean }` | 窗口最大化状态变化（双击拖拽区 / Win+↑ / 贴边分屏） | 立即 |

### 2.1 批量聚合

`src/main/ipc/push.ts`：

```ts
const BATCH_WINDOWS = {
  "agent:event": 16,
  "workflow:run:agentEvent": 16,
};
```

- 在表里的通道按各自窗口进入 `createBatchQueue(windowMs)`（当前两档均为 16ms）；
- `agent:event` 额外对相邻同类 `text_delta` / `thinking_delta` 合并成一条（`mergeAgentEventPayload`），减少跨进程消息数；
- 其余通道立即 `webContents.send`；
- `flushEvents()` 在运行结束 / 中断 / 状态事件前调用，保证顺序。

**为什么状态事件前要 flush**：节点 token 走批量，`node_finished` 立即发送；不 flush 会让渲染层先看到“节点完成”，再收到最后一批 token。

---

## 3. invoke 通道总表

> 共 172 个 invoke 通道、27 个 push 通道。下表按业务域分组。参数列写对象形状；无参写 `—`。

### 3.1 Agent（13）

| 通道 | 参数 | 返回 |
|---|---|---|
| `agent:detect` | — | `AgentInfo[]` |
| `agent:openConfigDir` | `{ agentId }` | `boolean` |
| `agent:runtimeConfig` | `{ agentId }` | `Record<string, string>`（`provider.describeRuntimeConfig()`；未实现返回 `{}`） |
| `agent:settings:get` | `{ agentId }` | `AgentSettingsView \| null`（仅 Claude 有可编辑配置视图；其它 Agent 返回 `null`，不抛错） |
| `agent:settings:save` | `{ draft: AgentSettingsDraft }` | `AgentSettingsView` |
| `agent:models:list` | `{ agentId, baseUrl, apiKey, authMode?, customHeaders? }` | `AgentModelListResult` |
| `agent:install:run` | `{ agentId }` | `AgentInstallResult` |
| `agent:upgrade:check` | `{ agentId }` | `AgentUpgradeCheck` |
| `agent:upgrade:run` | `{ agentId }` | `AgentUpgradeResult` |
| `agent:send` | `{ sessionId, prompt, display?, images?, references?, employeeIds?: Array<string \| null>, skipUserRecord?, userMessageId? }` | `SendAgentResult` |
| `agent:abort` | `{ sessionId }` | `boolean` |
| `agent:permission:respond` | `{ sessionId, requestId, decision }` | `PermissionRespondResult` |
| `agent:permission:list` | — | `PermissionPromptView[]` |

- `agent:runtimeConfig`：只读运行配置摘要（Agent 配置页只读信息窗展示），未实现 `describeRuntimeConfig` 的 provider 返回空对象；
- `agent:settings:get` 对非 Claude 返回 `null` 而非抛错：模型选择器 / 上下文仪表 / 员工运行时等通用读取对每个 Agent 都会调，抛错会往主进程日志刷 `Error occurred in handler` 的无关异常栈；`agent:settings:save` 对非 Claude 仍显式拒绝；
- `agent:models:list`：`claude` 走 `listClaudeModels(...)`（远端 `/v1/models`）；其它 Agent 找 provider 并调用 `provider.listModels()`（DeepSeek Harness 返回内置官方目录 + 桌面客户端 `llm-pi-ai` providers 模型 + 当前默认模型，条目可带 `reasoningEfforts` 能力），provider 未实现 `listModels` 时报 `unsupportedListModels`；
- 模型选项 `AgentModelOption` 新增 `reasoningEfforts?: string[]`（`shared/effort.ts` 取值子集；缺省 = 能力未知不约束，空数组 = 不支持推理档位）。

`SendAgentResult`：

```ts
type SendAgentResult =
  | { ok: true; exitCode: number; duration: number; canceled?: boolean }
  | { ok: false; error: string };
```

`employeeIds` 仅团队群聊使用：不传或空数组表示自动路由（协调者先承接）；元素 `null` 表示通用助手、员工 id 表示 @ 指定成员；多位成员按 FIFO 顺序串行，由宿主解析发言者回复开头连续分派块（每行 `@完整姓名 任务`，正文 `@` 不触发）接力；全部模型轮次受 `MAX_GROUP_TURNS = 8` 预算约束（含复核并预留 1 轮总结），已发言成员需【返工】且每人最多 1 次。普通会话忽略该字段，固定由默认回答者回复。`display` 为界面展示正文（缺省回退 `prompt`），`references` 只落库为 `reference` 事件，`images`（最多 8 张、base64 总量约 28MB 上限）落库时转为附件 ref。`skipUserRecord` + `userMessageId` 用于重试已有轮次：主进程先删除该用户消息之后的旧回复，不重复记录用户消息。

### 3.2 项目 / 工作区（9）

| 通道 | 参数 | 返回 |
|---|---|---|
| `project:list` | — | `Project[]` |
| `project:create` | `{ name, cwd }` | `Project` |
| `project:reorder` | `{ ids: string[] }` | `boolean` |
| `project:delete` | `{ id }` | `boolean` |
| `project:listFiles` | `{ projectId, subPath? }` | `FileEntry[]` |
| `project:deleteFile` | `{ projectId, relativePath }` | `boolean`（移入系统回收站） |
| `workspace:watch` | `{ projectId, dirs: string[] }` | `void` |
| `project:reveal` | `{ id }` | `boolean` |
| `project:gitStatus` | `{ projectId }` | `GitStatusSummary` |

### 3.2.1 Git（18）

| 通道 | 参数 | 返回 |
|---|---|---|
| `git:statusDetail` | `{ projectId }` | `GitStatusDetail` |
| `git:branches` | `{ projectId }` | `GitBranchInfo[]` |
| `git:log` | `{ projectId, limit? }` | `GitCommitSummary[]` |
| `git:commitFiles` | `{ projectId, hash }` | `GitCommitFile[]` |
| `git:diff` | `{ projectId, relativePath, staged, originalPath? }` | `GitDiffResult` |
| `git:commitFileDiff` | `{ projectId, hash, relativePath, oldPath? }` | `GitDiffResult` |
| `git:stage` | `{ projectId, paths: string[] }` | `GitOperationResult` |
| `git:unstage` | `{ projectId, paths: string[], originalPaths?: string[] }` | `GitOperationResult` |
| `git:commit` | `{ projectId, message }` | `GitOperationResult` |
| `git:generateCommitMessage` | `{ projectId }` | `GitCommitMessageResult` |
| `git:checkoutBranch` | `{ projectId, branch }` | `GitOperationResult` |
| `git:createBranch` | `{ projectId, name }` | `GitOperationResult` |
| `git:init` | `{ projectId }` | `GitOperationResult` |
| `git:push` | `{ projectId, branch }` | `GitOperationResult` |
| `git:pull` | `{ projectId }` | `GitOperationResult` |
| `git:discard` | `{ projectId, paths: string[] }` | `GitOperationResult` |
| `git:continueOperation` | `{ projectId }` | `GitOperationResult` |
| `git:abortOperation` | `{ projectId }` | `GitOperationResult` |

### 3.3 文件（5）

| 通道 | 参数 | 返回 |
|---|---|---|
| `file:read` | `{ projectId, relativePath }` | `ReadFileResult` |
| `file:write` | `{ projectId, relativePath, content, expectedMtimeMs? }` | `WriteFileResult` |
| `file:readEmbeddedImage` | `{ projectId, markdownPath, src }` | `ReadEmbeddedImageResult` |
| `file:openExternal` | `{ projectId, relativePath }` | `OpenFileExternalResult` |
| `file:reveal` | `{ projectId, relativePath }` | `OpenFileExternalResult` |

### 3.4 终端（4）

| 通道 | 参数 | 返回 |
|---|---|---|
| `terminal:create` | `{ id, cwd?, cols?, rows? }` | `TerminalCreateResult` |
| `terminal:write` | `{ id, data }` | `boolean` |
| `terminal:resize` | `{ id, cols, rows }` | `boolean` |
| `terminal:kill` | `{ id }` | `boolean` |

### 3.5 会话（13）

| 通道 | 参数 | 返回 |
|---|---|---|
| `session:create` | `{ projectId: string \| null, agentId, permissionMode?, model?, effortLevel? }` | `Session` |
| `session:list` | — | `Session[]` |
| `session:get` | `{ id, limit?, before?, beforeId? }` | `Session \| null` |
| `session:subagentTranscript` | `{ sessionId, agentId }` | `Message[] \| null` |
| `session:rename` | `{ id, title }` | `boolean` |
| `session:export` | `{ id }` | `string \| null`（导出 Markdown，取消返回 null） |
| `session:filePath` | `{ id }` | `string \| null`（供 `@` 引用会话） |
| `session:deleteMany` | `{ ids: string[] }` | `{ deleted: string[]; failed: string[] }`（单条删除也走批量通道） |
| `session:setPermissionMode` | `{ sessionId, permissionMode }` | `Session \| null` |
| `session:setModel` | `{ sessionId, model: string \| null }` | `Session \| null` |
| `session:setEffort` | `{ sessionId, effortLevel: string \| null }` | `Session \| null` |
| `session:setPinned` | `{ id, pinned }` | `boolean` |
| `session:setProject` | `{ sessionId, projectId: string \| null }` | `SessionProjectSwitch \| null` |
| `session:defaultCwd` | — | `string` |

`session:list` 只返回 `source = 'chat'` 的会话，并在返回前补齐缺失的 `permissionMode`（Issue 会话按固定 `bypassPermissions`，其余回退 Agent 配置默认值）。

`session:get` 传 `limit` 时按页返回最近 N 条并给出 `hasMoreMessages`，更早消息用 `before` / `beforeId` 游标继续取。

`session:subagentTranscript` 按会话定位 CLI 侧子代理记录（`subagents/agent-<id>.jsonl`）；会话无引用、provider 不支持或找不到文件时返回 `null`。

`session:deleteMany` 逐个复用单个删除的流程（检查准备中 → 中断运行 → 等待收尾 → 清理 CLI 数据 → 删索引行 → 断开记忆来源引用 / 清理水位线 → 删除运行时目录）；单个失败不阻断其余会话，调用方按 `deleted` / `failed` 精确更新界面。

### 3.5.1 AI 团队 / 群组（8）

| 通道 | 参数 | 返回 |
|---|---|---|
| `group:list` | — | `GroupSummary[]`（含成员、共享会话、最后一条消息摘要，按会话最近活动倒序） |
| `group:create` | `{ name, projectId, agentId, employeeIds: string[], charter? }` | `GroupSummary` |
| `group:rename` | `{ groupId, name }` | `GroupSummary` |
| `group:update` | `{ groupId, name?, charter? }` | `GroupSummary`（仅更新传入字段） |
| `group:addMembers` | `{ groupId, employeeIds: string[] }` | `GroupSummary`（幂等） |
| `group:removeMember` | `{ groupId, employeeId }` | `GroupSummary`（幂等） |
| `group:clearHistory` | `{ groupId }` | `GroupSummary`（运行中 / 准备中拒绝） |
| `group:delete` | `{ groupId }` | `boolean`（发送准备中拒绝；运行中则中断并清理会话、成员与运行时） |

`group:create` 同时创建群、成员与 `source = 'group'` 的共享会话；`projectId` 必选，通用助手固定在场、不写入 `employeeIds`；`charter` 为团队章程（选填，最多 8000 字符），保存后注入群聊系统提示词，所有成员共同遵守。

### 3.6 对话框 / 设置 / 应用（14）

| 通道 | 参数 | 返回 |
|---|---|---|
| `dialog:pickDirectory` | — | `string \| null` |
| `dialog:pickFiles` | — | `string[] \| null`（引用工作区外文件，多选） |
| `settings:get` | — | `Partial<AppSettings>` |
| `settings:set` | `Partial<AppSettings>`（单个参数） | `boolean` |
| `settings:fonts` | — | `string[]`（系统已安装字体族） |
| `window:setAppearance` | `{ appearance: "light" \| "dark" }` | `boolean` |
| `window:minimize` | — | `boolean` |
| `window:toggleMaximize` | — | `{ maximized: boolean }` |
| `window:close` | — | `boolean` |
| `window:state` | — | `{ maximized: boolean }` |
| `window:editCommand` | `{ command: "paste" \| "copy" \| "cut" \| "selectAll" }` | `boolean`（对当前聚焦输入框执行原生编辑命令） |
| `app:info` | — | `AppInfo` |
| `app:unsaved:answer` | `{ requestId, entries: UnsavedEntry[] }` | `boolean` |
| `app:unsaved:saveResult` | `{ requestId, ok, error: string \| null }` | `boolean` |

### 3.7 更新（4）

| 通道 | 参数 | 返回 |
|---|---|---|
| `updater:state` | — | `UpdaterState` |
| `updater:check` | — | `UpdaterState` |
| `updater:download` | — | `boolean` |
| `updater:install` | — | `boolean` |

### 3.8 Issues（6）

| 通道 | 参数 | 返回 |
|---|---|---|
| `issues:list` | — | `Issue[]` |
| `issues:create` | `{ prompt, projectId, agentId }` | `Issue`（`employeeId = null`，待指派，不触发执行） |
| `issues:assign` | `{ id, employeeId }` | `boolean`（数字员工 id 或 `general-assistant`；写入执行人并立即开始执行） |
| `issues:delete` | `{ id }` | `boolean` |
| `issues:retry` | `{ id }` | `boolean` |
| `issues:stop` | `{ id }` | `boolean` |

### 3.9 数字员工（4）

| 通道 | 参数 | 返回 |
|---|---|---|
| `employees:list` | — | `DigitalEmployee[]` |
| `employees:create` | `{ draft: DigitalEmployeeDraft }` | `DigitalEmployee` |
| `employees:update` | `{ id, draft: DigitalEmployeeDraft }` | `DigitalEmployee \| null` |
| `employees:delete` | `{ id }` | `boolean` |

删除员工前会拒绝：该员工正在工作流 / 聊天 / 群聊运行或发送准备中，或仍被工作流节点引用（没有强制删除入口）。删除成功时同时将其从所有团队群移出（历史消息保留）、清理该员工的员工作用域记忆与物化文件、删除员工运行时目录。

### 3.10 MCP（8）

| 通道 | 参数 | 返回 |
|---|---|---|
| `mcp:list` | — | `McpServerAsset[]` |
| `mcp:create` | `{ draft: McpServerDraft }` | `McpWriteResult` |
| `mcp:saveDefinition` | `{ id: string \| null, name, definition: string }` | `McpWriteResult` |
| `mcp:delete` | `{ id }` | `boolean` |
| `mcp:import` | `{ json }` | `McpImportResult` |
| `mcp:importFile` | — | `McpImportResult` |
| `mcp:reveal` | `{ id }` | `boolean` |
| `mcp:test` | `{ name, definition }` | `McpTestResult`（用当前草稿发起一次真实 MCP 握手，只验证 initialize + tools/list，不执行工具） |

### 3.11 Skill（7）

| 通道 | 参数 | 返回 |
|---|---|---|
| `skills:list` | — | `SkillAsset[]` |
| `skills:import` | `{ kind: SkillImportKind }` | `SkillImportResult` |
| `skills:delete` | `{ id }` | `boolean` |
| `skills:listFiles` | `{ id }` | `FileEntry[] \| null` |
| `skills:readFile` | `{ id, relativePath }` | `SkillFileDocument \| null` |
| `skills:writeFile` | `{ id, relativePath, content }` | `SkillWriteResult` |
| `skills:reveal` | `{ id }` | `boolean` |

### 3.12 知识库（14）

| 通道 | 参数 | 返回 |
|---|---|---|
| `knowledge:list` | — | `KnowledgeBaseAsset[]` |
| `knowledge:create` | `{ name, description }` | `KnowledgeWriteResult` |
| `knowledge:update` | `{ id, name, description }` | `KnowledgeWriteResult` |
| `knowledge:reorder` | `{ ids: string[] }` | `boolean` |
| `knowledge:delete` | `{ id }` | `boolean` |
| `knowledge:listDocuments` | `{ id, subPath? }` | `KnowledgeDocument[]` |
| `knowledge:createFolder` | `{ id, parentPath, name }` | `boolean` |
| `knowledge:upload` | `{ id, parentPath }` | `KnowledgeUploadResult` |
| `knowledge:uploadFolder` | `{ id, parentPath }` | `KnowledgeUploadResult` |
| `knowledge:deleteDocuments` | `{ id, paths: string[] }` | `boolean` |
| `knowledge:readDocument` | `{ id, relativePath }` | `KnowledgeDocumentContent \| null` |
| `knowledge:writeDocument` | `{ id, relativePath, content }` | `KnowledgeDocumentWriteResult` |
| `knowledge:reveal` | `{ id }` | `boolean` |
| `knowledge:openDocument` | `{ id, relativePath }` | `boolean` |

### 3.13 工作流（4）

| 通道 | 参数 | 返回 |
|---|---|---|
| `workflows:list` | — | `Workflow[]` |
| `workflows:create` | `{ draft: WorkflowDraft }` | `Workflow` |
| `workflows:update` | `{ id, draft: WorkflowDraft }` | `Workflow \| null` |
| `workflows:delete` | `{ id }` | `boolean` |

### 3.14 工作流运行（13）

| 通道 | 参数 | 返回 |
|---|---|---|
| `workflow:run:start` | `{ workflowId, label?, input? }` | `WorkflowRun` |
| `workflow:run:get` | `{ runId }` | `WorkflowRunDetail \| null` |
| `workflow:run:list` | `{ workflowId }` | `WorkflowRun[]` |
| `workflow:run:listByWorkspace` | `{ workspaceId }` | `WorkflowRun[]` |
| `workflow:run:listActive` | — | `WorkflowRun[]` |
| `workflow:run:resume` | `{ runId, nodeRunId? }` | `WorkflowRun` |
| `workflow:run:delete` | `{ runId }` | `boolean` |
| `workflow:run:cancel` | `{ runId }` | `boolean` |
| `workflow:run:approve` | `{ runId, nodeRunId, action: "approve" \| "reject" \| "revise", note? }` | `boolean` |
| `workflow:run:nodeDetail` | `{ runId, nodeRunId }` | `WorkflowNodeRunDetail \| null` |
| `workflow:run:openNodeArtifacts` | `{ runId, nodeRunId }` | `boolean` |
| `workflow:run:openNodeFile` | `{ runId, nodeRunId, relativePath }` | `boolean` |
| `workflow:run:readNodeFile` | `{ runId, nodeRunId, relativePath }` | `string \| null` |

### 3.15 触发器（7）

| 通道 | 参数 | 返回 |
|---|---|---|
| `triggers:list` | — | `WorkflowTrigger[]` |
| `triggers:create` | `{ draft: WorkflowTriggerDraft }` | `WorkflowTrigger` |
| `triggers:update` | `{ id, draft: WorkflowTriggerDraft }` | `WorkflowTrigger \| null` |
| `triggers:delete` | `{ id }` | `boolean` |
| `triggers:bindings` | — | `WorkflowTriggerBinding[]` |
| `triggers:bindingsForWorkflow` | `{ workflowId }` | `string[]` |
| `triggers:setForWorkflow` | `{ workflowId, triggerIds: string[] }` | `boolean` |

### 3.16 个人待办（6）

| 通道 | 参数 | 返回 |
|---|---|---|
| `todos:list` | — | `TodoItem[]` |
| `todos:create` | `{ draft: TodoDraft }` | `TodoItem` |
| `todos:update` | `{ id, draft: TodoDraft }` | `TodoItem \| null` |
| `todos:toggle` | `{ id, done }` | `TodoItem \| null` |
| `todos:delete` | `{ id }` | `boolean` |
| `todos:reorder` | `{ ids: string[] }` | `boolean` |

### 3.17 周报生成（3）

| 通道 | 参数 | 返回 |
|---|---|---|
| `report:generate` | `{ requestId, start, end, options: WeeklyReportOptions }` | `WeeklyReportResult` |
| `report:abort` | `{ requestId }` | `boolean` |
| `report:export` | `{ content, defaultName }` | `string \| null` |

周报走一次性文本生成，不创建会话、不写聊天历史；`WeeklyReportOptions` 支持 `style` 与可选的 `format`（自定义 Markdown 输出格式，支持 `{{range}}` / `{{start}}` / `{{end}}` 占位符）；增量文本经 `report:chunk` 推送。多个 `requestId` 可并发生成与定向取消。

### 3.18 常用提示词（5）

| 通道 | 参数 | 返回 |
|---|---|---|
| `prompts:list` | — | `PromptItem[]` |
| `prompts:create` | `{ draft: PromptDraft }` | `PromptItem` |
| `prompts:reorder` | `{ ids: string[] }` | `boolean` |
| `prompts:update` | `{ id, draft: PromptDraft }` | `PromptItem \| null` |
| `prompts:delete` | `{ id }` | `boolean` |

### 3.19 记忆管理（6）

| 通道 | 参数 | 返回 |
|---|---|---|
| `memory:listAll` | `{ scopeKind, scopeId?, kind?, query? }` | `MemoryItem[]`（按作用域类型跨项目 / 员工聚合，`kind` 可为 `MemoryKind \| "all"`） |
| `memory:create` | `{ scopeKind, scopeId, draft: MemoryDraft }` | `MemoryItem` |
| `memory:update` | `{ id, draft: MemoryDraftUpdate }` | `MemoryItem \| null`（`draft.pinned` 缺省保持原置顶状态） |
| `memory:delete` | `{ id }` | `boolean` |
| `memory:setPinned` | `{ id, pinned }` | `MemoryItem \| null` |
| `memory:refreshSnapshots` | — | `number`（清除全部会话冻结的记忆快照，返回清理的会话数） |

三类作用域均已启用：`global` / `""`、`project` / `<projects.id>`、`employee` / `<employees.id>`；`global` 携带非空 `scopeId`、`project` / `employee` 目标不存在都会抛错。写入会按作用域校验分类、长度（200 字符）、敏感信息并按 `contentHash` 去重，落库后重建对应物化文件（`global.md` / `project/<id>.md` / `employee/<id>.md`）并推送 `memory:changed`（`origin: "manual"`）；`memory:refreshSnapshots` 让进行中的会话在下一轮按最新记忆重建注入快照。

### 3.20 用量统计（3）

| 通道 | 参数 | 返回 |
|---|---|---|
| `usage:summary` | `UsageQuery`（单个对象参数） | `UsageSummary` |
| `usage:facets` | `{ range: UsageRange }` | `UsageFacets` |
| `usage:export` | `{ fileName, data: Uint8Array }` | `string \| null`（保存路径，取消返回 `null`） |

账本由 Agent 运行结束自动写入（`usage:changed` 推送），页面只读聚合结果；`usage:export` 由主进程弹出原生保存框写出 `.xlsx`，用户取消返回 `null`。

---

## 4. 渲染层客户端

`src/renderer/lib/ipc.ts` 把通道收敛为语义化方法：

```ts
export const ipc = {
  detectAgents: () => call("agent:detect"),
  sendAgent: (sessionId, prompt) => call("agent:send", { sessionId, prompt }),
  // ...
  on: {
    agentEvent: (cb) => on("agent:event", cb),
    // ...
  },
};
```

**调用约定**：

- 渲染层只通过 `ipc` 对象调用，不直接 `window.nova.invoke`。
- 订阅通过 `ipc.on.xxx`，返回取消订阅函数；React 在 `useEffect` 清理。需要按通道变量订阅的通用封装走 `subscribePush(channel, cb)`。
- 返回类型与订阅回调 payload 类型由 `IpcInvokeMap` / `IpcPushMap` 推导；通道字面量覆盖由类型检查与 `tests/ipc-contract.test.ts` 双重保证。

---

## 5. 错误与业务失败约定

### 5.1 抛错（invoke reject）

适用于“参数非法 / 资源不存在 / 权限问题”等无法继续的情况：

```ts
handle("session:rename", ({ id, title }) => {
  if (!title.trim()) throw new Error("会话标题不能为空");
  // ...
});
```

渲染层：

```ts
try {
  await ipc.renameSession(id, title);
} catch (err) {
  toast.error(String(err));
}
```

### 5.2 返回联合类型

适用于“业务失败是正常分支”的情况，例如 `agent:send`、MCP/Skill/知识库写入：

```ts
type McpWriteResult =
  | { ok: true; asset: McpServerAsset }
  | { ok: false; error: string };
```

**不要混用**：同一个通道只用一种失败表达方式。

### 5.3 静默降级

少数场景失败不抛错，返回空值或 `false`：

- `agent:abort`：没有运行中的会话返回 `false`；若该会话正处于准备阶段，会登记取消并返回 `true`；
- `agent:send`：准备阶段被取消时返回 `{ ok: true, canceled: true, exitCode: -1, duration: 0 }`，不拉起进程、不落用户消息；
- `skills:listFiles`：技能不存在（或目录无法定位）返回 `null`；
- `project:reveal`：只有项目记录不存在才返回 `false`；路径已不存在时会退到 `showItemInFolder`，仍返回 `true`；
- `mcp:test`：连接 / 协议失败通过 `McpTestResult.ok = false` + `error` 返回（20 秒超时），不抛错。

---

## 6. 新增一个 IPC 通道的步骤

1. 在 `src/shared/contracts/ipc.ts` 的 `IpcInvokeMap` 加一条：

```ts
"demo:ping": { args: [{ text: string }]; result: string };
```

2. 在对应 handler 注册：

```ts
handle("demo:ping", ({ text }) => `pong:${text}`);
```

3. 在 `src/main/ipc/handlerRegistry.ts` 的 `HANDLER_REGISTRY` 登记归属模块（漏登记 `satisfies Record<IpcInvokeChannel, string>` 会编译失败）：

```ts
"demo:ping": "demo",
```

4. 在 `src/renderer/lib/ipc.ts` 加语义化方法：

```ts
ping: (text: string) => call("demo:ping", { text }),
```

5. 如新增 handler 文件，在 `src/main/ipc/index.ts` 导入并调用其 `registerXxxHandlers()`；类型检查与 `tests/ipc-contract.test.ts` 通过后各方自动对齐。

**新增 push 通道**：

1. 在 `IpcPushMap` 加一条；
2. 需要聚合就在 `push.ts` 的 `BATCH_WINDOWS` 加窗口；
3. 渲染层 `ipc.on` 加订阅；
4. 主进程用 `push(channel, payload)`。

---

## 7. 通道与 handler 对照

| 域 | handler 文件 |
|---|---|
| agent | `src/main/ipc/handlers/agent.ts` |
| session | `src/main/ipc/handlers/session.ts` |
| group（AI 团队） | `src/main/ipc/handlers/group.ts` |
| project（list / create / reorder / delete / reveal / gitStatus） | `src/main/ipc/handlers/project.ts` |
| project:listFiles | `src/main/ipc/handlers/dialog.ts` |
| project:deleteFile / workspace:watch / file:* | `src/main/ipc/handlers/file.ts` |
| git | `src/main/ipc/handlers/git.ts` |
| terminal | `src/main/ipc/handlers/terminal.ts` |
| settings / window:setAppearance | `src/main/ipc/handlers/settings.ts` |
| window（minimize / toggleMaximize / close / state / editCommand） | `src/main/ipc/handlers/window.ts` |
| dialog | `src/main/ipc/handlers/dialog.ts` |
| app | `src/main/ipc/handlers/app.ts` |
| unsaved | `src/main/ipc/handlers/unsaved.ts` |
| updater | `src/main/ipc/handlers/updater.ts` |
| issues | `src/main/ipc/handlers/issues.ts` |
| employee | `src/main/ipc/handlers/employee.ts` |
| mcp | `src/main/ipc/handlers/mcp.ts` |
| skill | `src/main/ipc/handlers/skill.ts` |
| knowledge | `src/main/ipc/handlers/knowledge.ts` |
| workflow | `src/main/ipc/handlers/workflow.ts` |
| workflow-run | `src/main/ipc/handlers/workflow-run.ts` |
| trigger | `src/main/ipc/handlers/trigger.ts` |
| todo | `src/main/ipc/handlers/todo.ts` |
| report | `src/main/ipc/handlers/report.ts` |
| prompt | `src/main/ipc/handlers/prompt.ts` |
| memory | `src/main/ipc/handlers/memory.ts` |
| usage | `src/main/ipc/handlers/usage.ts` |
