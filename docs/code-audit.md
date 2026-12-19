# NovaStudio 代码质量审计清单

> 扫描日期：2026-12-19
> 范围：src/ 全量 610 个 TS/TSX 文件（6 个并发子任务），未修改任何代码。
> 分类：逻辑问题 / 性能问题 / 架构问题 / 冗余代码 / 可简化逻辑。同类内按影响排序。

---

## 一、逻辑问题（优先修）

### 严重 / 数据一致性
1. **多轮 / 中断时 `message_count` 漂移** — `src/main/sessions/chat-send.ts:362-366,505-520,571-578`、`src/main/agents/agent-service/run-finalize.ts:105-124`：每轮都会落 assistant 消息，但计数只在结尾 +1，中断时不加；群聊多轮只记 1 条，中断记 0。应随每条消息持久化更新或按 ID 对账。
2. **首条消息准备阶段异常逃逸** — `src/main/sessions/chat-send.ts:466-503`、`src/main/agents/agent-service/run.ts:94`：`prepareRunMessages` 失败不在 rollback 分支内，用户计数残留且无终止事件。需把 `service.run` 整体纳入失败回滚路径。
3. **切换工作区可能丢 CLI 历史** — `src/main/sessions/project-switch.ts:61,82-103`：历史导入失败只打日志，仍重置 `agent_session_id`；且运行状态检查看不到 `pendingSends` 准备态，和发送并发。
4. **Git 状态缓存与失效竞态** — `src/main/git/detail.ts:203-229`、`src/main/ipc/git.ts:42`：失效只清 `detailCache`，未清 `detailInflight`；旧读请求返回后还能把旧状态写回缓存。应加 generation 校验。
5. **文件监听并发泄漏** — `src/main/files/watcher.ts:159-170`：`setWatchDirs` 循环里 `await` 后只校验 state 身份，不校验目录是否仍在最新 wanted 集合，旧调用可重建已删除的 watcher。
6. **员工运行时删除绕过串行队列** — `src/main/employees/runtime.ts:487-508`：同步/投影走 `enqueue(employeeId)`，删除直接 `rm`，并发时会重建目录。
7. **附件写入非原子、check-then-write** — `src/main/attachments/store.ts:86-90`：并发同 hash 会重复写同一路径，崩溃可能留下截断文件。应临时文件 + rename 或 `flag:"wx"`。
8. **工作流节点 setup 异常在 try 外** — `src/main/workflow/node-executor/round-runner.ts:55-63` vs `:147`：建目录等失败会被标成 `canceled` 而非 `failed`，跳过失败策略重试。
9. **会话分页非法 cursor 返回最新页** — `src/main/db/repositories/sessions.ts:298-323`：`beforeMessageId` 找不到时 fallback 到最新页，造成重复页/循环。
10. **`MAX_LINE_CHARS` 没拦住完整超长行** — `src/main/agents/transport.ts:93-112`：先返回完整行再检查剩余缓冲，单个 >16MB 行仍会整行解码。
11. **项目路径查重大小写策略不一致** — `src/main/ipc/handlers/project.ts:30-33` 无条件 lower，`terminal.ts:16-19` 只在 win32 lower；Linux/macOS 大小写敏感路径会被误判重复。
12. **viewer 静态服务流错误未处理 + 符号链接逃逸** — `src/main/viewer/server.ts:111` 无 `error` 监听；`:75-79` 只做词法路径校验，未 realpath。
13. **`hasLiteralSecrets` 误报** — `src/main/mcp/catalog.ts:91-98,205`：任何非 `${VAR}` 的 env/header 值都被当成机密。

### 渲染层
14. **流式 Markdown 最后一个块的代码永远不高亮** — `src/renderer/components/ui/MarkdownRenderer.tsx:536-547`：`<MarkdownRenderer ... streaming />` 写成恒为 `true`，应传 `streaming={streaming}`。
15. **待办 Alt+↑/↓ 键盘排序无效** — `src/renderer/components/todos/TodosView.tsx:404-425`：先 `setDraggingId(id)` 再调 `handleDrop`，后者读的是旧渲染闭包里的 `null`，直接 return。
16. **发送失败回滚覆盖发送期间新输入** — `src/renderer/components/chat/useComposer.ts:148-175`：失败时无条件 `setInput(trimmed)` 并恢复附件，会盖掉等待期间用户新打的字/新贴的图。
17. **`loadEarlier` 跨会话竞态** — `src/renderer/components/chat/AssistantMessageList/index.tsx:314-327` + `:290-297`：await 返回后不校验 `currentSessionId`，旧滚动补偿会作用到新会话。
18. **`forgetFileTab` 短路导致 saver 泄漏** — `src/renderer/lib/file-dirty.ts:89-92`：`dirtyTabs.delete(...) || savers.delete(...) || readFile(...)`，标签为脏时后两项不执行。
19. **删除会话的清理重复且不完整** — `src/renderer/stores/chat/projects.ts:86-132`、`src/renderer/stores/groups.ts:299-325` 对比 `sessions.ts:274-325`：漏 `eventBatcher.dropSessions`、`clearActiveEmployee`、多个 session map 和 `clearDraft`，可能被在途事件“复活”。
20. **Memory 页窗口标题缺失** — `src/renderer/App.tsx:165-179` 的 `VIEW_TITLES` 没有 `memory`。
21. **MentionPicker 外部选文件结果可能落错会话** — `src/renderer/components/chat/MentionPicker.tsx:815-843` 缺 `draftKeyRef` 校验（同文件 `:887-893` 有）。
22. **SVG 预览报错后无法恢复** — `src/renderer/components/files/FilePreview.tsx:970,988-1006`：`imageError` 不随 `reloadKey/src` 重置，重试一直停在错误态。
23. **工作流触发器绑定弹窗竞态/吞错** — `src/renderer/components/workflows/WorkflowsView.tsx:589-605`：后打开的请求响应晚会覆盖前一个；加载失败显示“没有触发器”空态。
24. **工作流保存不可重入** — `src/renderer/components/workflows/WorkflowEditor/index.tsx:246-273,328-351`：双击保存 / 保存中按 Ctrl+S 并发写，旧响应可覆盖 `savedSnapshot`。
25. **忽略 IPC 返回空值的保存/删除** — `src/renderer/components/employees/EmployeeDrawer.tsx:141-178`（update 返回 null / delete 返回 false 仍提示成功）；`TriggersView.tsx:165-173`；`WorkflowsView.tsx:657-673`；`TodosView.tsx:309-322`。
26. **Memory 数据加载无过期响应保护** — `src/renderer/components/memory/MemoryView/useMemoryData.ts:78-107,155-163`：并发 refresh/推送时旧响应可覆盖新列表。
27. **Agent 检测被 settings 失败连坐** — `src/renderer/stores/chat/agents.ts:22-31`：`getSettings` 失败会让已成功的检测上报为失败且不设默认 Agent。
28. **`useUnsavedGuard` 的 `save` 注册可能过期** — `src/renderer/hooks/unsaved-guard.ts:67-79`：deps 不含 `save`，保存回调出现/变化时 guard 里仍是 `undefined`/旧闭包。
29. **`useElementVisible` 漏掉延迟挂载节点** — `src/renderer/hooks/useElementVisible.ts:16-24`：effect 只跑一次，条件渲染后才出现的元素不会挂 observer。
30. **主题设置写入无失败回滚** — `src/renderer/hooks/useTheme.ts:225,233,241,253` 裸 `void ipc.setSettings(...)`，对比 `useAppSettings.ts:80-89`。
31. **`useDialogFocusRestore` 在 render 阶段改 ref** — `src/renderer/hooks/useDialogFocusRestore.ts:18-28`，StrictMode/并发渲染下不可靠，应移到 layout effect。
32. **Shiki 初始化失败不可恢复** — `src/renderer/lib/shiki.ts:252-265`：失败后 `initPromise` 永久保留 rejected。
33. **新建分支弹窗缺 IME 保护** — `src/renderer/components/workspaces/git/BranchPanel.tsx:162-164`：输入法选词 Enter 会直接提交。

### 共享层
34. **报告周区间跨 DST 偏移** — `src/shared/report.ts:100-115` 用 `± 7 * DAY_MS`，与 `shared/time.ts:35-36` 的日历口径矛盾。
35. **记忆归档 `kind:"other"` 作用域推断错误** — `src/shared/memory-archive.ts:295-307,795-801`：同时有 project/employee 且未写 scope 时落到 `global`，而非判歧义。
36. **权限模式描述写死中文** — `src/shared/permission.ts:84-115` 模块加载时生成默认 zh-CN 选项，`AgentsView/index.tsx:188-203` 直接消费；非中文 UI 描述仍是中文。
37. **`normalizeTriggerSchedule` 把 null / "" 变成 1 分钟** — `src/shared/trigger-schedule.ts:67-75`：`Number(null) === 0` 被 clamp 到最小 1，而非默认 60。
38. **日期/小时 key 解析接受非法日期** — `src/shared/usage.ts:261-281`：`2025-13-40` 会被 `Date` 自动归一化。
39. **`splitArgs` 处理不了内嵌引号和转义** — `src/shared/mcp.ts:9-17`：`--flag="a b"` 会被拆坏。
40. **dotfile 永不判为文本** — `src/shared/file-kinds.ts:120-125`：`.env`、`.gitignore` 的 `lastIndexOf(".") === 0` 返回空扩展名。

---

## 二、性能问题

### 主进程
1. **`session:list` N+1 + 每个会话同步读 settings.json** — `src/main/ipc/handlers/session.ts:40-57,126-127`、`src/main/agents/claude/settings.ts:175-275`：每条为 null 的会话都查 automation + `readFileSync`。应默认值算一次、automation 批量查。
2. **群列表 N+1 且预览解析整段消息 JSON** — `src/main/groups/service.ts:65-96`、`src/main/db/repositories/sessions.ts:487-504`：每组 3 次查询 + 最多 5 条完整 `content_json` 解析。
3. **MCP 导入每项重读写一次 `~/.claude.json`** — `src/main/mcp/catalog.ts:592-607`、`src/main/agents/claude/config.ts:115-131`：同步全量读写 N 次，应内存合并后写一次。
4. **每次员工投影同步解析 `~/.claude.json`** — `src/main/employees/assets.ts:139-142`、`runtime.ts:366`：绕过 MCP catalog 的 3s 缓存。
5. **旧运行时迁移每次员工发送都重跑** — `src/main/employees/runtime.ts:81-119,160-162`、`claude/chat-runtime.ts:174`：多次 `existsSync`/`rm`/`rmdir`，应进程内只跑一次。
6. **知识库注入一轮扫描两遍** — `src/main/knowledge/runtime.ts:74,89`、`knowledge/catalog.ts:439-444`：先 `listKnowledgeBases` 再逐库重扫文档。
7. **群 @ 校验 N+1** — `src/main/sessions/chat-send.ts:234,253-275`：已有 `groupMembers` 仍逐个查成员 + 员工。
8. **目录列举串行 `stat`，200 上限在排序前截断** — `src/main/ipc/handlers/dialog.ts:64-82`：应 `withFileTypes`、排序后截断。
9. **工具行号解析器文本缓存无上限 + 同步 stat** — `src/main/agents/claude/file-lines.ts:94-137`：每条路径最多 2MB 且永不过期。

### 渲染层
10. **根组件订阅高频 tab/终端状态** — `src/renderer/App.tsx:197-200`：任何标签/终端变化都重渲染整个壳。
11. **会话切换/加载更早重算全历史 usage + 全量 `some(user)`** — `src/renderer/stores/chat/sessions.ts:118,212`、`runtime.ts:100-101`。
12. **工具结果配对 O(n²)** — `src/renderer/lib/subagent-runs.ts:213-224`：应建 `Map<callId, item>`。
13. **表情目录与 261 个 SVG 全部打进主包** — `src/renderer/lib/emoji-assets.ts:11-15`、`emoji-catalog.ts`（2159 行）、`emoji.ts:112-126`：打开即加载，搜索每次线性过滤。
14. **`useMediaQuery` 每次 snapshot 重建 MediaQueryList** — `src/renderer/hooks/useMediaQuery.ts:23-37`。
15. **会话列表每行 `projects.find` + 行组件未 memo + 内联闭包** — `src/renderer/components/chat/SessionListPanel.tsx:729,773-803`。
16. **每条消息各自订阅并扫描整个 sessions 数组** — `AssistantMessage.tsx:103-112`、`user-system-messages.tsx:48-52`、`MentionPicker.tsx:325-327`；120 条消息 × 每次 store 更新。
17. **QuestionNav 在流式期间每次 DOM 变化重测所有消息** — `QuestionNav.tsx:131-163,180-181`：`{childList, subtree}` 触发全量 `getBoundingClientRect`。
18. **ChatArea 选择器每次 store 通知遍历所有草稿** — `ChatArea.tsx:655-662`：流式期间 ~48ms 一次。
19. **FilePreview 每次按键写整份草稿到缓存 + 编辑/保存会重建文件监听** — `FilePreview.tsx:157-182,326-355`。
20. **WorkflowRunView 实时 map 提升到页面顶层，执行时每秒重渲染整页 ~15 次** — `WorkflowRunView/index.tsx:70,185-227,304-417`。
21. **工作流列表 2.5s 轮询换新对象、卡片未 memo** — `WorkflowsView.tsx:320-361,926-938,1361-1393`。
22. **工作流 dirty 每次渲染两次全图 `JSON.stringify`** — `WorkflowEditor/index.tsx:91-97`、`utils.ts:37-39`、`useGraphHistory.ts:55-66`。
23. **用量热力图每次渲染重算 336 个翻译标签/日期，抽屉重复算配色** — `UsageView.tsx:310-362,525-533`。

### 共享层
24. **7 套语言包全量打进 main 与 renderer** — `src/shared/i18n/locales/registry.ts:7-13,44-52`（约 2.5 万行，构建产物里 main 2.36MB / renderer 1.53MB）。
25. **`aggregateUsageBuckets` O(计划数×行数)，循环内重复 parse** — `src/shared/usage.ts:390-437`（`:406-414` 还每行创建闭包）。
26. **记忆触发词每次调用 lowercase 140 个关键词** — `src/shared/memory-archive.ts:221-228`。
27. **`validateGraph` 前驱计算 O(N×E) + `queue.shift()` O(n)** — `src/shared/workflow-graph.ts:271-278,145`。
28. **`translate` 每次调用编译正则** — `src/shared/i18n/index.ts:50`。

---

## 三、架构问题

1. **IPC handler 里塞业务编排** — `src/main/ipc/handlers/session.ts:40-57,178-208,250-277`、`memory.ts:50-83,141-207`、`project.ts:50-74`：权限解析、转录组装、删除编排、记忆校验都在 handler；也让列表 N+1 难优化。
2. **注入 ctx 的模块绕过 ctx 用全局 DB 单例** — `src/main/sessions/title.ts:63,66`、`src/main/agents/complete.ts:12-13`、`src/main/workflow/prompts.ts:14,79`。
3. **两套独立的会话忙门** — `src/main/sessions/chat-send.ts:175-177,591-603` 的 `pendingSends` vs `agent-service/sessions.ts:20-22` 的 `isBusy`，互相看不见。
4. **会话删除生命周期四处重复且已不一致** — `main/ipc/handlers/session.ts:258-269`、`handlers/automation.ts:66-97`、`main/groups/service.ts:296-314`、`main/workflow/cleanup.ts:43-59`；渲染层 `projects.ts`/`groups.ts`/`sessions.ts` 也重复。
5. **先提交 DB 再删文件，删文件异常向上抛** — `src/main/workflow/cleanup.ts:58-66,75,84,154`：Windows 文件被占时会报失败但 DB 已删，无法重试。
6. **提示词组装两份真相** — `src/main/workflow/prompts.ts:39-46` 重复了 `employees/runtime.ts:530-550` 的员工身份模板。
7. **God 模块集中爆发** — `main/knowledge/catalog.ts` 1249 行、`main/git/detail.ts` 1185 行、`ChatArea.tsx` 1322 行、`SessionListPanel.tsx` 1173 行、`MentionPicker.tsx` 1268 行、`FilePreview.tsx` 1193 行、`WorkflowsView.tsx` 1487 行、`KnowledgeView.tsx` 1347 行、`UsageView.tsx` 1328 行。
8. **设置状态分裂成两套 store/加载器并形成循环依赖** — `hooks/useTheme.ts`、`hooks/useAppSettings.ts` 各自 `getSettings/setSettings`，`i18n/index.ts:13` 与 `useAppSettings.ts:17` 互相 import；启动时还有 `detectAgents` 第三次 `getSettings`。
9. **lib 层反向依赖 UI/store/i18n** — `lib/file-dirty.ts:17` import 组件 `FileChangeConfirm`、`lib/unsaved-guard.ts:17` import `stores/confirm`、`lib/utils.ts:11` import i18n。
10. **全局可变单例藏状态** — `stores/chat/projects.ts:16` (`lastUsedProjectId`)、`lib/file-watch.ts:17-22`、`lib/workflow-run-sync.ts:24-27`、`lib/chat-scroll.ts:41`、`useInputHistory.ts:27`。
11. **`QueueCoordinator` god class + 7 个位置参数 API** — `src/renderer/stores/chat/queueCoordinator.ts:93-582`：队列、员工快照、创建闸门、回放 token 混在一起。
12. **同名不同类型 `GitFileStatus`** — `shared/git.ts:11-24`（index/worktree）vs `shared/types/workspace.ts:26-30`（status）。
13. **导出 API 引用未导出类型** — `shared/contracts/agent.ts:21`、`shared/usage.ts:91,100,130,199`、`shared/workflow-graph.ts:19`。
14. **记忆分类常量与类型可能漂移** — `shared/types/memory.ts:30-35` vs `shared/memory.ts:54-77`（employee 分类重复手写）。
15. **i18n 扁平 key 跨模块可能覆盖，动态 key 靠强转** — `shared/i18n/locales/zh-CN/index.ts:17-31`、`shared/time.ts:49,60`、`memory/MemoryView/shared.ts:127-144`。
16. **错误契约四套并存** — `Ok` 布尔、`T | null`、判别联合、抛异常，渲染层需逐接口特判（`shared/git.ts:108-122`、`contracts/ipc.ts:117` 等）。
17. **触发器绑定在渲染层逐个 IPC 写入** — `src/renderer/components/triggers/TriggersView.tsx:285-321`：非原子，失败只能重拉补救。
18. **知识库双重刷新机制** — `KnowledgeView.tsx:151-198,257-260,340-372,737-748`：`refresh`、`reload`、`version` 三处手工协调。
19. **Memory `ScopeView` 28 个 props 透传、三分支近似 UI** — `MemoryView/index.tsx:263-313`、`ScopeView.tsx:41-64`。
20. **DB repository 大量 `as any`（42 处）无行类型/运行时校验** — 集中在 `src/main/db/repositories/*.ts`。
21. **测试脚本手工枚举 45 个测试文件** — `package.json:26`：新增测试容易漏跑；同时仓库没有 lint 脚本作为质量门禁。

---

## 四、冗余代码

1. **原子写文件三份实现** — `main/memory/inject.ts:188-198`、`main/memory/store.ts:176-186` 各写一份且临时名用 `Date.now()`；`main/utils/fs.ts:95-99` 已有带计数器的 `writeFileAtomic`。
2. **资产前缀剥离重复** — `main/employees/assets.ts:24-27` 与 `main/mcp/catalog.ts:421-423,505-507`。
3. **MIME/扩展名表三处重复** — `main/files/access.ts:37-157,699-716`、`main/attachments/store.ts:26-48`、`main/viewer/server.ts:28-50`。
4. **Claude 启动路径的死代码解码器** — `main/agents/claude/index.ts:465-479`、`main/agents/line-run.ts:185-201`：传了 `decodeLine` 后永远提前返回，额外创建的 decoder/`extractSessionId` 路径无用。
5. **JSONL 回放与解析 helper 两份** — `main/agents/claude/sessions.ts:214-390,637-647,748-859` 与 `parse.ts:84-95,130-148`。
6. **`lastTextOf` 与 `lastAssistantText` 完全相同** — `main/sessions/chat-send.ts:72-81` vs `main/agents/agent-service/utils.ts:29-37`。
7. **`SKIN_DECLARED_TOKENS` 从没被校验** — `renderer/skins/contract.ts:210-229` 导出但 `skins/validate.ts:30` 只跑 `REQUIRED_TOKENS`。
8. **错误归一化两套** — `lib/utils.ts:171-185` 的 `toMessage` 去 Electron 包装，但 `stores/chat/sessions.ts:1`、`runtime.ts`、`permissionPrompt.ts:13` 直接用 `errorMessage`，用户会看到 “Error invoking remote method…”。
9. **字体 system 分支重复且有一段死分支** — `skins/typography.ts:33-39,90` 与 `hooks/useTheme.ts:95-102`。
10. **`clearDraft` / `clearSession` 字节级相同** — `stores/composerDrafts.ts:54-70`。
11. **标签右键菜单与中键关闭逻辑重复** — `chat/CenterTabs.tsx:194-206,359-431` 与 `workspaces/FilesTab.tsx:557-568,611-664`。
12. **终端命名去重循环重复** — `SessionListPanel.tsx:525-537` 与 `CenterTabs.tsx:73-91`。
13. **编辑器文本域 / 搜索结果 JSX 重复** — `FilePreview.tsx:694-712` vs `727-745`；`FilesTab.tsx:393-432` vs `WorkspacePanel.tsx:556-595`。
14. **待办排序/分组重复三分支** — `TodosView.tsx:215-260`。
15. **pending ref+state 三处复制** — `AutomationView.tsx:70-95`、`WorkflowRunHistoryView.tsx:60-77`、`TriggersView.tsx:130-131,176-209`。
16. **放弃确认弹窗样板复制 6+ 处** — `KnowledgeView.tsx:1050-1063,1197-1210`、`TriggersView.tsx:819-832`、`TodoEditorDialog.tsx:105-119`、`EmployeeDrawer.tsx:105-119`、`McpView.tsx:456-472`、`memory/EditorDialog.tsx:165-180`。
17. **模型上下文后缀解析两份且不一致** — `shared/model-context.ts:13-21` vs `shared/usage.ts:556-563`。
18. **写死的 zh-CN 遗留映射** — `shared/git.ts:163-173`、`shared/trigger-schedule.ts:16-20`、`shared/permission.ts:84-115`。
19. **兼容别名未清理** — `lib/file-dirty.ts:270-280` 的 `confirmDiscardFileChanges`、`lib/group-mention.ts:70-78` 的 `resolveGroupMention`。
20. **i18n 测试不对称 / 硬编码** — `tests/i18n-keys.test.ts:12-22` 只查 3 个硬编码 key，大部分价值与 locales parity 测试重复。

---

## 五、逻辑复杂但可以简化

1. **`sendAgent` 400 行单函数** — `src/main/sessions/chat-send.ts:179-588`：校验、路由、持久化、取消、多轮循环全在一起，可变 flag 多（也是上面计数/终止 bug 的根因）。建议拆 prepare / run-one-turn / finalize 单出口。
2. **`decodeObject` 215 行协议 switch** — `src/main/agents/claude/parse.ts:832-1097`：按记录类型拆 handler + 统一消息缓冲对象。
3. **ChatArea 43 行 keydown 塞 7 件事** — `src/renderer/components/chat/ChatArea.tsx:989-1031`：抽 `useComposerKeydown`。
4. **GitTab 105 行 diff 加载 effect 三分支** — `workspaces/GitTab.tsx:294-398`：抽 `loadDiff(selected, projectId)`，依赖改选中 key。
5. **`useGitActions` 18 个 setter + “提交后切分支”绕过互斥锁** — `workspaces/git/useGitActions.ts:29-52,140-183,465-498`：应收敛为 reducer/store 或显式后续步骤。
6. **知识库递归导入器深层 merge/rename 分支两处重复** — `main/knowledge/catalog.ts:836-927` 与 `1038-1128`：抽 `resolveTargetPath(source, targetDir, used)` 并扁平化。
7. **`buildExecutionReport` 210 行单函数** — `main/workflow/execution-report.ts:171-382`：六个独立 Markdown 段落混在一个 body。
8. **App 14 分支嵌套三元 + 三处视图清单** — `App.tsx:318-340`、`165-179`、`stores/chat/types.ts:17-32`：合一 `VIEW_REGISTRY` 可顺带修掉 memory 标题缺失。
9. **群视图对齐状态机绕** — `stores/groups.ts:160-198` + `hooks/useGroupViewSync.ts:23-39`：两个 in-flight 锁套在 effect 重触发里，可能反复 `leaveGroupsView`。
10. **两套会漂移的记忆提示词构建器** — `shared/memory-archive.ts:318-379` vs `382-622`：重复分类说明、已有记忆块、Q&A、op 规则且措辞已不一致。
11. **`validateGraph` 225 行六遍扫描** — `shared/workflow-graph.ts:56-285`：按边校验/拓扑/可达性/告警拆分。
12. **WorkflowsView 同时维护 4 套弹窗状态机** — `WorkflowsView.tsx:181-236,480-679,946-1264`：运行、重命名、触发器绑定、创建全在一个组件里。
13. **其他小复杂度点**：`TerminalView.tsx:268-270,330-334` 清理时可能对同一 PTY 多次 kill；`QuestionNav.tsx:61-78` 用 `void questionsSignature` + eslint-disable 硬绕过；`aggregateUsageBuckets` 循环内 IIFE 可提到循环外。

---

**建议优先处理顺序**：
1. 逻辑 1–9（数据一致性/竞态）、14–16（Markdown 流式、待办排序、发送回滚）、18（file-dirty 泄漏）。
2. 主进程性能 1–6（会话列表/群列表/MCP/员工投影/知识库注入）。
3. 架构 1–3、8、9（IPC 编排下沉、单一忙门、设置统一、lib 分层）。
4. God 模块按“数据 hook 先抽”逐步拆：ChatArea、SessionListPanel、FilePreview、WorkflowsView、KnowledgeView。
