# 09 Claude Code 适配层

## 1. 目的与边界

本层是 `AgentProvider` 的第一个、也是当前唯一实现。它把 Claude Code CLI 的协议细节全部封装在 `src/main/agents/claude/`，宿主不感知。

包含：

- CLI 可执行文件探测与版本升级；
- 命令行参数拼装（权限模式、工具授权、图片输入）；
- stream-json 协议解析（含 `can_use_tool` 控制帧与用量）；
- 会话 JSONL 定位、回放、删除与迁移；
- `~/.claude/settings.json` 读写；
- 模型列表拉取；
- 聊天 / 工作流共用的员工运行时投影；
- 运行现场配置摘要。

不包含：

- 会话 / 运行编排（在 `AgentService`，见 05）；
- UI（在 07 / 17）。

---

## 2. CLI 调用约定

文件：`src/main/agents/claude/index.ts`

### 2.1 首次调用

```bash
claude -p \
  --output-format stream-json \
  --verbose \
  --include-partial-messages \
  --input-format stream-json
```

### 2.2 恢复会话

```bash
claude -p --resume <session_id> \
  --output-format stream-json \
  --verbose \
  --include-partial-messages \
  --input-format stream-json
```

### 2.3 关键开关

| 开关 | 作用 | 为什么必须 |
|---|---|---|
| `-p` | print 模式（非交互） | 一次性执行 |
| `--output-format stream-json` | 每行一个 JSON 事件 | 流式解析的基础 |
| `--verbose` | `-p` 模式下输出 stream-json 需要它 | 不加会被 CLI 拒绝 |
| `--include-partial-messages` | 提供 `content_block_delta` | 打字机效果 |
| `--resume <id>` | 恢复会话 | 多轮上下文 |
| `--permission-mode <mode>` | 会话级权限快照 | `default` → `manual`；未知值不传 |
| `--permission-prompt-tool stdio` | 交互式工具授权 | CLI 用 `can_use_tool` 询问，应答写回 stdin |
| `--input-format stream-json` | 用户消息按 content block 传入 | 当前**始终传入**：图片输入、控制应答、中断控制请求都写回同一根 stdin |
| `--forward-subagent-text` | 把子代理文本 / 思考 / 工具调用带 `parent_tool_use_id` 转发到主事件流 | 新版本能力；detect 时用 `claude --help` 探测一次并缓存，旧版本不传 |
| `--append-system-prompt-file <path>` | 追加系统提示词 | 多行文本不能走命令行 |
| `--mcp-config` / `--strict-mcp-config` | 员工 MCP 投影 | 隔离全局 MCP（base home 不传 `--strict-mcp-config`） |
| `--effort <level>` | 推理档位（会话 / 员工级覆盖） | 仅当 `RunOptions.effort` 是合法档位（`shared/effort` 的 `low` / `medium` / `high` / `xhigh` / `max`）时传；未知值不传 |
| `--system-prompt-snapshot off` | 每轮重新渲染系统提示词 | 聊天运行通过 `extraArgs` 传入；群聊切换回答者时提示词必须跟着变。**较新 CLI 才有的开关**：先经 `claudeSupportsOption` 探测，支持才传（见 2.9） |

### 2.4 不传的参数

- **`--model` 仅在会话显式选择模型时传**：未选择时不传，模型由 `~/.claude/settings.json` 的 `ANTHROPIC_MODEL` / 别名决定；空字符串清洗后视同未选择。
- **`--effort` 仅在 `effort` 合法时传**：取值来自 `shared/effort.ts` 的 `EFFORT_LEVELS`（`low` / `medium` / `high` / `xhigh` / `max`）；未知值清洗后不传，退回 `settings.json` 的 `effortLevel` 或模型推荐档位。
- **`--permission-mode` 能映射就传**：会话级快照优先于 `permissions.defaultMode`；`permission.ts` 的 `toCliPermissionMode` 只放行 `manual` / `auto` / `acceptEdits` / `plan` / `dontAsk` / `bypassPermissions`，其中 settings 名 `default` 映射为 CLI 名 `manual`，其余无法识别的值才不传、退回本机配置。工作流与 Issues固定传 `bypassPermissions`。
- **会话运行不传 `--no-session-persistence`**：人工审核「要求修改」需要在同一 CLI 会话里续聊。一次性 `complete()` 生成（标题 / 提交信息 / 周报）会传该开关，避免留下临时会话。
- **`--permission-prompt-tool stdio` 仅在 `allowPermissionPrompts === true` 时传**：聊天入口传 true；工作流与 Issues无人值守，保持 false，CLI 按自身权限规则处理。该开关同时让 CLI 把 `AskUserQuestion` 工具暴露给模型并经控制通道发来问卷。

### 2.4.1 一次性文本生成（`complete`）

```bash
claude -p --output-format text --tools "" --no-session-persistence
# 调用方传入 jsonSchema 时（如会话标题）：
claude -p --output-format json --tools "" --no-session-persistence \
  --json-schema '<schema json>'
```

- `--output-format json` 时结果从 `structured_output` 取（个别版本回退 `result` 里的 JSON 文本）；
- `complete()` 默认 120 秒超时、异常输出只保留诊断尾部（stdout 尾部 2MB / stderr 尾部 4000 字符），支持 `signal` 取消。

### 2.5 prompt 走 stdin

```ts
// index.ts 当前始终启用 stream-json 输入
const streamInput = true;
stdin: buildUserInput(opts.prompt, opts.images, streamInput)
```

`buildUserInput`（`input.ts`）把正文与图片编码成单行 NDJSON 的 stream-json user 消息（图片在前、非空正文在后；纯图片不塞空 text 块）。`usesStreamJsonInput(images, streamJson)` 仍保留「有图 / 交互授权时用 stream-json，否则纯文本」的纯函数语义供测试与复用；`start()` 中 `streamInput` 固定为 `true`，因为控制应答与中断控制请求都要写回同一根 stdin，且 stdin 在收到 `result` 行前保持打开。

**为什么**：Windows 下经 `cmd.exe` 启动时，命令行参数中的换行会把整条命令截断，`--output-format` / `--mcp-config` 等后半段开关会整个丢失。工作流 prompt 与系统提示词几乎必然包含换行。

### 2.6 系统提示词走临时文件

```ts
const systemPromptFile = writeSystemPromptFile(opts.opts?.systemPrompt);
if (systemPromptFile) {
  args.push("--append-system-prompt-file", systemPromptFile.path);
}
```

临时目录：`os.tmpdir()/novastudio-system-<random>/system.md`，运行结束 `finally` 清理。

**为什么**：系统提示词同样是多行文本，不能作为命令行参数。

### 2.7 运行命令行的最终形态

```ts
[
  "claude",
  "-p",
  "--output-format", "stream-json",
  "--verbose",
  "--include-partial-messages",
  ...(sessionRef ? ["--resume", sessionRef] : []),
  ...(forwardSubagentText ? ["--forward-subagent-text"] : []),
  ...(cliPermissionMode ? ["--permission-mode", cliPermissionMode] : []),
  ...(model ? ["--model", model] : []),
  ...(effort ? ["--effort", effort] : []),
  ...(interactive ? ["--permission-prompt-tool", "stdio"] : []),
  "--input-format", "stream-json",
  ...(systemPromptFile ? ["--append-system-prompt-file", path] : []),
  ...extraArgs,   // --mcp-config / --strict-mcp-config / --system-prompt-snapshot off 等
]
```

prompt 通过 stdin 传入，不在参数里。`interactive = opts.allowPermissionPrompts === true`。

### 2.8 `onInvocation`

启动前把精确调用信息交给宿主：

```ts
{
  command: "claude",
  args: [...],
  cwd,
  // 当前始终为 stream-json 输入的说明文案（i18n: agents.invocation.stdinStreamJson）
  stdin: "任务输入（stream-json 用户消息；内容见「任务输入」章节）",
  env,
  envRemove,
  notes: [
    "prompt 通过 stdin 传入，不在命令行参数中（避免 Windows cmd.exe 截断换行）",
    "使用 --input-format stream-json 传入用户消息",
    // 仅 interactive 时：
    "本轮启用交互式工具授权：--permission-prompt-tool stdio（控制应答写回 stdin）",
    // 仅有系统提示词时：
    "系统提示词写入临时文件后通过 --append-system-prompt-file 传入",
    // 二选一：
    "模型来自会话配置：<model>（不写回 settings.json）" | "未传 --model：模型由本机 Claude settings.json 决定",
    // 二选一：
    "权限模式来自会话级配置：<mode>" | "未传 --permission-mode：权限由本机 Claude settings.json 决定",
  ],
}
```

### 2.9 开关能力探测（`features.ts`）

文件：`src/main/agents/claude/features.ts`（`claudeSupportsOption(option)`）

适配层按较新版本（claude 2.1.316）的开关集编写，旧版 CLI（如 2.1.234）不认识新开关：一旦传了未知选项，CLI 在参数解析阶段就报 `unknown option` 直接退出。

- **不能用 `--help` 判断**：部分开关是隐藏选项（如 `--permission-prompt-tool`），帮助文本里没有但 CLI 照样认；
- 用 `claude <开关...> mcp` 的真实调用做参数解析校验：未知选项在解析阶段即报错退出，已知选项则进入 `mcp` 子命令的帮助输出，全程不触达模型、不发 LLM 请求；
- 输出含 `/unknown option/i` 视为不支持；10 秒超时按不支持处理；结果按开关缓存（进程内只探测一次）；
- `detect()` 已安装时后台预热 `["--system-prompt-snapshot", "off"]` 的探测，首次聊天发送前就绪；
- 目前消费方：`chat-runtime.ts` 的 `snapshotArgs` —— 支持才把 `--system-prompt-snapshot off` 拼进 base / 员工 home 的 `extraArgs`；不支持时省掉该开关，换人后提示词快照可能沿用首轮（可接受的降级）。

---

## 3. stream-json 协议

### 3.1 每行一个 JSON 对象

```jsonc
// 初始化
{"type":"system","subtype":"init","session_id":"...","tools":[...]}

// 增量
{"type":"stream_event","event":{"type":"message_start",...},"session_id":"..."}
{"type":"stream_event","event":{"type":"content_block_delta",
  "delta":{"type":"text_delta","text":"..."}},"session_id":"..."}
{"type":"stream_event","event":{"type":"content_block_delta",
  "delta":{"type":"thinking_delta","thinking":"..."}},"session_id":"..."}

// 完整 assistant 消息（按 content block 逐条发，每条只带一个块）
{"type":"assistant","message":{"id":"msg_...","role":"assistant","content":[
  {"type":"text","text":"..."} |
  {"type":"thinking","thinking":"..."} |
  {"type":"tool_use","id":"toolu_...","name":"Read","input":{...}}
]},"session_id":"...","parent_tool_use_id":null}

// 工具回执
{"type":"user","message":{"role":"user","content":[
  {"type":"tool_result","tool_use_id":"toolu_...","content":"...","is_error":false}
]},"session_id":"..."}

// 最终结果
{"type":"result","subtype":"success","session_id":"...","result":"..."}
{"type":"result","subtype":"error_during_execution","is_error":true,
 "errors":["No conversation found with session ID: ..."]}
```

### 3.2 会话 id

每一行都带顶层 `session_id`。当前热路径由流式解码器 `createStreamDecoder` 产出的 `decodeStreamLine` 在同一次 `JSON.parse` 中同时取出会话 id、事件、控制帧与 `closeInput`：

```ts
const sessionId = typeof obj.session_id === "string" ? obj.session_id : null;
const control = decodeControlObject(obj);
if (control) return { sessionId, event: null, control };
const event = decodeObject(obj, names, buffer, resolveLineStarts);
return { sessionId, event, closeInput: obj.type === "result" };
```

`line-run` 优先使用 provider 提供的 `decodeLine`（Claude 即 `createStreamDecoder`）；仅在未提供 `decodeLine` 时才回退到 `extractSessionId(line)` + `decode(line)` 两个函数（已不再由 `parse.ts` 导出 `extractSessionId`）。非 JSON 行（如 CLI 自己打印的告警）在 `JSON.parse` 失败时返回 `null` 并被忽略。

### 3.3 子代理对话

`parent_tool_use_id` 非空且非空串 → **不进入主对话正文**，而是把该行的完整 `assistant` 块与 `tool_result` 包装成 `subagent_event`（`callId = parent_tool_use_id`），归到对应委派卡片的详情里；空字符串按主链处理（部分网关/版本用 `""` 表示无父调用）。实时转发依赖新版本 CLI 的 `--forward-subagent-text`；会话 JSONL 回放里 `isSidechain: true` 的子代理记录直接跳过主历史，详情由 `subagents/agent-<id>.jsonl` 按需读取。

主事件流另外解析子代理生命周期：

- `system` 的 `task_started` / `task_progress` / `task_updated` / `task_notification` → `subagent_status`；`task_started` 若带明确的 `task_type` 且不是 `local_agent`，在没有 `tool_use_id` 时忽略（避免 shell 等后台任务进入委派视图），其余记录在能取到 `task_id` / `tool_use_id` 时映射；
- `user` 消息里的 `<task-notification>` 文本（或 `origin.kind === "task-notification"`）→ `subagent_status`，不渲染成用户气泡；
- Agent / Task 工具回执携带的 `tool_use_result`（异步启动 / 同步完成）→ `subagent_status`，补全 `agentId` / 模型 / 状态 / 结果；
- 异步启动回执文本 `Async agent launched successfully` 作为缺少结构化结果时的兜底识别。

### 3.4 控制通道与用户询问

控制帧与对话事件共用 stdout。`decodeControlObject` 只处理：

- `type: "control_request"` 且 `request.subtype === "can_use_tool"` → `permission_request`：
  - 归一化 `toolName` / `displayName` / `description` / `input` / `permission_suggestions` / `decision_reason` / `decision_reason_type` / `tool_use_id`；
  - 当 `tool_name === "AskUserQuestion"` 时用 `parseAskUserQuestions(request.input)` 把 `questions`（`question` / `header` / `options` / `multiSelect`）归一化，供界面渲染问卷卡片；
  - 缺 `request_id` 或 `tool_name` 的帧忽略，让 CLI 按自身规则处理。
- `type: "control_cancel_request"` → `permission_cancel`，宿主只清掉待处理项，不写回应答。

宿主应答经 `permission.ts` 的 `encodeControlResponse` 写回 stdin：`type: "control_response"`，且 `request_id` 位于 `response` 对象内部（与 `control_request` 的顶层字段相反）。`allow` 时宿主把原始工具入参（或 `updatedInput`）原样回传；`AskUserQuestion` 的答案（`question` 文本 → 选项 label / 自定义文本）合并进 `updatedInput.answers` 后再写回。`AskUserQuestion` 跳过问题用 `allow` + 空 `answers`。

反向控制请求由 `control.ts` 生成：`stop_task`（按 `task_id = agentId` 结束后台子代理）与 `interrupt`（中断当前回合）。用户点「停止」时 `abortControlLines` 先逐个 `stop_task` 再发 `interrupt`，超时后才强杀进程树。`decodeStreamLine` 在 `result` 行上返回 `closeInput: true`，运行层据此关闭 stdin 让 CLI 退出。

---

## 4. 解码策略

文件：`src/main/agents/claude/parse.ts`

### 4.1 核心难点：assistant 是逐块发送的

Claude 的 `assistant` 事件**按 content block 逐条发**：一个 text 块、一个 tool_use 块就是两条 `assistant`，每条只带自己那一个块。

如果直接把单块当“本轮权威块”发出去，`appendEvent` 的 `message_end` 收敛规则会连同同一条消息里前面已经完成的块一起删掉——思考与正文会被随后的块吃掉。

### 4.2 解决方案：按消息归组

```ts
interface MessageBuffer {
  id: string | null;        // 当前 assistant 消息的 message.id
  blocks: AgentEvent[];     // 该消息已收到的全部可展示块
  sawTextDelta: boolean;    // 已收到 text_delta，完整 text 块不再重复发
  sawThinkingDelta: boolean;// 已收到 thinking_delta，完整 thinking 块不再重复发
}
```

- `stream_event.message_start` → 清空 buffer（含两个 delta 标记），并把 `event.message.usage` 转为 `usage` 事件（`scope: "context"`，上下文占用仪表的可靠来源）；
- `assistant` → 按 `message.id` 归组（未收到 `message_start` 时，`message.id` 变化会兜底清空已累积块），把本次块并入 buffer，只立即发送可展示的块：`tool_call`，以及尚无 delta 的 text / thinking，并附带本次 `message.usage` 的上下文 `usage`（即使本次块全是不可展示类型，也单独返回该上下文 `usage`）；**不在这里发 `message_end`**，避免 O(k²) 的整段重发；
- `stream_event.message_stop` → 若 buffer 非空，用 `{ type: "message_end", blocks: [...buffer.blocks] }` 一次性收敛并清空；
- `result` → 若 buffer 仍有未收敛块也补发一次 `message_end`；
- `appendEvent` 会把末尾累积块整段替换成这份全集，于是 delta 与完整块不重复，同一条消息里先到的块也不会被后到的块删掉。
- `assistant` 记录带 `isApiErrorMessage: true` 或字符串 `error` 时直接转成 `error` 事件并清空 buffer，避免错误信息被当模型发言；
- `assistant` / `message_start` 的 usage 只提供上下文快照，`result` 行的 usage 提供整轮累计（含 `modelUsage` 推导的 `contextWindow` 与 token 最多的主模型）。

### 4.3 工具回执是执行边界

并行工具调用时，`tool_result` 可能夹在同一条 assistant 消息的后续块之前到达。

```ts
if (type === "user") {
  // 先识别 <task-notification> → subagent_status
  const notification = mapTaskNotificationText(message?.content);
  if (notification) return notification;

  const events = mapToolResultBlocks(message?.content, names);
  // 再根据 tool_use_result 追加子代理状态，合并为 combined = [...events, ...subagentEvents]
  if (events.length > 0) {
    buffer.blocks = [];
    buffer.id = null;
    buffer.sawTextDelta = false;
    buffer.sawThinkingDelta = false;
  }
  return combined.length > 0 ? combined : null;
}
```

**为什么必须清空**：`appendEvent` 的收敛遇到中间夹着的 `tool_result` 就停住，只能整段追加；如果继续累积，回执之前的正文与 tool_call 会被重复一遍。重复的 tool_call 只有一份 result，界面上会永久停在“进行中”。

### 4.4 tool_use / tool_result 配对

协议里 `tool_result` 只有 `tool_use_id`，没有工具名。解码器在本次运行内维护：

```ts
type CallNames = Map<string, string>; // tool_use id → name
```

- `mapAssistantBlocks` 遇到 `tool_use` 时记录 `names.set(block.id, block.name)`；
- `mapToolResultBlocks` 用 `names.get(block.tool_use_id)` 补上 name，取不到回退 `"tool"`；同时把 `tool_result.content` 里的 `text` 块拼成 `output`，`image` 块（base64）单独提取为 `images`，避免把 base64 塞进正文。

### 4.5 内容块映射

```ts
function mapAssistantBlocks(content, names, resolveLineStarts?): AgentEvent[] {
  for (const block of content) {
    if (block.type === "thinking" && block.thinking) push { type: "thinking", content };
    if (block.type === "text" && block.text) push { type: "text", content };
    if (block.type === "tool_use" && typeof block.name === "string") {
      if (block.id) names.set(block.id, block.name);
      const display = describeTool(block.name, block.input);
      push {
        type: "tool_call", callId: block.id, name: block.name,
        input: block.input ?? {}, kind: display.kind, target: display.target,
        lineStarts: resolveLineStarts?.(block.name, block.input),
      };
    }
    // redacted_thinking / image 等忽略
  }
}
```

`describeTool` 位于 `src/main/agents/tool-display.ts`：除 read / write / exec / search / other 外，还会把 `Agent` / `Task` 归为 `subagent`（target 取 `description` / `subagent_type` / `prompt`）。`resolveLineStarts` 由 `file-lines.ts` 的 `createLineStartsResolver(cwd)` 注入，在工具真正执行前从磁盘旧文件定位 Edit / MultiEdit 的起始行号（Write / NotebookEdit 固定为第 1 行）；单文件超过 2MB 放弃定位，读取带 mtime+size 缓存，首次遇到某文件时先返回 `undefined` 并在后台异步读取，后续同一文件的调用命中缓存；定位不到时展示层不画行号。

### 4.6 result 错误子类型

```ts
if (type === "result") {
  const usage = mapResultUsage(obj);
  const isError = obj.is_error === true || subtype.startsWith("error");
  const finalBlocks = buffer.blocks.length > 0
    ? { type: "message_end", blocks: [...buffer.blocks] } : null;
  buffer.blocks = [];
  if (!isError) return finalBlocks ? (usage ? [finalBlocks, usage] : finalBlocks) : usage;

  const message = errors.join("\n").trim() || result.trim() || `Agent 执行失败（${subtype}）`;
  const error = { type: "error", message, fatal: true };
  const events = [
    ...(finalBlocks ? [finalBlocks] : []),
    error,
    ...(usage ? [usage] : []),
  ];
  return events;
}
```

**为什么**：CLI 某些错误以 0 退出，如果只看退出码会误判为成功。典型是 `--resume` 失效：

```json
{"type":"result","subtype":"error_during_execution","is_error":true,
 "errors":["No conversation found with session ID: ..."]}
```

失败轮次可能已产生 token 消耗，因此 `result` 错误会连同已累积的权威正文块（`message_end`）与 `usage` 一起上报；`error.fatal = true` 供宿主判定整轮失败（`system` 通道的 `api_error` 不标记 fatal）。

### 4.7 解码器生命周期

```ts
export function createDecoder(options?: { resolveLineStarts? }) {
  const names = new Map();
  const buffer = { id: null, blocks: [], sawTextDelta: false, sawThinkingDelta: false };
  return (line) => decode(line, names, buffer, options?.resolveLineStarts);
}

// 流式热路径：一次 JSON.parse 同时取 session_id、事件、控制帧与 closeInput
// 返回 { sessionId, event, control?, closeInput? } | null
export function createStreamDecoder(options?: { resolveLineStarts? }) { ... }
```

`start()` 使用 `createStreamDecoder` 接管实际解析（同时产出事件、控制帧与 `sessionId`），`createDecoder` 作为兜底通道并供测试使用。**每次运行新建解码器**：工具 id → 名称的映射只在本次运行内有效。

### 4.8 非 JSON 行

直接忽略（Claude 自己打印的告警等）。`decode` 与 `decodeStreamLine` 共用 `decodeObject`；`system` 记录由 `mapSystemRecord` 统一映射：`api_error` → `error`，`informational` 按 `level === "error"` 映射 error / warning，`task_*` 映射 `subagent_status`，其余子类型忽略。

---

## 5. 会话存储

文件：`src/main/agents/claude/sessions.ts`

### 5.1 存储位置

```
<CLAUDE_CONFIG_DIR 或 ~/.claude>/projects/<cwd 转义名>/<session-uuid>.jsonl
```

> 宿主进程设置了 `CLAUDE_CONFIG_DIR` 时，CLI 与历史回放 / 删除必须使用
> 同一个根目录；`sessions.ts` 通过 `claudeConfigDir()` 解析，不能硬编码
> `~/.claude`。

工作流节点使用独立配置目录时：

```
<configDir>/projects/<cwd 转义名>/<session-uuid>.jsonl
```

### 5.2 cwd 转义

```ts
function encodeCwd(cwd: string): string {
  return cwd.split(/[\\/:]/).join("-");
}
```

例：`C:\Users\a` → `C--Users-a`。

### 5.3 定位文件

```ts
export async function locateSessionFile(
  cwd: string,
  sessionId: string,
  configDir?: string | null,
): Promise<string | null> {
  if (!cwd || !sessionId) return null;
  if (!SESSION_ID_PATTERN.test(sessionId)) return null;
  const root = projectsRoot(configDir); // join(configDir || claudeConfigDir(), "projects")
  const file = `${sessionId}.jsonl`;

  // 1. 慢路径缓存命中过的目录名，避免每次重新扫描
  const cachedDir = locatedDirCache.get(locatedDirCacheKey(root, cwd));
  if (cachedDir) {
    const candidate = join(root, cachedDir, file);
    if (await exists(candidate)) return candidate;
    locatedDirCache.delete(locatedDirCacheKey(root, cwd));
  }

  // 2. 快路径：按 cwd 编码直接命中
  const fast = join(root, encodeCwd(cwd), file);
  if (await exists(fast)) return fast;

  // 3. 兜底：分批并行全量扫描，命中后记住目录名（缓存上限 256）
  const dirs = await readdir(root).catch(() => []);
  // 以 LOCATE_CONCURRENCY = 8 为一批并行 stat，命中则 rememberLocatedDir
}
```

**为什么需要兜底**：Windows 上 claude 生成的目录名大小写不稳定（`C--` vs `c--`），不能只靠字符串相等；会话 uuid 全局唯一，按文件名扫描不会误命中。慢路径发现的实际目录名按 `projectsRoot + 编码后的 cwd` 缓存，后续同一工作区直接走单次 `stat`。

### 5.4 路径安全

```ts
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
```

会话 id 会直接拼进文件路径，必须挡住 `/`、`\`、`.` 等分隔符，否则 `"../../x"` 这类 id 能让读取 / 删除跑到会话目录之外。

### 5.5 JSONL 记录

```jsonc
{"type":"user"|"assistant","message":{"role":...,"content":...},
 "uuid":"...","timestamp":"...","isSidechain":false}
{"type":"attachment"|"queue-operation"|"atis-latch"|...}
```

- 渲染 `user` / `assistant`，以及 `system` 里的 `api_error` / `informational`（转成 error / warning 事件），`task_*` 子代理记录转 `subagent_status`；
- `isSidechain: true` 的子代理对话跳过；
- `user` 记录带 `isMeta` 或 `isCompactSummary` 时跳过（系统注入 / 压缩摘要，不是用户发言）；
- `<task-notification>` 形式的 user 记录（或 `origin.kind === "task-notification"`）转成 `subagent_status` 挂到对应委派消息，不渲染成用户气泡；若调用发起时有记录，还会用通知时间推算 `durationMs`；
- `user.content` 为字符串 → 用户输入；
- `user.content` 为数组 → 先用 `userContentBlocks` 取数组里的真实正文 / base64 图片；再单独取 `tool_result` 追加到上一条 assistant 消息，并根据同记录的 `toolUseResult` 补 `subagent_status` 与 diff 行号（`Write` / `NotebookEdit` 固定第 1 行；`Edit` / `MultiEdit` 优先用 `originalFile` + `oldString` 定位，缺失时用 `structuredPatch` 的 hunk 位置，定位不到不编造）；
- `assistant.content` 经 `mapAssistantBlocks` 转事件；`isApiErrorMessage` 或字符串 `error` 记录转成 `error` 事件；没有可展示块（例如纯 image）时不进消息流，避免空气泡；
- CLI 会把同一条 assistant 响应按 content block 拆成多条记录（`message.id` 相同），回放时按 `lastAssistantMessageId` 合并到同一条消息，并行工具调用才能聚成一组；
- 回放结束后用 `<sessionDir>/<sessionId>/subagents/agent-*.meta.json` 补齐子代理模型 / 描述 / 类型与状态（`finished` → completed，否则 stopped）；meta 缺 `agentId` 时从文件名还原，按 `toolUseId` 匹配；
- `attachment` / `queue-operation` / `atis-latch` 等其余系统记录跳过。

> 升级前的旧会话（JSONL 仍在 `~/.claude` 或旧员工运行时目录）首次发送时，`copySessionFileToProjects` 会把旧 `configDir` 下的会话 JSONL 迁移到会话共享的 `projects/`（目标已存在则跳过；沿用旧文件所在目录名，保证 `--resume` 快路径命中），保证 `--resume` 不断档。

### 5.6 版本号

```ts
export async function fileVersion(ref, cwd, configDir): Promise<string | null> {
  const file = await locateSessionFile(cwd, ref, configDir);
  if (!file) return null;
  try {
    return String((await stat(file)).mtimeMs);
  } catch {
    return null;
  }
}
```

历史缓存用 mtime 判断是否失效。

### 5.7 删除

```ts
await rm(file, { force: true });      // 单文件只删自己
await rmdir(dirname(file));           // 仅空目录成功，非空抛错被忽略
```

**绝不做递归删除**：同一目录下可能存在其他会话文件。子代理完整对话由 `readSubagentTranscript` 读取 `<sessionId>/subagents/agent-<agentId>.jsonl`（同样校验 `SESSION_ID_PATTERN`），缺失返回 `null`。

---

## 6. 本机配置

文件：`src/main/agents/claude/config.ts`

### 6.1 路径

| 用途 | 路径 | 函数 |
|---|---|---|
| 配置根目录 | `$CLAUDE_CONFIG_DIR` 或 `~/.claude` | `claudeConfigDir()` |
| 全局技能 | `<configDir>/skills` | `claudeSkillsDir()` |
| settings | `<configDir>/settings.json` | `claudeSettingsPath()` |
| OAuth 凭证 | `<configDir>/.credentials.json` | `claudeCredentialsPath()` |
| 用户配置 / MCP | `$CLAUDE_CONFIG_DIR/.claude.json` 或 `~/.claude.json` | `claudeUserConfigPath()` |

> Claude 在设置 `CLAUDE_CONFIG_DIR` 时会把 `.claude.json` 放进该目录。

### 6.2 MCP 读写

```ts
export function readClaudeMcpServers(): Record<string, unknown>;
export function writeClaudeMcpServers(next: Record<string, unknown>): void;
```

写入规则：

- 只读改写顶层 `mcpServers`，保留其他键；
- 文件存在但无法解析时**拒绝写入**，避免覆盖用户其它重要配置；
- 使用临时文件 + rename 的原子写入（`writeJsonFileAtomicSync`）。

`stripApiEndpoint(pathname)` 会去掉误粘贴在路径末尾的 `/v1/messages`、`/v1/chat/completions`、`/v1/completions`、`/v1/responses` 等接口后缀（兼容不带 `/v1` 的写法；保留 `/anthropic` 这类网关前缀），settings 写入与模型列表候选地址共用同一规则。

### 6.3 官方端点判断

```ts
export function isOfficialBaseUrl(baseUrl: string): boolean {
  const trimmed = baseUrl.trim();
  if (!trimmed) return true; // 空值按官方处理
  try {
    return new URL(trimmed).hostname.toLowerCase() === "api.anthropic.com";
  } catch {
    return false;
  }
}
```

用于决定默认鉴权方式：官方 → `x-api-key`，第三方 → `Authorization: Bearer`。

---

## 7. settings.json 读写

文件：`src/main/agents/claude/settings.ts`

### 7.1 读取视图

`getClaudeSettingsView()` 返回 `AgentSettingsView`，字段映射：

| 视图字段 | settings.json 来源 |
|---|---|
| `agentId` | 固定 `"claude"` |
| `settingsPath` | `claudeSettingsPath()`（`<CLAUDE_CONFIG_DIR 或 ~/.claude>/settings.json`） |
| `exists` | `settings.json` 是否存在（不存在时按空对象读取） |
| `baseUrl` | `env.ANTHROPIC_BASE_URL` |
| `apiKey` | `env.ANTHROPIC_AUTH_TOKEN` 优先，其次 `env.ANTHROPIC_API_KEY` |
| `hasApiKey` | `apiKey` 是否非空 |
| `apiKeyHint` | 脱敏：`••••` + 后 4 位（长度 ≤ 4 时整体为 `••••`） |
| `provider` | `CLAUDE_CODE_USE_BEDROCK` / `_VERTEX` / `_FOUNDRY`，互斥 |
| `authMode` | `apiKeyHelper` 非空 → `api-key-helper`；否则有 `ANTHROPIC_AUTH_TOKEN` → `auth-token`；否则 `api-key` |
| `apiKeyHelper` | settings 顶层 `apiKeyHelper` |
| `customHeaders` | `env.ANTHROPIC_CUSTOM_HEADERS` |
| `httpsProxy` / `noProxy` | `env.HTTPS_PROXY` / `env.NO_PROXY` |
| `apiTimeoutMs` | `env.API_TIMEOUT_MS` |
| `maxOutputTokens` | `env.CLAUDE_CODE_MAX_OUTPUT_TOKENS` |
| `maxThinkingTokens` | `env.MAX_THINKING_TOKENS` |
| `disableNonessentialTraffic` | `env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` |
| `bedrockRegion` | `env.AWS_REGION` |
| `bedrockBaseUrl` | `env.ANTHROPIC_BEDROCK_BASE_URL` |
| `vertexProjectId` | `env.ANTHROPIC_VERTEX_PROJECT_ID` |
| `vertexRegion` | `env.CLOUD_ML_REGION` |
| `vertexBaseUrl` | `env.ANTHROPIC_VERTEX_BASE_URL` |
| `foundryResource` | `env.ANTHROPIC_FOUNDRY_RESOURCE` |
| `foundryBaseUrl` | `env.ANTHROPIC_FOUNDRY_BASE_URL` |
| `defaultModel` | `env.ANTHROPIC_MODEL`（`name[context]` 拆分） |
| `effortLevel` | settings 顶层 `effortLevel`（推理档位：`low` / `medium` / `high` / `xhigh` / `max`，空串表示未设置） |
| `modelAliases.<alias>` | `env.ANTHROPIC_DEFAULT_<ALIAS>_MODEL` + `_NAME`（只读，Nova 不编辑） |
| `modelCount` | 默认模型 + 四个别名按基础模型名去重计数 |
| `permissionMode` | `permissions.defaultMode`（未配置或空串回退 `DEFAULT_PERMISSION_MODE`，`manual` 归一为 `default`） |

### 7.2 模型 ID 格式

```ts
// "deepseek-flash[1M]" → { name: "deepseek-flash", context: "1M" }
function parseModelEntry(rawModel, rawName) { ... }

// { name: "deepseek-flash", context: "1M" } → "deepseek-flash[1M]"
function formatModelEntry(entry) { ... }
```

- `_MODEL` 存完整 ID（含上下文）；
- `_MODEL_NAME` 只存基础模型名；
- `modelCount` 按基础模型名去重统计；
- `parseModelEntry` 在 `settings.ts`，`formatModelEntry` 在 `models.ts`（解析 / 拼装规则共用）；`shared/model-context.ts` 另导出 `splitModelContext` / `parseContextWindow` / `resolveModelContext` / `modelWithConfiguredContext`，供聊天模型选择与上下文窗口仪表共用，其中只有配置为 1M 时才把后缀补成 CLI 识别的 `[1m]`。

### 7.3 写入规则

`saveClaudeSettings(draft)`：

- 主要改动 `env` 与 `permissions.defaultMode`，另会写入 / 删除 settings 顶层 `apiKeyHelper`；其余 hooks / plugins / statusLine 保留；
- 当前 Agent 配置页表单只提交 `baseUrl` / `apiKey` / `defaultModel` / `effortLevel` / `permissionMode`；其余草稿字段（`authMode` / `provider` / `apiKeyHelper` / `customHeaders` / 网络 / 运行限制 / 云厂商）由调用方按需传入，未传时保持原值；`effortLevel` 为 `undefined` 时保持、空串删除、非法值报错；`ANTHROPIC_DEFAULT_*_MODEL` / `_MODEL_NAME` 别名键不写入也不删除，原样保留；
- 写完返回最新的 `getClaudeSettingsView()`；
- `apiKey` 语义：`undefined` 保持、`""` 清除、其他更新；先删掉 `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_API_KEY` 再按落点写入；
- `authMode` 缺省时按 `isOfficialBaseUrl(baseUrl)` 推导（官方 → `api-key`，第三方 → `auth-token`），决定落点：
  - `api-key` → `ANTHROPIC_API_KEY`（x-api-key）
  - `auth-token` → `ANTHROPIC_AUTH_TOKEN`（Bearer）
  - `api-key-helper` → settings 顶层 `apiKeyHelper`（必填），不写 env key；仅当 `draft.authMode` 显式提供时才写入 / 删除 `apiKeyHelper`；
- 三个 provider 开关互斥：设置一个时删除另外两个，`provider: "anthropic"` 时三个全部删除；`provider` 缺省时不改动现有开关；
- 正整数校验：`API_TIMEOUT_MS` / `CLAUDE_CODE_MAX_OUTPUT_TOKENS` / `MAX_THINKING_TOKENS`（空串表示清除，非法值抛错）；
- `permissionMode`：`manual` 归一为 `default`，空值回落 `DEFAULT_PERMISSION_MODE`（settings 里叫 default，命令行开关叫 manual）；
- 原子写入。

### 7.4 `isEnvEnabled`

Claude Code 用同一套规则判断开关：空串 / `"0"` / `"false"` 视为关闭。读取时保持一致，避免页面显示已开启、CLI 实际没开。

---

## 8. 模型列表

文件：`src/main/agents/claude/models.ts`

### 8.1 请求

```
GET <baseUrl>/v1/models?limit=1000    // 首选
GET <baseUrl>/models?limit=1000       // 兜底：部分网关只在根路径提供
```

- Base URL 已带 `/v1` 时只请求 `/models?limit=1000`，不重复拼；
- 误粘贴完整接口地址（`/v1/messages` 等）时先还原成根路径；
- 以 `/anthropic` 结尾的兼容入口（如 DeepSeek）额外回退到去掉 `/anthropic` 的父路径，再试 `/v1/models` 与 `/models`；
- 空 Base URL 用官方 `https://api.anthropic.com`；
- 请求头：
  - `accept: application/json`
  - `anthropic-version: 2023-06-01`
  - `ANTHROPIC_CUSTOM_HEADERS` 解析后追加
  - `auth-token` → `Authorization: Bearer <key>`
  - `api-key` → `x-api-key: <key>`
  - `authMode` 缺省时按 `isOfficialBaseUrl` 推导（官方 → api-key，第三方 → auth-token）；`api-key-helper` 模式直接返回 `unsupported`，不要求 key；其它模式未传 key 直接报错；
- 15 秒超时（整组候选地址共用同一个 AbortController）；
- 主进程发起，避免渲染层 CORS。

### 8.2 可选能力与降级

模型列表不是 Anthropic 协议的一部分，Claude Code 运行时也不依赖它：
很多兼容网关只实现 `/v1/messages`，`/v1/models` 会返回 404。此时

- 依次尝试候选地址；
- 404 / 405（或 200 但响应不是可用模型列表）时换下一个候选；其它非 2xx（如 401 / 500）解析错误详情后直接抛错；
- 全部尝试完仍无结果时返回空列表 + `unsupported` 说明（附已尝试路径）；
- 界面把它展示为「可手动输入模型 ID」的中性提示，不当作配置错误。

`apiKeyHelper` 模式同理：无法代其请求模型列表，返回 `unsupported` 提示。

### 8.3 响应解析

兼容两种：

```json
{ "data": [{ "id": "claude-...", "display_name": "..." }] }
```

```json
{ "data": ["model-a", "model-b"] }
```

去重、过滤空 id、保留可选 `displayName` 与 `contextWindow`（兼容 `context_window` / `contextWindow`，仅接受正有限数并四舍五入）。`parseModels` 已导出供测试复用。

### 8.4 自定义请求头解析

```ts
// 模块内部函数，未导出
function parseCustomHeaders(raw: string): Record<string, string>;
```

每行 `Name: Value`，忽略空行与 `#` 注释；键名 / 值两端 trim。

---

## 9. 员工运行时投影

文件：`src/main/agents/claude/prepare.ts`（工作流）、`chat-runtime.ts`（聊天）、`employees/runtime.ts`（同步逻辑）

### 9.1 触发条件

```ts
// 工作流：只有绑定了数字员工的节点才准备员工运行时
if (input.mode !== "workflow" || !input.employee) return {};
```

聊天由 `prepareChatRun` 单独准备：普通会话使用 base home；团队群聊按本轮成员把其技能 / MCP 投影到会话内的员工 home。

### 9.2 目录结构

```
~/.novastudio/runtime/<employeeId>/
├── claude-home/
│   ├── settings.json        # 从 <configDir>/settings.json 同步
│   ├── .credentials.json    # 从 <configDir>/.credentials.json 同步（chmod 0600）
│   ├── skills/              # 只链接员工选中的技能
│   └── projects/            # CLI 会话 JSONL，--resume 的凭据
└── mcp.json                 # 只包含员工选中的 MCP
```

聊天会话的 home 位于 `<DATA_DIR>/runtime/<sessionId>/` 下：普通会话 / 通用助手用 `claude-home/`（base home），团队群聊成员用 `employees/<employeeId>/claude-home/`；会话根目录下另有共享的 `projects/`。**聊天会话的这些 home** 的 `projects/` 是指向共享 `runtime/<sessionId>/projects/` 的目录链接（junction / dir link），因此 `--resume` 能贯穿群成员；工作流 / Issues使用的员工共享 home（`~/.novastudio/runtime/<employeeId>/claude-home/`）的 `projects/` 由 CLI 直接写入，作为该员工的持久化会话凭据，不是链接。base home 还会把 `<configDir>`（`$CLAUDE_CONFIG_DIR` 或 `~/.claude`）下的 `skills` / `plugins` / `agents` / `commands` / `output-styles` 目录链接进来并复制全局 `CLAUDE.md`，其 `mcp.json` 写入全局 `mcpServers` 且**不传** `--strict-mcp-config`（保留项目级 `.mcp.json` 加载）；聊天员工 home 不链接上述全局目录，只同步 settings / 凭证并叠加该员工的技能 / MCP，且传 `--strict-mcp-config`。聊天 base / 员工 home 都会返回 `systemPrompt`（通用助手 / 员工人设 + 知识库 + 记忆段）。`purpose === "warmup"` 仅由 `ensureSessionBaseRuntime` 以 `employee = null` 调用，因此只走 base 分支并跳过群上下文与记忆扫描；员工路径每次 send 都会解析知识库与记忆。

### 9.3 同步规则

1. `settings.json` / `.credentials.json` 按 mtime + size 比对，变化才覆盖（settings chmod 0644、凭证 chmod 0600）；缺失时写 warning，并区分「没有凭证」与「已通过环境变量 / settings.json 的 key / apiKeyHelper 认证」（`hasClaudeAuth` 会检查凭证文件是否存在、宿主 `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_API_KEY`、以及 settings 视图的 `hasApiKey` / `apiKeyHelper`）；
2. 技能：仅处理绑定 `enabled` 的引用；勾选项优先创建目录链接，失败（跨盘 / 权限）回退复制并给出 warning；解绑立即删除；旧 `source` 路径必须落在全局 `~/.claude/skills` 内，`targetKey` 经 `isInside` 校验，禁止越出 home 的 skills 目录；
3. MCP：每次全量重写 `mcp.json`（空集也写），缺失定义会 warning 并跳过；仅处理 `enabled` 引用；定义优先取旧版内联字段（`assetId` 为空时，找不到再回退全局），否则按 `assetId` 从全局用户配置（`$CLAUDE_CONFIG_DIR/.claude.json` 或 `~/.claude.json`）的 `mcpServers` 取值；工作流与员工 home 配合 `--strict-mcp-config` 阻断全局 MCP；
4. 同一员工的运行时同步 / 布局迁移 / 删除共用一条员工串行队列；聊天会话的运行时准备按会话 id 串行（`sessions/runtime.ts` 的 `enqueueSession`），避免群聊路由 / 指派与 `agent:send` 发送前物化并发删建链接；
5. 旧版 `~/.novastudio/employee/<id>` / `employee-runtime/<id>` 在首次使用时迁移：优先整体 rename `claude-home`（失败退回复制并删除旧目录），`claude-home/projects` 整体保留；旧目录里的 skills / mcp.json 属于派生品，不迁移。聊天路径调用 `ensureEmployeeRuntimeLayout` 也会幂等执行旧资产目录清理。

### 9.4 返回

```ts
// 工作流（prepareClaudeWorkflowRun）
{
  configDir,
  env: { CLAUDE_CONFIG_DIR: configDir },
  extraArgs: ["--mcp-config", mcpConfigPath, "--strict-mcp-config"],
  warnings,
  injected: { mcpServers: [...], skills: [...] },
}

// 聊天（prepareClaudeChatRun）另带 systemPrompt，返回完整 PreparedChatRun；
// snapshotArgs = (await claudeSupportsOption(["--system-prompt-snapshot", "off"])) ? ["--system-prompt-snapshot", "off"] : []
// 员工 home 的 extraArgs 为 ["--mcp-config", "<home>/mcp.json", "--strict-mcp-config", ...snapshotArgs]，
// base home 为 ["--mcp-config", "<home>/mcp.json", ...snapshotArgs]；
// purpose === "warmup" 仍返回同一结构（含 base home 的 extraArgs / 通用助手 systemPrompt），
// 只是跳过群上下文与记忆扫描，宿主 ensureSessionBaseRuntime 仅取其中的 configDir。
```

`syncEmployeeRuntime` 自身返回 `{ employeeId, configDir, mcpConfigPath, warnings, syncedAt, injected }`。

### 9.5 为什么用 `--strict-mcp-config`

防止全局 MCP 意外泄漏给节点与员工 home。即使员工一个 MCP 都没选，也传空 `mcpServers`。

### 9.6 为什么 attempt 内配置目录稳定

人工审核「要求修改」需要在同一个 CLI 会话里续聊，因此 `configDir` 在整个 attempt 内保持不变，下一轮才能靠 `--resume` 找到会话文件。attempt 结束时只删除该会话的 JSONL，员工运行时目录作为共享环境继续保留；运行时可随时按数据库定义重建，唯一不可再生的是 `projects/`。

### 9.7 旧版内联 MCP

`src/main/employees/assets.ts`：

```ts
function inlineMcpDefinition(ref) {
  if (!ref.command?.trim()) return null;
  return {
    command: ref.command.trim(),
    args: splitArgs(ref.args ?? ""),
    env: parseKeyValueLines(ref.env ?? ""),
  };
}
```

`splitArgs` / `parseKeyValueLines` 来自 `shared/mcp.ts`，与 UI 预览共用同一套规则。仅在旧版员工引用没有 `assetId` 时优先使用内联定义，缺省回退全局 `mcpServers`。

---

## 10. 运行现场配置摘要

`describeRuntimeConfig()` 返回给 `execution.md` 的键值：

- 配置文件路径；
- 默认模型（`name[context]`）；
- 权限模式；
- Base URL；
- API Key（脱敏提示）；
- 每个已配置的模型别名；
- 宿主环境里所有 `ANTHROPIC_*` / `CLAUDE_*` / `MCP_*` 变量：
  - 名字含 `token|secret|password|passwd|auth|api[-_]?key|access[-_]?key|credential`（不分大小写）→ `（已隐藏，长度 N）`
  - 其他 → 原值。

**为什么记录宿主环境**：宿主进程里的接入变量会继承给 CLI，经常是“配置没错但行为不对”的真正原因。读取或展示异常时只返回一条读失败说明。

---

## 11. 版本探测与升级

```ts
detect: async () => {
  const status = await probeVersion("claude");
  if (status.installed) {
    probeForwardSubagentText(); // claude --help，5 秒超时，缓存结果
    // 预热开关探测（结果有缓存）：首次聊天发送前就绪，不额外阻塞
    void claudeSupportsOption(["--system-prompt-snapshot", "off"]);
  }
  return status;
}
```

执行 `claude --version`（`probeVersion`：单次 20 秒超时、超时类失败重试一次，见 08 §8），失败视为未安装；已安装时后台预热 `--forward-subagent-text` 与 `--system-prompt-snapshot off` 的能力探测。

升级相关（`upgrade.ts`）：

- `checkUpgrade`：先 GET `https://registry.npmjs.org/@anthropic-ai/claude-code/latest`（20 秒超时），失败退回 `npm view @anthropic-ai/claude-code version`（60 秒超时），用 `compareVersions` 判断是否有新版本；
- `install`：已安装时直接返回当前版本（不重复执行全局安装）；未安装时执行 `npm install -g @anthropic-ai/claude-code@latest`，完成后重新探测；PATH 尚未刷新导致探测不到时返回明确的「安装后未检测到」提示；
- `upgrade`：优先执行 `claude update`（10 分钟超时）；版本未升高且 CLI 未表示已是最新、且退出码非 0 或输出提到包管理器时，回退 `npm install -g @anthropic-ai/claude-code@latest`；
- `install` 与 `upgrade` 共用 `inFlight` 锁，同一时间只允许一个安装 / 升级任务；命令输出实时推送并最多保留尾部 32KB。

---

## 12. 已知边界

1. **多 Agent**：当前已接入 Claude Code 与 DeepSeek Harness 两个 provider（见 `28-DeepSeek-Harness适配层`）；工作流节点 / 员工未显式配置执行器时取默认 Agent 执行器（`defaultAgentId()`，未设置回退第一个 provider）。
2. **stream-json 协议随 CLI 版本变化**：解码器只覆盖当前已知字段；未知行忽略。
3. **会话目录大小写不稳定**：依赖全量扫描兜底。
4. **`--include-partial-messages` 可能增加事件量**：靠主进程 16ms 批量与前端合批（文本 48ms，结构事件立即 flush）消化。
5. **系统提示词临时目录**：依赖 `os.tmpdir()` 可写；清理失败不影响运行。
