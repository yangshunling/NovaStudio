# 国际化静态文案清单

> 由 `scripts/i18n-scan.mjs` 自动生成，共扫描 359 个源文件。

## 概览

| 指标 | 数值 |
|---|---|
| 扫描文件数 | 359 |
| 含中文文案节点数 | 150 |
| 去重后文案条数（不含纯日志） | 86 |

### 按类别

| 类别 | 条目数 | 处理策略 |
|---|---|---|
| content | 61 | 不翻译（提示词 / 内置内容资产） |
| system | 45 | 翻译，进主进程/系统字典 |
| ui | 23 | 翻译，进 UI 字典 |
| error | 19 | 翻译，错误码 + 参数 |
| shared | 2 | 翻译，进共享字典 |

### 按模块 × 类别

| 模块 | 类别 | 条目数 |
|---|---|---|
| main/workflow | content | 22 |
| renderer/skins | ui | 15 |
| main/git | content | 12 |
| shared | content | 11 |
| main/lifecycle | system | 10 |
| main/agents | system | 9 |
| main/employees | content | 7 |
| main/ipc | system | 7 |
| main/index.ts | system | 6 |
| main/knowledge | content | 5 |
| main/agents | content | 4 |
| renderer/App.tsx | error | 4 |
| renderer/skins | error | 4 |
| renderer/stores | ui | 4 |
| main/automation | system | 3 |
| main/db | system | 3 |
| main/lifecycle | error | 3 |
| main/workflow | error | 3 |
| main/employees | system | 2 |
| main/sessions | system | 2 |
| main/system | system | 2 |
| renderer/stores | error | 2 |
| main/git | system | 1 |
| main/index.ts | error | 1 |
| renderer/app | ui | 1 |
| renderer/automation | ui | 1 |
| renderer/files | ui | 1 |
| renderer/todos | ui | 1 |
| renderer/ui | error | 1 |
| renderer/workspaces | error | 1 |
| shared/contracts | shared | 1 |
| shared | shared | 1 |

### 文件排行（前 50）

| 文件 | 条目数 |
|---|---|
| `src/main/workflow/prompts.ts` | 22 |
| `src/main/git/message.ts` | 13 |
| `src/shared/session-title.ts` | 11 |
| `src/main/employees/runtime.ts` | 9 |
| `src/main/index.ts` | 7 |
| `src/main/lifecycle/unsaved.ts` | 7 |
| `src/main/agents/agent-service.ts` | 6 |
| `src/renderer/skins/typography.ts` | 6 |
| `src/renderer/stores/chat.ts` | 6 |
| `src/main/agents/claude/chat-runtime.ts` | 5 |
| `src/main/ipc/handlers/session.ts` | 5 |
| `src/main/knowledge/runtime.ts` | 5 |
| `src/main/lifecycle/machine.ts` | 4 |
| `src/renderer/App.tsx` | 4 |
| `src/renderer/skins/registry.ts` | 4 |
| `src/main/automation/scheduler.ts` | 3 |
| `src/main/db/schema.ts` | 3 |
| `src/main/workflow/trigger-scheduler.ts` | 3 |
| `src/main/lifecycle/quit.ts` | 2 |
| `src/main/sessions/title.ts` | 2 |
| `src/renderer/skins/nova-lapis/index.ts` | 2 |
| `src/renderer/skins/nova-linen/index.ts` | 2 |
| `src/renderer/skins/nova-obsidian/index.ts` | 2 |
| `src/renderer/skins/nova-porcelain/index.ts` | 2 |
| `src/main/agents/chat-identity.ts` | 1 |
| `src/main/agents/transport.ts` | 1 |
| `src/main/ipc/handlers/agent.ts` | 1 |
| `src/main/ipc/index.ts` | 1 |
| `src/main/system/fonts.ts` | 1 |
| `src/main/system/notifications.ts` | 1 |
| `src/renderer/components/app/Sidebar.tsx` | 1 |
| `src/renderer/components/automation/TaskDetailDrawer.tsx` | 1 |
| `src/renderer/components/files/PreviewExtras.tsx` | 1 |
| `src/renderer/components/todos/TagInput.tsx` | 1 |
| `src/renderer/components/ui/ErrorBoundary.tsx` | 1 |
| `src/renderer/components/workspaces/GitTab.tsx` | 1 |
| `src/renderer/skins/validate.ts` | 1 |
| `src/shared/contracts/ipc.ts` | 1 |
| `src/shared/report.ts` | 1 |

### 高频重复文案（前 100）

| 文案 | 次数 | 类别 |
|---|---|---|
| [chat] 会话列表刷新失败 | 4 | ui |
| ， | 2 | content, ui |
| [agent] 授权结束通知回调失败： | 1 | system |
| [agent] 会话 {{p0:sessionId}} 未在 {{p1:timeoutMs}}ms 内结束，继续清理 | 1 | system |
| [agent] 授权通知回调失败： | 1 | system |
| [agent] 运行成功通知回调失败： | 1 | system |
| [usage] 记录用量失败： | 1 | system |
| [agent] 退出时仍有 {{p0:pending}} 个会话未在 {{p1:SHUTDOWN_TIMEOUT_MS}}ms 内收尾，继续退出 | 1 | system |
| 通用助手 | 1 | system |
| [session] 未找到旧会话文件，将开启新的 CLI 上下文：{{p0:session.id}} | 1 | system |
| [transport] 单行输出超过 {{p0:MAX_LINE_CHARS}} 字符，已丢弃该行 | 1 | system |
| [automation] 任务收尾失败： | 1 | system |
| [automation] 会话运行时警告： {{p0:run.warnings.join("\n")}} | 1 | system |
| [automation] 轮询失败： | 1 | system |
| [db] 旧版本数据库已备份至 {{p0:backup}}，按当前 schema 重建 | 1 | system |
| CREATE TABLE IF NOT EXISTS projects ( id TEXT PRIMARY KEY, name TEXT NOT NULL, cwd TEXT NOT NULL, -- 手动排序值：工作区页拖动后按该值升序展示； -- 新建工作区取当前最小值 - 1，因此默认排在最前。 sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); CREATE TABLE IF NOT EXISTS sessions ( id TEXT PRIMARY KEY, project_id TEXT, -- 会话绑定的数字员工；NULL 表示普通会话（走 Agent 全局配置） employee_id TEXT, agent_id TEXT NOT NULL, agent_session_id TEXT, title TEXT NOT NULL, cwd TEXT NOT NULL, config_dir TEXT, -- 会话级权限模式；NULL 表示沿用 Agent 配置的默认值 permission_mode TEXT, -- 会话级模型覆盖（完整 ID）；NULL 表示沿用 Agent 配置的默认模型 model TEXT, source TEXT NOT NULL DEFAULT 'chat', message_count INTEGER NOT NULL DEFAULT 0, -- 本地 messages 是否已经覆盖完整历史。 -- 0 表示会话可能还有 CLI 侧历史未被导入，下一次运行前会先补全。 history_complete INTEGER NOT NULL DEFAULT 0, -- 置顶时间；NULL 表示未置顶。只影响列表顺序，不改 updated_at。 pinned_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); CREATE TABLE IF NOT EXISTS messages ( id TEXT PRIMARY KEY, session_id TEXT NOT NULL, role TEXT NOT NULL, -- 本条回复的数字员工；NULL 表示 Agent 全局配置 employee_id TEXT, content_json TEXT NOT NULL, timestamp INTEGER NOT NULL, FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE ); -- 消息按会话回放时始终是 (session_id, timestamp) 有序读取 CREATE INDEX IF NOT EXISTS idx_messages_session_time ON messages (session_id, timestamp); -- 用量账本：每次 Agent 运行结束追加一行（一轮 = 一行）。 -- 只记录 result 行的整轮汇总；scope="context" 的快照不进入这里。 -- 会话删除后账本保留，统计页仍能看到历史消耗。 CREATE TABLE IF NOT EXISTS usage_events ( id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, project_id TEXT, -- chat / workflow / automation source TEXT NOT NULL, employee_id TEXT, agent_id TEXT, model TEXT, input_tokens INTEGER NOT NULL DEFAULT 0, cache_read_tokens INTEGER NOT NULL DEFAULT 0, cache_write_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0, -- 1 表示 CLI 没有回报 cost，这一行是按模型价目估算的 cost_estimated INTEGER NOT NULL DEFAULT 0, duration_ms INTEGER, created_at INTEGER NOT NULL ); CREATE INDEX IF NOT EXISTS idx_usage_events_created ON usage_events (created_at); CREATE INDEX IF NOT EXISTS idx_usage_events_source_created ON usage_events (source, created_at); CREATE INDEX IF NOT EXISTS idx_usage_events_employee_created ON usage_events (employee_id, created_at); CREATE INDEX IF NOT EXISTS idx_usage_events_model_created ON usage_events (model, created_at); CREATE TABLE IF NOT EXISTS settings ( key TEXT PRIMARY KEY, value TEXT NOT NULL ); CREATE TABLE IF NOT EXISTS automation_tasks ( id TEXT PRIMARY KEY, prompt TEXT NOT NULL, project_id TEXT NOT NULL, agent_id TEXT NOT NULL, -- 指定执行任务的数字员工；NULL 表示通用助手（Agent 全局配置） employee_id TEXT, status TEXT NOT NULL DEFAULT 'pending', session_id TEXT, created_at INTEGER NOT NULL, started_at INTEGER, completed_at INTEGER, error TEXT ); -- 个人待办：与应用内其它实体完全独立，只服务「记录 → 完成」这一条链路。 -- tags_json 存字符串数组；sort_order 为手动排序值，新条目取当前最小值 - 1， -- 因此默认排在最前面。 CREATE TABLE IF NOT EXISTS todos ( id TEXT PRIMARY KEY, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'normal', due_at INTEGER, tags_json TEXT NOT NULL DEFAULT '[]', done INTEGER NOT NULL DEFAULT 0, completed_at INTEGER, sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); CREATE INDEX IF NOT EXISTS idx_todos_done_completed ON todos (done, completed_at DESC); -- 常用提示词：独立资产，只服务「收藏 → 查找 → 复用」。 -- tags_json 存字符串数组；收藏条目在列表里固定排在前面。 CREATE TABLE IF NOT EXISTS prompts ( id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', tags_json TEXT NOT NULL DEFAULT '[]', favorite INTEGER NOT NULL DEFAULT 0, -- 手动排序值：提示词页拖动 / 右键排序后按该值升序展示 sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); CREATE INDEX IF NOT EXISTS idx_prompts_favorite_updated ON prompts (favorite DESC, updated_at DESC); CREATE TABLE IF NOT EXISTS workflows ( id TEXT PRIMARY KEY, workspace_id TEXT, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', graph_json TEXT NOT NULL DEFAULT '{"nodes":[],"edges":[]}', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); -- 触发器与工作流是多对多：一个触发器可定时启动多条工作流， -- 一条工作流也可以被多个触发器驱动。 CREATE TABLE IF NOT EXISTS workflow_triggers ( id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', schedule_json TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, last_fired_at INTEGER, next_fire_at INTEGER, last_error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); CREATE TABLE IF NOT EXISTS workflow_trigger_bindings ( trigger_id TEXT NOT NULL, workflow_id TEXT NOT NULL, PRIMARY KEY (trigger_id, workflow_id) ); CREATE INDEX IF NOT EXISTS idx_workflow_trigger_bindings_workflow ON workflow_trigger_bindings (workflow_id); CREATE TABLE IF NOT EXISTS workflow_runs ( id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL, workspace_id TEXT NOT NULL, workflow_name TEXT NOT NULL, workspace_path TEXT NOT NULL, graph_json TEXT NOT NULL, artifact_dir TEXT NOT NULL, status TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'manual', trigger_id TEXT, label TEXT, input TEXT, error TEXT, created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER ); CREATE TABLE IF NOT EXISTS workflow_node_runs ( id TEXT PRIMARY KEY, run_id TEXT NOT NULL, node_id TEXT NOT NULL, node_name TEXT NOT NULL, node_type TEXT NOT NULL, employee_id TEXT, employee_name TEXT, agent_id TEXT, status TEXT NOT NULL, attempt INTEGER NOT NULL DEFAULT 1, round INTEGER NOT NULL DEFAULT 1, max_retries INTEGER NOT NULL DEFAULT 0, session_id TEXT, artifact_dir TEXT, input_path TEXT, output_path TEXT, output_summary TEXT, error TEXT, decision TEXT, decision_note TEXT, decided_at INTEGER, started_at INTEGER, finished_at INTEGER ); CREATE TABLE IF NOT EXISTS workflow_run_events ( seq INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, node_run_id TEXT, type TEXT NOT NULL, payload_json TEXT NOT NULL, created_at INTEGER NOT NULL ); CREATE TABLE IF NOT EXISTS workflow_node_attempts ( id TEXT PRIMARY KEY, run_id TEXT NOT NULL, node_run_id TEXT NOT NULL, attempt INTEGER NOT NULL, -- 同一 attempt 内人工要求修改会复用会话，用 round 区分每一轮调用 round INTEGER NOT NULL DEFAULT 1, -- initial / retry / revise kind TEXT NOT NULL DEFAULT 'initial', session_id TEXT, artifact_dir TEXT, -- 本轮在 messages 表里的起止消息，运行详情据此切分对话 user_message_id TEXT, assistant_message_id TEXT, created_at INTEGER NOT NULL ); CREATE INDEX IF NOT EXISTS idx_workflow_node_runs_run ON workflow_node_runs (run_id); CREATE INDEX IF NOT EXISTS idx_workflow_node_attempts_run ON workflow_node_attempts (run_id); CREATE INDEX IF NOT EXISTS idx_workflow_run_events_run ON workflow_run_events (run_id, seq); -- 节点详情 / 告警列表按 node_run_id 过滤并按 seq 排序 CREATE INDEX IF NOT EXISTS idx_workflow_run_events_node ON workflow_run_events (node_run_id, seq); -- 运行记录列表按工作流 / 工作区过滤并按创建时间倒序，三条路径都要走索引 CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow ON workflow_runs (workflow_id, created_at DESC); CREATE INDEX IF NOT EXISTS idx_workflow_runs_workspace ON workflow_runs (workspace_id, created_at DESC); CREATE INDEX IF NOT EXISTS idx_workflow_runs_created ON workflow_runs (created_at DESC); CREATE TABLE IF NOT EXISTS digital_employees ( id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', avatar TEXT, system_prompt TEXT NOT NULL DEFAULT '', mcp_servers_json TEXT NOT NULL DEFAULT '[]', skills_json TEXT NOT NULL DEFAULT '[]', knowledge_json TEXT NOT NULL DEFAULT '[]', enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); CREATE TABLE IF NOT EXISTS knowledge_documents ( id INTEGER PRIMARY KEY AUTOINCREMENT, kb_id TEXT NOT NULL, relative_path TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, updated_at INTEGER NOT NULL, content TEXT NOT NULL, UNIQUE (kb_id, relative_path) ); CREATE INDEX IF NOT EXISTS idx_knowledge_documents_kb ON knowledge_documents (kb_id); | 1 | system |
| -- 旧索引的谓词是 source <> 'workflow'，会把自动化会话也算进聊天列表， -- 因此必须删掉重建；仅改 CREATE 语句不会更新已存在的索引。 DROP INDEX IF EXISTS idx_sessions_chat_updated; CREATE INDEX IF NOT EXISTS idx_sessions_chat_updated ON sessions (updated_at DESC) WHERE source = 'chat'; CREATE INDEX IF NOT EXISTS idx_sessions_project ON sessions (project_id); CREATE INDEX IF NOT EXISTS idx_sessions_employee ON sessions (employee_id); -- 自动化任务详情 / 旧数据反查会话 CREATE INDEX IF NOT EXISTS idx_automation_tasks_session ON automation_tasks (session_id); -- 节点详情 / 尝试列表按节点过滤 CREATE INDEX IF NOT EXISTS idx_workflow_node_attempts_node ON workflow_node_attempts (node_run_id, attempt, round); | 1 | system |
| [employee] 运行时目录迁移未完成（{{p0:errorMessage(err)}}），已复制到 {{p1:runtimeHome}} | 1 | system |
| [employee] 无法创建链接 {{p0:path}} -> {{p1:target}}：{{p2:errorMessage(err)}} | 1 | system |
| （原路径：{{p0:file.originalPath}}） | 1 | system |
| [nova] 未找到窗口图标，回退到可执行文件内嵌图标。候选路径： | 1 | system |
| 忽略渲染层 beforeunload 拦截（正常不应出现） | 1 | system |
| [viewer] 查看器服务启动失败： | 1 | system |
| [knowledge] 启动索引失败： | 1 | system |
| [knowledge] 后台索引同步失败： | 1 | system |
| second-instance：没有存活窗口，重新创建 | 1 | system |
| [nova] 启动失败： | 1 | error |
| [agent:send] 会话运行时警告： {{p0:run.warnings.join("\n")}} | 1 | system |
| [session] 创建会话运行时失败，将在首次发送时重试： | 1 | system |
| [session] 删除会话失败（{{p0:id}}）： | 1 | system |
| [session] 员工「{{p0:employee.name}}」运行时警告： {{p1:warnings.join("\n")}} | 1 | system |
| [session] 创建员工运行时失败，将在发送时重试： | 1 | system |
| [session] 切换工作区前导入 CLI 历史失败： | 1 | system |
| [workflow] 清理遗留会话文件失败： | 1 | system |
| 应用启动完成 | 1 | system |
| 开始退出清理（{{p0:reason}}），共 {{p1:ordered.length}} 步 | 1 | error |
| 退出步骤 {{p0:step.name}} 失败或超时（{{p1:Date.now() - stepStartedAt}}ms）：{{p2:errorMessage(err)}} | 1 | error |
| 退出清理完成，用时 {{p0:Date.now() - startedAt}}ms | 1 | error |
| 退出已取消（{{p0:reason}}） | 1 | system |
| force exit：清理完成后进程仍未退出 | 1 | system |
| 未保存询问超时：按“无未保存改动”处理 | 1 | system |
| 保存并退出：渲染层未在时限内应答 | 1 | system |
| 未保存确认：用户取消 | 1 | system |
| 未保存确认：保存失败，取消退出（{{p0:result.error ?? "未知错误"}}） | 1 | system |
| 未知错误 | 1 | system |
| 未保存确认：保存并退出 | 1 | system |
| 未保存确认：不保存并退出 | 1 | system |
| [session] 无法自动生成标题： | 1 | system |
| [session] 自动生成标题失败，保留临时标题： | 1 | system |
| [fonts] 枚举系统字体失败，回退内置预设 | 1 | system |
| [notification] 发送系统通知失败： | 1 | system |
| [trigger] 工作流 {{p0:item.workflowId}} 等待运行名额超时，本次触发已放弃 | 1 | error |
| [trigger] 触发器 {{p0:item.triggerId}} 启动工作流 {{p1:item.workflowId}} 失败：{{p2:message}} | 1 | error |
| [trigger] 扫描触发器失败：{{p0:String(err)}} | 1 | error |
| [nova] Agent 检测失败： | 1 | error |
| [nova] 皮肤设置加载失败： | 1 | error |
| [nova] 工作区 / 会话加载失败： | 1 | error |
| [nova] 自动化任务加载失败： | 1 | error |
| px-3 {{p0:PAD_TRANSITION}} {{p1:collapsed ? "pt-3" : first ? /* 第一组上方没有上一组的内容，单独补足与组间一致的 24px 呼吸 */ "pb-2 pt-6" : "pb-2 pt-4"}} | 1 | ui |
| [automation] 任务执行记录读取失败： | 1 | ui |
| 永和九年，岁在癸丑，暮春之初，会于会稽山阴之兰亭。 | 1 | ui |
| [nova] 界面渲染异常： | 1 | error |
| 未检测到 git | 1 | error |
| Nova · 青金 | 1 | ui |
| 青金石深蓝、金色矿脉、冷青结构 | 1 | ui |
| Nova · 亚麻 | 1 | ui |
| 暖灰亚麻、藏青、低饱和商务 | 1 | ui |
| Nova · 曜石 | 1 | ui |
| 纯黑 OLED、零色偏石墨、蓝色 | 1 | ui |
| Nova · 素瓷 | 1 | ui |
| 高亮白瓷、品牌蓝、暖砂气泡 | 1 | ui |
| 未加载到任何皮肤，请检查 src/renderer/skins/<id>/index.ts | 1 | error |
| 皮肤 id 已退役、禁止复用：{{p0:retired.map((skin) => skin.id).join(", ")}} | 1 | error |
| 默认皮肤不一致：registry 排首位的是 {{p0:skins[0].id}}， | 1 | error |
| shared/skin-default 声明的是 {{p0:DEFAULT_SKIN_ID}} | 1 | error |
| 系统默认 | 1 | ui |
| 微软雅黑 | 1 | ui |
| 等宽 | 1 | ui |
| 思源黑体 | 1 | ui |
| 宋体 | 1 | ui |
| 楷体 | 1 | ui |
| [skin] 以下皮肤缺少必填 token： {{p0:failures.join("\n")}} | 1 | ui |
| [chat] 历史回放失败 | 1 | error |
| [chat] 载入更早消息失败 | 1 | error |
| 会话仍在使用该员工 | 1 | shared |
| 周报 | 1 | shared |
