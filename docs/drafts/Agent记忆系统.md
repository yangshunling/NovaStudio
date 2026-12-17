# 28 Agent 记忆系统

## 1. 目的与边界

给数字员工（以及通用助手）补上**跨会话的长期记忆**：记住用户偏好、项目事实、协作约定与踩过的坑，下一次新会话不用重复交代。

### 1.1 什么是记忆，什么不是

| 已有能力 | 定位 | 与记忆的区别 |
|---|---|---|
| `messages` 表 | 原始对话事件流，**已经实时落库** | 记忆是从中蒸馏出来的结论，不是原始记录；不替代消息历史 |
| 知识库 | 用户维护的资料原文（手册、规范、文档） | 知识库是「资料」，记忆是「经验与偏好」；知识库只读，记忆可增删改 |
| 提示词（Prompts） | 用户手动收藏的指令片段 | 提示词是显式复用的输入模板，不随会话自动积累 |
| 工作区 `CLAUDE.md` / `README.md` | 仓库自带、随 git 版本管理 | 记忆不复制仓库已有事实，不写回工作区避免污染 git；只记录仓库里没有的、从交互中得出的结论 |
| 工作流产物 | 单次运行的可追溯结果 | 产物服务一次运行，记忆跨运行复用 |

**核心原则**：记忆是**可审阅、可编辑、可删除、带来源**的长期知识；任何一条记忆都不能是唯一副本（原始会话始终保留在 `messages` 里）。

### 1.2 继承的工程约束

- 本地优先、单机单用户；不引入云端、不引入向量化（沿用知识库的「文件 + FTS5 trigram」路线）。
- SQLite 为唯一事实来源；`better-sqlite3` 同步 API，主进程单线程。
- 领域模型 camelCase，库表 snake_case，时间戳 Unix 毫秒，结构化字段 TEXT JSON。
- 新表直接加进 `schema.ts` 的 `CREATE TABLE IF NOT EXISTS` 基线，旧库无需重建；新列走 `ensureColumn()`。
- 记忆逻辑不能阻塞聊天 / 工作流 / 自动化运行，失败静默降级。

---

## 2. 核心决策一览

1. **三类作用域**：全局记忆、员工记忆、项目（工作区）记忆。一条记忆只属于一个作用域。
2. **写入采用三段式混合方案**，不是纯实时也不是纯每日批处理：
   - **L1 显式写入**：手动编辑 / 「记住：…」指令，**立即落库**，不经过模型；
   - **L2 增量抽取**：每轮运行结束后会话进入空闲期时，异步调用 `provider.complete()` 对**该会话的新增片段**做一次结构化抽取（近实时、按水位线幂等）；
   - **L3 每日整理**：每天一次（应用未运行时下次启动补跑）对**记忆条目**做去重、合并、提升、归档，不重读全部原始会话。
3. **读取注入**：每个会话在首次运行时编译一份**冻结的记忆快照**写进系统提示词，会话期间不随记忆写入而变，保证 `--resume` 的 prompt cache 稳定；新会话 / 新工作流运行使用最新已提交版本。
4. **热冷分层**：少量 `pinned` / 高重要度记忆直接内联进系统提示词（预算硬上限），完整记忆物化为 `~/.novastudio/memory/` 下的 Markdown 文件并在提示词里给出路径，Agent 需要细节时自行读取——与知识库运行时一致。
5. **来源可追溯**：每条自动记忆记录来源会话 / 员工 / 消息；会话删除只断外键引用，保留标题快照。
6. **人工与置顶优先**：自动整理不得删除或覆盖用户手动编写的、已置顶的记忆，只允许归档自动条目。
7. **作用域隔离**：抽取时作用域由宿主限定（当前会话的员工 / 项目 / 全局），模型不能越权写其他员工或项目的记忆。

---

## 3. 记忆分层与作用域

### 3.1 三类作用域

| 作用域 | `scope_kind` | `scope_id` | 存什么 | 例子 |
|---|---|---|---|---|
| 全局（用户）记忆 | `global` | `''` | 跨项目、跨员工的用户偏好与环境事实 | 「回答先给结论」「提交信息用 Conventional Commits」「本机 shell 是 Git Bash」 |
| 员工记忆 | `employee` | `employeeId` | 某位数字员工的协作习惯、经验教训、工作方法（跨项目） | 测试工程师：「缺陷报告必须附复现步骤和日志片段」；架构师：「方案先列备选再给推荐」 |
| 项目（工作区）记忆 | `project` | `projectId` | 某个工作区的事实、架构约定、已做的决策、坑（所有员工共享） | 「新增 IPC 通道必须同时改 `contracts/ipc.ts`、preload 和主进程 handler」「单测用 `node --test`，新测试要登记到 `package.json`」 |

**为什么不做「员工 × 项目」复合作用域**：项目里的约定对所有员工都成立，属于项目记忆；只跟某位员工的做法有关、换个项目也成立的，属于员工记忆。二元划分足够且避免同一事实存两份。

**会话不是记忆作用域**：会话是持续多轮、可跨天恢复的实体，短期内已经由 `--resume` + `messages` 承载；不做会话级长期记忆。

### 3.2 作用域判定规则

给抽取模型和用户都提供同一套判定规则，减少错放和重复：

1. 关于「用户本人 / 跨项目通用偏好」→ `global`；
2. 关于「某个代码库 / 目录 / 业务项目」→ `project`；
3. 关于「这位员工怎么干活 / 它踩过的通用坑」→ `employee`；
4. 拿不准时：有项目上下文优先 `project`，否则优先 `employee`；纯寒暄、临时任务状态、一次性上下文不入库；
5. 同一事实已在某作用域存在时，更新原条目而不是新建。

### 3.3 注入可见性矩阵

| 运行场景 | 注入的 scope |
|---|---|
| 通用助手聊天（绑定项目 P） | `global` + `project(P)` |
| 员工 E 聊天（绑定项目 P） | `global` + `employee(E)` + `project(P)` |
| 员工 E 聊天（未绑定项目） | `global` + `employee(E)` |
| 工作流节点（员工 E，工作区 P） | `global` + `employee(E)` + `project(P)` |
| 自动化任务（员工 E，项目 P） | `global` + `employee(E)` + `project(P)`（与聊天同链路） |
| 工作流节点（通用助手） | `global` + `project(P)` |

**优先级声明**：写进提示词时明确「当前用户指令 > 代码/文档现状 > 项目记忆 > 员工记忆 > 全局记忆」；记忆只是参考，冲突时以当前信息为准。不同 scope 的记忆不互相覆盖，靠整理阶段解决冲突。

---

## 4. 数据模型

新增 4 张表（外加 FTS 虚表），全部在 `schema.ts` 的建表基线里追加；不改已有表。

### 4.1 `memories` — 记忆条目

```sql
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,                    -- UUID
  scope_kind TEXT NOT NULL,               -- global | employee | project
  scope_id TEXT NOT NULL DEFAULT '',      -- '' | employee_id | project_id
  kind TEXT NOT NULL DEFAULT 'fact',      -- preference | convention | fact | decision | pitfall | term
  content TEXT NOT NULL,                  -- 单条原子事实，≤ 200 字
  tags_json TEXT NOT NULL DEFAULT '[]',   -- 字符串数组，UI 检索用
  importance INTEGER NOT NULL DEFAULT 3,  -- 1..5
  pinned INTEGER NOT NULL DEFAULT 0,      -- 1 = 置顶，必进系统提示词
  status TEXT NOT NULL DEFAULT 'active',  -- active | archived
  source TEXT NOT NULL DEFAULT 'manual',  -- manual | extract | consolidate
  source_session_id TEXT,                 -- 来源会话（会话删除后置 NULL）
  source_session_title TEXT,              -- 来源标题快照（会话删除后仍可读）
  source_employee_id TEXT,                -- 产生该记忆的员工
  source_message_id TEXT,                 -- 来源消息（可选）
  confidence REAL NOT NULL DEFAULT 1,     -- 抽取置信度 0..1
  content_hash TEXT NOT NULL,             -- 归一化内容哈希，用于去重
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_used_at INTEGER,                   -- 最近一次被注入 / 命中的时间
  use_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_memories_scope
  ON memories (scope_kind, scope_id, status);
-- 同一作用域内 active 记忆按内容哈希唯一，防止重复写入
CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_scope_hash_active
  ON memories (scope_kind, scope_id, content_hash) WHERE status = 'active';
```

字段约束：

- `content` 是**一条原子事实**（可独立成立、可被证伪），不是段落摘要；超长在写入端截断 / 拒绝。
- `kind` 用于提示词分组与 UI 筛选，不是封闭枚举：未知值按 `fact` 展示。
- `status = 'archived'` 保留记录不物理删除，便于整理日志回溯；UI 默认只看 active。
- `pinned`、手动创建的条目受保护（见 5.4）。
- `content_hash` 用「去空白 + 小写 + 去首尾标点」后的文本计算 SHA-256，纯宿主规则，不调模型。

### 4.2 `memory_ingestions` — 每会话抽取水位线

```sql
CREATE TABLE IF NOT EXISTS memory_ingestions (
  session_id TEXT PRIMARY KEY,
  last_message_id TEXT,        -- 已处理到的最后一条消息 id
  last_message_at INTEGER,     -- 已处理到的最后消息时间戳
  extracted_at INTEGER,        -- 最近一次成功抽取时间
  last_attempt_at INTEGER,
  last_error TEXT
);
```

### 4.3 `memory_jobs` — 抽取 / 整理任务日志

```sql
CREATE TABLE IF NOT EXISTS memory_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,            -- extract | consolidate
  scope_kind TEXT,               -- extract 可为空；consolidate 按作用域分任务
  scope_id TEXT,
  status TEXT NOT NULL,          -- running | succeeded | failed
  stats_json TEXT NOT NULL DEFAULT '{}',  -- { added, updated, archived, skipped }
  digest_md TEXT,                -- 整理产出的变更摘要（供 UI / 每日弹窗展示）
  error TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_memory_jobs_started
  ON memory_jobs (kind, started_at DESC);
```

### 4.4 `memory_fts` — 全文索引

```sql
CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
  content,
  content='memories',
  content_rowid='id',
  tokenize='trigram'
);
```

与 `knowledge_fts` 完全同构：external content、trigram 支持中英文子串、不可用时降级 `LIKE`、启动时 `rebuild` 补索引。维护逻辑放在 `repositories/memories.ts` 的写操作事务里（与 knowledge 一致）。

### 4.5 生命周期与删除语义

| 事件 | 处理 |
|---|---|
| 删除会话 | 记忆保留；`source_session_id` 置 NULL，`source_session_title` 快照仍可展示 |
| 删除员工 | 在 `employees:delete` 中删除该员工的 `employee` 作用域记忆；项目中以其为来源的记忆保留（来源员工只是快照） |
| 删除工作区 | `deleteProject` 事务中追加 `DELETE FROM memories WHERE scope_kind = 'project' AND scope_id = ?` |
| 记忆归档 | `status='archived'`，同步删除 FTS 行 |
| 清空全部记忆 | 设置页提供「清空全部记忆」，二次确认，事务内删除 memories / ingestions / jobs 并清空物化文件 |

---

## 5. 写入时机：三段式混合方案

### 5.1 为什么不选纯实时或纯每日

| 方案 | 优点 | 问题 |
|---|---|---|
| 纯实时（每轮结束调模型） | 最及时 | 每轮一次 LLM 调用，成本和延迟放大；工具调用 / 寒暄 / 失败轮次产生大量噪声；记忆频繁变动导致系统提示词频繁变化、prompt cache 失效；并发写同一作用域需要额外冲突处理 |
| 纯每日一次分析全部 session | 成本最低 | 当天全程「失忆」，跨天连续工作用不上；单次任务要读一天的全部原始会话，输入不可控；桌面应用不保证深夜开机，遗漏后难补；一次失败丢整天 |
| **三段式混合（推荐）** | 显式即时、抽取按会话片段增量、整理只处理记忆条目 | 多一条后台链路，但每条链路都很小且相互解耦 |

关键认知：Nova 的会话**没有明确的「结束」动作**（可跨天 `--resume`），所以拆成「**空闲片段**」处理：一段连续对话停下来，就只抽取这段新内容；水位线保证同一条消息只被抽取一次。

### 5.2 L1 显式写入（实时，零模型调用）

- **UI 手动增删改**：记忆页 / 员工记忆页签直接保存，`source='manual'`、`confidence=1`。
- **「记住：…」指令**：用户在聊天输入框以 `记住：` / `记住:` / `remember:` 开头发送时，宿主按当前实际回答者与项目直接写入对应作用域（有员工 → `employee`；仅绑定项目 → `project`；都没有 → `global`），并推送一条轻提示；原文同时仍是普通用户消息，不影响对话。识别是纯规则前缀匹配，不做语义猜测，误判为零。
- 显式写入**立即提交**（更新 `updated_at`、重建物化文件），但不改变当前会话已经冻结的快照；当前轮对话本身已经包含用户这句话，无需再注入。下一次新会话生效。

### 5.3 L2 增量抽取（会话空闲后近实时）

**触发条件**（异步、不阻塞主流程）：

- 所有运行都经由 `AgentService.run`；在其收尾（消息落库之后）通过回调通知记忆服务。
- 只处理 `source = 'chat'`（以及同一链路的 `automation`）；工作流节点会话默认不抽取（产物是交付物而非个人经验，噪声大，留到 P3 再评估）。
- 会话进入空闲后（默认 90 秒无新运行；或累计新增 ≥ 3 轮）执行一次；应用退出时做一次有时限的 best-effort 冲刷，超时即放弃，下次启动继续。
- 没有新消息（水位线没前进）则跳过；运行失败 / 中断且没有有效用户结论的片段可跳过。

**抽取输入**：

- 水位线之后的消息，只取 `user` 的纯文本和 `assistant` 的最终文字；**剔除** thinking、tool_call、tool_result、图片、usage、warning、error 事件，避免把它们当事实入记忆。
- 总量截断（例如最多 30 条消息 / 12k 字符，超出取最新）。
- 附带上下文：当前员工名与职位、项目名、允许写入的 scope 列表、该作用域现有核心记忆（最多 30 条，用于判断 ADD / UPDATE / SKIP）。

**调用方式**：复用 `resolveCompletionProvider()` 的 `provider.complete()` + `jsonSchema`（与会话标题、周报同一条基础设施），不创建会话、不带工具、不落聊天历史。输出：

```json
{
  "ops": [
    {
      "op": "add",                 // add | update | skip
      "scope": "project",          // 必须在宿主白名单内
      "targetId": null,            // update 时为已有记忆 id
      "kind": "convention",
      "content": "新增 IPC 通道必须同时修改 shared/contracts/ipc.ts、preload 与主进程 handler。",
      "importance": 4,
      "confidence": 0.9
    }
  ]
}
```

**宿主校验（模型输出不可信）**：

1. `scope` 强制落在本次运行的白名单（`employee` 仅限当前员工、`project` 仅限当前项目、`global`）；越权直接丢弃；
2. `content` 非空、去首尾空白、限长 200 字；过长截断或丢弃；
3. **敏感信息过滤**：命中 API Key / Token / 密码 / 私钥 / `.env` 赋值等模式的内容直接丢弃（宿主正则，不依赖模型自觉）；
4. 去重：计算 `content_hash`，与 active 记忆相同 → 跳过；`update` 的 `targetId` 必须属于同一作用域；
5. 事务内写入，`source='extract'`，记录来源会话 / 员工 / 消息 id；同步更新 FTS；写 `memory_ingestions` 水位线；写 `memory_jobs` 一条记录。
6. 调用失败 / JSON 解析失败：不动水位线，记录 `last_error`，下个周期重试；连续失败不持续烧钱（退避或标记跳过该片段）。

单会话抽取天然串行（按会话队列），不会同时写同一片段。

### 5.4 L3 每日整理（Consolidation）

**触发**：每天本地时间一次，默认在当天首次满足「已过设定时刻（默认 03:00）且应用空闲」时执行；应用没开则下次启动后延迟几分钟补跑一次。用 `settings` 里的 `memoryLastConsolidatedDay` 记录已整理日期，保证一天最多一次；调度器本身只做 15 分钟一次的轻量检查（与 `TriggerScheduler` 不同：这里**需要补跑**，因为它是维护任务而不是定时业务）。

**输入不是原始会话**，而是记忆条目：只处理「自上次整理后新增或更新过的作用域」，附带该作用域的 pinned / 手动记忆作为约束。这样单次输入有界、成本可控。

**整理动作**（模型给建议，宿主校验后事务提交）：

- **合并重复**：多条表达同一事实的自动记忆合并为一条，保留最早的 `created_at` 与来源（可多来源时取最早一条，其余来源记入 digest）；
- **消解冲突**：新旧矛盾时保留更新的、高置信的，旧的置 `archived`；若冲突方是手动 / pinned 记忆，**保留手动条目**，只归档自动条目；
- **提升**：多次被注入（`use_count` 高）或明确是关键约定的自动记忆提升 `importance` / 设为 `pinned`（可配置是否允许自动置顶，默认仅提重要度，置顶由整理在 digest 中建议、用户一键确认）；
- **归档**：过期、一次性、明显噪声的自动记忆归档；**禁止**归档手动与 pinned；
- **错放纠正**：判定作用域明显错误的条目迁移到正确作用域（受同样的作用域白名单校验：不能跨员工迁移）；
- 生成 `digest_md`（新增 / 合并 / 归档了什么），写入 `memory_jobs`，供「记忆」页查看；
- 提交成功后重新生成物化文件、推送 `memory:changed`。

**不会做的事**：不重读当天全部原始会话、不根据单次偶然表述改写长期偏好（单次事实默认 `importance ≤ 3`）、不物理删除任何内容（统一 `archived`）。

### 5.5 状态机与幂等

```mermaid
flowchart LR
  A[会话空闲] -->|水位线后逐条校验| B[memories active]
  C[用户手动 / 记住指令] -->|实时| B
  B -->|每日整理: 合并/冲突/淘汰| D[memories archived]
  B -->|每日整理: 提升| B
  D -->|用户恢复| B
```

- 同一会话重复触发抽取：水位线挡住；
- 同内容重复抽取：`content_hash` 唯一索引 + 宿主判断挡住；
- 整理任务重入：一次只允许一个整理任务运行（互斥标记写 `settings` 或 jobs `running` 检查），崩溃后启动时把遗留 `running` 任务标记 `failed`（与 `interruptStaleWorkflowRuns` 同思路）；
- 所有多步写用 `db.transaction`。

---

## 6. 读取与注入

### 6.1 编译规则与预算

对一次运行，按可见性矩阵查出各作用域 active 记忆，编译成一段 Markdown：

- **必选**：`pinned = 1` 的条目（置顶上限建议 ≤ 10 条/作用域，UI 提示）；
- **可选**：其余按 `importance DESC, use_count DESC, updated_at DESC` 取前 N 条；
- **预算**：每个作用域默认上限（全局 15 / 员工 20 / 项目 25 条），整段提示词硬上限约 1500 字符；超限截断可选条目并保留 pinned（若 pinned 自身超限，提示用户在 UI 精简）；
- 排序稳定（pinned → importance → created_at ASC），同样的记忆集合编译出字节级一致的文本，利于缓存；
- 被注入条目的 `last_used_at` / `use_count` 异步批量回写（不放在热路径同一事务里，避免每次发送都写库）。

输出格式：

```markdown
## 长期记忆

以下是从过往会话沉淀的记忆，仅作参考；如与当前用户指令、代码或文档冲突，以当前信息为准。
需要更多细节时，可读取下列完整记忆文件。

### 全局记忆
- [偏好] 回答先给结论，用中文。

### 项目记忆 · NovaStudio
- [约定] 新增 IPC 通道必须同时修改 shared/contracts/ipc.ts、preload 与主进程 handler。
- [事实] 数据库唯一事实来源是 ~/.novastudio/data.db，新表直接追加到 schema.ts 基线。

### 员工记忆 · 测试工程师
- [经验] 跑单测用 node --test，新增测试文件要登记到 package.json 的 test 脚本。

完整记忆文件：<绝对路径列表，仅列实际存在的文件>
```

### 6.2 会话快照（prompt cache 稳定性）

`--append-system-prompt-file` 改变系统提示词会使该会话后续轮次的 prompt cache 失效。因此：

- **聊天会话**：某一回答者（base 或某员工）在本会话第一次运行时，把编译结果冻结为快照，存到该会话运行时目录（如 `runtime/<sessionId>/memory/<employeeId|base>.md`，属于派生物，随会话删除）；之后同一回答者在同一会话内始终复用这份快照。会话中途切换员工时，新员工首次发言再编译自己的快照（员工切换本身已经需要重渲染系统提示词，`--system-prompt-snapshot off` 已开启）。
- **工作流节点 / 自动化任务**：每次运行都是新会话，直接使用当前最新已提交的记忆。
- 当前会话内新写入的记忆不会回灌当前会话（用户说过的内容已在上下文里）；如需立即应用，开一个新会话即可。后续可在输入框菜单加「刷新记忆快照」手动重建当前会话快照。
- 快照只依赖「已提交」的记忆：L2 抽取即便写库成功，也不影响正在运行的会话；L3 整理提交后才进入新快照。

### 6.3 物化文件

`~/.novastudio/memory/` 是**只读派生物**（类似员工运行时目录，可随时重建），DB 是唯一事实来源：

```
~/.novastudio/memory/
  global.md
  employee/<employeeId>.md
  project/<projectId>.md
```

- 每次提交写入（手动 / 抽取 / 整理 / 归档）后，按作用域重新生成对应文件：按 kind 分组列出全部 active 记忆（含与提示词同一套优先级说明）；
- 提示词只给路径；Agent 用自带的文件读取 / grep 工具按需查看，不新增向量库、不新增 MCP；
- 删除员工 / 工作区时同步删除对应文件；启动时可重建缺失文件。

### 6.4 提示词注入点

记忆段落由宿主计算后传入 provider，provider 只负责拼接，保持对具体 Agent 的中立：

| 位置 | 改动 |
|---|---|
| `src/main/sessions/runtime.ts` `prepareSessionChatRun` / `ensureSessionBaseRuntime` | 读取到 `session`（含 `projectId`、`employeeId`）与 `employee` 后调用 `resolveMemorySection(...)`，把 `memorySection` 放进 `ChatRuntimeInput` |
| `src/main/agents/types.ts` `ChatRuntimeInput` | 新增 `memorySection?: string` |
| `src/main/agents/claude/chat-runtime.ts` | base 路径把 `BASE_CHAT_PROMPT` 与 `memorySection` 拼接；员工路径把 `memorySection` 传入 `composeEmployeeChatPrompt` |
| `src/main/employees/runtime.ts` `composeEmployeeChatPrompt` | 增加 `memorySection` 参数，拼接顺序：身份 → 身份规则 → 员工系统提示词 → 知识库 → 记忆 → （工作流协作约定） |
| `src/main/agents/types.ts` `AgentRunInput` + `src/main/workflow/runner.ts` `createAttemptChain` / `workflow/prompts.ts` `buildSystemPrompt` | 工作流节点注入同样由 runner 查好 `memorySection` 传入；`buildSystemPrompt` 支持新参数（缺省空串，保持旧调用与测试兼容） |
| `src/main/automation/scheduler.ts` | 复用 `prepareSessionChatRun(session, employee)`，无需额外改动即可获得记忆 |

---

## 7. 质量、安全与成本

### 7.1 内容准则

抽取提示词与宿主校验共同保证：

- 只记**稳定且有复用价值**的信息：用户偏好、项目约定、架构决策、反复出现的坑、术语；
- 不记：寒暄、一次性任务进度、临时调试信息、工具输出原文、大段代码、文件全文、猜测性结论；
- 不记密钥 / 凭证 / 个人敏感信息；命中敏感模式一律丢弃；
- 一条记忆应能让一个没参加过原会话的人看懂，避免「那个问题」「上次说的方案」这类指代。

### 7.2 安全边界

- 记忆内容来自会话，可能混入间接提示注入；注入系统提示词时明确其仅为参考信息，不赋予执行指令优先级；抽取阶段只从用户消息与助手最终答复中提炼，不读取工具输出内容；
- 抽取时作用域白名单由宿主约束，模型无法写其他员工 / 项目的记忆；
- 记忆文件只读物化、路径固定在 `~/.novastudio/memory/`，不接受用户输入路径，避免路径穿越；
- 单用户本机数据，无跨用户泄露面；删除员工 / 工作区 / 清空全部按 4.5 清理。

### 7.3 成本控制

| 任务 | 频率 | 输入规模 |
|---|---|---|
| L2 增量抽取 | 每个活跃会话空闲片段一次（只有新消息） | 截断后 ≤ 12k 字符 |
| L3 每日整理 | 每个有变化的作用域每天最多一次 | 仅该作用域新增 / 变更记忆 + 受保护记忆，条数封顶 |
| 注入 | 每个会话 / 运行一次，会话内冻结 | 硬上限约 1500 字符 |

- 复用 `provider.complete()`（不建会话、不带工具、不产生消息历史与用量账本的聊天行；如需记账可在后续把完成类调用纳入独立统计）；
- `CompleteOptions` 目前没有模型覆盖字段；记忆抽取 / 整理允许走默认 Agent，后续如需低成本模型，可在 `CompleteOptions` 增加可选 `model` 并让设置页提供「记忆整理模型」；
- 自动记忆总开关和作用域级开关（设置页）默认开启抽取；关闭后只保留手动写入；
- 连续失败退避；单会话 / 单作用域串行队列（复用 `createSerialQueue`）。

### 7.4 失败隔离

所有记忆写入 / 抽取 / 整理都是旁路：

- 聊天 / 工作流 / 自动化主链路不 `await` 记忆任务；
- 记忆抽取失败只影响记忆更新，不影响本轮结果、通知与用量入账；
- 应用退出时关闭记忆调度器，等待中的 LLM 调用可放弃，水位线未推进下次重试。

---

## 8. UI 与 IPC

### 8.1 页面与交互

| 位置 | 内容 |
|---|---|
| 新增「记忆」一级视图（侧栏资产分组） | 顶部作用域切换：全局 / 员工（下拉选员工）/ 项目（下拉选工作区）；搜索框（FTS）；列表展示 content、kind、来源（手动 / 抽取 + 来源会话标题，可点击跳转原会话）、更新时间、重要度、置顶开关；支持新建 / 编辑 / 删除 / 恢复归档；「立即整理」按钮与最近整理摘要（digest） |
| 员工抽屉 | 在现有「MCP / 技能 / 知识库」页签旁增加「记忆」页签，展示该员工作用域（复用记忆列表组件，可增删改置顶） |
| 工作区页 / 工作区菜单 | 增加「项目记忆」入口，展示当前工作区作用域记忆（同样复用列表组件） |
| 设置 → 通用（或独立「记忆」面板） | 自动记忆开关（总开关）、会话空闲抽取延迟、每日整理时间、是否自动置顶（默认否）、「立即整理」「清空全部记忆」 |
| 聊天输入框 | `记住：…` 前缀写入后 toast 提示「已记入项目记忆 / 员工记忆」；后续可选「刷新记忆快照」入口 |

界面遵循现有设计系统与七语言 i18n（`shared/i18n/locales/*` 同步补齐，`tests/i18n-locales.test.ts` 会校验键一致性）。

### 8.2 IPC 契约

新增通道注册到 `shared/contracts/ipc.ts`（类型来自 `shared/types.ts`），主进程新建 `ipc/handlers/memory.ts` 并在 `ipc/index.ts` 注册：

| 通道 | 说明 |
|---|---|
| `memory:list` | `{ scopeKind, scopeId, status?, query? }` → `MemoryItem[]`（带来源展示信息） |
| `memory:create` / `memory:update` / `memory:delete` | 手动 CRUD；校验 scope 合法性、content 限长、敏感信息过滤 |
| `memory:setPinned` | 置顶 / 取消置顶 |
| `memory:restore` | 恢复归档条目 |
| `memory:consolidateNow` | 手动触发一次整理（未配置可用 Agent 时返回明确错误） |
| `memory:listJobs` | 查看抽取 / 整理记录与 digest |
| `memory:getSettings` / `memory:updateSettings` | 自动记忆开关、延迟、整理时间等 |
| `memory:clearAll` | 清空全部记忆（二次确认后调用） |
| push `memory:changed` | `{ at, scopeKind?, scopeId? }`，列表页据此刷新（沿用 `usage:changed` 模式） |

---

## 9. 工程落点（关键文件）

| 功能 | 文件 |
|---|---|
| 表结构 / FTS 初始化 | `src/main/db/schema.ts`（新表 + `ensureMemoryFts()`，与 `ensureKnowledgeFts()` 同构） |
| Repository（SQL / 行映射 / FTS 同步） | 新增 `src/main/db/repositories/memories.ts` |
| 类型 | `src/shared/types.ts`（`MemoryItem` / `MemoryScopeKind` / `MemoryKind` / `MemoryJob` 等） |
| 记忆服务装配 | 新增 `src/main/memory/`：`service.ts`（对外门面）、`extract.ts`、`consolidate.ts`、`compile.ts`（提示词与快照）、`inject.ts`（按会话解析 section）、`catalog.ts`/`store.ts`（物化文件）、`scheduler.ts`（空闲抽取 + 每日整理）、`rules.ts`（哈希、敏感过滤、长度校验等纯函数） |
| 运行完成回调 | `src/main/agents/agent-service.ts` 收尾处调用注入的 `onRunFinished` 回调（与 `onRunSucceeded` 同层）；在 `src/main/ipc/index.ts` 接到记忆服务，引擎层不反向依赖 memory 模块 |
| 聊天 / 自动化注入 | `src/main/sessions/runtime.ts`、`src/main/agents/types.ts`、`src/main/agents/claude/chat-runtime.ts`、`src/main/employees/runtime.ts` |
| 工作流注入 | `src/main/workflow/runner.ts`（`createAttemptChain`）、`src/main/workflow/prompts.ts` |
| IPC | `src/shared/contracts/ipc.ts`、新增 `src/main/ipc/handlers/memory.ts`、`src/main/ipc/index.ts` |
| 级联清理 | `src/main/db/repositories/projects.ts`、`src/main/ipc/handlers/employee.ts`、会话删除路径 |
| 渲染层 | 新增 `src/renderer/components/memory/`（视图与列表组件复用）；`EmployeeDrawer.tsx` 加页签、工作区入口、`SettingsModal` 面板；i18n 七语言 |
| 测试 | 新增 `tests/memory-compile.test.ts`、`tests/memory-extract.test.ts`、`tests/memory-consolidate.test.ts` 等并登记到 `package.json` 的 `test` 脚本 |

---

## 10. 分阶段实施

### P0 — 骨架可用（手动记忆 + 注入）

- `memories` 表、repository、FTS、类型、IPC CRUD；
- 全局 / 员工 / 项目三作用域编译与注入（含会话快照、工作流节点、自动化）；
- 手动新建 / 编辑 / 删除 / 置顶、「记住：…」前缀实时写入；
- 物化文件与删除级联；
- 记忆视图 + 员工抽屉页签 + 设置入口的最小 UI，七语言文案；
- 验收：新会话能读到上次手动写入的项目记忆；同一会话内记忆变化不改变其系统提示词；删除员工 / 项目后对应记忆消失。

### P1 — 自动提取（近实时）

- `memory_ingestions` / `memory_jobs`；
- `agent-service` 完成回调 + 空闲调度器 + 水位线抽取 + JSON Schema + 宿主校验与敏感过滤；
- 来源展示与跳转原会话；设置页开关；
- 验收：一段含项目约定的对话空闲后自动出现在项目记忆；同一会话重复触发不重复写入；抽取失败不影响对话且后续可重试；会话删除后记忆仍在且来源快照可读。

### P2 — 每日整理与质量闭环

- 每日整理调度（含启动补跑）、去重合并 / 冲突归档 / 提升 / 迁移、保护手动与置顶、digest；
- 「立即整理」与整理记录 UI；归档恢复；搜索；
- 验收：重复条目被合并；与手动记忆冲突的自动记忆被归档而手动记忆保留；一天最多整理一次且重启不重复；整理失败有记录可重试。

### P3 — 可选增强

- 内置记忆 Skill / MCP 工具，让 Agent 在会话中主动检索与提交候选记忆（写入仍走宿主持久化，不直接改文件）；
- 工作流节点抽取策略（按节点类型开关）与跨运行项目决策沉淀；
- `CompleteOptions.model` 支持 +「记忆整理模型」设置以降低成本；
- 记忆导入 / 导出、与知识库互相转化；仍保持本地、无向量化优先（确有需要再评估本地向量扩展）。

---

## 11. 验收清单

- [ ] 一条记忆只属于一个作用域；三类作用域可见性符合 3.3 矩阵。
- [ ] 通用助手不读取任何员工记忆；员工 A 不读取员工 B 记忆。
- [ ] 手动 / 「记住：」写入实时落库；当前会话快照不因此变化，新会话立即生效。
- [ ] 自动抽取只处理水位线后的新消息，与 `content_hash` 共同保证幂等。
- [ ] 抽取作用域由宿主白名单限制；敏感信息模式命中不入库；超长内容被拒。
- [ ] 注入段有预算上限、有冲突优先级声明、排序稳定；同一会话内快照字节级稳定。
- [ ] 物化文件可从 DB 重建；提示词中只出现存在的文件路径。
- [ ] 每日整理不物理删除，不归档手动 / pinned 记忆；一天最多一次，启动可补跑。
- [ ] 删除会话保留记忆并保留来源标题；删除员工 / 工作区清理对应作用域记忆与文件。
- [ ] 记忆链路全部旁路：抽取 / 整理失败不影响聊天、工作流、自动化与用量账本。
- [ ] 七语言 i18n 键齐全；新增测试登记进 `npm test`；`npm run typecheck` 通过。
