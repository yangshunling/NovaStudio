# 21 Agent 记忆系统

## 1. 目的与边界

给数字员工（以及通用助手）补上**跨会话的长期记忆**：记住用户偏好、协作约定、经验教训，下一次新会话不用重复交代。

### 1.1 本期范围（v1：全局记忆）

- **v1 只上线「全局记忆」**：跨项目、跨员工、关于「用户本人」以及「用户希望所有回答者怎么与自己协作」的稳定偏好。
- 数据模型、存储与注入链路为后续的**员工记忆 / 项目记忆**预留 `scope_kind` / `scope_id` 字段与作用域规则，v1 固定为 `global`，暂不提供这两类作用域的抽取、UI 与注入。
- 全局记忆不存项目事实、不存任务状态、不存密钥，也不存只对某位员工成立的要求。

### 1.2 什么是记忆，什么不是

| 已有能力 | 定位 | 与记忆的区别 |
|---|---|---|
| `messages` 表 | 原始对话事件流，**已经实时落库** | 记忆是从中蒸馏出来的结论，不是原始记录；不替代消息历史 |
| 知识库 | 用户维护的资料原文（手册、规范、文档） | 知识库是「资料」，记忆是「经验与偏好」；知识库只读，记忆可增删改 |
| 提示词（Prompts） | 用户手动收藏的指令片段 | 提示词是显式复用的输入模板，不随会话自动积累 |
| 工作区 `CLAUDE.md` / `README.md` | 仓库自带、随 git 版本管理 | 记忆不复制仓库已有事实，不写回工作区避免污染 git；只记录仓库里没有的、从交互中得出的结论 |
| 工作流产物 | 单次运行的可追溯结果 | 产物服务一次运行，记忆跨运行复用 |

**核心原则**：记忆是**可审阅、可编辑、可删除、带来源**的长期知识；任何一条记忆都不能是唯一副本（原始会话始终保留在 `messages` 里）。

### 1.3 继承的工程约束

- 本地优先、单机单用户；不引入云端、不引入向量化。
- SQLite 是唯一事实来源；`better-sqlite3` 同步 API，主进程单线程。
- 领域模型 camelCase，库表 snake_case，时间戳 Unix 毫秒，结构化字段 TEXT JSON。
- 结构变更走 `src/main/db/migrations/` 的有序增量迁移：新表写进新迁移文件（如 `002-memory.ts`），旧库原地升级、无需重建，不改已发布迁移；后续新列同样追加新迁移。
- 记忆逻辑不能阻塞聊天 / 工作流 / 自动化运行，失败静默降级。

### 1.4 存储总览

| 层 | 位置 | 角色 | 谁写 |
|---|---|---|---|
| **主存储（事实来源）** | `~/.novastudio/data.db`：`memories` / `memory_ingestions` / `memory_jobs` | 所有记忆条目、抽取水位线、任务与整理记录 | 主进程唯一写入 |
| **可读视图（派生）** | `~/.novastudio/memory/global.md` | 全量 active 全局记忆按 `kind` 分组的 Markdown | 事务提交后由 DB 重建，可随时删除重建 |
| **会话注入快照（派生缓存）** | `~/.novastudio/runtime/<sessionId>/memory/global.md` | 某会话首次运行时冻结的提示词片段，保证 prompt cache 稳定 | 运行时生成，随会话删除 |

---

## 2. 核心决策一览

1. **v1 只做全局记忆作用域**；`scope_kind` / `scope_id` 预留三类作用域扩展。
2. **记忆按 6+1 个分类组织**：`identity` / `communication` / `collaboration` / `feedback` / `output` / `environment` / `other`，这组分类同时是抽取模型的「偏好分析维度 checklist」。
3. **写入采用「手动 + 每轮关键词触发的自动归档」极简方案（v1 已确认）**：
   - **L1 手动写入**：记忆管理页手动增删改，**立即落库**，不调模型；聊天「记住：…」前缀作为后续可选项；
   - **L2 自动归档**：每轮聊天运行结束，先对**本轮用户消息**做关键词匹配；**命中才**调用 `provider.complete()` 归纳一组「本轮 + 上一轮」问答，并与同类型已有记忆做语义对比，输出 `add / update / merge / skip`；未命中什么都不做；
   - 不做空闲调度、水位线、周期扫描与每日整理（表结构保留，留待后续按需启用）。
4. **DB 为准 + Markdown 派生**：SQLite 是唯一事实来源；`global.md` 是只读派生物，Agent 不允许直接编辑，手动修改必须走 UI → IPC。
5. **读取注入用会话快照**：每个会话首次运行时编译一份冻结的记忆快照写进系统提示词，会话期间不随记忆写入而变，保证 `--resume` 的 prompt cache 稳定；新会话 / 新工作流运行使用最新已提交版本。
6. **热冷分层**：少量 `pinned` / 高重要度记忆内联进系统提示词（预算硬上限），完整列表在 `global.md` 中给出路径，Agent 需要细节时自行读取。
7. **来源可追溯**：每条自动记忆记录来源会话 / 消息；会话删除只断引用，保留标题快照。
8. **人工与置顶优先**：自动整理不得删除或覆盖用户手动编写的、已置顶的记忆，只允许归档自动条目。
9. **模型输出不可信**：所有抽取 / 整理建议都经宿主校验（枚举、长度、敏感信息、去重、作用域）后才在事务内提交。

---

## 3. 记忆分类（全局记忆 v1）

### 3.1 6+1 分类

| `kind` | 分类 | 记什么 | 典型例子 | 不该放这里的 |
|---|---|---|---|---|
| `identity` | 身份与背景 | 怎么称呼用户、职业/领域背景、专业水平 | 「称呼我 YS」「在金融证券行业做研发，熟悉 AML 业务」「有 10 年经验，不用科普基础概念」 | 敏感个人信息（证件、健康、政治宗教等）不记 |
| `communication` | 沟通与表达偏好 | 语言、语气、篇幅、结构、格式、术语偏好 | 「用中文回答，先给结论再给依据」「少用寒暄，直接说重点」「解释方案时给对比表格」「中英文术语保留英文原词」 | 只针对某份文档的格式要求 → `output` |
| `collaboration` | 协作方式与自主边界 | 何时直接动手、何时先确认；歧义怎么处理；进度汇报方式 | 「需求有歧义先列问题再动手」「改代码前先给方案，我确认后再改」「不要每步都问我，关键决策点再确认」「长任务分阶段汇报」 | 权限模式、模型选择这类是**设置**，不是记忆 |
| `feedback` | 纠偏与红线（价值最高） | 用户纠正过的做法、反复强调的质量要求、明确禁止项 | 「结论要有证据，不许编造」「不要主动删文件」「改完必须自己跑测试」「不要写多余注释」 | 一次性的「这次先这样」不是红线 |
| `output` | 产出与规范偏好 | 文档/报告/代码/提交信息的默认风格与模板习惯 | 「提交信息用 Conventional Commits」「文档用 Markdown，带目录」「代码命名用 camelCase」「交付物要附改动文件清单」 | 某项目的目录约定、构建命令 → 项目记忆 |
| `environment` | 环境与工具默认值 | 操作系统/Shell、常用语言、包管理/命令习惯、跨项目通用工具 | 「本机是 Windows + Git Bash」「Python 脚本用 uv 管理」「日常用 Node 22」「SQL 优先写标准写法」 | 仓库专属命令、项目框架 → 项目记忆 |
| `other` | 其他 | 兜底；无法归入以上分类但确属稳定通用偏好的条目 | — | 优先归入 6 类，不滥用兜底 |

> 这 6+1 类同时是抽取提示词里的逐项检查维度：先问「该维度有没有直接证据」，没有就不输出，防止漏抽和乱抽。后续 P2 可再把 `workflow`（工作习惯与固定流程）与 `domain`（领域知识与术语）从 `other` 中拆出，v1 不启用。

### 3.2 是否为全局记忆的判定规则

抽取模型与用户共用同一套过滤规则：

1. **主体检验**：这句话要求的是「所有回答者」吗？
   - 对所有回答者成立 → 全局；
   - 只要求某位数字员工（如「测试工程师报告缺陷要附复现步骤」）→ 员工记忆（v1 不抽取，避免误存全局）；
   - 只对某个代码库/项目成立 → 项目记忆（v1 不抽取）。
2. **换项目检验**：换一个完全无关的项目，这条还成立吗？不成立则不是全局记忆。
3. **稳定性检验**：下一次、下个月的会话里还成立吗？一次性的临时要求（「这次先简略点」「先别改文件」）不入库。
4. **不记清单**：
   - 密钥 / Token / 密码 / 账号、敏感个人信息；
   - 一次性的任务上下文、临时状态、待办；
   - 能从仓库代码、README、`CLAUDE.md` 或工具配置（eslint/prettier）推导出来的规则；
   - 员工人设 / 系统提示词内容；
   - 仅凭一次模糊表述猜出来的性格或能力判断。

### 3.3 程序分析偏好的信号

抽取时不是逐条消息找偏好，而是识别以下证据后归纳成一条原子偏好：

| 信号 | 识别方式 | 归属分类 |
|---|---|---|
| **显式声明** | 用户说「我是…」「以后都用…」「我习惯…」 | `identity` / `communication` / `environment` |
| **明确指令 / 禁令** | 「不要…」「必须…」「记得…」 | `feedback` / `collaboration` / `output` |
| **纠偏** | 助手做了 A，用户改成 B（尤其反复出现） | 归纳成一条红线，归 `feedback`；单次任务细节不算 |
| **确认** | 用户对某种做法明确肯定（「对，就这样」「以后按这个格式」） | 对应偏好，置信度可略低 |
| **环境陈述** | 用户提到系统、工具、路径、语言版本（且不绑定某项目） | `environment` |
| **「记住：…」** | 宿主前缀规则实时命中 | 直接写入，不经过抽取模型 |

### 3.4 注入可见性

v1 所有运行场景统一注入全局记忆：

| 运行场景 | 注入的 scope |
|---|---|
| 通用助手聊天 | `global` |
| 员工聊天 | `global` |
| 工作流节点 | `global` |
| 自动化任务 | `global` |

**优先级声明**：写进提示词时明确「当前用户指令 > 代码/文档现状 > 记忆」，记忆只是参考，冲突时以当前信息为准。后续扩展员工 / 项目作用域时优先级定为「当前用户指令 > 代码/文档现状 > 项目记忆 > 员工记忆 > 全局记忆」。

---

## 4. 数据模型

v1 新增 3 张表，通过新迁移 `src/main/db/migrations/002-memory.ts` 创建并注册到 `MIGRATIONS`；不改已有表。**v1 不建 `memory_fts`**：全局记忆条目量级是几十条，UI 搜索用 `content LIKE '%q%'` 足够；等员工 / 项目作用域上线、条目数变大再加 trigram FTS（与 `knowledge_fts` 同构）。

### 4.1 `memories` — 记忆条目

```sql
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,                       -- UUID
  scope_kind TEXT NOT NULL DEFAULT 'global', -- v1 固定 global；预留 employee | project
  scope_id TEXT NOT NULL DEFAULT '',         -- 全局为 ''；员工/项目为对应 id
  kind TEXT NOT NULL DEFAULT 'other',        -- identity|communication|collaboration|feedback|output|environment|other
  content TEXT NOT NULL,                     -- 单条原子偏好，≤ 200 字
  importance INTEGER NOT NULL DEFAULT 3,     -- 1..5
  pinned INTEGER NOT NULL DEFAULT 0,         -- 1 = 置顶，必进系统提示词
  status TEXT NOT NULL DEFAULT 'active',     -- active | archived
  source TEXT NOT NULL DEFAULT 'manual',     -- manual | extract | consolidate
  source_session_id TEXT,                    -- 来源会话（会话删除后置 NULL，不建外键）
  source_session_title TEXT,                 -- 来源标题快照，会话删了也能展示
  source_message_id TEXT,                    -- 来源消息（可选）
  source_employee_id TEXT,                   -- 产生该记忆的员工；全局记忆也可记录来源员工
  confidence REAL NOT NULL DEFAULT 1,        -- 0..1
  content_hash TEXT NOT NULL,                -- 归一化内容哈希（去空白/标点/小写后 SHA-256）
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_used_at INTEGER,                      -- 最近一次被注入的时间
  use_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_memories_scope_status
  ON memories (scope_kind, scope_id, status);

-- 同一作用域内 active 记忆按内容哈希唯一，从库层挡住重复写入
CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_scope_hash_active
  ON memories (scope_kind, scope_id, content_hash) WHERE status = 'active';

-- 会话删除时反查 / 置空来源引用
CREATE INDEX IF NOT EXISTS idx_memories_source_session
  ON memories (source_session_id) WHERE source_session_id IS NOT NULL;
```

**扩展性约束（为员工记忆 / 工作区记忆预留）**：

- `scope_kind` 取值统一为 `global` | `employee` | `project`；用 `project` 对齐现有 `projects` 表与 `sessions.project_id`（UI 上叫「工作区」不影响库表命名）。`scope_id`：全局固定 `''`，员工为 `digital_employees.id`，工作区为 `projects.id`。
- **不在 DB 上对 `scope_kind` / `kind` 加 `CHECK` 约束**：SQLite 修改 CHECK 需要重建表；枚举值统一由应用层按作用域注册表校验（`MEMORY_KINDS_BY_SCOPE`），新增作用域或分类只改应用层。
- 唯一索引已包含 `(scope_kind, scope_id)`，同一内容在不同作用域互不冲突，后续无需改索引。
- 不建外键（作用域是多态引用，且现有 `sessions.project_id` / `sessions.employee_id` 也不建外键），删除清理由业务层固定的清理钩子负责，见 4.4。

字段约束：

- `content` 是**一条原子偏好**（可独立成立、可被证伪），不是段落摘要；超长在写入端截断 / 拒绝。
- `kind` 用于提示词分组与 UI 筛选，不是封闭枚举：未知值按 `other` 展示。
- `status = 'archived'` 保留记录不物理删除，便于整理日志回溯；UI 默认只看 active，可切到归档列表并恢复。
- `pinned`、手动创建的条目受保护（见 5.5）。
- `content_hash` 是纯宿主规则，不调模型。

一条真实记录的形态：

```
id:           "d6c1…"
scope_kind:   "global"
scope_id:     ""
kind:         "feedback"
content:      "回答必须给出依据，不确定时明确说明，不要编造"
importance:   5
pinned:       1
status:       "active"
source:       "extract"
source_session_id:    "…"    source_session_title: "整理规则口径"
confidence:   0.92
content_hash: "…"
created_at / updated_at: 毫秒时间戳
```

### 4.2 `memory_ingestions` — 每会话抽取水位线

```sql
CREATE TABLE IF NOT EXISTS memory_ingestions (
  session_id TEXT NOT NULL,                  -- 不建外键，会话删除由业务清理
  scope_kind TEXT NOT NULL DEFAULT 'global', -- 按作用域分别记录水位线
  scope_id TEXT NOT NULL DEFAULT '',         -- 全局为 ''
  last_message_id TEXT,                      -- 已处理到的最后一条 messages.id（稳定标识）
  last_message_at INTEGER,                   -- 对应 timestamp，便于排序与排查
  extracted_at INTEGER,                      -- 最近一次成功抽取时间
  last_attempt_at INTEGER,
  last_error TEXT,
  PRIMARY KEY (session_id, scope_kind, scope_id)
);
```

- **主键为 `(session_id, scope_kind, scope_id)`**：v1 只有 `('global','')` 一行；后续新增员工 / 工作区作用域时可独立推进各自水位线，也能对老会话按新作用域补抽，不需要重建表。
- 水位线用 `last_message_id` + `last_message_at` 而非 `messages.rowid`：`messages` 是 TEXT 主键，rowid 是隐式列，`VACUUM` 可能重排；读取顺序仍是 `ORDER BY timestamp ASC, rowid ASC`，实现时按 `last_message_id` 定位继续向后取即可。
- 只有抽取成功（哪怕模型返回 0 条）才推进水位线；失败不推进，下个周期重试。
- **v1 极简自动归档不使用本表**（每轮只取本轮 + 上一轮问答，无状态）；表结构保留，后续如需空闲批量抽取 / 补抽再启用。

### 4.3 `memory_jobs` — 抽取 / 整理任务日志

```sql
CREATE TABLE IF NOT EXISTS memory_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                        -- extract | consolidate（后续可扩展）
  scope_kind TEXT NOT NULL DEFAULT 'global', -- 任务所属作用域，v1 均为 global / ''
  scope_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,                      -- running | succeeded | failed
  stats_json TEXT NOT NULL DEFAULT '{}',     -- { added, updated, archived, skipped }
  digest_md TEXT,                            -- 整理产出的变更摘要（供 UI 查看）
  error TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_memory_jobs_scope_started
  ON memory_jobs (scope_kind, scope_id, started_at DESC);

-- 每个作用域同一时刻只允许一个整理任务运行（库层互斥兜底）
CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_jobs_one_running_consolidate
  ON memory_jobs (scope_kind, scope_id)
  WHERE kind = 'consolidate' AND status = 'running';
```

- 可观测：每次抽取 / 整理一条记录，失败原因可查。
- 整理互斥：`consolidate` 按作用域由部分唯一索引保证同时只有一个 `running`；启动时把遗留的 `running` 标记为 `failed`（与 `interruptStaleWorkflowRuns` 同思路）。

### 4.4 生命周期与删除语义

| 事件 | 处理 |
|---|---|
| 删除会话 | 记忆保留；`source_session_id` 置 NULL，`source_session_title` 快照仍可展示来源；删除该会话在 `memory_ingestions` 的所有作用域水位线 |
| 删除工作区 | v1 无项目作用域记忆；但会级联删除其会话，需顺带置空这些会话来源的 `source_session_id` 并删水位线。后续启用项目记忆后追加：删除 `scope_kind='project' AND scope_id=?` 的记忆与 jobs |
| 删除员工 | v1 无员工作用域记忆。后续启用员工记忆后追加：删除 `scope_kind='employee' AND scope_id=?` 的记忆与 jobs |
| 记忆归档 | `status='archived'`，保留记录，可从 UI 恢复为 active |
| 清空全部记忆 | 设置页 / 记忆页提供「清空全部记忆」，二次确认，事务内删除 `memories` / `memory_ingestions` / `memory_jobs`，并删除 `~/.novastudio/memory/global.md` 与 `runtime/*/memory/global.md` 快照，确保清空立即生效 |
| 关闭自动记忆 | 调度器不再抽取 / 整理，已有记忆保留可查可删可手动维护 |

> 清理入口统一封装在 `repositories/memories.ts`：`deleteMemoriesByScope(ctx, scope)`、`clearIngestionsForSessions(ctx, sessionIds)`、`detachSessionSource(ctx, sessionIds)`，供会话 / 工作区 / 员工删除路径调用，避免散落 SQL。后续扩展作用域时只需在对应删除流程里补一行调用。

### 4.5 设置键（`settings` 表）

| 键 | 默认值 | 含义 | 状态 |
|---|---|---|---|
| `memoryEnabled` | `'true'` | 自动归档总开关（关掉后只保留手动写入） | v1 使用 |
| `memoryIdleSeconds` | `'90'` | 会话空闲多久触发批量抽取 | 预留（后续启用） |
| `memoryConsolidateTime` | `'03:00'` | 每日整理时刻 | 预留（后续启用） |
| `memoryLastConsolidatedDay` | 无 | 上次整理日期 `YYYY-MM-DD` | 预留（后续启用） |

---

## 5. 写入时机：手动 + 关键词触发的自动归档

### 5.1 为什么采用极简方案

早期评估过「空闲调度 + 水位线 + 每日整理」的三段式方案，功能完整但实现链路重。v1 改为一条最短链路：

- **不做**空闲计时器、积压上限、周期扫描、启动补跑、水位线推进、每日整理；
- **只做一件事**：每轮聊天结束 → 关键词匹配 → 命中则归纳并做语义去重 → 写库；
- 好处：实现简单、成本可控（普通问答轮完全不调模型）、确定性强、失败不影响对话；
- 代价：未命中关键词的偏好会漏抽（可在记忆管理页手动补）；跨轮语义合并靠每轮与同类全量记忆比对解决。

### 5.2 触发总览

| 链路 | 触发时机 | 是否调模型 | 处理对象 |
|---|---|---|---|
| **L1 手动写入**（已实现） | 记忆管理页新建 / 编辑 / 删除 / 置顶 / 恢复 | 否 | 用户输入直接入库 |
| **L2 自动归档**（v1 本次实施） | 每轮聊天运行结束 → **关键词命中** | 是，一次 `complete()` | 本轮问答 + 上一轮问答（截断） |
| **L3 每日整理**（暂不做，后续扩展） | — | — | — |

```mermaid
flowchart LR
  A[每轮聊天结束] --> B{本轮用户消息<br/>关键词命中?}
  B -->|未命中| Z[什么都不做]
  B -->|命中| C[取本轮问答 + 上一轮问答<br/>截断]
  C --> D[complete() 归纳候选记忆<br/>并与同类型 active 记忆语义对比]
  D --> E[宿主校验<br/>手动/置顶保护 · 长度 · 敏感 · targetId]
  E --> F[事务写 memories + memory_jobs]
  F --> G[重建 global.md + 推送 memory:changed]
```

### 5.3 关键词匹配（前置门禁）

- **匹配对象**：本轮用户消息的纯文本（不含助手回复）；纯字符串匹配，不调模型、零成本。
- **匹配失败直接返回**：不读记忆、不调模型、不写库，不产生任何后台任务。
- **词表**（常量数组维护，可随时增减）：

| 类别 | 触发词示例 |
|---|---|
| 偏好类 | `以后`、`接下来`、`往后`、`每次`、`总是`、`一律`、`默认` |
| 禁止类 | `不要`、`别`、`禁止`、`避免`、`不许` |
| 要求类 | `必须`、`记得`、`记住`、`务必`、`一定要` |
| 习惯 / 身份类 | `我习惯`、`我喜欢`、`我是`、`我们这边` |
| 工具类 | `请用`、`优先`、`统一用` |

- **范围**：只处理 `source='chat'` 的聊天会话；工作流节点、自动化任务会话不触发（内容是产物 / 任务指令）。
- **接入点**：复用 `AgentService` 已有的成功收尾回调 `onRunSucceeded({ sessionId, source })`（仅 `source === 'chat'`）→ 在 `ipc/index.ts` 调用 `scheduleMemoryArchive()`（内部 `setImmediate` + 全量异常捕获）→ 记忆归档入口再判定 `memoryEnabled` 与关键词 → 异步执行归档（不阻塞主流程、失败不影响对话）。

### 5.4 归纳输入：本轮问答 + 上一轮问答

命中关键词后，取以下内容组成一次归纳输入：

1. **本轮问答**：本轮用户消息纯文本 + 本轮助手最终文字（只取 `text` 事件；剔除 thinking、tool_call、tool_result、图片、usage、warning、error），截断约 6k 字符；
2. **上一轮问答**：最近一轮的 user 消息 + assistant 最终文字，截断约 2~3k 字符，仅用于消歧指代（如「不要这样写」「还是按刚才那个格式」），不作为新信号来源；
3. **不包含**更早的会话历史，也不重读整段会话；
4. **附带上下文**：6+1 分类定义与判定规则（是否对所有回答者成立、换项目是否成立、是否长期稳定、不记密钥 / 一次性任务）、当前全局作用域**所有 active 记忆**（按 `kind` 分组列出 `id` + `content`，条目少时全量给出）。

### 5.5 语义归纳与去重（核心）

流程分两步（可在同一次结构化输出里完成）：

1. **归纳候选记忆**：结合本轮 + 上一轮问答，总结出一条（或多条）候选偏好，给出 `kind`、`content`、`importance`、`confidence`；没有值得记的就输出空列表。
2. **与同类型记忆语义对比**：把候选记忆与该 `kind` 下**全部 active 记忆**逐一比较，决定：

| `op` | 含义 | 处理 |
|---|---|---|
| `add` | 没有语义等价条目 | 新增插入 |
| `update`（带 `targetId`） | 同一偏好，但新表述更准确 / 更完整 | 用新内容替换目标条目的 `content` / `importance` |
| `merge`（带 `targetId`） | 两条表达同一偏好的不同侧面，可整合成一句更完整的表述 | 合并为一条更新到目标条目 |
| `skip` | 已有等价内容 | 不做任何修改 |

> **语义去重是主手段，内容哈希只做兜底**：`content_hash` 用于挡住字面完全相同的重复、以及数据库部分唯一索引 `idx_memories_scope_hash_active` 的硬约束；`update` / `merge` 后重新计算哈希。
> **合并边界**：只合并「同一个偏好」的不同表述 / 侧面；不同主题（如「先给结论」与「用中文」）不得合并成一条，一条记忆始终只表达一件事。

输出契约（固定 JSON Schema，复用 `resolveCompletionProvider().complete()`，不建会话、不开工具、不写聊天历史）：

```json
{
  "ops": [
    {
      "op": "update",               // add | update | merge | skip
      "targetId": "已有记忆 id",     // update / merge 必填
      "kind": "communication",      // identity|communication|collaboration|feedback|output|environment|other
      "content": "回答先给结论，再给依据，并补充关键证据",
      "importance": 4,
      "confidence": 0.92,
      "reason": "与已有条目语义相同，新表述更完整"
    }
  ]
}
```

### 5.6 宿主校验（模型输出不可信）

1. `op` 只接受 `add / update / merge / skip`；
2. `kind` 必须在 6+1 枚举内，否则归 `other` / 丢弃；
3. `content` 去首尾空白、非空、≤ 200 字；命中敏感信息正则（Key / Token / 密码 / 私钥 / `.env` 赋值等）直接丢弃；
4. `update / merge` 的 `targetId` 必须存在、同作用域、`status='active'`，且**不是手动添加（`source='manual'`）或置顶（`pinned=1`）的条目**——手动 / 置顶记忆不被自动覆盖，不满足时降级为 `add` 或丢弃；
5. 低置信度（如 `confidence < 0.6`）不允许 `update / merge`，只允许 `add / skip`；
6. 写入前计算 `content_hash`，与同作用域其他 active 记忆冲突则跳过（数据库唯一索引兜底）；
7. 每条 `op` 独立校验，单条不合规不影响同批其他条目。

### 5.7 写入与失败处理

- 模型调用与解析在事务外；校验通过后**单个事务**内：
  - `INSERT / UPDATE memories`（新增条目标记 `source='extract'`，记录 `source_session_id`、`source_session_title` 标题快照、`source_message_id`、`confidence`、`source_employee_id`（如有））；
  - 写 `memory_jobs` 一条 `kind='extract'`、`status='succeeded'` 的记录，`stats_json` 记 `{ added, updated, merged, skipped }`，`digest_md` 记本次决策与 `reason`（便于排查误更新）；
- 提交后重建 `~/.novastudio/memory/global.md`，推送 `memory:changed`，记忆管理页实时出现新记忆（卡片显示「自动抽取」与来源会话标题）；
- 不推进 `memory_ingestions` 水位线（v1 不使用该表）；
- **无状态幂等**：每轮只取本轮 + 上一轮问答；重复表述由语义对比 + `content_hash` + 唯一索引共同挡住；
- 失败（模型不可用 / 超时 / JSON 解析失败）只记录日志并写一条 `memory_jobs` failed（尽力而为），不影响聊天、工作流、自动化与用量入账；下一轮命中关键词时会重新尝试。

### 5.8 后续扩展（暂不纳入 v1）

- **每日整理**：对已有记忆做跨条目去重 / 冲突归档 / 提重要度 / 生成摘要（原 L3 设计保留，后续按需启用）；
- **批量补抽**：启用 `memory_ingestions` 水位线与空闲 / 周期扫描；
- **显式指令**：聊天输入 `记住：…` / `remember:` 前缀实时写入（不调模型）；
- 记忆页按来源筛选、`memory_jobs` 决策记录查看 UI。

### 5.9 时间线示意

```
第 1 轮：用户问普通问题           → 未命中关键词 → 跳过（0 模型调用）
第 2 轮：用户说「以后回答先给结论」 → 命中「以后」 → 归纳 → 与 communication 类记忆语义对比 → add
第 3 轮：用户说「以后回答都要结论先行，再给依据」→ 命中「以后 / 都要」→ 归纳 → 与已有条目语义对比 → merge/update
第 4 轮：会话继续普通问答         → 未命中 → 跳过
```

---

## 6. 存储与读取注入

### 6.1 写入事务

```
校验通过 → 单个事务内：
  · INSERT / UPDATE memories（自动归档 add / update / merge）
  · INSERT memory_jobs（kind='extract'，stats_json / digest_md）
→ 事务提交后：重建 ~/.novastudio/memory/global.md（临时文件 + rename 原子替换）
→ 推送 memory:changed
```

- 模型调用、解析都在事务外；只有最终写库进事务，避免长事务阻塞主进程同步 SQLite。
- v1 不更新 `memory_ingestions` 水位线（无状态抽取）。
- 抽取失败 / JSON 损坏：记录日志并尽力写 `memory_jobs` failed；不影响聊天，下一轮命中关键词时自然重试。

### 6.2 派生物：`~/.novastudio/memory/global.md`

- 位置：`DATA_DIR`（`~/.novastudio/`）下新增 `memory/` 目录。
- 内容：全部 active 全局记忆，按 `kind` 分组，按置顶 / 重要度 / 更新时间排序，纯 Markdown，可读可备份。

```markdown
# 全局记忆

> 由 Nova 从数据库生成，是只读派生视图；修改请通过应用内的记忆页面进行。

## 沟通与表达偏好
- 用中文回答，先给结论再给依据
...
## 纠偏与红线
- 回答必须给出依据，不确定时明确说明，不要编造
...
```

- **只读派生物**：只由主进程写入，Agent 不允许直接编辑；从 DB 可随时重建；手动编辑必须走 UI → IPC。
- 作用：完整列表供 Agent 需要细节时用文件工具读取；也给用户一个透明的落盘视图。

### 6.3 派生物：会话级注入快照（保 prompt cache）

- 存放在会话运行时目录：`~/.novastudio/runtime/<sessionId>/memory/global.md`（`RUNTIME_ROOT` 下，随会话删除）。
- 会话第一次运行时，从 DB 编译注入段落并写入该快照；**同一会话后续轮次始终复用**，即使后台抽取写入了新记忆也不变。
  - 当前会话里用户刚纠正 / 说过的话已经在上下文中，不需要回灌。
  - 新会话、新工作流节点、新自动化任务启动时读取最新已提交记忆。
  - 避免 `--append-system-prompt-file` 因记忆变化频繁改写系统提示词、打掉 `--resume` 的 prompt cache。
- 文件丢失（运行时目录被清理）时下次运行自动重建一次。
- 后续可在输入框菜单加「刷新记忆快照」手动重建当前会话快照。

### 6.4 编译规则与预算

对一次运行，查出 active 全局记忆，编译成一段 Markdown：

- **必选**：`pinned = 1` 的条目（置顶上限建议 ≤ 10 条，UI 提示）；
- **可选**：其余按 `importance DESC, use_count DESC, updated_at DESC` 取前 N 条；
- **预算**：全局默认上限 15 条，整段提示词硬上限约 1200~1500 字符；超限截断可选条目并保留 pinned（若 pinned 自身超限，提示用户在 UI 精简）；
- 排序稳定（pinned → importance → created_at ASC），同样的记忆集合编译出字节级一致的文本，利于缓存；
- 被注入条目的 `last_used_at` / `use_count` 异步批量回写（不放在热路径同一事务里，避免每次发送都写库）。

输出格式：

```markdown
## 长期记忆

以下是过往会话沉淀的用户偏好，仅作参考；与当前用户指令或项目文件冲突时，以当前信息为准。
需要更多细节时，可读取下列完整记忆文件。

### 纠偏与红线
- 回答必须给出依据，不确定时明确说明，不要编造

### 沟通与表达
- 用中文回答，先给结论再给依据

### 环境与工具
- 本机 Windows + Git Bash，脚本优先兼容 POSIX shell

完整记忆文件（需要更多细节时读取）：C:\Users\...\runtime\<sessionId>\memory\global.md
```

### 6.5 提示词注入点

记忆段落由宿主计算后传入 provider，provider 只负责拼接，保持对具体 Agent 的中立：

| 位置 | 改动 |
|---|---|
| `src/main/sessions/runtime.ts` `prepareSessionChatRun` / `ensureSessionBaseRuntime` | 读取到 `session` 与 `employee` 后调用 `resolveMemorySection(...)`（含会话快照逻辑），把 `memorySection` 放进 `ChatRuntimeInput` |
| `src/main/agents/types.ts` `ChatRuntimeInput` | 新增 `memorySection?: string` |
| `src/main/agents/claude/chat-runtime.ts` | base 路径把 `BASE_CHAT_PROMPT` 与 `memorySection` 拼接；员工路径把 `memorySection` 传入 `composeEmployeeChatPrompt` |
| `src/main/employees/runtime.ts` `composeEmployeeChatPrompt` | 增加 `memorySection` 参数，拼接顺序：身份 → 身份规则 → 员工系统提示词 → 知识库 → 记忆 → （工作流协作约定） |
| `src/main/agents/types.ts` `AgentRunInput` + `src/main/workflow/runner.ts` `createAttemptChain` / `workflow/prompts.ts` `buildSystemPrompt` | 工作流节点注入由 runner 查好 `memorySection` 传入；`buildSystemPrompt` 支持新参数（缺省空串，保持旧调用与测试兼容） |
| `src/main/automation/scheduler.ts` | 复用 `prepareSessionChatRun(session, employee)`，无需额外改动即可获得记忆 |

---

## 7. 质量、安全与成本

### 7.1 内容准则

抽取提示词与宿主校验共同保证：

- 只记**稳定且有复用价值**的信息：用户偏好、红线、表达习惯、环境事实；
- 不记：寒暄、一次性任务进度、临时调试信息、工具输出原文、大段代码、文件全文、猜测性结论；
- 不记密钥 / 凭证 / 个人敏感信息；命中敏感模式一律丢弃；
- 一条记忆应能让一个没参加过原会话的人看懂，避免「那个问题」「上次说的方案」这类指代。

### 7.2 安全边界

- 记忆内容来自会话，可能混入间接提示注入；注入系统提示词时明确其仅为参考信息，不赋予执行指令优先级；抽取阶段只从用户消息与助手最终答复中提炼，不读取工具输出内容；
- `kind` 校验 + 长度校验 + 敏感过滤 + 去重在宿主侧完成，模型无法绕过；
- 记忆文件只读物化、路径固定在 `~/.novastudio/memory/` 与 `runtime/<sessionId>/memory/`，不接受用户输入路径，避免路径穿越；
- 单用户本机数据，无跨用户泄露面；清空全部按 4.4 清理。

### 7.3 成本控制

| 任务 | 频率 | 输入规模 |
|---|---|---|
| L2 增量抽取 | 每个活跃 chat 会话空闲片段一次（只有新消息） | 截断后 ≤ 12k 字符 |
| L3 每日整理 | 每天最多一次（有变化才跑） | 仅新增 / 变更记忆 + 受保护记忆，条数封顶 |
| 注入 | 每个会话 / 运行一次，会话内冻结 | 硬上限约 1500 字符 |

- 复用 `provider.complete()`（不建会话、不带工具、不产生消息历史与用量账本的聊天行；如需记账可在后续把完成类调用纳入独立统计）；
- `CompleteOptions` 目前没有模型覆盖字段；v1 允许走默认 Agent，后续如需低成本模型，可在 `CompleteOptions` 增加可选 `model` 并让设置页提供「记忆整理模型」；
- 自动记忆总开关默认开启抽取；关闭后只保留手动写入；
- 连续失败退避；单会话 / 整理任务串行队列（复用 `createSerialQueue`）。

### 7.4 失败隔离

所有记忆写入 / 抽取 / 整理都是旁路：

- 聊天 / 工作流 / 自动化主链路不 `await` 记忆任务；
- 记忆抽取失败只影响记忆更新，不影响本轮结果、通知与用量入账；
- 应用退出时关闭记忆调度器，等待中的 LLM 调用可放弃，水位线未推进下次重试。

---

## 8. UI 与 IPC

### 8.1 页面与交互

| 位置 | 内容 | 状态 |
|---|---|---|
| 「记忆管理」一级视图（侧栏「运行时」分组，位于「用量统计」上方） | 顶部固定全局作用域（为后续员工 / 项目切换预留）；搜索框；生效中 / 已归档切换；6+1 分类筛选 chips（带计数）；按分类分组的卡片列表：内容、置顶标记、来源（手动 / 自动抽取 / 每日整理 + 来源会话标题）、更新时间、重要度刻度；支持新建 / 编辑 / 删除 / 置顶 / 恢复归档；空态引导 | 已实现 |
| 记忆管理页「自动归档」开关 | 读写 `memoryEnabled`，默认开启；关闭后只保留手动维护（`memory:getSettings` / `memory:updateSettings`） | 已实现 |
| 分类 / 状态筛选 + `memory:changed` 实时刷新 | 自动归档写入后列表自动出现新条目 | 已实现（刷新）/ 已实现（筛选） |
| 设置 → 记忆 | 预留：自动归档开关、空闲延迟、每日整理时间、立即整理、清空全部记忆 | 后续 |
| 聊天输入框 | `记住：…` 前缀写入后 toast 提示「已记入全局记忆」；「刷新记忆快照」入口 | 后续 |

界面遵循现有设计系统与七语言 i18n（`shared/i18n/locales/*` 同步补齐，`tests/i18n-locales.test.ts` 会校验键一致性）。

### 8.2 IPC 契约

新增通道注册到 `shared/contracts/ipc.ts`（类型来自 `shared/types.ts`），主进程新建 `ipc/handlers/memory.ts` 并在 `ipc/index.ts` 注册：

| 通道 | 说明 |
|---|---|
| `memory:list` | `{ scopeKind, scopeId, status?, kind?, query? }` → `MemoryItem[]`（带来源展示信息）；v1 UI 固定传 `global` / `''`，契约从一开始就按作用域传参，后续加员工 / 工作区不改造 |
| `memory:create` / `memory:update` / `memory:delete` | 手动 CRUD；按作用域校验 `kind`、content 限长、敏感信息过滤、去重（已实现） |
| `memory:setPinned` | 置顶 / 取消置顶（已实现） |
| `memory:restore` | 恢复归档条目（已实现） |
| push `memory:changed` | `{ at }`，列表页据此刷新（已实现，沿用 `usage:changed` 模式） |
| 规划：`memory:getSettings` / `memory:updateSettings` | 自动归档开关（P1）等 |
| 规划：`memory:listJobs` / `memory:consolidateNow` / `memory:clearAll` | 任务记录 / 手动整理 / 清空全部（后续） |

---

## 9. 工程落点（关键文件）

| 功能 | 文件 | 状态 |
|---|---|---|
| 表结构迁移 | `src/main/db/migrations/002-memory.ts`（3 张表 + 索引）+ 注册到 `src/main/db/migrations/index.ts` 的 `MIGRATIONS`；不改已发布的 `001-initial.ts` | 已实现 |
| Repository（SQL / 行映射） | `src/main/db/repositories/memories.ts`，所有函数显式接收 `ctx: DbContext` 与 `scope: MemoryScope`，含按作用域清理 helper | 已实现 |
| 作用域与分类定义 | `src/shared/memory.ts`：`MemoryScope`、`GLOBAL_SCOPE`、`GLOBAL_MEMORY_KINDS`、`MEMORY_KINDS_BY_SCOPE`、长度 / 预算常量 | 已实现 |
| 类型 | `src/shared/types/memory.ts` 并在 `src/shared/types.ts` 汇出（`MemoryItem` / `MemoryDraft` / `MemoryKind` 等） | 已实现 |
| 写入规则 | `src/main/memory/rules.ts`：内容规范化、长度、敏感信息过滤、分类 / 重要度规整、内容哈希 | 已实现 |
| 物化文件 | `src/main/memory/store.ts`：渲染并原子写入 `~/.novastudio/memory/global.md` | 已实现 |
| 读取与注入 | `src/main/memory/inject.ts`：编译提示词段落、会话冻结快照 `runtime/<sessionId>/memory/global.md`、`touchMemoriesUsed` | 已实现 |
| 提示词注入点 | `src/main/agents/claude/chat-runtime.ts`、`src/main/employees/runtime.ts`、`src/main/workflow/prompts.ts`、`src/main/workflow/node-executor.ts`（自动化复用聊天链路） | 已实现 |
| IPC / Handler | `src/shared/contracts/ipc.ts`、`src/main/ipc/handlers/memory.ts`、`src/main/ipc/index.ts`、`src/main/ipc/handlerRegistry.ts`、`src/renderer/lib/ipc.ts` | 已实现 |
| 渲染层 | `src/renderer/components/memory/MemoryView.tsx`；`App.tsx` / `Sidebar.tsx` / `CommandPalette.tsx` 入口；七语言 `shared/i18n/locales/*/memory.ts` | 已实现 |
| 迁移测试更新 | `tests/db-migrations.test.ts` 适配最新版本 2 并断言 002 表 | 已实现 |
| **P1 自动归档**：关键词门禁 / prompt / Schema / 解析 | `src/shared/memory-archive.ts`（纯函数，主进程与测试共用） | 已实现 |
| **P1 自动归档**：编排与写入 | `src/main/memory/archive.ts`（读最近两轮 → `complete()` → 宿主校验与语义去重 → 事务写 `memories` + `memory_jobs` → 重建 `global.md` → 回调 push；永不抛错） | 已实现 |
| **P1 自动归档**：运行结束触发 | 复用 `AgentService` 已有的 `onRunSucceeded`，在 `src/main/ipc/index.ts` 仅对 `source === 'chat'` 调用 `scheduleMemoryArchive`（`setImmediate` 异步旁路） | 已实现 |
| **P1 自动归档**：开关 | 记忆管理页页头开关 + `memory:getSettings` / `memory:updateSettings` 读写 `memoryEnabled` | 已实现 |
| **P1 自动归档**：测试 | `tests/memory-archive.test.ts`（关键词门禁、prompt 上下文、ops 解析与非法 op 过滤）+ 已登记进 `package.json` 的 `test` | 已实现 |

---

## 10. 分阶段实施

### P0 — 骨架可用（手动记忆 + 注入）【已实现】

- `memories` 表、repository、类型、IPC CRUD（全局作用域）；
- 全局记忆编译与注入（含会话快照、工作流节点、自动化）；
- 手动新建 / 编辑 / 删除 / 置顶、恢复归档；
- 物化文件 `global.md` 与清空全部记忆；
- 记忆管理页（侧栏「运行时」分组，「用量统计」上方）+ 七语言文案；
- 验收：新会话能读到手动写入的全局记忆；同一会话内记忆变化不改变其系统提示词。

### P1 — 关键词触发的自动归档【已实现】

- `AgentService` 收尾回调 `onRunFinished` + 关键词门禁；
- 取本轮问答 + 上一轮问答 → `complete()` + JSON Schema 归纳 → 与同类型 active 记忆语义对比（`add / update / merge / skip`）；
- 宿主校验（分类、长度、敏感信息、`targetId` 有效且非手动/置顶、哈希兜底）；
- 事务写 `memories` + `memory_jobs`；重建 `global.md` + 推送 `memory:changed`；
- 记忆管理页「自动归档」开关（默认开启）；
- 验收：命中关键词的聊天轮次结束后自动出现 / 合并记忆；未命中零模型调用；同义偏好不会产生重复条目；手动与置顶记忆不被覆盖；失败不影响对话。

### P2 — 后续扩展与质量闭环

- 每日整理调度（03:00 / 启动补跑 / 一天一次）、跨条目去重合并 / 冲突归档 / 提重要度、保护手动与置顶、digest；
- 聊天「记住：…」前缀实时写入；
- 按需启用 `memory_ingestions` 水位线 / 空闲批量补抽；
- 记忆管理页来源筛选、`memory_jobs` 决策记录查看；`workflow` / `domain` 分类拆分、`memory_fts`；
- `CompleteOptions.model` 支持低成本模型配置。

### P3 — 扩展作用域与可选增强

- 员工记忆、项目记忆作用域（沿用 `scope_kind` / `scope_id` 与可见性矩阵，补 UI 与清理级联）；
- 内置记忆 Skill / MCP 工具，让 Agent 在会话中主动检索与提交候选记忆（写入仍走宿主持久化，不直接改文件）；
- `CompleteOptions.model` 支持 +「记忆整理模型」设置以降低成本；
- 记忆导入 / 导出、与知识库互相转化。

---

## 11. 验收清单

- [ ] v1 所有记忆均属于 `global` 作用域；`scope_kind` / `scope_id` 预留字段创建正确。
- [ ] 手动写入实时落库并重建 `global.md`；当前会话快照不因此变化，新会话立即生效。
- [ ] 每轮聊天结束先做关键词匹配：未命中不调模型、不读记忆、不写库。
- [ ] 命中后输入为本轮问答 + 上一轮问答（截断）；不分析整段会话历史。
- [ ] 自动归档先归纳候选记忆，再与同类型全部 active 记忆语义对比，输出 `add / update / merge / skip`；同义偏好不产生重复条目。
- [ ] `content_hash` 与唯一索引只做字面兜底；`update / merge` 后哈希正确更新。
- [ ] 自动归档不覆盖手动与置顶记忆；`targetId` 非法 / 跨作用域 / 低置信度被拒绝或降级。
- [ ] 自动归档输出经 `kind` 枚举、`content` 限长、敏感信息模式校验；不合规内容不入库。
- [ ] 注入段有预算上限、有冲突优先级声明、排序稳定；同一会话内快照字节级稳定。
- [ ] `global.md` 可从 DB 重建；提示词中只出现存在的文件路径；Agent 不能直接改 `global.md`。
- [ ] 删除会话保留记忆并保留来源标题快照；清空全部记忆清理 3 张表及所有快照文件。
- [ ] 记忆链路全部旁路：抽取 / 整理失败不影响聊天、工作流、自动化与用量账本。
- [ ] 七语言 i18n 键齐全；新增测试登记进 `npm test`；`npm run typecheck` 通过。
