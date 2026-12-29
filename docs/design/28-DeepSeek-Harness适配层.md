# 28 DeepSeek Harness 适配层

## 1. 定位与边界

`src/main/agents/dsh/` 是第二个 `AgentProvider` 实现（id `dsh`，displayName `DeepSeek Harness`，order 40，tone `teal`），通过本机 DeepSeek Harness 桌面客户端自带的 `dsh` 命令行以 **headless profile** 驱动一次性任务，支持 `--session-id` 恢复多轮。

- capabilities：`resume: true`、`sessionCleanup: true`、`skills: false`、`mcp: false`（员工级 Skill / MCP 投影尚未接入，工作机制是 `AGENTS.md`，与 Claude 的 skills / mcp.json 不同）；
- 暂不提供 `install` / `checkUpgrade` / `upgrade`：dsh 随桌面客户端分发，没有与 Claude（npm 全局包）对称的升级通道，界面只展示状态与配置位置；
- 没有 `--model` / `--effort` 命令行开关，模型与推理档位只能通过 profile 叠加层（`--patch`）的 `agent-default-model` 整行覆盖（见第 4 节）；
- 没有在线授权应答通道（无控制通道，不支持工具授权询问），`--approval-policy never` 直接拒绝需要人工批准的调用。

宿主侧完全按 Provider 契约驱动，不感知 dsh 的协议细节；本文件只描述 dsh 适配层的专属取舍。

---

## 2. 命令行与运行形态

文件：`src/main/agents/dsh/index.ts`（`buildHeadlessArgs` / `start` / `completeOnce`）

```bash
dsh headless \
  --patch <credentials.patch.yml> \
  [--patch <overlay.patch.yml>] \
  --json \
  [--permission-mode <preset>] \
  --approval-policy never \
  [--session-id <session-id>] \
  -
```

- **launcher 标志在前，app 参数在后**：`--patch` 必须在 `--json` 等 app 参数之前 —— launcher 遇到第一个不认识的 token 就把剩余部分交给 app；`--patch` 可重复，凭证恢复在前、运行叠加层在后（后叠加的在更上层生效）；
- **prompt 走 stdin**：`-` 表示从 stdin 读取，写完即关（dsh 读到 EOF 才开始任务）；不走命令行参数（Windows cmd.exe 会截断换行）；
- `--json` 输出逐行 JSON 事件流（`session` / `status` / `thinking` / `text` / `tool_call` / `tool_result` / `final` / `error`）；
- `--session-id` 收的就是 `session-<uuid>` 本体（`normalizeSessionRef` 恒等）；
- `complete()`（标题 / 提交信息 / 周报等一次性生成）：只带凭证叠加层、固定 `read-only` 权限预设、120 秒超时、只取 `final.text`，结束删除本次创建出来的 dsh 会话目录；不支持 `jsonSchema` / `onChunk`。

### 2.1 凭证恢复叠加层

headless profile 默认禁用托管凭证库（按环境变量 / `.env` 取 key）。Nova 是桌面客户端的伴生界面，用户已在 GUI 里保存的凭证理应可用：每次运行把以下内容写成临时 `--patch` 文件交给 `--patch`，读的仍是本机 `$DSH_HOME/.credentials.yaml`：

```yaml
- id: credentials
  disabled: false
- id: authorization
  disabled: false
- id: deepseek-account
  disabled: false
```

### 2.2 权限映射

文件：`src/main/agents/dsh/permission.ts`（`toDshPermissionMode`）——Nova（Claude 命名）权限模式 → dsh 权限预设：

| Nova 权限模式 | dsh 权限预设 |
|---|---|
| `bypassPermissions` | `danger-full-access` |
| `default` / `manual` / `auto` / `acceptEdits` | `workspace-write` |
| `plan` / `dontAsk` | `read-only` |
| 未知 / 空 | 不传（沿用会话已存策略） |

---

## 3. 配置来源与目录

文件：`src/main/agents/dsh/config.ts`

- `dshHome()`：`$DSH_HOME`（非空白）优先，否则 `~/.dsh`；支持 `~` 前缀展开（与 `@deepseek-ai/dsh-home-paths` 一致）；
- `dshSessionsRoot()`：`$DSH_HOME/sessions`；
- `dshHeadlessPatchPath()`：`$DSH_HOME/profiles/headless/cordis.patch.yml`（headless profile 的用户层）；
- `dshDesktopPatchPath()`：`$DSH_HOME/profiles/desktop/cordis.patch.yml`（DeepSeek Harness **桌面客户端** profile 的用户层）。

桌面客户端 profile 与 headless profile 相互独立：客户端「Models」页保存的 `llm-pi-ai` providers（自定义 API 地址与模型目录）和默认模型（`agent-default-model`）只落在 desktop profile，Nova 需主动读取并注入（第 4 节）。

---

## 4. 运行叠加层（模型 / 推理档位 / 客户端 Providers）

文件：`src/main/agents/dsh/index.ts`（`writeRuntimeOverlay`）、`src/main/agents/dsh/models.ts`

每次 `start` 生成临时 `overlay.patch.yml`，内容按需拼两段：

1. **客户端 providers 原文注入**：从 desktop profile 提取 `- id: llm-pi-ai` 行原文整块作为 `--patch` 叠加层 —— 不注入 headless 就不知道客户端配置的自定义网关路由（本机凭证已由凭证叠加层恢复，`apiKeyEnv` 可解析）；
2. **`agent-default-model` 整行覆盖**：`provider` / `model` 必填、`reasoningEffort` 可选：
   - 模型值统一为 `"<provider>/<model>"`，按**第一个** `/` 切分（模型 id 自身可含 `/`，如 `zhouzhijun/codex/gpt-6.2-astra`）；裸模型名沿用默认模型的 provider（`parseDshModelString`）；
   - 未显式指定模型时以客户端选择的默认模型为基准；客户端没有默认模型时取 `dsh headless --dump-config` 解析的 headless 默认（进程内缓存，失败回退 `deepseek-official/deepseek-flash`）；
   - 默认模型自带的档位只在**同路由**时兜底：员工显式换了模型时不会把默认模型的档位带过去；
   - 两者都没有时不生成叠加层（沿用 headless profile 自身默认）。

两者都没有时不生成叠加层。

### 4.1 推理档位映射与能力守卫

宿主（`agent-service/run.ts`）已按「调用方覆盖（员工运行时定义）→ 会话记录 `session.effortLevel` → 不传」解析出本轮的 `effort`，dsh 叠加层拿到的是解析后的值。

Nova 档位（`shared/effort.ts` 的 `EFFORT_LEVELS`：`low` / `medium` / `high` / `xhigh` / `max`）→ dsh 档位 id（`mapDshReasoningEffort`）：

| Nova | dsh |
|---|---|
| `low` | `low` |
| `medium` / `high` | `high` |
| `xhigh` / `max` | `max` |
| `off` | `off` |
| 其它 / 空 | 不映射（不传） |

**下发前守卫**（`dshModelSupportedEfforts(targetId)`）：目标模型明确不支持该档位（支持的 dsh 档位列表为空或不包含该档位）时**不写入 `reasoningEffort`** —— 手写网关模型未声明 `reasoningEfforts` 时 dsh 会报 `UNSUPPORTED_REASONING_EFFORT` 整轮失败；能力未知（目录型 provider，见 5.2）保持原样交由 dsh 运行时校验。

### 4.2 恢复会话的档位继承与自动重试

dsh headless 恢复会话（`--session-id`）有一条既定语义（见 dsh-agent README）：**本次部署路由（provider / model）与会话记录相同且省略档位时，保留会话里已保存的显式档位**；profile 叠加层无法显式清空同路由的旧档位。因此「员工在 Nova 里清空/改了档位」在旧会话上可能出现两种失败：

- 会话里记着旧档位（如 `high`），当前模型不支持任何档位 → 每轮恢复都继承旧档位并报 `UNSUPPORTED_REASONING_EFFORT`；
- 目录型 provider 的模型拒绝显式档位（能力未知、由 dsh 运行时校验）。

处理（`start` 内置，每个 provider 内聚）：

1. 可重试的首轮（`opts.sessionRef` 非空或叠加层实际写入了档位）先**暂扣 `error` 事件**，其余事件照常实时透传；
2. 若首轮失败且诊断为 `UNSUPPORTED_REASONING_EFFORT` / `does not support reasoning effort`（stderr 尾部或暂扣的 error 事件），丢弃暂扣事件与首轮尝试，**重建不含显式档位的叠加层（`dropEffort`），不带 `--session-id` 以全新会话重试一次**（模型 / providers 仍按原配置覆盖）；
3. 新会话的 `session` 事件给出新 id，经 `onSessionId` 上报，宿主（`handleRunCompletion`）把会话引用替换为新 id；旧会话不再被恢复（界面历史仍由 Nova SQLite 保留）；
4. 非重试路径（无会话引用且未下发档位）直接透传事件，不暂扣；重试只做一次，二次失败按普通失败收尾。

`onInvocation` 会在两次尝试前各上报一次（重试的 notes 注明「上一轮被拒……已改用新会话、不指定推理档位重试」），运行产物记录最终生效的那次。

---

## 5. 模型目录与推理档位能力

文件：`src/main/agents/dsh/models.ts`

### 5.1 模型来源

`listDshModelOptions()`（`provider.listModels()`）汇总三部分，统一为 `"<provider>/<model>"`：

1. **内置 deepseek-official 目录**（`@deepseek-ai/dsh-llm-deepseek` 的 `DEFAULT_MODELS`）：
   - `deepseek-official/deepseek-flash`（DeepSeek-V4.1-Flash）
   - `deepseek-official/deepseek-v4-pro`（DeepSeek-V4-Pro）
   - 两者都声明 `off / low / high / max` 四档推理力度，映射为 Nova 全部 5 个档位值；
2. **桌面客户端 `llm-pi-ai` providers 里声明的模型**（每次现读 desktop profile，客户端里新增 API 地址 / 模型后无需重启 Nova）；
3. **当前默认模型**（不在以上列表时补一条）。

### 5.2 能力判定（`AgentModelOption.reasoningEfforts`）

契约（`shared/contracts/agent.ts`）：`reasoningEfforts?: string[]` 为 Nova 档位取值子集；**缺省 = 能力未知（不约束界面）**，**空数组 = 明确不支持推理档位**。

`parseDshPiAiProviders(patchText)` 解析 desktop profile 的 `llm-pi-ai` 块（固定 2 空格缩进：provider 键 base+2、属性 base+4、`- id:` base+6、模型字段 base+8、`reasoningEfforts` 映射键更深），与 `dsh-llm-pi-ai` 一致：

| 模型写法 | dsh 侧语义 | Nova 判定 |
|---|---|---|
| `reasoningEfforts: false` | 显式不支持 | `[]`（不支持） |
| `reasoningEfforts:` 映射（子键为档位 key，如 `high: high`） | 支持所列档位 | 映射到 Nova 档位子集（如 `off`+`high` → `medium`/`high`） |
| 未声明 + provider 带 `api:` 字段（手写网关路由） | 不在内置目录，dsh 拒绝任何 `reasoningEffort` | `[]`（不支持） |
| 未声明 + provider 无 `api:`（目录型 provider，如 `openai`） | 沿用内置 catalog 能力 | 缺省（未知，不约束） |

同时输出 `effortsByModel`（模型 id → 声明的 dsh 档位 id 列表）供运行时守卫 `dshModelSupportedEfforts(modelId)` 查询（官方两个模型直接返回 `off/low/high/max`）。

### 5.3 界面联动

员工「运行时」页签与聊天模型选择器消费 `AgentModelOption.reasoningEfforts`：

- 当前模型不支持档位（`[]`）时推理档位下拉禁用并提示「当前模型不支持推理档位，已禁用；切换到支持推理的模型后可设置」（`assets.emp.runtime.effortUnsupported`），同时清空草稿里的残留档位；
- 只列出该模型支持的档位；切换到不包含当前档位的模型时自动清空已选档位；
- 未知能力（缺省）不约束，展示全部 Nova 档位。

---

## 6. 会话日志与清理

文件：`src/main/agents/dsh/sessions.ts`

- 会话日志在 `$DSH_HOME/sessions/<projectKey(cwd)>/<encodeSegment(sessionId)>/session.v<N>.jsonl[.zstd]`（当前代 v4 + 多帧 zstd 压缩），规则与 `@deepseek-ai/dsh-session-persistence-jsonl` 的 `format.ts` 对齐：
  - `encodeSegment`：`[A-Za-z0-9._-]` 原样保留，其余（含 `~`）转 `~XXXX`；`.` / `..` 特判；
  - `projectKey`：分隔符（`/` `\` `:`）连续折叠为 `-`，其余不安全字符 `~XXXX`，去首部 `-`，外包 `--...--` 并截断到 251；空结果用 `root`；
- `locateSessionFile(cwd, sessionId)`：先按 `projectKey(cwd)` 快速定位，找不到再遍历 `$DSH_HOME/sessions` 下所有项目目录按会话 id 兜底（cwd 大小写 / 尾部斜杠差异会让 projectKey 对不上）；同一目录有多个版本时取版本号最大的文件；
- `normalizeSessionRef` 恒等；
- `historyVersion` 恒返回 `null`、`readHistory` 恒返回 `[]`：dsh 会话日志是多帧 zstd（Electron 内置 Node 无 zstd API），宿主侧不做回放，**消息以 Nova SQLite 为权威**，正常运行链路（`prepareRunMessages`）不触发历史导入；
- `deleteSession` → `deleteSessionDir(cwd, ref)`：只删定位到的那一个会话目录，绝不碰项目目录。

---

## 7. 聊天运行时（AGENTS.md）

文件：`src/main/agents/dsh/chat-runtime.ts`（`prepareDshChatRun`）

dsh 没有 Claude 那种「每会话一份 CLI home」的布局；聊天侧只需要把本会话的运行指令写进 `<会话运行时根目录>/dsh-agents-home/AGENTS.md`，并用环境变量 `DSH_AGENTS_HOME` 把 dsh 的用户全局指令链接过去 —— 不污染 `~/.agents`，也不往用户工作区写 `AGENTS.md`（顺带隔离用户全局 `~/.agents/skills`）：

- 通用助手：`baseChatPrompt()`（普通会话）或 `groupCoordinatorPrompt()`（团队群聊，自称用 `manifest.displayName`「DeepSeek Harness」，不冒充 Claude）+ 群上下文段（`resolveGroupSection`）+ 全局 / 项目记忆段；
- 数字员工：身份 + 「唯一对外身份」规则（只有被明确询问底层模型 / 运行平台时才说明由 DeepSeek Harness 驱动）+ 员工系统提示词 + 群上下文 / 知识库段 + 员工 / 项目 / 全局记忆段；
- `purpose === "warmup"`（建会话时预热）只建目录并返回 `configDir` / `env`，不写提示词；
- `configDir` 固定为 `dshHome()`（仅作信息记录，会话树固定在 `$DSH_HOME/sessions`，与 `configDir` 无关）；
- 首次请求时 dsh 的 instructions 机制把 `AGENTS.md` 作为基线消息注入模型上下文；同路径 + 同内容在恢复时复用同一条基线，不重复注入。

工作流 / Issues 等不经过 `prepareChatRun`、直接带 `systemPrompt` 进 `start` 的入口：`start` 检测到没有 `DSH_AGENTS_HOME` 且有 `systemPrompt` 时，把它落成临时目录的 `AGENTS.md` 并以 `DSH_AGENTS_HOME` 指向该目录，运行结束后清理。

---

## 8. 事件流解码

文件：`src/main/agents/dsh/parse.ts`（`createStreamDecoder`，每次运行新建：记住 `callId → 工具名` 并累计整轮用量）

| dsh 行 | 映射 |
|---|---|
| `session` | 会话 id（`onSessionId`），无对话事件 |
| `status`（`phase: "step_end"`） | 累计 `usage`（`inputTokens` / `outputTokens` / `cacheReadTokens` / `cacheWriteTokens`）；其它 status 行忽略 |
| `thinking` / `text` | 对应的 `thinking` / `text` 事件（dsh 是提交后整块下发，无逐 token 增量） |
| `tool_call` | `tool_call`（记录 `callId → 工具名`；工具名 → 展示分类：`read`/`read_image`→read，`write`/`edit`/`apply_patch`→write，`glob`/`grep`/`web_search`/`web_fetch`→search，`bash`/`pwsh`→exec，`subagent`/`subagent_fork`→subagent，其余 other；目标字段按 `shared/tool-input.ts` 的 `TOOL_TARGET_KEYS` 取） |
| `tool_result` | `tool_result`（工具名按 `callId` 回查；`status: "error"` 时 `isError: true`；`error` 的 `{name, code, reason}` 持久化形状还原为可读文本追加到输出） |
| `final` | 有累计用量则先发 `usage` 事件；`reason.kind !== "completed"` 时用 `reason.error.message` 发 fatal `error` 事件（无 error 时用「DeepSeek Harness 本轮未成功完成（kind）」）；`completed` 不产生事件 |
| `error` | fatal `error` 事件（缺 message 时用兜底文案） |

- 没有控制通道（无 `control` 帧、无工具授权询问）；未知行 / 非 JSON 行忽略；
- 退出码为 0 但出现 fatal error（`final.reason.kind === "error"`）按失败处理（`handleRunCompletion` 统一口径）；
- 用量只在有 `step_end` 汇总时入账。

---

## 9. 已知边界

1. **员工级 Skill / MCP 未接入**：`capabilities.skills = false`、`mcp = false`，工作流 / 聊天准备时对员工绑定的技能与 MCP 只给告警不注入（AGENTS.md 机制与 Claude 的 skills / mcp.json 不同）；
2. **不回放历史**：多帧 zstd 无廉价宿主侧解析（Electron 内置 Node 无 zstd API），`readHistory` 为空，消息以 Nova SQLite 为权威；
3. **无在线授权**：`--approval-policy never`，需要人工批准的调用直接拒绝；工具授权询问弹窗对 dsh 不出现；
4. **无安装 / 升级通道**：随桌面客户端分发，Agent 配置页对 dsh 只读展示状态、配置位置与运行配置摘要（`agent:runtimeConfig`）；
5. **同路由「默认（不指定）」的档位语义**：dsh 恢复会话时同路由省略档位会继承会话里已保存的显式档位；要强制无档位只能换路由或换新会话（不支持档位时自动重试会改用新会话）；
6. **模型 / 档位只走叠加层**：dsh headless 没有 `--model` / `--effort` 开关，覆盖作用于本次进程的 profile，不改写用户 profile 文件。

---

## 10. 关键文件索引

| 功能 | 文件 |
|---|---|
| Provider 入口 / 叠加层 / 重试 | `src/main/agents/dsh/index.ts` |
| 静态元数据 | `src/main/agents/dsh/manifest.ts` |
| 配置路径 | `src/main/agents/dsh/config.ts` |
| 模型目录 / 档位能力解析 | `src/main/agents/dsh/models.ts` |
| 运行叠加层（`--patch`） | `src/main/agents/dsh/index.ts`（`writeRuntimeOverlay`） |
| 会话日志定位 / 清理 | `src/main/agents/dsh/sessions.ts` |
| 事件流解码 | `src/main/agents/dsh/parse.ts` |
| 权限预设映射 | `src/main/agents/dsh/permission.ts` |
| 聊天运行时（AGENTS.md） | `src/main/agents/dsh/chat-runtime.ts` |
| 测试 | `tests/dsh-parse.test.ts`、`tests/dsh-sessions.test.ts`、`tests/dsh-models.test.ts` |
