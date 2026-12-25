# 21 Agent 记忆系统

## 1. 目的与边界

给数字员工（以及通用助手）补上**跨会话的长期记忆**：记住用户偏好、协作约定、经验教训，下一次新会话不用重复交代。

### 1.1 本期范围（全局 / 项目 / 员工三类作用域）

- **三类作用域均已实现**：
  - **全局记忆（`global`）**：跨项目、跨员工、关于「用户本人」以及「用户希望所有回答者怎么与自己协作」的稳定偏好；
  - **项目记忆（`project`，UI 上称「项目记忆」/ 按工作区归属）**：只对某个工作区（`projects` 行）成立的事实、约定、技术决策、踩坑、术语与项目专属产出规范；
  - **员工记忆（`employee`）**：只对某位数字员工角色成立的工作约定、偏好、踩坑与角色事实。
- 三类作用域复用同一套 `memories` 数据模型与存储链路，通过 `scope_kind` / `scope_id` 隔离；分类白名单、注入预算、物化文件路径与快照路径均按作用域独立配置。
- 全局记忆不存项目事实、不存任务状态、不存密钥，也不存只对某位员工或某个项目成立的要求；项目记忆不存跨项目通用偏好；员工记忆不存用户个人偏好与项目专属知识。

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
- 结构变更走 `src/main/db/migrations/` 的有序增量迁移：记忆 3 张表由 `002-memory.ts` 创建，旧库原地升级、无需重建，不改已发布迁移；后续新列同样追加新迁移。当前 `MIGRATIONS` 已增至 9 个迁移（`001` ～ `009-group-charter`），其余迁移与记忆无关。
- 记忆逻辑不能阻塞聊天 / 工作流 / Issues运行，失败静默降级。

### 1.4 存储总览

| 层 | 位置 | 角色 | 谁写 |
|---|---|---|---|
| **主存储（事实来源）** | `~/.novastudio/data.db`：`memories` / `memory_ingestions` / `memory_jobs` | 所有记忆条目、抽取水位线、任务与整理记录 | 主进程唯一写入 |
| **可读视图（派生）** | `~/.novastudio/memory/global.md`、`~/.novastudio/memory/project/<projectId>.md`、`~/.novastudio/memory/employee/<employeeId>.md` | 各作用域全量 active 记忆按分类分组的 Markdown | 事务提交后由 DB 重建，可随时删除重建 |
| **会话注入快照（派生缓存）** | `~/.novastudio/runtime/<sessionId>/memory/global.md`、`memory/project/<projectId>.md`、`memory/employee/<employeeId>.md` | 某会话首次运行时按作用域分别冻结的提示词片段，保证 prompt cache 稳定 | 运行时生成，随会话删除；可由「刷新快照」清空重建 |

---

## 2. 核心决策一览

1. **三类作用域均已实现**：`global`（`scope_id=''`）、`project`（`projects.id`）、`employee`（`digital_employees.id`），各自有独立的分类白名单（全局 6+1、项目 6+1、员工 4+1）。
2. **全局记忆按 6+1 个分类组织**：`identity` / `communication` / `collaboration` / `feedback` / `output` / `environment` / `other`；项目记忆按 `convention / output / decision / pitfall / fact / term / other`，员工记忆按 `preference / convention / pitfall / fact / other` 组织；这组分类同时是抽取模型的「偏好分析维度 checklist」。
3. **写入采用「手动 + 每轮关键词触发的自动归档」极简方案**：
   - **L1 手动写入**：记忆管理页手动增删改 / 置顶，可选保存到全局 / 项目 / 员工作用域，**立即落库**，不调模型；聊天「记住：…」前缀仍为后续可选项；
   - **L2 自动归档**：每轮「聊天」或「团队群聊」运行结束，先对**本轮用户消息**做关键词匹配（关键词按 7 种界面语言维护，匹配前剥离代码块 / 行内代码）；**命中才**继续，并受**同一会话 60 秒冷却**限制；通过后调用一次 `provider.complete()` 归纳一组「本轮 + 上一轮」问答，模型显式给出候选作用域，并分别与全局 / 当前项目 / 当前员工作用域的已有 active 记忆做语义对比，输出 `add / update / merge / skip`；未命中或冷却中什么都不做；
   - 自动归档当前**始终开启**：代码中没有 `memoryEnabled` 开关判断，记忆页也没有自动归档开关；
   - 不做空闲调度、水位线、周期扫描与每日整理（表结构保留，留待后续按需启用）。
4. **DB 为准 + Markdown 派生**：SQLite 是唯一事实来源；各作用域物化 `.md` 文件是只读派生物，Agent 不允许直接编辑，手动修改必须走 UI → IPC。
5. **读取注入用会话快照**：每个会话首次运行时按作用域分别编译冻结的记忆快照并写进系统提示词，会话期间不随记忆写入而变，保证 `--resume` 的 prompt cache 稳定；新会话 / 新工作流运行使用最新已提交版本；记忆页提供「刷新快照」主动清除全部会话快照，让已开始的会话下一轮重新编译。
6. **多作用域独立预算 + 优先级拼接**：注入顺序固定为 **项目记忆 > 员工记忆 > 全局记忆**，三类作用域各有独立的条数 / 字符预算与独立快照文件，互不挤占。
7. **热冷分层**：每个作用域中 `pinned` 记忆必选内联进系统提示词，非置顶条目受条数与字符预算控制；完整列表通过各作用域物化文件给出路径，Agent 需要细节时自行读取。
8. **来源可追溯**：每条自动记忆记录来源会话 / 消息 / 来源员工；保留会话标题快照；删除会话 / 清空群历史 / 删除团队群 / 删除工作区时会断开来源会话引用并清理水位线（见 4.4）。
9. **人工与置顶优先**：自动归档的 `update / merge` 不得覆盖用户手动编写（`source='manual'`）或已置顶（`pinned=1`）的记忆，命中时跳过；归档流程也不物理删除条目。
10. **跨作用域哈希去重**：同一次归档中三个作用域共用一份「本批已计划写入的内容哈希」，并互查其它作用域已有 active 记忆的同哈希条目，避免同一句话被重复写入多个作用域。
11. **模型输出不可信**：所有抽取 / 整理建议都经宿主校验（作用域归一与可用性、分类、长度、敏感信息、目标条目、跨作用域哈希、保护规则）后才在事务内提交；绑定工作区时还会把明确提到当前项目名 / 目录名的 `global add` 兜底改判为 `project`（reroute）。
12. **作用域生命周期级联**：删除员工清理该员工作用域数据与物化文件；删除工作区清理项目作用域数据与物化文件；全局记忆不随项目 / 员工删除而清理。

---

## 3. 记忆分类与作用域

### 3.1 全局记忆分类（6+1）

| `kind` | 分类 | 记什么 | 典型例子 | 不该放这里的 |
|---|---|---|---|---|
| `identity` | 身份与背景 | 怎么称呼用户、职业/领域背景、专业水平 | 「称呼我 YS」「在金融证券行业做研发，熟悉 AML 业务」「有 10 年经验，不用科普基础概念」 | 敏感个人信息（证件、健康、政治宗教等）不记 |
| `communication` | 沟通与表达偏好 | 语言、语气、篇幅、结构、格式、术语偏好 | 「用中文回答，先给结论再给依据」「少用寒暄，直接说重点」「解释方案时给对比表格」「中英文术语保留英文原词」 | 只针对某份文档的格式要求 → `output` |
| `collaboration` | 协作方式与自主边界 | 何时直接动手、何时先确认；歧义怎么处理；进度汇报方式 | 「需求有歧义先列问题再动手」「改代码前先给方案，我确认后再改」「不要每步都问我，关键决策点再确认」「长任务分阶段汇报」 | 权限模式、模型选择这类是**设置**，不是记忆 |
| `feedback` | 纠偏与红线（价值最高） | 用户纠正过的做法、反复强调的质量要求、明确禁止项 | 「结论要有证据，不许编造」「不要主动删文件」「改完必须自己跑测试」「不要写多余注释」 | 一次性的「这次先这样」不是红线 |
| `output` | 产出与规范偏好 | 文档/报告/代码/提交信息的默认风格与模板习惯（跨项目通用） | 「提交信息用 Conventional Commits」「文档用 Markdown，带目录」「代码命名用 camelCase」「交付物要附改动文件清单」 | 某项目的目录约定、构建命令、项目专属产出规范 → 项目记忆 |
| `environment` | 环境与工具默认值 | 操作系统/Shell、常用语言、包管理/命令习惯、跨项目通用工具 | 「本机是 Windows + Git Bash」「Python 脚本用 uv 管理」「日常用 Node 22」「SQL 优先写标准写法」 | 仓库专属命令、项目框架 → 项目记忆 |
| `other` | 其他 | 兜底；无法归入以上分类但确属稳定通用偏好的条目 | — | 优先归入 6 类，不滥用兜底 |

> 这 6+1 类同时是抽取提示词里的逐项检查维度：先问「该维度有没有直接证据」，没有就不输出，防止漏抽和乱抽。`workflow` / `domain` 分类拆分仍未实现。

### 3.2 项目记忆分类（6+1）

| `kind` | 分类 | 记什么 |
|---|---|---|
| `convention` | 项目约定（物化 / 提示词标题「项目约定」） | 以后写代码 / 写文档 / 协作时要长期遵守的规则与习惯：分支策略、目录放置、命名、组件复用、错误处理、测试与提交规范 |
| `output` | 产出规范 | 本项目交付物（视频、演示、文档、设计稿等）长期稳定的形式、风格与呈现要求，包括被本项目专属任务场景限定的要求（如做宣传片时用动画讲清功能、不堆截图） |
| `decision` | 技术决策 | 长期影响开发方式的技术选型或架构决定及原因；不记单次功能的设计结论或页面交互方案 |
| `pitfall` | 踩坑与注意 | 容易反复踩到的错误、禁区、已知陷阱与规避方法 |
| `fact` | 项目事实 | 稳定且无法从代码 / README / CLAUDE.md 直接看出的模块职责、入口、外部依赖或数据流 |
| `term` | 领域术语 | 业务词在本项目中的含义与对应模块 |
| `other` | 其他 | 无法归入以上分类、但属于本项目长期稳定可复用的规则或知识 |

### 3.3 员工记忆分类（4+1）

| `kind` | 分类（UI 文案） | 记什么 |
|---|---|---|
| `preference` | 偏好 | 该员工做事时稳定遵循的偏好 |
| `convention` | 工作约定 | 该员工角色固定的做事规范（报告格式、步骤、输出要求等） |
| `pitfall` | 踩坑与注意 | 该员工容易出错的点与避免方式 |
| `fact` | 角色事实 | 该员工的职责范围、能力边界与固定背景 |
| `other` | 其他 | 无法归入以上分类、但属于该员工长期稳定可复用的规则或偏好 |

> `MEMORY_KINDS_BY_SCOPE`（`src/shared/memory.ts`）是唯一的作用域分类注册表；`validateMemoryDraft` 与仓储行映射会把不合法 `kind` 归一为 `other`。自动归档的 `add` 对模型显式给出的非法分类更严格：直接跳过而不是静默归为 `other`。

### 3.4 作用域判定规则

抽取模型与用户共用同一套过滤规则：

1. **主体检验**：这句话要求的是谁 / 对什么范围成立？
   - 对所有回答者、所有项目、所有任务类型成立 → `global`；
   - 只对当前数字员工这个角色成立（固定做事规范、输出格式、职责边界）→ `employee`；注意用户对当前员工提出的称呼、语气等通用偏好仍属于 `global`；
   - 只对当前项目 / 工作区成立（本仓库目录约定、技术决策、踩坑、术语、本项目产出规范，或任务场景限定属于当前项目范围）→ `project`。
2. **换项目检验**：换一个完全无关的项目，这条还成立吗？不成立则是项目记忆；但带任务场景限定（如「做宣传片时」「写公众号文章时」）且该场景属于当前项目时归 `project`，不要因为「别的项目也可能做同类任务」就判为 `global`。
3. **稳定性检验**：下一次、下个月的会话里还成立吗？一次性的临时要求（「这次先简略点」「先别改文件」「这次宣传片最好不要用截图」）不入库。
4. **可复用判定**：只有「下一个新会话里做新任务、写新代码 / 文档、或与人协作时，会再次被当作约束或默认做法来遵守」的规则 / 偏好 / 约定才值得记录；功能描述、页面按钮文案、业务流程与协议细节、本次代码改动、实现方案都不记。
5. **不记清单**：
   - 密钥 / Token / 密码 / 账号、敏感个人信息；
   - 一次性的任务上下文、临时状态、待办；
   - 能从仓库代码、README、`CLAUDE.md` 或工具配置（eslint/prettier）推导出来的规则；
   - 员工人设 / 系统提示词内容（员工记忆也不重复记录）；
   - 助手自己说的话 / 总结的设计方案；
   - 仅凭一次模糊表述猜出来的性格或能力判断。

### 3.5 程序分析偏好的信号

抽取时不是逐条消息找偏好，而是识别以下证据后归纳成一条原子事实 / 偏好：

| 信号 | 识别方式 | 典型归属 |
|---|---|---|
| **显式声明** | 用户说「我是…」「以后都用…」「我习惯…」 | `identity` / `communication` / `environment` / 员工 `preference` |
| **明确指令 / 禁令** | 「不要…」「必须…」「记得…」 | `feedback` / `collaboration` / `output` / 项目 `convention` |
| **纠偏** | 助手做了 A，用户改成 B（尤其反复出现） | 归纳成一条红线，归 `feedback` / 项目 `pitfall` |
| **确认** | 用户对某种做法明确肯定（「对，就这样」「以后按这个格式」） | 对应偏好，置信度可略低 |
| **环境陈述** | 用户提到系统、工具、路径、语言版本（且不绑定某项目） | `environment` / 项目 `fact` |
| **项目 / 角色事实** | 说明某模块职责、入口、领域术语、员工职责边界 | 项目 `fact` / `term`，员工 `fact` |
| **「记住：…」** | 规划中的宿主前缀规则（当前未实现，见 5.8） | 未来直接写入，不经过抽取模型 |

### 3.6 注入可见性与优先级

当前实现按会话绑定关系与当前回答者动态拼接：

| 运行场景 | 注入的 scope（按拼接顺序） |
|---|---|
| 通用助手聊天（未绑定工作区） | `global` |
| 通用助手聊天（已绑定工作区） | `project` > `global` |
| 团队群聊成员（数字员工） | `project`（会话绑定了工作区时）> `employee` > `global` |
| 团队群聊协调者（通用助手） | `project`（会话绑定了工作区时）> `global` |
| 工作流节点（通用助手节点） | `project`（节点所属工作区）> `global` |
| 工作流节点（数字员工节点） | `project`（节点所属工作区）> `employee`（节点员工）> `global` |
| Issues（未指定员工） | `project`（任务绑定工作区时）> `global` |
| Issues（指定员工） | `project`（任务绑定工作区时）> `employee`（任务员工）> `global` |

**优先级声明**：写进提示词时明确「当前用户指令 > 代码/文档现状 > 项目记忆 > 员工记忆 > 全局记忆」；项目记忆段落写明「与当前用户指令或代码/文档现状冲突时，以当前信息为准；如与下方全局偏好冲突，以项目记忆为准」，员工记忆段落写明「与当前用户指令或代码/文档现状冲突时，以当前信息为准；如与下方全局偏好冲突，以员工记忆为准」，全局记忆段落写明「与当前用户指令或项目文件冲突时，以当前信息为准」。

---

## 4. 数据模型

记忆 3 张表由 `src/main/db/migrations/002-memory.ts` 创建并注册到 `MIGRATIONS`；不改已有表。当前迁移版本为 9（新增 003 ～ 009 均与记忆无关）。**不建 `memory_fts`**：记忆条目量级是每条作用域几十条；UI 在渲染层对已加载列表做 `content` 小写子串筛选，仓储 `listMemoriesAcrossScopes` 也支持 `instr(lower(content), lower(?)) > 0` 过滤。等条目数变大再加 FTS。

### 4.1 `memories` — 记忆条目

```sql
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,                       -- UUID
  scope_kind TEXT NOT NULL DEFAULT 'global', -- global | employee | project
  scope_id TEXT NOT NULL DEFAULT '',         -- 全局为 ''；员工/项目为对应 id
  kind TEXT NOT NULL DEFAULT 'other',        -- 按作用域分类，见 3.1 ~ 3.3
  content TEXT NOT NULL,                     -- 单条原子事实/偏好，≤ 200 字
  importance INTEGER NOT NULL DEFAULT 3,     -- 1..5
  pinned INTEGER NOT NULL DEFAULT 0,         -- 1 = 置顶，必进系统提示词
  status TEXT NOT NULL DEFAULT 'active',     -- active | archived（archived 预留）
  source TEXT NOT NULL DEFAULT 'manual',     -- manual | extract | consolidate（consolidate 预留）
  source_session_id TEXT,                    -- 来源会话（不建外键；删除会话时置 NULL）
  source_session_title TEXT,                 -- 来源标题快照，会话删了也能展示
  source_message_id TEXT,                    -- 来源消息（可选）
  source_employee_id TEXT,                   -- 产生该记忆的当前回答者员工；通用助手为 NULL
  confidence REAL NOT NULL DEFAULT 1,        -- 0..1
  content_hash TEXT NOT NULL,                -- 归一化内容哈希（去空白、转小写、去首尾标点后 SHA-256）
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_used_at INTEGER,                      -- 最近一次被编译进快照的时间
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

**作用域与约束**：

- `scope_kind` 取值统一为 `global` | `employee` | `project`；用 `project` 对齐现有 `projects` 表与 `sessions.project_id`（UI 上叫「工作区」不影响库表命名）。`scope_id`：全局固定 `''`，员工为 `digital_employees.id`，工作区为 `projects.id`。
- **不在 DB 上对 `scope_kind` / `kind` 加 `CHECK` 约束**：SQLite 修改 CHECK 需要重建表；枚举值统一由应用层按作用域注册表校验（`MEMORY_KINDS_BY_SCOPE`），新增作用域或分类只改应用层。
- 唯一索引已包含 `(scope_kind, scope_id)`，同一内容在不同作用域互不冲突；重复写入由应用层校验 + 数据库唯一索引双重兜底（归档内部另有跨作用域哈希检查，见 5.6）。
- 不建外键（作用域是多态引用，且现有 `sessions.project_id` / `sessions.employee_id` 也不建外键），删除清理由业务层固定的清理钩子负责，见 4.4。

字段约束：

- `content` 是**一条原子偏好或事实**（可独立成立、可被证伪），不是段落摘要；超长在写入端截断 / 拒绝。
- `kind` 用于提示词分组与 UI 筛选，不是封闭枚举：未知值按 `other` 归一 / 展示。
- `status = 'archived'` 仅作为预留字段：当前没有归档入口、归档列表切换或恢复接口；仓储查询固定 `status = 'active'`，UI 只能看到 active 条目，删除为物理删除。后续实现每日整理归档时再启用。
- `source = 'consolidate'` 与 UI 文案「每日整理」当前仅预留，没有代码写入该值；自动归档写入 `extract`，手动写入 `manual`。
- `pinned`、手动创建的条目受保护（见 5.6）。
- `content_hash` 是纯宿主规则，不调模型。

一条真实记录的形态：

```
id:           "d6c1…"
scope_kind:   "project"
scope_id:     "proj-…"
kind:         "convention"
content:      "已发布的数据库迁移文件不可修改，需追加新文件"
importance:   4
pinned:       0
status:       "active"
source:       "extract"
source_session_id:    "…"    source_session_title: "整理迁移规则口径"
source_employee_id:   null
confidence:   0.92
content_hash: "…"
created_at / updated_at: 毫秒时间戳
```

### 4.2 `memory_ingestions` — 每会话抽取水位线（预留）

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

- **主键为 `(session_id, scope_kind, scope_id)`**：后续新增空闲批量抽取时可按作用域分别记录水位线，不需要重建表。
- 水位线用 `last_message_id` + `last_message_at` 而非 `messages.rowid`：`messages` 是 TEXT 主键，rowid 是隐式列，`VACUUM` 可能重排；读取顺序仍是 `ORDER BY timestamp ASC, rowid ASC`。
- **当前极简自动归档不使用本表读写水位线**（每轮只取本轮 + 上一轮问答，无状态）；仅在删除会话 / 清空群历史 / 删除团队群 / 删除工作区 / 删除员工 / 删除项目记忆作用域时清理对应行（见 4.4）。

### 4.3 `memory_jobs` — 抽取 / 整理任务日志

```sql
CREATE TABLE IF NOT EXISTS memory_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                        -- extract | consolidate（consolidate 预留）
  scope_kind TEXT NOT NULL DEFAULT 'global', -- 任务所属作用域
  scope_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,                      -- running | succeeded | failed
  stats_json TEXT NOT NULL DEFAULT '{}',     -- 当前自动归档写 { added, updated, merged, skipped }
  digest_md TEXT,                            -- 整理产出的变更摘要（供排查）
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

- 可观测：每次自动归档按涉及的作用域分别写入 `extract` 成功 job（全局必有，项目 / 员工仅当对应作用域存在且提交前仍存活；失败同样按涉及作用域各写一条 `failed`），`stats_json` 与 `digest_md` 记录本次决策（目前无 UI 展示，仅落库）。
- 整理互斥：`consolidate` 按作用域由部分唯一索引保证同时只有一个 `running`；该索引为后续每日整理预留，**当前启动时没有清理遗留 `running` 任务的逻辑**（归档只写终态 `succeeded` / `failed`）。

### 4.4 生命周期与删除语义

| 事件 | 实际处理 |
|---|---|
| 删除会话（`session:deleteMany`） | 事务内 `deleteSession` + `detachSessionSource([id])` + `clearIngestionsForSession(id)`，随后 `removeSessionRuntime(id)` 删除整个 `runtime/<sessionId>/`（含该会话全部作用域记忆快照）；`memories` 保留，`source_session_id` 置 NULL，来源标题快照 `source_session_title` 保留 |
| 清空团队群聊历史（`clearGroupHistory`） | 保留群与成员，清空消息并断开会话来源引用、清理水位线（`detachSessionSource` + `clearIngestionsForSession`）；记忆本身保留 |
| 删除团队群（`deleteGroupWorkspace`） | 释放会话运行后事务内删群、删会话并断开来源引用、清理水位线，随后 `removeSessionRuntime` 清理运行时（含记忆快照）；记忆保留 |
| 删除工作区（`deleteWorkspaceData`） | 先删其工作流及各工作流会话（只删会话行与运行时，不额外处理记忆）；再释放运行、删群、`deleteProject`（会话级联删除）；对剩余项目会话调用 `detachSessionSource` + `clearIngestionsForSession`；**删除项目作用域记忆数据**（`deleteMemoryScopeData` 清理 `memories` / `memory_jobs` / `memory_ingestions` 中 `scope_kind='project' AND scope_id=?`）并删除物化文件 `memory/project/<id>.md`；逐会话清理运行时目录；全局 / 员工记忆不受影响 |
| 删除员工（`employees:delete`） | 运行 / 工作流引用守卫通过后，从群组移出员工、删除员工行；**删除员工作用域记忆数据**（`deleteMemoryScopeData`）并删除物化文件 `memory/employee/<id>.md`；清理员工运行时；全局 / 项目记忆不受影响。注意全局 / 项目记忆上的 `source_employee_id` 历史值不做置空 |
| 删除工作流 / 单次运行（`deleteWorkflowData` / `deleteRunData`） | 删除工作流会话行并移除运行时目录（含快照）；**不额外断开这些会话上的记忆来源引用**，来源标题快照仍可展示 |
| 刷新快照（`memory:refreshSnapshots`） | 遍历 `RUNTIME_ROOT` 下所有带 `memory/` 子目录的会话并删除该目录，返回被清理的会话数；这些会话下一轮运行时按最新已提交记忆重新编译冻结快照 |
| 记忆归档（预留） | 表结构支持 `status='archived'`，但当前没有写入 archived 的流程，也没有 UI 恢复入口 |
| 清空全部记忆（未实现） | 没有「清空全部记忆」的仓储 helper（原始设计中的 `clearAllMemoryData` 已不存在），也没有 IPC / 设置页 / 记忆页入口 |
| 关闭自动记忆（未实现） | 自动归档没有开关；命中关键词即触发归档（仅受会话冷却约束） |

> 清理能力封装在 `repositories/memories.ts` 与 `memory/store.ts` / `memory/inject.ts`：`deleteMemoryScopeData(ctx, scope)`（事务删除该作用域的 `memories` / `memory_jobs` / `memory_ingestions`）、`clearIngestionsForSession(ctx, sessionId)`、`detachSessionSource(ctx, sessionIds)`、`removeScopeMemoryFile(scope)`（`memory/store.ts`）、`clearAllMemorySnapshots()` / `removeSessionMemorySnapshot(sessionId)`（`memory/inject.ts`）。除「清空全部记忆」外均已接入上述业务删除路径。

### 4.5 设置键（`settings` 表）

当前记忆相关代码**不读写任何 `memory*` 设置键**（自动归档不可关闭，无空闲调度 / 每日整理）：

| 键 | 默认值 | 含义 | 状态 |
|---|---|---|---|
| `defaultCwd`（已有通用键） | 无 | 自动归档调用 `complete()` 时，若会话 `cwd` 为空或已不存在则回退该设置；仍为空时回退用户主目录 `homedir()` | 当前使用 |
| `defaultAgent`（已有通用键） | 无 | `resolveCompletionProvider("自动归档记忆")` 优先使用该 Agent，否则取首个支持 `complete` 的 provider | 间接使用 |
| `memoryEnabled` | — | 原设计为自动归档总开关；当前代码不读写，无 UI 开关 | 未读写（已移除） |
| `memoryIdleSeconds` | `'90'` | 会话空闲多久触发批量抽取 | 预留（未读写） |
| `memoryConsolidateTime` | `'03:00'` | 每日整理时刻 | 预留（未读写） |
| `memoryLastConsolidatedDay` | 无 | 上次整理日期 `YYYY-MM-DD` | 预留（未读写） |

---

## 5. 写入时机：手动 + 关键词触发的自动归档

### 5.1 为什么采用极简方案

早期评估过「空闲调度 + 水位线 + 每日整理」的三段式方案，功能完整但实现链路重。当前维持一条最短链路：

- **不做**空闲计时器、积压上限、周期扫描、启动补跑、水位线推进、每日整理；
- **只做一件事**：每轮聊天 / 群聊结束 → 关键词匹配 + 会话冷却 → 命中则一次归纳（可同时产出全局 / 项目 / 员工候选）并做语义去重 → 写库；
- 好处：实现简单、成本可控（普通问答轮完全不调模型、连最近两轮消息都不读）、确定性强、失败不影响对话；
- 代价：未命中关键词的偏好会漏抽（可在记忆管理页手动补）；跨轮语义合并靠每轮与各作用域同类全量记忆比对解决。

### 5.2 触发总览

| 链路 | 触发时机 | 是否调模型 | 处理对象 |
|---|---|---|---|
| **L1 手动写入**（已实现） | 记忆管理页新建 / 编辑 / 删除 / 置顶，可指定全局 / 项目 / 员工作用域 | 否 | 用户输入直接入库 |
| **L2 自动归档**（已实现） | 每轮「聊天 / 团队群聊」运行成功结束 → **关键词命中且不在 60 秒冷却内** | 是，一次 `complete()`，按作用域分别落库 | 本轮问答 + 上一轮问答（截断）+ 各作用域已有 active 记忆 |
| **L3 每日整理**（未实现，后续扩展） | — | — | — |

```mermaid
flowchart LR
  A[聊天 / 群聊每轮结束] --> B{source 为 chat / group?}
  B -->|否| Z[什么都不做]
  B -->|是| K{本轮用户消息<br/>关键词命中?}
  K -->|未命中| Z
  K -->|命中| CD{会话 60s 冷却内?}
  CD -->|是| Z
  CD -->|否| S[推送 memory:archiveStatus<br/>building=true, activeSessions]
  S --> C[取本轮问答 + 上一轮问答<br/>截断；读取全局/项目/员工已有记忆]
  C --> D[complete() 一次归纳<br/>每个 op 带 scope]
  D --> E[宿主解析与校验<br/>作用域解析/reroute · 跨作用域哈希去重<br/>手动/置顶保护 · 长度 · 敏感 · targetId]
  E --> F[事务写入各作用域 memories<br/>+ 各作用域 memory_jobs]
  F --> G[有变更的作用域分别重建物化文件<br/>任一侧有变更则推送 memory:changed]
  G --> H[推送 memory:archiveStatus<br/>building=false / 更新 activeSessions]
```

### 5.3 关键词匹配（前置门禁）与会话冷却

- **匹配对象**：本轮用户消息的纯文本（所有 `text` 事件拼接，不含助手回复）；匹配前先剥离代码块（```）与行内代码（`` `…` ``），再统一转小写做子串包含匹配（`matchMemoryTrigger`），不调模型、零成本；多字词优先，避免「别」这类单字误伤「特别 / 区别」。只收录明确长期偏好 / 纠偏 / 记忆指令信号，**不收录**「默认 / 必须 / 不能 / 总是 / 通常 / always / must / prefer / avoid / never / 改成 / 改用 / 优先 / i want you to」等高频泛词或普通请求句式，降低误触发。
- **匹配失败直接返回**：不读最近消息、不读记忆、不调模型、不写库、不推送构建状态。
- **词表**：`src/shared/memory-archive.ts` 的 `MEMORY_TRIGGER_KEYWORDS`，按 **7 种界面语言**（zh-CN / zh-TW / en / ja / ko / es / ru）分组维护：

| 语言 | 触发词（当前实现） |
|---|---|
| 简体中文 | `以后`、`后续`、`往后`、`今后`、`从现在起`、`从此`、`每次`、`一贯`、`一律`、`我希望`、`希望以后`、`希望后续`、`希望你以后`、`麻烦以后`、`请你以后`、`请今后`、`不要`、`别用`、`别写`、`别再`、`别总`、`别加`、`别把`、`别给`、`别动`、`别改`、`别问`、`禁止`、`不许`、`记得`、`记住`、`我习惯`、`我通常`、`我喜欢`、`我偏好`、`我更倾向`、`我一般`、`我是`、`我们这边`、`我们的规范`、`我们团队`、`请用`、`优先用`、`统一用`、`统一使用`、`只用`、`用中文`、`用英文` |
| 繁体中文 | `之後`、`後續`、`往後`、`今後`、`從現在起`、`從此`、`一貫`、`我習慣`、`我喜歡`、`我偏好`、`我更傾向`、`我們這邊`、`我們的規範`、`我們團隊`、`麻煩以後`、`請你以後`、`請今後`、`別用`、`別寫`、`別再`、`別總`、`別加`、`別把`、`別給`、`別動`、`別改`、`別問`、`不許`、`記得`、`記住`、`請用`、`優先用`、`統一用`、`統一使用`、`用中文`、`用英文` |
| English | `from now on`、`going forward`、`in the future`、`remember`、`don't use`、`stop using`、`please don't`、`keep in mind`、`i like`、`i prefer`、`use chinese`、`use english` |
| 日本語 | `これから`、`今後`、`以降`、`毎回`、`絶対に`、`覚えて`、`覚えておいて`、`しないで`、`やめて`、`使わないで`、`優先して`、`私の好み`、`私はいつも`、`日本語で`、`中国語で`、`英語で` |
| 한국어 | `앞으로`、`이후`、`다음부터`、`매번`、`기억해`、`기억해줘`、`하지 마`、`하지마`、`쓰지 마`、`사용하지 마`、`제 취향`、`내 취향`、`한국어로`、`중국어로`、`영어로` |
| Español | `a partir de ahora`、`de ahora en adelante`、`recuerda`、`no uses`、`no hagas`、`no escribas`、`prohibido`、`prefiero`、`me gusta`、`por favor usa`、`usa siempre`、`en español`、`en chino`、`en inglés` |
| Русский | `с этого момента`、`впредь`、`отныне`、`запомни`、`не используй`、`не пиши`、`не делай`、`запрещено`、`предпочитаю`、`мне нравится`、`пожалуйста, используй`、`по-китайски`、`по-русски`、`по-английски`、`нужно всегда` |

- **冷却门禁**：关键词命中后，同一会话在 `ARCHIVE_COOLDOWN_MS = 60_000`（60 秒）内再次命中直接跳过（`reason: 'cooldown'`），不推送构建状态、不读最近两轮、不调模型；冷却记录 `lastArchiveAt` 上限 200 条，超出时清理已过期项，若仍满则淘汰最旧一条。冷却在模型调用前就会登记，因此失败的归档同样进入本轮冷却。
- **作用域范围**：`archiveChatTurn` 以 `session.source ?? 'chat'` 判断，**只处理 `chat` 与 `group`**；工作流会话（`workflow`）、Issues会话（`issue`）不触发（内容是产物 / 任务指令）。
- **接入点**：复用 `AgentService` 已有的成功收尾回调 `onRunSucceeded({ sessionId, source })`；`ipc/index.ts` 中当 `source === "chat" || source === "group"` 时调用 `scheduleMemoryArchive(ctx, sessionId, { onChanged, onStatusChange })`（内部 `setImmediate` + 全量异常捕获，异步调用 `archiveChatTurn`）→ 归档入口校验会话来源、本轮内容与关键词（**不再判断 `memoryEnabled`**）→ 命中且未冷却后先置 `building=true` 再调模型、落库与重建；不阻塞主流程、失败不影响对话。
- 跳过原因枚举：`no-content` / `not-chat` / `no-trigger` / `cooldown`（类型上保留 `disabled`，但当前没有代码返回它）。

### 5.4 归纳输入：本轮问答 + 上一轮问答 + 三作用域上下文

命中关键词且通过冷却后，取以下内容组成一次归纳输入（常量见 `src/main/memory/archive.ts`）：

1. **本轮问答**：本轮用户消息纯文本（在门禁阶段已匹配）+ 本轮助手最后一段非空 `text` 事件正文（截断 `CURRENT_ASSISTANT_MAX = 4000` 字符；不取 thinking、tool_call、tool_result、图片、usage、warning、error）；本轮用户文本截断 `CURRENT_USER_MAX = 2000` 字符；
2. **上一轮问答**：读取该会话最近两条用户消息锚定的最近两轮对话（`readRecentSessionMessages(ctx, sessionId, 2)`）；上一轮 user 纯文本与 assistant 最后一段非空文字各自截断 `PREVIOUS_TURN_MAX = 1500` 字符，仅用于消歧指代（如「不要这样写」「还是按刚才那个格式」），不作为新信号来源；
3. **不包含**更早的会话历史，也不重读整段会话；同一轮若有重试产生的多条 assistant 消息，取最新一条；
4. **作用域上下文**：
   - 会话绑定了工作区（`session.projectId` 且 `getProject` 命中）时，附带 `project`：项目名、工作目录 `cwd`、该项目作用域已有 active 记忆；
   - 当前回答者是数字员工时，附带 `employee`：员工名、职位 `role`、该员工作用域已有 active 记忆。**当前回答者**优先取本轮 assistant 消息上的 `employeeId`（显式 `null` 表示通用助手，不回退），仅老数据缺列（`undefined`）时回退会话当前绑定 `session.employeeId`；
   - 上一轮回答者与当前不同时，传入 `previousSpeaker` 名称，并在 prompt 中提醒「上一轮由 X 回答，仅用于消歧指代，不要把上一轮的要求归到当前回答者名下」；
   - 若既无项目也无员工，走**纯全局** prompt（`buildMemoryArchivePrompt` 的无 scoped 分支）；只要存在项目或员工之一，走**多作用域** prompt（`buildScopedPrompt`），同时列出可用作用域、各自分类说明与已有记忆；
5. **附带记忆列表**：每个可用作用域按 `pinned DESC, importance DESC, updated_at DESC, created_at DESC` 取前 `EXISTING_MEMORIES_MAX = 100` 条，**平铺**列出 `- [id] (kind) content`（不按 kind 分组）；全局记忆始终提供，项目 / 员工记忆仅在对应上下文可用时提供。

### 5.5 语义归纳与去重（核心）

流程分两步（在同一次结构化输出里完成）：

1. **归纳候选记忆**：结合本轮 + 上一轮问答，总结出一条（或多条）候选事实 / 偏好，给出 `scope`、`kind`、`content`、`importance`、`confidence`、`reason`；没有值得记的就输出空 ops 列表。
2. **与同类记忆语义对比**：把候选记忆与该 `scope` 下 **同 `kind` 的 active 记忆**逐一比较，决定：

| `op` | 含义 | 处理 |
|---|---|---|
| `add` | 没有语义等价条目 | 新增插入（`targetId` 填 `""`） |
| `update`（带 `targetId`） | 同一偏好/事实，但新表述更准确 / 更完整 | 用新内容替换目标条目的 `content` / `importance`（保持目标原 `kind` 与作用域） |
| `merge`（带 `targetId`） | 两条表达同一偏好的不同侧面，可整合成一句更完整的表述 | 合并为一条更新到目标条目（保持目标原 `kind` 与作用域） |
| `skip` | 已有等价内容或候选重复 | 不做任何修改（`targetId` 填对应 id，无则 `""`） |

> **语义去重是主手段，内容哈希只做兜底**：`content_hash` 用于挡住字面完全相同的重复、以及数据库部分唯一索引 `idx_memories_scope_hash_active` 的硬约束；`update` / `merge` 后重新计算哈希。归档内部还会在**同一批次的多个作用域之间**互查同哈希（见 5.6），防止同句话跨作用域重复落库。
> **合并边界**：只合并「同一个偏好/事实」的不同表述 / 侧面；不同主题（如「先给结论」与「用中文」）不得合并成一条，一条记忆始终只表达一件事。
> **`update / merge` 保持目标分类**：即使模型给候选换了 `kind`，宿主写入时也强制沿用目标条目的 `kind`，避免错分把记忆移到其它分类。
> **不得跨作用域搬运**：`targetId` 必须来自与 `scope` 相同的已有记忆列表；跨作用域的 targetId 会被宿主当作无效目标跳过。

输出契约（固定 JSON Schema `MEMORY_ARCHIVE_SCHEMA`，复用 `resolveCompletionProvider("自动归档记忆").complete()`，传 `timeoutMs: 60000` 与 `jsonSchema`，不建会话、不开工具、不写聊天历史）：

```json
{
  "ops": [
    {
      "op": "update",               // add | update | merge | skip
      "scope": "project",           // global | project | employee，必须显式给出
      "targetId": "已有记忆 id",     // update / merge 必填；add 为 ""；skip 可填对应 id 或 ""
      "kind": "convention",         // 需与 scope 允许的分类匹配
      "content": "本地开发统一在 dev 分支提交，不在 master 直接提交",
      "importance": 4,
      "confidence": 0.92,
      "reason": "与已有项目约定语义相同，新表述更完整"
    }
  ]
}
```

Schema 仅为每个 item 要求 `required: ["op"]`；`scope`、`targetId`、`kind`、`content`、`importance`、`confidence`、`reason` 缺省时由宿主按默认值 / 校验处理；`additionalProperties: false`。`parseMemoryArchiveOps` 兼容纯 JSON、代码围栏、夹带说明文字（截取首尾大括号）以及根为数组的形态；非法 `op` 或非对象元素在解析阶段被过滤，JSON 完全不可解析 / 缺少 `ops` 数组时抛错并记为失败任务。

### 5.6 宿主校验：作用域解析、reroute 与写入规划

实际规则（`parseMemoryArchiveOps` + `resolveMemoryArchiveScope` / `rerouteGlobalOpToProject`（`shared/memory-archive.ts`）+ `archive.ts` 的 `planActions` + `rules.ts` 的 `validateMemoryDraft`）：

1. `op` 只接受 `add / update / merge / skip`；非法值与非对象条目在解析阶段被过滤；
2. **作用域解析**（`resolveMemoryArchiveScope`）：
   - 显式 `scope`（去空白转小写）为 `global` 直接命中；为 `project` / `employee` 时若当前会话无对应上下文（未绑定存活工作区 / 当前回答者非数字员工）则返回 `null`（丢弃该 op）；为其他字符串时忽略，继续按 `kind` 推断；
   - 缺省或非法 `scope` 按 `kind` 推断：
     - 全局独有分类（`identity` / `communication` / `collaboration` / `feedback` / `environment`）→ `global`；
     - `preference` → 有员工则 `employee`，否则 `null`；
     - 全局与项目共享的 `output` → 有项目时无法安全推断 → `null`（要求模型显式给 `scope`），无项目时归 `global`；
     - 项目独有分类（`decision` / `term`）→ 有项目归 `project`；无项目有员工时 `null`；两者都无时回退 `global`；
     - 项目与员工共享分类（`convention` / `pitfall` / `fact` / `other`）→ 项目和员工同时存在时无法安全推断 → `null`；只存在其一时归对应作用域；都不存在时回退 `global`；
     - 其他兜底 → `global`；
   - 被丢弃的 op 数量计入全局 `stats.skipped`；
3. **项目 reroute 兜底**：当 op 解析为 `global`、会话绑定了工作区且 `op.op === 'add'` 时，若 `content`（转小写）包含当前项目名或 `cwd` 末段目录名（长度 ≥ 2），宿主把它改判为 `scope='project'`；若原 `kind` 不在项目分类白名单内则改为 `other`（避免被后续校验静默丢弃）。`update / merge` 不改判，继续按全局目标更新，防止改判后 targetId 作用域不匹配导致更新丢失；
4. `kind`：`update / merge` 沿用目标条目原 `kind`；`add` 若模型显式给了非法 / 不属于该作用域的分类（如 `scope=global` 却给 `kind=decision`）直接跳过（`stats.skipped++`）；未给或空字符串时由 `validateMemoryDraft` 归一为 `other`；手动写入仍走 `validateMemoryDraft` 将未知分类归一为 `other`；
5. `content` 去首尾空白（统一 `\r\n` → `\n`）、非空、按 Unicode 码点 ≤ 200 字；命中敏感信息正则（常见 API Key / Token / 私钥 PEM / Bearer / password= 等 / 中文「密码 / 密钥 / 令牌」赋值）直接跳过；
6. `confidence` 缺失或非有限数字按 `0.8` 处理并夹到 `0..1`；`update / merge` 且 `confidence < 0.6` 时**整条跳过**（`stats.skipped++`），不降级为 `add`；
7. `update / merge` 的 `targetId`：
   - 缺失 / 不存在：**降级为 `add`**（继续走新增去重）；
   - 存在但不同作用域（`scopeKind` 或 `scopeId` 不一致）、`status !== 'active'`、`pinned=1` 或 `source='manual'`：跳过，不覆盖手动 / 置顶条目；
   - 同批次已有其它 op 指向同一 `targetId`：跳过；
   - 新内容与目标现有 `content` / `kind` / `importance` 完全一致：跳过；
8. **内容哈希与跨作用域去重**：
   - 写入前计算 `content_hash`（归一化：去首尾空白、转小写、去全部空白、去首尾标点后 SHA-256）；
   - `add`：与同作用域现有 active 记忆、**其它可用作用域的现有 active 记忆**、本批全局共享的 `pendingHashes` 任一冲突时跳过；
   - `update / merge`：同样检查同作用域 / 跨作用域 active 记忆（排除目标自身）与本批 `pendingHashes`，冲突时跳过；通过后把哈希加入 `pendingHashes`；
   - 三个作用域共用同一份 `pendingHashes`，同一句话即使被模型同时判给多个作用域，也只会写入第一个通过规划的作用域；数据库唯一索引兜底同名同作用域重复；
9. 每条 `op` 独立校验，单条不合规不影响同批其他条目；`stats` 按作用域分别统计 `added / updated / merged / skipped`。

### 5.7 写入与失败处理

- 模型调用与解析在事务外；校验通过后**单个事务**内：
  - 按作用域执行 `INSERT / UPDATE memories`：
    - 新增标记 `source='extract'`，记录 `source_session_id`、`source_session_title` 标题快照、`source_message_id`（本轮助手消息 id，无则用户消息 id）、`source_employee_id`（本轮回答者员工 id，通用助手为 `null`）、`confidence`；
    - `update / merge` 调用 `updateMemory` 更新 `content / kind / importance / pinned / content_hash / updated_at`（保留原 `source` 与来源字段；`pinned` 写入 `false`，因为置顶目标已被拒绝）；
  - **提交前再确认一次项目 / 员工仍存活**（`getProject` / `getDigitalEmployee`）：归档期间被删除的作用域，其已规划动作与统计被丢弃，不写入、不建 job；
  - 为每个参与提交的作用域写一条 `memory_jobs`：`kind='extract'`、`status='succeeded'`，`stats_json` 记该作用域 `{ added, updated, merged, skipped }`，`digest_md` 记 `stats:` 汇总行 + 每个 op 的 `op (targetId) [kind] content(截断120) — reason(截断120)` 便于排查误更新；全局 job 始终写入，项目 / 员工 job 仅当对应作用域存在且提交前仍存活；
- 归档函数在模型会话 `cwd` 存在时用其作为 `complete()` 工作目录，否则回退设置 `defaultCwd`，再回退 `homedir()`；
- 提交后分别判断各作用域是否有实际动作（`actions.length > 0`）：仅对产生变更的作用域重建物化文件（全局 `materializeGlobalMemory` / 项目、员工 `materializeScopeMemory`）；任一侧有变更才调用 `onChanged`，由 `ipc/index.ts` 推送 `memory:changed`（`origin: "archive"`）。若 ops 全为 `skip` / 空数组 / 变更后作用域已不存在，仍写成功 job 但不重建文件、不推送；
- 不推进 `memory_ingestions` 水位线（当前不使用该表）；
- **无状态幂等**：每轮只取本轮 + 上一轮问答；重复表述由语义对比 + 跨作用域 `content_hash` + 唯一索引共同挡住；
- 失败处理：
  - 模型调用失败（不可用 / 超时 60s）：按涉及作用域各写一条 `memory_jobs` `status='failed'`（无 digest），`error` 截断 1000 字；
  - 解析失败：同上，并把原始响应截断 500 字放入 `digest_md`；
  - 事务写入失败：按涉及作用域各写 failed job（`digest_md` 记全局 digest），`error` 截断 1000 字；
  - 未预料的异常在最外层统一收口并尽力写 failed job；
  - 所有失败只记录控制台日志，不影响聊天、工作流、Issues与用量入账；下一轮命中关键词且不在冷却内时会重新尝试；
- 构建状态：通过门禁后 `setArchiveActive(sessionId, true)`，由 `ipc/index.ts` 推送 `memory:archiveStatus`（`{ building, activeSessions }`）；`archive.ts` 用 `Map<sessionId, count>` 维护进行中的归档计数（同一会话并发重入也按计数处理），`activeSessions` 为当前正在归档的不同会话数；`building` 或会话数变化时推送；归档结束（成功、失败或跳过前已标记）在 `finally` 中递减计数；计数归零推送 `building=false, activeSessions=0`。

### 5.8 后续扩展（暂不纳入当前实现）

- **每日整理**：对已有记忆做跨条目去重 / 冲突归档 / 提重要度 / 生成摘要（`consolidate` 任务与 `archived` 状态已预留，尚未实现）；
- **批量补抽**：启用 `memory_ingestions` 水位线与空闲 / 周期扫描；
- **显式指令**：聊天输入 `记住：…` / `remember:` 前缀实时写入（不调模型），以及聊天输入框的 toast 提示；
- 记忆页按来源筛选、`memory_jobs` 决策记录查看 UI；
- `workflow` / `domain` 分类拆分、`memory_fts`、记忆导入 / 导出、与知识库互相转化；
- 自动归档开关 / 设置页（`memoryEnabled` 等设置键读写已移除）；
- 清空全部记忆入口。

### 5.9 时间线示意

```
第 1 轮：用户问普通问题                 → 未命中关键词 → 跳过（0 模型调用）
第 2 轮：用户说「以后回答先给结论」       → 命中「以后」→ 无冷却 → 归纳
                                          → scope=global, kind=communication → 与已有记忆语义对比 → add
第 3 轮：用户说「以后回答都要结论先行，再给依据」→ 命中「以后」→ 距上次归档 < 60s → cooldown 跳过
第 4 轮（>60s 后）：用户再次强调同一偏好     → 命中 → 归纳 → 与已有全局条目语义对比 → merge/update
第 5 轮：会话绑定工作区，用户说「咱们项目以后统一在 dev 分支提交」
                                          → 命中「以后」→ 归纳 → scope=project, kind=convention → add
```

---

## 6. 存储与读取注入

### 6.1 写入事务

```
校验通过（按作用域拆分 / 解析 / 规划）→ 提交前确认项目、员工仍存活 → 单个事务内：
  · 各作用域 INSERT / UPDATE memories（自动归档 add / update / merge）
  · 各作用域 INSERT memory_jobs（kind='extract'，stats_json / digest_md）
→ 事务提交后（按产生实际变更的作用域）：
  重建 ~/.novastudio/memory/global.md / project/<id>.md / employee/<id>.md
  → 任一侧有变更则推送 memory:changed（origin=archive）
```

- 模型调用、解析都在事务外；只有最终写库进事务，避免长事务阻塞主进程同步 SQLite。
- 不更新 `memory_ingestions` 水位线（无状态抽取）。
- 抽取失败 / JSON 损坏：记录日志并尽力按涉及作用域写 `memory_jobs` failed；不影响聊天，下一轮命中关键词时自然重试。
- 手动写入（`memory:create` / `update` / `delete` / `setPinned`）：同样在落库后重建**对应作用域**的物化文件并推送 `memory:changed`（`origin: "manual"`）。

### 6.2 派生物：物化 Markdown 文件

- 位置（`DATA_DIR` 即 `~/.novastudio/` 下）：
  - 全局：`~/.novastudio/memory/global.md`
  - 项目：`~/.novastudio/memory/project/<projectId>.md`
  - 员工：`~/.novastudio/memory/employee/<employeeId>.md`
- 路径解析集中在 `store.ts` 的 `memoryFilePath(scope)`；项目物化时若 `getProject` 找不到项目则直接跳过（不写文件）。
- 内容：该作用域全部 active 记忆，按作用域固定分类顺序分组；组内沿用仓储查询顺序（`pinned DESC, importance DESC, updated_at DESC, created_at DESC`）；置顶条目前缀 `📌 `；纯 Markdown，可读可备份；顺序表之外的历史分类追加在末尾兜底渲染，避免数据丢失；无条目时写对应空文案（`_暂无全局记忆_` / `_暂无项目记忆_` / `_暂无员工记忆_`）。
  - 全局标题：`# 全局记忆`，分类顺序 `feedback, collaboration, communication, output, environment, identity, other`；
  - 项目标题：`# 项目记忆：<项目名>`（无名称时 `# 项目记忆`），分类顺序 `convention, output, decision, pitfall, fact, term, other`，标题映射 `项目约定 / 产出规范 / 技术决策 / 踩坑与注意 / 项目事实 / 领域术语 / 其他`；
  - 员工标题：`# 员工记忆`，分类顺序 `preference, convention, pitfall, fact, other`，标题为 `偏好 / 约定 / 踩坑 / 事实 / 其他`。
- 写入方式：`writeFileAtomic` 原子替换；所有物化写入经 `createSerialQueue` **按文件路径串行**（`enqueueMaterialize`），避免并发归档 / 手动编辑交错时旧快照后落盘覆盖新内容；失败只 `console.warn`，不影响数据库写入。

```markdown
# 全局记忆

> 由 Nova 从数据库生成，是只读派生视图；修改请通过应用内的「记忆管理」页面进行。

## 纠偏与红线
- 📌 回答必须给出依据，不确定时明确说明，不要编造

## 沟通与表达
- 用中文回答，先给结论再给依据
```

- **只读派生物**：只由主进程写入，Agent 不允许直接编辑；从 DB 可随时重建；手动编辑必须走 UI → IPC。
- 作用：完整列表供 Agent 需要细节时用文件工具读取；也给用户一个透明的落盘视图。
- 清理：删除工作区调用 `removeScopeMemoryFile({ kind: 'project', id })` 删除 `project/<id>.md`；删除员工删除 `employee/<id>.md`。

### 6.3 派生物：会话级注入快照（保 prompt cache）

- 存放在会话运行时目录下，每个作用域独立冻结：
  - 全局：`~/.novastudio/runtime/<sessionId>/memory/global.md`
  - 项目：`~/.novastudio/runtime/<sessionId>/memory/project/<projectId>.md`
  - 员工：`~/.novastudio/runtime/<sessionId>/memory/employee/<employeeId>.md`
- `resolveMemorySection(sessionId, employeeId?)` 按 `项目记忆 > 员工记忆 > 全局记忆` 依次调用 `resolveProjectMemorySection` / `resolveEmployeeMemorySection` / `resolveGlobalMemorySection`，每段内部经 `ensureScopeSection` 编译：**首次为该会话生成某作用域段落时，把编译结果原子写入对应快照并返回；同一会话后续轮次只要该作用域快照文件存在就直接读取并 `trim()`**，即使后台归档或手动修改写入了新记忆也不变（空段落同样会写成空文件，后续直接返回空串）。
  - 当前会话里用户刚纠正 / 说过的话已经在上下文中，不需要回灌；
  - 新会话、新工作流节点、新Issues启动时读取最新已提交记忆；
  - 避免 `--append-system-prompt-file` 因记忆变化频繁改写系统提示词、打掉 `--resume` 的 prompt cache；
  - 员工切换 / 会话改绑工作区时对应快照路径不同，会按新作用域重新编译；旧快照文件留在运行时目录直到会话删除或刷新快照。
- 路径安全：项目 / 员工快照文件名来自 id，`resolveProjectMemorySection` / `resolveEmployeeMemorySection` 要求 id 非空且匹配 `/^[A-Za-z0-9_-]+$/`，不匹配直接返回空串，避免路径穿越；全局快照不含外部 id。
- 文件丢失（运行时目录被清理）或读取失败时下次运行自动重新编译并写快照一次；编译 / 写入 / 读取任一失败只 `console.warn` 并返回空串，绝不阻断运行。
- 快照清理：
  - `removeSessionMemorySnapshot(sessionId)` 删除 `runtime/<sessionId>/memory`（随 `removeSessionRuntime` 一起清）；会话 / 群 / 工作区删除时运行时目录被整体移除；
  - `clearAllMemorySnapshots()` 清空 `RUNTIME_ROOT` 下全部带 `memory/` 的会话快照并返回清理的会话数；由 IPC `memory:refreshSnapshots` 暴露，记忆页「刷新快照」按钮调用，完成后 toast 提示「已刷新 N 个会话的记忆快照，下一轮对话生效」。
- 记忆管理页顶部固定展示一条说明条：「记忆修改对新会话生效；已开始的会话沿用启动时的快照，点「刷新快照」后下一轮对话生效。」

### 6.4 编译规则与预算

`selectPromptItems(items, spec)` 对每个作用域的 active 记忆（顺序来自 `listActiveMemories`：`pinned DESC, importance DESC, updated_at DESC, created_at DESC`）独立挑选：

| 作用域 | 可选条目上限 `maxItems` | 字符预算 `charBudget` |
|---|---|---|
| 全局 | `MEMORY_PROMPT_MAX_ITEMS = 15` | `MEMORY_PROMPT_CHAR_BUDGET = 1400` |
| 项目 | `MEMORY_PROMPT_MAX_ITEMS_PROJECT = 12` | `MEMORY_PROMPT_CHAR_BUDGET_PROJECT = 1200` |
| 员工 | `MEMORY_PROMPT_MAX_ITEMS_EMPLOYEE = 10` | `MEMORY_PROMPT_CHAR_BUDGET_EMPLOYEE = 1000` |

- **必选**：`pinned = 1` 的条目全部选中，不占可选条数配额，也不因预算被截断；其长度仍计入 `used`，会挤压后续可选条目预算（pinned 过长时整段可能超出预算，当前没有 UI 精简提示）；
- **可选**：非置顶条目，按上述顺序遍历，满足 `optionalCount < spec.maxItems` 且加入后总长度不超过 `spec.charBudget` 才选中；不满足则跳过并继续尝试后续更短条目；
- **预算计算**：初始 `used = headerLines.join("\n").length + 80`，若该作用域物化文件存在再预留 120 字符给末尾「完整记忆文件」路径行；每条内容成本为 `content.length + 2`；
- 每个作用域独立计算、独立冻结，三类作用域互不挤占预算；
- 没有任何条目被选中时返回空串（但仍会写入空快照文件）；
- 渲染顺序固定：按 `memoryKindOrderFor(scopeKind)` 分组，组内保持选中顺序，因此同一批记忆编译结果字节级一致，利于缓存；提示词中的条目**不**带 `📌` 前缀（仅物化文件带）；
- 被注入条目的 `last_used_at` / `use_count` 在**首次生成快照时**由 `touchMemoriesUsed(ctx, selectedIds)` 同步事务批量回写（`use_count = use_count + 1`）；每个作用域快照只在该会话首次编译时写一次，已存在快照直接读取时不重复写库；若快照写入失败则不执行 touch；
- 输出末尾仅在对应物化文件存在时追加「完整…记忆文件（需要更多细节时读取）：<绝对路径>」行。

输出格式（三类作用域按优先级依次出现，仅在非空时拼接，用空行分隔）：

```markdown
## 项目记忆（NovaStudio）

以下是本项目过往会话沉淀的事实、约定与决策，仅作参考；与当前用户指令或代码/文档现状冲突时，以当前信息为准；如与下方全局偏好冲突，以项目记忆为准。

### 项目约定
- 已发布的数据库迁移文件不可修改，需追加新文件

完整项目记忆文件（需要更多细节时读取）：C:\Users\...\.novastudio\memory\project\proj-xxx.md

## 员工记忆（测试工程师）

以下是只对当前数字员工沉淀的工作约定与偏好，仅作参考；与当前用户指令或代码/文档现状冲突时，以当前信息为准；如与下方全局偏好冲突，以员工记忆为准。

### 偏好
- 缺陷报告必须附复现步骤

完整员工记忆文件（需要更多细节时读取）：C:\Users\...\.novastudio\memory\employee\emp-xxx.md

## 长期记忆

以下是过往会话沉淀的用户偏好，仅作参考；与当前用户指令或项目文件冲突时，以当前信息为准。

### 纠偏与红线
- 回答必须给出依据，不确定时明确说明，不要编造

### 沟通与表达
- 用中文回答，先给结论再给依据

完整记忆文件（需要更多细节时读取）：C:\Users\...\.novastudio\memory\global.md
```

> 说明：提示词里的「完整记忆文件」指向对应作用域的物化文件，不是会话快照；会话快照只是冻结的提示词段落。

### 6.5 提示词注入点

当前实现不是在 sessions/runtime 里统一解析记忆，而是各运行链路在准备提示词时调用 `resolveMemorySection`：

| 位置 | 实际行为 |
|---|---|
| `src/main/sessions/runtime.ts` `prepareSessionChatRun` / `ensureSessionBaseRuntime` | 只做宿主侧编排，调用 `provider.prepareChatRun(input)` 并透传返回的 `systemPrompt`；**不调用**记忆解析，`ChatRuntimeInput` 也没有 `memorySection` 字段 |
| `src/main/agents/claude/chat-runtime.ts` `prepareClaudeChatRun` | base（通用助手 / 协调者）路径：`purpose !== "warmup"` 时调用 `resolveMemorySection(session.id, null)`（显式 `null` 不注入员工记忆，仍会注入会话绑定工作区的项目记忆与全局记忆），把 `BASE_CHAT_PROMPT` 或群协调者提示词、群上下文 / 记忆段落用空行拼接；员工路径（团队群聊成员等）每次发送解析知识库与记忆 `resolveMemorySection(session.id, employee.id)`，传入 `composeEmployeeChatPrompt(employee, groupSection + knowledge.promptSection, memorySection)`（`warmup` 仅建会话时准备 base 目录） |
| `src/main/employees/runtime.ts` `composeEmployeeChatPrompt(employee, knowledgeSection, memorySection = "")` | 拼接顺序：身份 → 身份规则 → 员工系统提示词 → 知识库 → 记忆；不含工作流协作约定 |
| `src/main/workflow/node-executor/attempt-chain.ts` | 每个节点每次尝试创建会话后调用 `resolveMemorySection(session.id, employee?.id ?? null)`，把 `memorySection` 与 `knowledge.promptSection` 一起传给 `buildSystemPrompt`；节点会话绑定 `workspaceId`，因此自动带上项目记忆，员工节点带上员工记忆 |
| `src/main/workflow/prompts.ts` `buildSystemPrompt(employee, knowledgeSection, memorySection = "")` | 拼接顺序：身份 → 员工系统提示词（通用助手为空）→ 知识库 → 记忆 → 工作流协作约定；`memorySection` 缺省空串，兼容旧调用 |
| `src/main/agents/types.ts` | `ChatRuntimeInput` / `AgentRunInput` 均未新增 `memorySection` 字段（由 provider / node-executor 内部解析） |
| `src/main/issues/scheduler.ts` | 复用 `prepareSessionChatRun(session, employee)`，经由 `prepareClaudeChatRun` 自动获得记忆（未指定员工时取项目 + 全局，指定员工时取项目 + 员工 + 全局）；Issue 会话不触发自动归档（`onRunSucceeded` 只在 chat / group 触发） |
| `src/main/workflow/runner.ts` | 不传记忆参数；节点提示词构建集中在 `node-executor/attempt-chain.ts` |

---

## 7. 质量、安全与成本

### 7.1 内容准则

抽取提示词与宿主校验共同保证：

- 只记**稳定且有复用价值**的规则 / 偏好 / 约定 / 事实：用户偏好、红线、表达习惯、环境事实、项目约定 / 决策 / 踩坑 / 术语 / 项目事实、员工工作约定与角色事实；
- 不记：寒暄、一次性任务进度、临时调试信息、工具输出原文、大段代码、文件全文、报错堆栈、产品功能规格与界面细节（页面 / 按钮 / 文案 / 交互 / 具体参数）、业务流程与协议细节、本次改动的实现方案、猜测性结论；
- 不记密钥 / 凭证 / 个人敏感信息；命中敏感模式一律丢弃；
- 一条记忆应能让一个没参加过原会话的人看懂，避免「那个问题」「上次说的方案」这类指代。

### 7.2 安全边界

- 记忆内容来自会话，可能混入间接提示注入；注入系统提示词时明确其仅为参考信息，不赋予执行指令优先级；抽取阶段只从用户消息与助手最终答复中提炼，不读取工具输出内容；
- `scope` 归属、`kind` 校验 + 长度校验 + 敏感过滤 + 手动 / 置顶保护 + 跨作用域去重在宿主侧完成，模型无法绕过；
- 作用域参数经 `resolveScope` 校验：`global` 必须 `scopeId=''`，`project` / `employee` 必须对应实体存在；未知作用域抛错拒绝；
- 记忆文件只读物化、路径固定由受控数据拼接（`memory/global.md`、`project/<id>.md`、`employee/<id>.md` 与 `runtime/<sessionId>/memory/...`），项目 / 员工 id 校验 `^[A-Za-z0-9_-]+$`，不接受用户输入路径，避免路径穿越；
- 单用户本机数据，无跨用户泄露面；「清空全部记忆」当前未提供入口（见 4.4）。

### 7.3 成本控制

| 任务 | 频率 | 输入规模 |
|---|---|---|
| L2 自动归档 | 每轮聊天 / 团队群聊成功结束后，命中关键词且不在 60 秒冷却内才调用一次 `complete()`（未命中 0 次） | 本轮用户 ≤ 2000 字 + 助手 ≤ 4000 字 + 上一轮各 ≤ 1500 字 + 最多 3 个作用域各 100 条已有记忆 + 作用域 / 分类规则说明；单次调用超时 60s |
| L3 每日整理（未实现） | — | — |
| 注入 | 每个会话 / 工作流节点各作用域首次运行时编译并冻结 | 每个作用域独立：全局可选 ≤ 15 条 / 1400 字符，项目 ≤ 12 条 / 1200 字符，员工 ≤ 10 条 / 1000 字符；各作用域 pinned 全量必选，可能超出该作用域预算 |

- 复用 `resolveCompletionProvider("自动归档记忆").complete()`（不建会话、不带工具、不产生消息历史与用量账本聊天行；`CompleteOptions` 支持 `timeoutMs` 与 `jsonSchema`，记忆归档已使用）；
- `CompleteOptions` 目前没有模型覆盖字段，`archive.ts` 也未传 `model`；归档走设置里的 `defaultAgent`（未配置则首个支持 `complete` 的 provider），后续如需低成本模型，可在 `CompleteOptions` 增加可选 `model` 并让设置页提供「记忆整理模型」；
- 自动归档**始终开启**，没有 `memoryEnabled` 开关，当前也没有关闭自动写入的入口；
- 没有连续失败退避、没有串行队列 / 整理任务调度器；`scheduleMemoryArchive` 每次直接 `setImmediate` 触发一次独立异步归档；同一会话以 60 秒冷却限制高频触发，不同会话可并发归档（状态经 `activeArchives` 计数聚合）。

### 7.4 失败隔离

所有记忆写入 / 抽取 / 整理都是旁路：

- 聊天 / 工作流 / Issues主链路不 `await` 记忆任务（`scheduleMemoryArchive` 使用 `setImmediate`，`archiveChatTurn` 内部吞掉全部异常）；
- 记忆抽取失败只影响记忆更新，不影响本轮结果、通知与用量入账；
- 读取注入（`resolveMemorySection` 及各作用域解析）任何异常都返回空串或跳过该作用域，不阻断运行；
- 物化文件写入失败只记日志，数据库写入照常成功；写入经按路径串行队列避免乱序覆盖；
- 没有常驻调度器或水位线：应用退出时未完成的归档 Promise 随进程结束被放弃，不推进任何状态；下一轮命中关键词且不在冷却内时会重新发起新的归档。

---

## 8. UI 与 IPC

### 8.1 页面与交互

记忆管理页代码位于 `src/renderer/components/memory/MemoryView/`（`index.tsx` 主视图、`Rail.tsx` 左侧导航、`Overview.tsx` 总览、`ScopeView.tsx` 作用域视图、`MemoryCard.tsx` 卡片、`EditorDialog.tsx` 编辑弹窗、`shared.ts` 常量与工具、`useMemoryData.ts` 数据加载与筛选、`useMemoryEditor.ts` 弹窗与保存）。

| 位置 | 内容 | 状态 |
|---|---|---|
| 「记忆管理」一级视图（侧栏「运行时」分组，位于「用量统计」上方） | 页头：标题、三类作用域合计条数、构建中徽标（`building` 时显示「正在构建记忆…」，`activeSessions > 1` 时显示「正在构建记忆（N 个会话）…」）、刷新按钮、「新建记忆」；页头下方固定「快照」说明条 + 「刷新快照」按钮；主体：左侧固定导航 + 右侧内容区 | 已实现 |
| 左侧导航（`Rail.tsx`） | 固定宽度 228px，不随工作区 / 员工数量增长：**总览 / 全局记忆 / 项目记忆 / 员工记忆**，每项带图标、提示语与条数徽标；底部统计工作区总数 / 员工总数及「有记忆」的数量 | 已实现 |
| 总览（`Overview.tsx`） | 三张作用域卡片（可点击进入对应视图）：全局显示总数 + 置顶数 + 自动抽取数；项目显示总数 + 有记忆工作区数 / 工作区总数 + 置顶数；员工显示总数 + 有记忆员工数 / 员工总数 + 置顶数；下方「最近更新的记忆」跨三类作用域按 `updatedAt` 倒序取最多 20 条，每行展示内容、作用域徽标（全局 / 项目 · 名称 / 员工 · 名称）、分类、来源、更新时间；点击某条会切换到对应作用域视图、清空该视图筛选条件、滚动定位到该卡片并高亮约 1800ms（尊重 `prefers-reduced-motion`）；空态提供「新建第一条记忆」 | 已实现 |
| 作用域视图（`ScopeView.tsx`） | 顶部总览卡片：标题、说明、总数 / 置顶 / 自动抽取；其下工具条：搜索框（防抖 150ms，清空立即生效，按 `content` 小写子串筛选）、分类下拉（全部维度 + 该作用域分类）、项目视图额外有「全部工作区 / 具体项目」下拉（显示 cwd 描述）、员工视图额外有「全部员工 / 具体员工」下拉（显示职位描述）、结果计数；列表在客户端按 `pinned DESC, importance DESC, updatedAt DESC` 排序；空态区分「筛选无结果（提供重置筛选）」与「尚无工作区 / 员工（只给引导，不提供注定无法保存的新建）」 | 已实现 |
| 记忆卡片（`MemoryCard.tsx`） | 单行列表卡片：内容（最多两行 clamp + tooltip）；项目 / 员工卡片带作用域徽标（名称 + tooltip 显示工作目录 / 职位）；分类徽标（图标 + 标签）；置顶徽标；来源（手动添加 / 自动抽取 / 每日整理，非手动带 Sparkles 图标）；重要度 5 格刻度 + 数值 tooltip；更新时间；来源会话标题（如有，带 tooltip）；置顶样式（强调色边框、左侧强调条、渐变底）；总览定位时短暂高亮圆环；右侧操作按钮：置顶 / 取消置顶、编辑、删除（二次确认）；`memo` 化 + `content-visibility: auto` 优化长列表 | 已实现 |
| 新建 / 编辑对话框（`EditorDialog.tsx`） | 新建时可切换「保存到」作用域（全局 / 项目 / 员工）并选择具体工作区 / 员工（无目标时提示先创建工作区 / 员工并禁用保存）；编辑时显示原作用域（不可改作用域）；内容输入区带按 Unicode 码点的 `n / 200` 字数计数并在输入时截断到 200；分类卡片式单选（按作用域列出分类并显示所选分类说明，支持方向键漫游）；重要度 1-5 分段单选；置顶开关；未保存修改有离开 / 关闭确认；编辑时只有用户改动置顶开关才提交 `pinned`，否则缺省由宿主保持当前值，避免旧弹窗快照覆盖期间列表置顶变更；保存失败 toast 展示宿主错误（如重复、敏感信息、目标不存在） | 已实现 |
| 分类筛选 + `memory:changed` 实时刷新 | 手动操作与自动归档产生变更后推送 `memory:changed`（带 `origin`）；列表页订阅后跳过本页自己的手动操作（已就地更新），对自动归档等外部变更静默重新拉取三类作用域列表 | 已实现 |
| 刷新快照 | `IPCS memory:refreshSnapshots` 清除全部会话冻结快照并返回清理的会话数；记忆页顶部「刷新快照」按钮触发并 toast 提示数量，使已开始会话下一轮按最新记忆重建 | 已实现 |
| 构建状态指示 | 关键词命中开始归档后主进程推送 `memory:archiveStatus`（`{ building, activeSessions }`）；`App.tsx` 订阅写入 `renderer/stores/memoryStatus.ts`（至少展示 500ms 避免闪烁，维护 `activeSessions`）；记忆页页头显示构建中徽标及并发的会话数，侧栏「记忆管理」显示 Spinner / 强调色圆点 / 呼吸点 +「构建中」及 hint | 已实现 |
| 状态 / 归档切换与恢复 | 仅展示 active 条目；没有「生效中 / 已归档」切换、没有恢复归档入口（仓储固定查 active） | 未实现 |
| 记忆管理页「自动归档」开关 / 设置 → 记忆 | 自动归档始终开启；没有 `memoryEnabled` 读写、空闲延迟、每日整理时间、立即整理、清空全部记忆等设置入口 | 未实现 |
| 聊天输入框 | `记住：…` 前缀写入后 toast 提示 | 未实现（规划中） |

界面遵循现有设计系统与七语言 i18n（`shared/i18n/locales/*/memory.ts` 同步补齐，含 `memory.scope.project` / `memory.scope.employee` / `memory.overview.*` / `memory.snapshot.*` 等新键）。

### 8.2 IPC 契约

新增通道注册到 `shared/contracts/ipc.ts`（类型来自 `shared/types/memory.ts`，经 `shared/types.ts` 汇出），主进程 `ipc/handlers/memory.ts` 并在 `ipc/index.ts` 注册，`handlerRegistry.ts` 登记归属：

| 通道 | 说明 |
|---|---|
| `memory:listAll` | `{ scopeKind: MemoryScopeKind, scopeId?: string, kind?: MemoryKind \| "all", query?: string }` → `MemoryItem[]`；**跨作用域聚合查询**：只返回 `status='active'`，按 `pinned DESC, importance DESC, updated_at DESC, created_at DESC` 排序；`scopeId` 可选，不传 / 空串表示该作用域类型下的全部项目 / 员工（`global` 忽略 `scopeId`）；`kind` 支持 `"all"` 或该作用域合法分类（非法值忽略即不过滤）；`query` 走仓储 `instr(lower(content), lower(?)) > 0`；UI 调用时只传 `{ scopeKind }` 拉全量，作用域 / 分类 / 搜索筛选在渲染层完成 |
| `memory:create` | `{ scopeKind, scopeId, draft }` → `MemoryItem`；经 `resolveScope` 校验作用域（`global` 要求 `scopeId=''`；`project` / `employee` 要求目标存在），校验草稿（分类按作用域白名单、长度、敏感信息）、同作用域内容哈希去重，以 `source='manual'` 落库后重建对应物化文件（`global.md` / `project/<id>.md` / `employee/<id>.md`）并推送 `memory:changed`（`origin: "manual"`） |
| `memory:update` | `{ id, draft: MemoryDraftUpdate }` → `MemoryItem \| null`；条目不存在返回 `null`；作用域从现有条目推导（不可改作用域）；`draft.pinned` 缺省表示保持当前置顶状态不变；校验与去重后落库、重建与推送 |
| `memory:delete` | `{ id }` → `boolean`；物理删除，成功后重建对应作用域物化文件并推送 |
| `memory:setPinned` | `{ id, pinned }` → `MemoryItem \| null`；置顶 / 取消置顶，成功后重建对应作用域物化文件并推送 |
| `memory:refreshSnapshots` | `()` → `number`；清除全部会话冻结的记忆快照，返回被清理的会话数；不推送 `memory:changed` |
| push `memory:changed` | `{ at: number, origin?: "manual" \| "archive" }`，列表页据此刷新（`origin="manual"` 表示页面自身操作已就地更新，渲染层跳过重拉）（已实现） |
| push `memory:archiveStatus` | `{ building: boolean, activeSessions?: number }`，自动归档开始 / 并发会话数变化 / 全部结束时推送，`App.tsx` 订阅写入 `useMemoryStatusStore`（已实现） |
| `memory:list`（旧通道） | 当前契约中**不存在**；已统一为跨作用域聚合的 `memory:listAll` |
| `memory:getSettings` / `memory:updateSettings` / `memory:restore` / `memory:listJobs` / `memory:consolidateNow` / `memory:clearAll`（未实现） | 自动归档开关等设置、恢复归档、任务记录、手动整理、清空全部；当前契约、handler、渲染层调用均不存在 |

---

## 9. 工程落点（关键文件）

| 功能 | 文件 | 状态 |
|---|---|---|
| 表结构迁移 | `src/main/db/migrations/002-memory.ts`（3 张表 + 索引）+ 注册到 `src/main/db/migrations/index.ts` 的 `MIGRATIONS`；不改已发布的 `001-initial.ts`，其余后续迁移与记忆无关 | 已实现 |
| Repository（SQL / 行映射 / 清理） | `src/main/db/repositories/memories.ts`：`listMemoriesAcrossScopes`（跨作用域聚合 + 可选 `scopeId` / `kind` / `query`）、`listActiveMemories`、`findActiveByHash`、`createMemory` / `updateMemory` / `deleteMemory` / `setMemoryPinned`、`insertMemoryJob`、`touchMemoriesUsed`、`deleteMemoryScopeData`、`clearIngestionsForSession`、`detachSessionSource`；所有函数显式接收 `ctx: DbContext` 与 `scope: MemoryScope` | 已实现 |
| 作用域与分类定义 | `src/shared/memory.ts`：`MemoryScope`、`GLOBAL_SCOPE`、`GLOBAL_MEMORY_KINDS`、`PROJECT_MEMORY_KINDS`、`EMPLOYEE_MEMORY_KINDS`、`MEMORY_KINDS_BY_SCOPE`、`isMemoryScopeKind` / `isMemoryKindForScope`、长度 / 预算常量 | 已实现 |
| 类型 | `src/shared/types/memory.ts` 并在 `src/shared/types.ts` 汇出（`MemoryItem` / `MemoryDraft` / `MemoryDraftUpdate` / `MemoryKind` / `MemoryScopeKind` / `MemoryScopeStat` 等） | 已实现 |
| 写入规则 | `src/main/memory/rules.ts`：内容规范化、按码点长度、敏感信息过滤、按作用域分类 / 重要度规整、内容哈希 | 已实现 |
| 物化文件 | `src/main/memory/store.ts`：`renderMemoryMarkdown`、`materializeGlobalMemory` / `materializeScopeMemory`（按路径串行队列 + 原子写入）、`memoryFilePath` / `globalMemoryFilePath`、`memoryKindOrderFor` / `memoryKindTitleFor`、`removeScopeMemoryFile` | 已实现 |
| 读取与注入 | `src/main/memory/inject.ts`：`resolveMemorySection`（项目 > 员工 > 全局）、`resolveGlobalMemorySection` / `resolveProjectMemorySection` / `resolveEmployeeMemorySection`、按作用域独立冻结快照、`selectPromptItems`、`touchMemoriesUsed`、`clearAllMemorySnapshots` / `removeSessionMemorySnapshot` | 已实现 |
| 提示词注入点 | `src/main/agents/claude/chat-runtime.ts`、`src/main/employees/runtime.ts`、`src/main/workflow/prompts.ts`、`src/main/workflow/node-executor/attempt-chain.ts`（Issues复用聊天链路） | 已实现 |
| IPC / Handler | `src/shared/contracts/ipc.ts`、`src/main/ipc/handlers/memory.ts`、`src/main/ipc/index.ts`、`src/main/ipc/handlerRegistry.ts`、`src/renderer/lib/ipc.ts` | 已实现 |
| 删除级联 / 会话清理 | `src/main/ipc/handlers/session.ts`（`session:deleteMany`）、`src/main/groups/service.ts`（`clearGroupHistory` / `deleteGroupWorkspace`）、`src/main/workflow/cleanup.ts`（`deleteWorkspaceData`）、`src/main/ipc/handlers/employee.ts`（`employees:delete`）、`src/main/ipc/handlers/project.ts`（`project:delete`） | 已实现 |
| 渲染层 | `src/renderer/components/memory/MemoryView/`：`index.tsx`、`Overview.tsx`、`ScopeView.tsx`、`Rail.tsx`、`MemoryCard.tsx`、`EditorDialog.tsx`、`shared.ts`、`useMemoryData.ts`、`useMemoryEditor.ts`；`src/renderer/stores/memoryStatus.ts` 构建状态 store；`App.tsx` 订阅 `memory:archiveStatus`，`Sidebar.tsx` 显示构建中状态，`CommandPalette.tsx` 入口；七语言 `shared/i18n/locales/*/memory.ts` | 已实现 |
| 自动归档纯函数 | `src/shared/memory-archive.ts`：关键词门禁（7 语言 + 剥离代码）、`buildMemoryArchivePrompt`（全局 / 多作用域两套 prompt）、`MEMORY_ARCHIVE_SCHEMA`、`parseMemoryArchiveOps`、`resolveMemoryArchiveScope`、`rerouteGlobalOpToProject`（主进程与测试共用） | 已实现 |
| 自动归档编排与写入 | `src/main/memory/archive.ts`：最近两轮读取 → 关键词 + 冷却门禁 → 一次 `complete()` → 作用域解析 / reroute → 三作用域校验规划（跨作用域哈希去重）→ 事务写 `memories` + `memory_jobs`（提交前确认项目 / 员工存活）→ 重建对应物化文件 → 回调 push；`activeArchives` 计数推送构建状态；永不抛错 | 已实现 |
| 自动归档触发 | 复用 `AgentService` 已有的 `onRunSucceeded`，在 `src/main/ipc/index.ts` 对 `source === "chat" \|\| source === "group"` 调用 `scheduleMemoryArchive`（`setImmediate` 异步旁路），并推送 `memory:changed`（`origin: "archive"`）与 `memory:archiveStatus` | 已实现 |
| 自动归档开关 | 原计划的记忆管理页开关 + `memory:getSettings` / `memory:updateSettings` / `memoryEnabled` 读写均已移除：当前归档无条件执行（仅关键词 + 会话冷却约束），契约与 UI 均无开关 | 未实现（已移除） |
| 测试 | `tests/memory-archive.test.ts`（关键词门禁 / 冷却 / 多作用域解析 / reroute / prompt / ops 解析 / 写入规划与保护规则等）、`tests/db-migrations.test.ts`（记忆 3 表与迁移版本）；已登记进 `package.json` 的 `test` | 已实现 |

---

## 10. 分阶段实施

### P0 — 骨架可用（手动记忆 + 注入）【已实现】

- `memories` 表、repository、类型、IPC CRUD（全局作用域起步，现已扩展为三类作用域）；
- 全局记忆编译与注入（含会话快照、工作流节点、Issues）；
- 手动新建 / 编辑 / 删除 / 置顶（恢复归档未实现）；
- 物化文件 `global.md`（现已扩展项目 / 员工独立物化文件）；
- 记忆管理页（侧栏「运行时」分组，「用量统计」上方）+ 七语言文案；
- 验收：新会话能读到手动写入的全局记忆；同一会话内记忆变化不改变其系统提示词。

### P1 — 关键词触发的自动归档【已实现】

- `AgentService` 收尾回调 `onRunSucceeded`（聊天与团队群聊）+ 关键词门禁（7 语言，剥离代码）+ 会话 60 秒冷却；
- 取本轮问答 + 上一轮问答 → 一次 `complete()` + JSON Schema 归纳（每个 op 带 `scope`）→ 与各作用域已有 active 记忆语义对比（`add / update / merge / skip`）；
- 宿主校验（作用域解析与 reroute、分类归一、长度、敏感信息、`targetId` 有效且同作用域 / 非手动 / 非置顶、跨作用域哈希与 pending 哈希兜底）；
- 事务写各作用域 `memories` + `memory_jobs`；有变更的作用域重建物化文件 + 推送 `memory:changed`；归档期间按并发会话数推送 `memory:archiveStatus`；
- 记忆管理页「自动归档」开关未实现（已从实现中移除，归档始终开启）；
- 验收：命中关键词的聊天 / 群聊轮次结束后自动出现 / 合并记忆；未命中零模型调用；同义偏好不会产生重复条目；手动与置顶记忆不被覆盖；失败不影响对话。

### P2 — 后续扩展与质量闭环【部分实现】

- 每日整理调度（03:00 / 启动补跑 / 一天一次）、跨条目去重合并 / 冲突归档 / 提重要度、保护手动与置顶、digest（未实现）；
- 聊天「记住：…」前缀实时写入（未实现）；
- 按需启用 `memory_ingestions` 水位线 / 空闲批量补抽（未实现）；
- 记忆管理页来源筛选、`memory_jobs` 决策记录查看；`workflow` / `domain` 分类拆分、`memory_fts`（未实现）；
- `CompleteOptions.model` 支持低成本模型配置（未实现）。

### P3 — 扩展作用域与可选增强【作用域已完成，其余待做】

- ~~员工记忆、项目记忆作用域（沿用 `scope_kind` / `scope_id` 与可见性矩阵，补 UI 与清理级联）~~ **已实现**（三类作用域分类、独立预算、多作用域 prompt 与语义去重、项目管理页、删除级联、快照清理均已落地）；
- 内置记忆 Skill / MCP 工具，让 Agent 在会话中主动检索与提交候选记忆（写入仍走宿主持久化，不直接改文件）（未实现）；
- `CompleteOptions.model` 支持 +「记忆整理模型」设置以降低成本（未实现）；
- 记忆导入 / 导出、与知识库互相转化（未实现）；
- 清空全部记忆入口、每日整理与归档恢复 UI（未实现）。

---

## 11. 验收清单

- [ ] 三类作用域（`global` / `project` / `employee`）均按 `(scope_kind, scope_id)` 正确隔离；分类白名单分别对应 6+1 / 6+1 / 4+1，未知分类归一为 `other`。
- [ ] 手动写入可按作用域落库并重建对应物化文件（`global.md` / `project/<id>.md` / `employee/<id>.md`）；当前会话快照不因此变化，新会话立即生效，点「刷新快照」后已开始会话下一轮生效。
- [ ] 每轮聊天 / 团队群聊结束先做关键词匹配（剥离代码块 / 行内代码、7 语言）：未命中不读消息、不调模型、不读记忆、不写库、不推送状态；工作流 / Issues会话不触发。
- [ ] 命中后受同一会话 60 秒冷却限制；冷却期内不调模型、不推送构建状态。
- [ ] 命中后输入为本轮问答 + 上一轮问答（截断）；不分析整段会话历史；附带当前可用作用域（全局 + 当前项目 + 当前员工）的已有 active 记忆（各最多 100 条）。
- [ ] 模型输出按 `scope` 拆分；不可用作用域丢弃；绑定项目时提到项目名 / 目录名的 `global add` 被 reroute 为 `project`；`output` 等共享分类缺省 `scope` 无法安全推断时丢弃。
- [ ] 自动归档先归纳候选记忆，再与同作用域同分类全部 active 记忆语义对比，输出 `add / update / merge / skip`；同义偏好不产生重复条目。
- [ ] `content_hash` 与唯一索引做字面兜底；同批次跨作用域共享 `pendingHashes` 并互查其它作用域 active 记忆；`update / merge` 后哈希正确更新。
- [ ] 自动归档不覆盖手动与置顶记忆；`targetId` 非法 / 跨作用域 / 低置信度被拒绝或降级；`update / merge` 保持目标分类。
- [ ] 自动归档输出经作用域分类白名单、`content` 限长（≤ 200 码点）、敏感信息模式校验；不合规内容不入库。
- [ ] 注入段按「项目 > 员工 > 全局」拼接，各作用域独立预算（15/1400、12/1200、10/1000）、独立快照、各自有冲突优先级声明、排序稳定；同一会话同一作用域快照字节级稳定；首次编译快照时回写 `last_used_at` / `use_count`。
- [ ] 物化文件可从 DB 重建、按路径串行写入；提示词中只出现存在的文件路径；Agent 不能直接改物化文件；员工 / 项目 id 非法时拒绝拼接快照路径。
- [ ] 删除会话 / 清空群历史 / 删除群：保留记忆、置空 `source_session_id`、保留标题快照、清理水位线与会话运行时快照；删除工作区：清理项目作用域数据与 `project/<id>.md`，断开其会话来源引用并清理水位线；删除员工：清理员工作用域数据与 `employee/<id>.md`；全局记忆不随二者删除。
- [ ] 记忆链路全部旁路：抽取 / 整理 / 注入失败不影响聊天、工作流、Issues与用量账本；多会合并发归档时 `memory:archiveStatus` 正确聚合 `activeSessions`，UI 最短展示 500ms。
- [ ] 七语言 i18n 键齐全；新增测试登记进 `npm test`；`npm run typecheck` 通过。
