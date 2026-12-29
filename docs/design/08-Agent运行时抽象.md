# 08 Agent 运行时抽象

## 1. 目的与边界

本层回答一个问题：

> 宿主如何以统一的方式驱动任意一个「命令行 AI Agent」，而不把某家 CLI 的协议知识泄漏到会话、工作流、IPC 与 UI。

包含：

- `AgentProvider` 契约；
- provider 注册表；
- 子进程传输层（spawn / stdin / 环境 / 终止）；
- 行分隔协议运行器；
- 事件模型与合并规则；
- `AgentService` 的会话运行编排、历史缓存、清理；
- 工具授权询问（permission prompt）的宿主侧中转；
- 一次性文本生成（`complete`）的 provider 选择与聊天身份常量。

不包含：

- 具体 CLI 的 JSON 解析（在 provider 内，见 `09-Claude-Code适配层` 与 `28-DeepSeek-Harness适配层`）；
- 会话列表 / UI；
- 工作流调度（见 13-15）。

**核心原则**：provider 拥有自己的传输方式、行切分、事件解码、会话存储；宿主只消费归一化后的 `AgentEvent` 与 `RunResult`。

---

## 2. Provider 契约

文件：`src/main/agents/types.ts`

### 2.1 `AgentProvider`

```ts
export interface AgentProvider {
  readonly manifest: AgentManifest;

  detect(): Promise<AgentStatus>;

  checkUpgrade?(): Promise<AgentUpgradeCheck>;
  upgrade?(onProgress?: (chunk: string) => void): Promise<AgentUpgradeResult>;

  configInfo?(): AgentConfigLocation;

  describeRuntimeConfig?(): Record<string, string>;

  defaultPermissionMode?(): string;

  listModels?(): Promise<AgentModelListResult>;

  prepareRun?(input: AgentRunInput): PreparedAgentRun | Promise<PreparedAgentRun>;

  prepareChatRun?(
    input: ChatRuntimeInput,
  ): PreparedChatRun | Promise<PreparedChatRun>;

  start(opts: RunOptions): RunSession;

  complete?(opts: CompleteOptions): Promise<string>;

  install?(onProgress?: (chunk: string) => void): Promise<AgentInstallResult>;

  sessionFilePath?(ref: string, ctx: SessionContext): Promise<string | null>;

  normalizeSessionRef(rawId: string, ctx: SessionContext): string;

  historyVersion(ref: string, ctx: SessionContext): Promise<string | null>;

  readHistory(ref: string, ctx: SessionContext): Promise<Message[]>;

  deleteSession(ref: string, ctx: SessionContext): Promise<void>;

  readSubagentTranscript?(
    ref: string,
    ctx: SessionContext,
    agentId: string,
  ): Promise<Message[] | null>;
}
```

**可选能力**（缺省即表示该 Agent 不支持，宿主据此关闭入口或回退）：

| 方法 | 作用 |
|---|---|
| `checkUpgrade` / `upgrade` | 版本检查与升级；缺省时设置页不展示升级入口 |
| `configInfo` | 本机配置路径；缺省时 UI 不展示「打开目录」 |
| `describeRuntimeConfig` | 运行产物的配置快照（模型 / 权限 / 接入地址） |
| `defaultPermissionMode` | 新会话的初始权限快照；缺省表示没有权限档位概念 |
| `listModels` | provider 自带模型目录（`agent:models:list` 非 Claude 分支调用）；缺省表示没有独立模型目录 |
| `prepareRun` | 工作流节点的员工运行时准备（同步常驻目录，不做 attempt 级临时投影） |
| `prepareChatRun` | 聊天会话的运行时 home（普通会话用 base home，团队群聊按成员切换 home、共享同一份会话数据） |
| `complete` | 一次性文本生成（提交信息、标题、周报等） |
| `install` | 一键安装 Agent；缺省时设置页只展示手动安装命令 |
| `sessionFilePath` | CLI 侧会话文件的绝对路径（`@` 引用会话）；缺省时不提供该引用 |
| `readSubagentTranscript` | 读取某个子代理的完整对话（详情抽屉懒加载）；缺省 / 找不到时返回 `null` |

`prepareRun` 的输入是 `AgentRunInput`：`mode` / `sessionId` / `cwd` / `runtimeDir?`（工作流可用的临时目录，Claude 已改用员工常驻目录）/ `employee?` / `opts?`。

### 2.2 `AgentManifest` / 能力声明

来自 `shared/contracts/agent.ts`：

```ts
export interface AgentCapabilities {
  /** 是否支持 --resume 多轮 */
  resume: boolean;
  /** 会话数据是否在 CLI 侧，删除时要同步清理 */
  sessionCleanup: boolean;
  /** 是否支持按员工加载 Skill */
  skills: boolean;
  /** 是否支持按员工加载 MCP */
  mcp: boolean;
}

export interface AgentManifest {
  id: string;
  displayName: string;
  order: number;
  tone?: AgentTone;
  capabilities: AgentCapabilities;
  installCommand?: string;
}
```

**能力驱动的行为**：

- `resume=false`：后续运行不按已存引用恢复，每次都是新会话（本轮仍可能记录 `agentSessionId`，但不会用于 `--resume`）。
- `sessionCleanup=false`：删除会话时不调用 `deleteSession`。
- `skills=false` / `mcp=false`：工作流 / 聊天准备前只记录告警，不会从员工配置里剥离绑定；员工配置仍会原样交给 `provider.prepareRun` / `prepareChatRun`，由 provider 自行忽略（Claude 两项均为 true；DeepSeek Harness 两项均为 false，告警分支会触发）。

Claude 的 manifest：

```ts
{
  id: "claude",
  displayName: "Claude Code",
  order: 30,
  tone: "sky",
  capabilities: { resume: true, sessionCleanup: true, skills: true, mcp: true },
  installCommand: "npm install -g @anthropic-ai/claude-code",
}
```

DeepSeek Harness 的 manifest（详见 `28-DeepSeek-Harness适配层`）：

```ts
{
  id: "dsh",
  displayName: "DeepSeek Harness",
  order: 40,
  tone: "teal",
  capabilities: { resume: true, sessionCleanup: true, skills: false, mcp: false },
}
```

### 2.3 `RunOptions` — 一次调用的输入

```ts
export interface RunOptions {
  prompt: string;
  images?: InputImage[];             // 随本轮发送的图片（base64）
  cwd: string;
  mode?: "chat" | "workflow";
  sessionRef: string | null;
  model?: string;                    // 本轮模型覆盖（完整 ID）
  effort?: string;                   // 本轮推理档位覆盖（low / medium / high / xhigh / max）
  opts?: SessionOptions;             // 宿主内部注入，如 { systemPrompt }
  timeoutMs?: number;
  env?: Record<string, string>;      // 追加环境变量
  envRemove?: string[];              // 剔除环境变量
  extraArgs?: string[];              // provider 额外参数
  permissionMode?: string;           // settings 命名；provider 映射成命令行开关
  configDir?: string | null;         // CLI 配置目录（历史定位用）
  allowPermissionPrompts?: boolean;  // 本轮是否允许把工具授权询问交给宿主
  onEvent: (event: AgentEvent) => void;
  onSessionId: (rawId: string) => void;
  onInvocation?: (info: AgentInvocationInfo) => void;
  onControl?: (control: AgentControlMessage) => void;  // 带外控制，不进聊天事件流
}

export type AgentControlMessage =
  | { type: "permission_request"; request: PermissionPromptRequest }
  | { type: "permission_cancel"; requestId: string };
```

`effort` 与 `model` 同属「本轮覆盖」：provider 自行映射成自己的开关（Claude 为 `--effort`，DeepSeek Harness 走 profile 叠加层），不写配置文件；取值来自 `shared/effort.ts` 的 `EFFORT_LEVELS`（`low` / `medium` / `high` / `xhigh` / `max`），未知值不传。

### 2.4 `RunSession` — 运行句柄

```ts
export interface RunSession {
  readonly done: Promise<RunResult>;
  readonly aborted: boolean;
  abort(): void;
  /** 把一行控制应答写回子进程 stdin；已结束 / 被中断时返回 false */
  respondControl?(line: string): boolean;
  /** 回答一次工具授权询问；provider 负责编码成自己的协议 */
  respondPermission?(
    requestId: string,
    decision: PermissionPromptDecision,
  ): boolean;
}
```

### 2.5 `PreparedAgentRun` — provider 准备的环境

```ts
export interface PreparedAgentRun {
  configDir?: string | null;
  env?: Record<string, string>;
  envRemove?: string[];
  extraArgs?: string[];
  warnings?: string[];
  injected?: {
    mcpServers: string[];
    skills: string[];
  };
}
```

宿主只负责应用这些返回值，不感知它们如何生成。

### 2.6 `AgentInvocationInfo` — 审计信息

```ts
export interface AgentInvocationInfo {
  command: string;
  args: string[];
  cwd: string;
  stdin?: string;
  env?: Record<string, string>;
  envRemove?: string[];
  notes?: string[];
}
```

用于写 `execution.md`，排查“到底哪个参数不对”。

### 2.7 聊天运行时与一次性生成

聊天与工作流的环境形态不同：普通会话只用 `runtime/<sessionId>/claude-home`；团队群聊成员各用一份 home（`employees/<employeeId>/claude-home`），与 base home 共享同一个 `projects/` 目录，`--resume` 才能贯穿所有群成员。工作流节点则复用员工级常驻运行时。宿主只分配路径，provider 决定目录布局。

```ts
export interface ChatRuntimePaths {
  root: string;         // ~/.novastudio/runtime/<sessionId>/
  projectsDir: string;  // root/projects，所有 home 共享的 CLI 会话数据
}

export interface ChatRuntimeInput {
  session: Session;
  employee: DigitalEmployee | null;  // null = 通用助手
  paths: ChatRuntimePaths;
  purpose?: "send" | "warmup";  // warmup 仅建会话时准备 base home，跳过群上下文与记忆扫描
}

export interface PreparedChatRun extends PreparedAgentRun {
  configDir: string;
  systemPrompt?: string;  // 员工人设 / 知识库 / 通用助手边界提示
}
```

`CompleteOptions` 用于「不建会话、不开工具、只要最终文本」的任务（提交信息、标题、周报）：`prompt` / `cwd` / `timeoutMs` / `onChunk` / `signal` / `jsonSchema`。provider 选择逻辑在 `src/main/agents/complete.ts` 的 `resolveCompletionProvider(purpose)`：优先设置里的 `defaultAgent`；若该 provider 存在但不具备 `complete` 会直接报「不支持该用途」，配置的 id 不存在才回退到第一个具备 `complete` 的 provider；一个都没有同样抛错。

传 `jsonSchema` 时，支持结构化输出的 provider（Claude CLI：`--output-format json --json-schema`）会把结果约束成符合 schema 的对象，并让 `complete()` 返回该对象的 JSON 字符串（优先取 `structured_output`，缺失时回退 `result`；诊断信息混入时从后往前找最后一个可解析对象）。不支持的 provider 按纯文本返回，调用方需兼容两种形态。

`src/main/agents/chat-identity.ts` 导出两个宿主身份常量：`BASE_CHAT_NAME`（「通用助手」，普通会话 / Issues 的默认回答者文案）与 `GROUP_ASSISTANT_NAME`（「Claude」，团队群聊中协调者的成员名）。它们属于宿主概念，不属于任何具体 CLI，聊天运行时、群协议与 IPC 共用，避免反向依赖会话模块。

**协调者成员名随团队绑定的执行器走**：`src/main/agents/coordinator-name.ts` 的 `coordinatorAssistantName(agentId)` —— `claude` / 空值返回 `GROUP_ASSISTANT_NAME`（「Claude」），其它 provider 返回其 `manifest.displayName`（如「DeepSeek Harness」）；独立成模块以避免 registry ↔ chat-identity 循环依赖。群聊系统提示、分派来源标签、协作链路快照都用它取协调者名（渲染层对应 `lib/default-assistant.ts` 的 `groupAssistantName(agentId, agents)`）。

---

## 3. Provider 注册表

文件：`src/main/agents/registry.ts`

```ts
const modules = import.meta.glob<{ provider?: AgentProvider }>(
  ["./*/index.ts", "!./agent-service/index.ts"],
  { eager: true },
);
const PROVIDERS = Object.values(modules)
  .map((m) => m.provider)
  .filter((p): p is AgentProvider => Boolean(p?.manifest));

export function listProviders(): AgentProvider[] {
  return [...PROVIDERS].sort((a, b) => a.manifest.order - b.manifest.order);
}

export function getProvider(id: string): AgentProvider | undefined {
  return PROVIDERS.find((p) => p.manifest.id === id);
}
```

**约定**：

- 每个 provider 是一个目录：`src/main/agents/<id>/index.ts` 必须导出 `provider`；
- 必须排除 `agent-service/`（它也带 `index.ts`，但不是 provider，且会与 service → registry 形成循环依赖）；
- 可选 `manifest.ts` / `parse.ts` / `sessions.ts` / `prepare.ts` / `chat-runtime.ts` / `control.ts` / `input.ts` 等；
- 展示顺序由 `manifest.order` 决定，与目录名无关；
- 至少一个有效 provider，否则启动抛错。

**默认 Agent 执行器**（`src/main/agents/default-agent.ts`）：`defaultAgentId()` 读取设置 `defaultAgent`（Agent 配置页「默认 Agent」开关 / 通用设置下拉维护），配置的 id 未注册时回退 `listProviders()[0]`。以下场景未显式配置执行器时都取它：

- 数字员工运行时（员工 `agentId` 为空：聊天发送、工作流节点、Issues、发送前运行时准备）；
- 新建团队群（`group:create` 未显式指定主 Agent 执行器时，绑定进 `groups.agent_id` / 会话 `agent_id`，之后不随默认切换回写）；
- 工作流节点未绑定员工 / 员工未指定执行器的 `resolveAgentId()`；
- 一次性生成 `resolveCompletionProvider` 的兜底选择。

**新增 Agent 的步骤**：

1. 新建 `src/main/agents/<id>/index.ts`，导出 `provider`；
2. 在 `manifest.ts` 声明 id / 能力 / 安装命令；
3. 实现 `start`（可复用 `startLineRun`）；
4. 实现历史相关方法；
5. 需要自带模型目录时实现 `listModels`；
6. 不需要改 registry、engine、IPC、UI。

---

## 4. 传输层

文件：`src/main/agents/transport.ts`

职责：把命令跑起来，把 stdout / stderr 原样吐出来。**不切行、不解析 JSON、不知道 Agent 存在。**

### 4.1 `spawnChild`

```ts
export function spawnChild(
  args: string[],
  cwd: string,
  envOverrides: Record<string, string> | undefined,
  envRemove: string[] | undefined,
  handlers: TransportHandlers,
): Transport;
```

`TransportHandlers`：

```ts
interface TransportHandlers {
  onData: (chunk: string) => void;     // stdout：协议数据
  onStderr?: (chunk: string) => void;  // stderr：诊断，单独通道
  onExit: (exitCode: number) => void;
}
```

### 4.2 Windows 特殊处理

Windows 下：

```ts
const file = "cmd.exe";
const argv = ["/d", "/s", "/c", `"${args.map(quoteForCmd).join(" ")}"`];

spawn(file, argv, {
  cwd,
  windowsHide: true,
  env: buildEnv(envOverrides, envRemove),
  windowsVerbatimArguments: true,
});
```

**为什么**：

- `claude` 通常是 npm 全局安装的 `.cmd`，必须经 `cmd.exe` 解析；
- Node 默认的逐参数引号只处理空白 / 双引号，不处理 cmd 的 `& | < > ^ ( ) % !`；
- `windowsVerbatimArguments` + 自己拼串 + 外层引号，配合 `/s` 由 cmd 去掉外层、保留参数自己的引号。

**引号规则**：

```ts
const NEEDS_QUOTE = /[\s"&|<>^()]/;
function quoteForCmd(arg: string): string {
  if (arg === "") return '""';
  return NEEDS_QUOTE.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
}
```

> `%VAR%` 展开是 cmd 自身语义，加引号也无法阻止；正常路径 / ID / 配置路径不会包含它。

### 4.3 环境变量

```ts
function buildEnv(overrides, remove) {
  const env = { ...process.env, ...overrides };
  for (const key of remove ?? []) delete env[key];
  return env;
}
```

**`envRemove` 必须最后生效**：否则 `process.env` 里的同名变量会在展开时重新出现，覆盖节点自己的隔离配置。

### 4.4 进程退出

- `close` 优先：保留尾部输出；
- spawn 失败（`error` 事件）走 `onStderr` 并立即 `reportExit(-1)`；
- `exit` 后留 500ms 宽限：如果 `close` 不来（MCP / hook 等孙进程持有 stdio），主动收尾；
- `reportExit` 保证只回调一次；stdin 写入错误被吞掉，避免进程退出后的 EPIPE 变成未捕获异常。

### 4.5 终止

```ts
kill() {
  if (process.platform === "win32" && child.pid) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  child.kill();
}
```

**为什么 Windows 用 taskkill**：子进程是 `cmd.exe`，只 kill 它不会带走 `claude`；`/T` 终止整棵进程树，避免取消后仍在后台跑。

### 4.6 写入 stdin

```ts
writeInput(data) { child.stdin?.end(data); }  // 写完即关（text 输入）
write(data)     { child.stdin?.write(data); } // 保持管道打开（控制应答）
endInput()      { child.stdin?.end(); }       // 显式关闭
```

prompt 必须走 stdin：Windows 下命令行参数中的换行会被 cmd 截断，后半段参数全部丢失。

stdin 同时承担双向控制通道：当前 Claude provider 统一使用 `stream-json` 输入并保持 stdin 打开，CLI 通过 stdout 发来 `can_use_tool`，宿主把 `control_response` 写回同一根 stdin，收到 `result` 行后再由 line-run 关闭。中断时的 `stop_task` / `interrupt` 控制请求也写回同一根 stdin。

### 4.7 `stripAnsi`

过滤：

- CSI：颜色 / 光标 / 清屏 `\x1b[...X`
- OSC：窗口标题 `\x1b]...`
- 字符集选择 `\x1b(B` 等
- 单字符 ESC 序列
- 控制字符、`\r`

**为什么**：PTY / 子进程可能输出控制序列，会破坏 JSON 行解析。

### 4.8 `createLineBuffer`

```ts
push(chunk): string[]  // 返回本次凑齐的完整行，尾部残片留到下次
take(): string         // 进程退出时取走残片
```

单行超过 16MB 会丢弃并告警，避免畸形 JSON 把内存拖垮；`searchFrom` 记录上次扫描位置，跨 chunk 的超长行不会每次从头重扫。

### 4.9 `execCli`

签名 `execCli(args: string[], timeoutMs: number): Promise<string>`，用于安装探测、`npm view` 等一次性调用：

- Windows：`cmd.exe /d /s /c <commandLine>`
- 其他：直接 `execFile(args[0], args.slice(1))`
- `windowsHide: true`
- 带超时，返回 stdout

### 4.10 一次性子进程登记

文件：`src/main/agents/child-processes.ts`

`completeOnce`（会话标题 / 周报 / 提交信息等）以及安装、升级命令不属于 Agent 会话，`AgentService` 的运行表看不见它们；provider 拉起后用 `trackChildProcess(transport)` 登记，正常结束注销，应用退出时主进程生命周期调用 `shutdownAllChildProcesses()` 统一终止（Windows 上仍走进程树 kill），避免 Electron 退出后残留 CLI / npm 进程。

---

## 5. 行分隔运行器

文件：`src/main/agents/line-run.ts`

适用：stdout 按行输出、每行可独立解码的 CLI（Claude Code）。

### 5.1 输入

```ts
export interface LineRunConfig {
  args: string[];
  cwd: string;
  timeoutMs?: number;
  env?: Record<string, string>;
  envRemove?: string[];
  stdin?: string;
  keepStdinOpen?: boolean;           // 双向控制通道：写完不关，等 result
  onControlMessage?: (control: AgentControlMessage) => void;
  /** 中断前写入 stdin 的控制行（如 stop_task / interrupt）；参数为仍在运行的子代理任务 id */
  abortControlLines?(taskIds: string[]): string[];
  extractSessionId?(line: string): string | null;
  decode?(line: string): AgentEvent | AgentEvent[] | null;
  /** 合并解析：一次 JSON.parse 同时给出 sessionId / 事件 / 控制帧 / 是否关 stdin */
  decodeLine?(line: string): {
    sessionId: string | null;
    event: AgentEvent | AgentEvent[] | null;
    control?: AgentControlMessage;
    closeInput?: boolean;
  } | null;
}
```

### 5.2 生命周期

```mermaid
stateDiagram-v2
  [*] --> Running
  Running --> Running: stdout 行 → decode → onEvent
  Running --> Settled: 进程退出
  Running --> Aborted: 用户 abort()
  Running --> TimedOut: 超时
  Running --> StartFailed: spawn 抛错
  Settled --> [*]
  Aborted --> [*]
  TimedOut --> [*]
  StartFailed --> [*]
```

### 5.3 两个关键标志

| 标志 | 语义 | 影响 |
|---|---|---|
| `aborted` | 用户主动中断 | 不记为失败，不带错误信息 |
| `muted` | 已中断 / 已超时 / 启动失败 | 抑制后续输出与重复事件 |

**不能混用**：如果把超时、启动失败也当成 `aborted`，调用方会把失败误判为用户中断。

### 5.4 超时

```ts
timer = setTimeout(() => {
  const message = `Agent timed out after ${Math.round(timeoutMs / 60000)} min`;
  emit({ type: "error", message, fatal: true });   // 必须在 muted 之前发
  muted = true;
  transport?.kill();
  finish(-1, message);
}, timeoutMs);
```

默认 30 分钟，可由设置 `agentTimeoutMinutes` 覆盖。

### 5.5 中断

```ts
abort() {
  if (settled) return;
  aborted = true;
  muted = true;
  // 优雅中断：stdin 仍打开且配置了 abortControlLines 时，先写控制行
  // （Claude 为逐个 stop_task + interrupt），关闭 stdin，等待 1500ms 优雅宽限，
  // 仍未退出再强杀进程树；总兜底 1500 + 1500ms 后主动 finish(-1)。
  // 否则直接 kill，并在 1500ms 后兜底 finish(-1)。
}
```

### 5.6 stderr

只保留尾部 4000 字符，用于非零退出的诊断；不进入协议解析。

### 5.7 退出收尾

- 先处理行缓冲残片（最后一行可能没有换行）；
- 非零退出且没有 error 事件时，补一条 `error`；
- `RunResult.error` 同时携带诊断，供宿主恢复策略使用。

### 5.8 行处理

```ts
const handleLine = (raw) => {
  const line = raw.trim();
  if (!line) return;
  // 优先合并解析：一次 JSON.parse 同时拿到会话 id 与事件
  if (config.decodeLine) {
    const out = config.decodeLine(line);
    if (!out) return;
    if (out.sessionId) handlers.onSessionId(out.sessionId);
    if (out.control !== undefined) {        // 控制帧不进对话事件
      config.onControlMessage?.(out.control);
      return;
    }
    if (out.closeInput) endInput();          // result 到达：关闭 stdin
    if (!out.event) return;
    for (const event of toArray(out.event)) emit(event);
    return;
  }
  const sid = config.extractSessionId(line);
  if (sid) handlers.onSessionId(sid);
  const decoded = config.decode(line);
  if (!decoded) return;
  for (const event of toArray(decoded)) emit(event);
};
```

**每次运行新建解码器**：它需要记住本次运行内的工具调用 id → 工具名映射。

### 5.9 控制通道

`keepStdinOpen` 打开时，`RunSession.respondControl(line)` 向 stdin 追加一行（运行结束 / 中断后返回 false）。`line-run` 不解释控制协议，只负责把 `decodeLine` 拆出的 `control` 交给 `onControlMessage`，并把 `closeInput`（Claude 为 `result` 行）转成 `endInput()`。中断时若提供 `abortControlLines`，会先把这些控制行写入 stdin 再关闭，并在 1500ms 宽限后才强杀进程树（见 5.5）。

---

## 6. 事件模型

类型见 `src/shared/types/agent-events.ts`（`src/shared/types.ts` 统一 re-export）：

```ts
export type ToolKind = "read" | "write" | "exec" | "search" | "subagent" | "other";

export type AgentEvent =
  | { type: "thinking"; content: string }
  | { type: "text"; content: string }
  | ({ type: "reference" } & DisplayReference) // 用户消息里的引用标签
  | ({ type: "image" } & ImagePayload)   // 只出现在用户消息；data? 为无前缀 base64，ref? 为落盘附件
  | { type: "thinking_delta"; delta: string }
  | { type: "text_delta"; delta: string }
  | { type: "tool_call"; callId?: string; name: string; input: unknown;
      kind: ToolKind; target: string; lineStarts?: number[] }
  | { type: "tool_result"; callId?: string; name: string; output: string;
      isError?: boolean; images?: ToolResultImage[] }
  | { type: "error"; message: string; fatal?: boolean }
  | { type: "warning"; message: string }
  | { type: "usage"; inputTokens: number; outputTokens: number;
      cacheCreationInputTokens: number; cacheReadInputTokens: number;
      scope?: "context"; contextWindow?: number; model?: string;
      costUsd?: number; durationMs?: number }
  | { type: "subagent_status"; callId?: string; agentId?: string;
      status: "running" | "completed" | "stopped" | "failed";
      subagentType?: string; description?: string; model?: string;
      startedAt?: number; durationMs?: number; result?: string }
  | { type: "subagent_event"; callId: string; event: AgentEvent }
  | { type: "message_end"; blocks: AgentEvent[] };
```

合并规则与实现见 `src/shared/agent-events.ts`（`appendEvent`）。

- `text` / `thinking` 始终作为新块追加；`*_delta` 追加到末尾同类型块（尾部夹着旁路事件时，继续拼到它前面最近一个同类型块）。
- `message_end` 倒序移除末尾连续的累积块（thinking / text / tool_call）并换成本次 `blocks`；尾部夹着的旁路事件（`usage` / `subagent_status` / `subagent_event`）会先摘出、替换完再放回，避免正文重复。
- `tool_call` / `tool_result` / `error` / `warning` / `image` / `usage` / `subagent_status` / `subagent_event` 直接追加。

**宿主只依赖这些语义，不出现具体工具名。**

### 6.1 工具展示归一化

文件：`src/main/agents/tool-display.ts`

```ts
interface ToolDisplay {
  kind: ToolKind;   // "read" | "write" | "exec" | "search" | "subagent" | "other"
  target: string;
}

export function describeTool(name: string, input: unknown): ToolDisplay;
```

- 本文件是 provider 侧**可选复用**的基础设施，工具命名 / 参数形状对不上的 provider 可自行实现等价逻辑；
- 工具名 → 分类的映射在 provider 侧（因为只有 provider 知道工具叫什么）：内置表覆盖 read/view、write/edit/patch/multiedit、grep/glob/search、bash/shell/sh、agent/task（归 `subagent`），其余归 `other`；
- 操作对象从共享字段表 `TOOL_TARGET_KEYS`（`src/shared/tool-input.ts`）中按优先级取：`path` / `file` / `filePath` / `file_path` / `command` / `pattern` / `query`；Agent / Task 工具的操作对象取 `description` / `subagent_type` / `prompt`（截断 200 字符）；
- 行号 `lineStarts` 由 provider 尽力提供（实时在磁盘上定位，回放读会话文件），拿不到就缺省；
- 所有工具都进入消息流，包括 Bash；是否折叠由展示层决定。

---

## 7. AgentService

文件：`src/main/agents/agent-service/`（原 `agent-service.ts` 已拆分为目录模块）

| 模块 | 职责 |
|---|---|
| `index.ts` | 对外导出 `RunOutcome` / `AgentService` 类型与 `createAgentService` |
| `service.ts` | 组装服务对象（`listAgentInfos` / `resolveCwd` / `run` / 会话释放 / 授权 / 回放等委托） |
| `context.ts` | `AgentServiceContext`：注入的 `emit` / `options` / `ctx` 与全部可变状态表 |
| `run.ts` | `run()` 主流程：占位、权限 / 模型解析、准备、启动 provider、收尾 |
| `run-prepare.ts` | 旧会话历史导入、取消检查、用户消息（含图片外置）落库 |
| `run-finalize.ts` | 运行终态：补子代理终态、resume 自愈、assistant 落库、引用规范化、用量入账、清理 |
| `sessions.ts` | 运行占用查询、`abort`、历史 / 分页读取、`releaseSession` / `releaseProject` / `shutdown` |
| `history.ts` | 历史 LRU 缓存、行号 / 子代理元数据回填、CLI 侧数据清理 |
| `permissions.ts` | 工具授权询问的待处理表、超时、应答与取消 |
| `utils.ts` | 超时常量、`resolveTimeoutMs`、最后正文提取、运行中子代理补 stopped |
| `types.ts` | `RunParams` / `RunOutcome` / `AgentService` / `AgentServiceOptions` / `PendingPermission` |

`AgentService` 是会话与运行的唯一编排入口，不感知 Electron 与 IPC：由 `createAgentService(emit, options)` 创建，`options: AgentServiceOptions` 注入 `ctx`、`canAskUser?`（无可用窗口时拒绝授权）、`onPermissionPrompt?` / `onPermissionSettled?`（系统通知）与 `onRunSucceeded?`（成功收尾通知，工作流会话不触发）。

### 7.1 接口

```ts
export interface AgentService {
  listAgentInfos(): Promise<AgentInfo[]>;
  resolveCwd(...candidates: (string | undefined | null)[]): string;
  run(params: RunParams): Promise<RunOutcome>;
  abort(sessionId: string): boolean;
  isRunning(sessionId: string): boolean;
  hasRunningSessions(): boolean;
  isEmployeeInUse(employeeId: string): boolean;
  getSessionWithHistory(sessionId: string): Promise<Session | null>;
  getSessionPage(
    sessionId: string,
    input: { limit: number; beforeTimestamp?: number; beforeMessageId?: string },
  ): Promise<Session | null>;
  releaseSession(sessionId: string): Promise<void>;
  releaseProject(projectId: string): Promise<void>;
  shutdown(): Promise<void>;   // 中断并等待落库收尾，上限 5s
  respondPermission(
    sessionId: string,
    requestId: string,
    decision: PermissionPromptDecision,
  ): PermissionRespondResult;
  listPendingPermissions(): PermissionPromptView[];
  denyAllPending(message: string, reason: PermissionResolvedReason): void;
}
```

`RunOutcome` 除 `ok` / `exitCode` / `duration` / `aborted` / `canceled` / `error` 外，还带 `userMessageId`、`userMessagePersisted`（用户消息是否已真正写入 messages 表）、`assistantMessageId`、`assistantText`（本轮权威正文，供工作流归属产物）与 `resumeFailed`。

### 7.2 内部状态

```ts
const running = new Map<string, RunSession>();
const preparing = new Map<string, { canceled: boolean }>();
const runningEmployees = new Map<string, string | null>();
const pendingPermissions = new Map<string, PendingPermission>();
const historyCache = new Map<string, { version: string; messages: Message[] }>();
```

- `running`：同一会话只允许一个运行；
- `preparing`：准备阶段占位（历史导入、图片落盘等 await 窗口也算会话忙，`abort()` 置取消标记）；交给 `running` 后同步删除，中间无 await 空窗；
- `runningEmployees`：本轮实际回答者快照（群聊按本轮指派的成员记录，删除员工 / 诊断时判断是否在用；不能用于判断「谁在运行」）；
- `pendingPermissions`：待回答的工具授权询问，键为 `sessionId + requestId`，不落库；
- `historyCache`：LRU，上限 32；缓存键是 `agentId + configDir + agentSessionId`。

### 7.3 `run()` 流程

```mermaid
sequenceDiagram
  participant Svc as AgentService
  participant DB as SQLite
  participant P as Provider
  participant CLI as 子进程

  Svc->>DB: getSession(sessionId)
  alt 不存在 / 已在运行
    Svc-->>调用方: failed
  end
  Svc->>P: getProvider(agentId)
  Svc->>Svc: 权限模式 = 参数覆盖 → 会话快照 → provider 默认
  Svc->>Svc: canResume = capabilities.resume && agentSessionId
  alt 本地无消息、历史未标记完整且已有 agentSessionId
    Svc->>P: readHistoryCached
    Svc->>DB: importSessionMessages
  end
  Svc->>DB: saveSessionMessage(user，含图片；先 externalize 为 ref)
  Svc->>P: start({ prompt: contextPrompt, images, permissionMode, model, sessionRef, allowPermissionPrompts, timeoutMs, ... })
  P->>CLI: spawn
  loop 事件
    CLI-->>P: 行
    P-->>Svc: onEvent
    Svc->>Svc: appendEvent 累积 assistantContent
    Svc->>调用方: emit('agent:event')（非 workflow 会话）
    alt CLI 发起 can_use_tool（仅聊天交互授权，interactivePermissions=true）
      P-->>Svc: onControl(permission_request)
      Svc->>调用方: emit('agent:permission:request')
      调用方->>Svc: respondPermission(allow / deny)
      Svc->>P: respondPermission
      P->>CLI: control_response（写回 stdin）
    end
  end
  CLI-->>P: 退出
  Svc->>Svc: 补子代理 stopped / 判断 failed 与 resumeFailed
  Svc->>DB: saveSessionMessage(assistant)
  Svc->>DB: updateAgentSessionId / clearAgentSessionId
  Svc->>Svc: 清理授权询问、markSessionHistoryComplete、running.delete
  Svc-->>调用方: RunOutcome
```

补充约定：

- `RunParams`（`agent-service/types.ts`）除 `RunOptions` 的透传字段外，还支持 `agentId?`（本轮执行器覆盖）/ `model?` / `effort?`（本轮模型与推理档位覆盖）/ `displayPrompt` / `displayReferences` / `contextPrompt` / `interactivePermissions` / `recordUserMessage` / `userMessageId` / `employeeId` / `userMessageMeta` / `assistantMessageMeta` / `onEvent`（宿主旁路监听）/ `onUserMessage` / `onInvocation` / `shouldCancel`；
- 权限模式解析顺序：调用方覆盖 → 会话快照 → provider 默认；模型解析顺序：调用方覆盖 → 会话记录 → 不传；执行器解析顺序：调用方 `params.agentId`（员工子 Agent 执行器由调用方按员工运行时定义解析好传入）→ 会话绑定 `session.agentId`（`run.ts` 与收尾的 `recordRunUsage` 用同一口径）；推理档位解析顺序与模型一致：调用方覆盖（如员工运行时定义）→ 会话记录 `session.effortLevel` → 不传开关；
- `provider.start` 抛错时返回 `failed`，并保留已落库用户消息的 `userMessageId` / `userMessagePersisted`；
- 退出码为 0 但事件流中出现 `error` 且 `fatal: true` 也视为失败（`RunOutcome.ok=false`）；
- 工作流会话（`source='workflow'`）不推送 `agent:event`，事件只经 `params.onEvent` 交给引擎。

### 7.4 用户消息先落库

```ts
if (userMessagePersisted) {
  saveSessionMessage(ctx, sessionId, {
    ...userMsg,
    content: persistedUserContent,
    ...(params.userMessageMeta ? { meta: params.userMessageMeta } : {}),
  });
  recountSessionMessages(ctx, sessionId);
  params.onUserMessage?.(userMessageId);
}
```

即使运行失败，用户也能看到原始指令。工作流用 `onUserMessage` 立即记录本轮起点；重试已有轮次传 `recordUserMessage: false` 时不重复落库，也不外置附件。消息落库后统一由 `recountSessionMessages` 按实际行数重算 `message_count`。

用户消息内容依次放引用（`reference` 事件）、图片（`image` 事件），最后放非空正文（`displayPrompt`，缺省回退 `prompt`）；图片落库前会 `externalizeImageEvents` 转成附件 ref（仅当本轮确实落库时执行），单张失败保留 base64。`contextPrompt`（群聊带「@回答者」前缀）只送入 CLI 上下文，不落库、不显示。`userMessageId` 可沿用渲染层传入的乐观 id（trim 后非空且不超过 128 字符，否则回退 `randomUUID()`）；`userMessageMeta` 随消息写入 `meta_json`，不送入 CLI。准备阶段每处 await 之后都会检查 `preparing` 占位的取消标记与 `shouldCancel`，取消时返回 `canceled: true`。

### 7.5 assistant 消息落库

- 运行中所有事件经 `appendEvent` 累积进 `assistantContent`；
- 中断 / 超时 / 异常（含 `fatal` error 但退出码为 0）时，先把仍处于 `running` 的子代理补成 `subagent_status(stopped)` 再落库；
- 无论成功 / 失败 / 中断，只要 `assistantContent.length > 0` 就落库（工具输出图片、子代理内部图片同样先落盘转 ref）；
- 落库时写入 `employeeId`（本轮回答者）与可选的 `assistantMessageMeta`（群聊发言者快照），历史回复因此保留当时的头像；
- 落库内容与渲染层使用同一套 `appendEvent`，保证内存与 DB 一致；
- 成功收尾（未中断且未失败、非工作流会话）经 `options.onRunSucceeded` 回调宿主，参数含 `sessionId` / `source` / 最新 `title` / `durationMs`；
- `cleanupRun` 会在收尾时 `markSessionHistoryComplete(sessionId)`（本地消息已覆盖完整历史，后续无需再回读 CLI）并清掉该会话的待授权询问；清理动作放在 `run()` 的 `finally` 中；
- 整轮 `usage`（`scope` 缺省）在 finally 中写入用量账本并推送 `usage:changed`（`{ at }`），失败 / 中断轮次也记录；用量账本写入失败不影响消息落库。

### 7.6 resume 失效自愈

```ts
const failureText = [result.error, ...errorMessages].filter(Boolean).join("\n");
const resumeFailed =
  Boolean(sessionRef) && !runSession.aborted && isResumeFailure(failureText);
if (resumeFailed) {
  const previousKey = historyKey(session);
  if (previousKey) historyCache.delete(previousKey);
  clearAgentSessionId(ctx, sessionId);
  // 追加 warning 事件并推送（非 workflow 会话）
}
```

`isResumeFailure` 覆盖文案：

```
No conversation found with session ID
could not find conversation
session ... not found
unable to resume
```

**为什么必须自愈**：否则后续每次发送都会继续 `--resume` 同一个不存在的会话，永久失败。

### 7.7 会话引用落库

```ts
if (!resumeFailed && captured.rawId) {
  const ref = provider.normalizeSessionRef(captured.rawId, { cwd });
  if (ref !== session.agentSessionId) {
    const previousKey = historyKey(session);
    if (previousKey) historyCache.delete(previousKey);
    updateAgentSessionId(ctx, sessionId, ref);
  }
}
```

即使本轮被中断 / 超时，只要拿到了 CLI 会话 id 也要落库，因为 CLI 侧会话仍然存在且可恢复。否则用户追问时会“失忆”。

### 7.8 历史回放

```ts
getSessionWithHistory(sessionId) {
  const persisted = readSessionMessages(ctx, sessionId);
  if (persisted) return { ...session, messages: persisted };
  return { ...session, messages: readHistoryCached(session) };
}
```

- 优先 DB（含工具调用细节）；
- DB 无数据时回退 provider 从 CLI 侧回放（文本、`tool_call` 与工具回执都会重建）；
- 旧消息的 `write` 类 `tool_call` 缺 `lineStarts` 时，按 `callId` 从 provider 回放结果补全（只补缺失，不覆盖已有值）；没有缺失时不会触发回放；
- 旧消息缺少子代理委派元数据（`subagent_status`）时，按 `callId` 从 provider 回放补齐（并修正 `kind` / `target`），同时过滤掉被误当作用户气泡落库的 `<task-notification>`（`backfillSubagents`，分页读取时同样执行）。

> `cleanupRun` 在每轮结束时写入 `history_complete=1`，因此后续运行不会再为同一会话做「旧会话历史导入」；该标记在清空会话历史时重置为 0。

**分页**：`getSessionPage()` 用 `readSessionMessagesPage(ctx, ...)` 只解析最近 N 条（1–500），返回 `hasMoreMessages`；`beforeTimestamp` / `beforeMessageId` 作为游标继续向前取。本地已有消息但当前页为空时不再回放 CLI 历史。

### 7.9 历史缓存

```ts
function readHistoryCached(session) {
  const version = provider.historyVersion(ref, ctx);
  if (version !== null) {
    const cached = historyCache.get(key);
    if (cached && cached.version === version) return cached.messages; // LRU touch
  }
  const messages = provider.readHistory(ref, ctx);
  if (version !== null) historyCache.set(key, { version, messages });
  return messages;
}
```

**缓存键必须包含 `configDir`**：同一会话引用在隔离配置目录下指向不同文件。

**版本号契约**：版本号不变 ⟺ `readHistory` 结果不变。Claude 用文件 mtime。

### 7.10 清理

```ts
releaseSession(sessionId) {
  running.get(sessionId)?.abort();
  await waitForIdle(sessionId);   // 最多 5s
  dropSessionArtifacts(sessionId);
}
```

- 先中断并等待收尾，再删 CLI 侧数据与缓存；
- 顺序不能反：运行收尾还会写 messages，提前删会话会触发外键错误。
- `releaseProject` 对项目下所有会话执行同样流程。

### 7.11 超时

```ts
function resolveTimeoutMs(ctx: DbContext): number {
  const raw = getSetting(ctx, "agentTimeoutMinutes");
  const minutes = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return DEFAULT_SETTINGS.agentTimeoutMinutes * 60_000;
  }
  return Math.max(1, Math.round(minutes)) * 60_000;
}
```

至少 1 分钟，避免 0.5 分钟被向下取整成 0ms 立即超时。

### 7.12 `shutdown()`

中断所有运行中的会话：给 `preparing` 阶段的每个占位置取消标记，对 `running` 中的句柄调用 `abort()`；随后在关库前等待它们完成落库收尾，以 `running` 与 `preparing` **两表都变空**为准，最长 5 秒；超时后打印告警并继续退出，避免应用关不掉。一次性子进程由独立的 `shutdownAllChildProcesses()` 在应用生命周期中统一清理（见 4.10）。

### 7.13 工具授权询问

工具授权是带外控制，不进入 `AgentEvent`，也不落库：

1. provider 在 `allowPermissionPrompts` 为真时启用双向通道（Claude 为 `--permission-prompt-tool stdio`；不再按权限模式收窄，`bypassPermissions` 下也借此暴露 AskUserQuestion 问卷）；
2. CLI 的 `can_use_tool` 经 `onControl({ type: "permission_request" })` 到达，`AgentService` 以 `sessionId + requestId` 挂入 `pendingPermissions`，推送 `agent:permission:request`；
3. 渲染层回答后调用 `respondPermission`，allow 时若界面没改写入参，会把原始 `input` 作为 `updatedInput` 回传（CLI 用它执行本次调用）；AskUserQuestion 请求还会把用户答案合入 `updatedInput.answers`（仅携带 `questions` 的请求才写，普通授权误带也不透传；若同时传了 `updatedInput`，answers 合并在其之上）；deny 时带提示文案；
4. 询问 5 分钟无人回答自动拒绝；没有可用窗口 / 无人值守运行直接拒绝（`reason: "unavailable"`，无人值守时 `allowPermissionPrompts` 为 false，provider 不会启用控制通道）；CLI 取消询问（`permission_cancel`）只清掉待处理项（`reason: "canceled"`）；中断运行（`aborted`）、删除会话（经 `releaseSession` → `requestAbort`）、运行结束（`run-ended`）、窗口关闭（`denyAllPending`）会清掉该会话的待处理项并推 `agent:permission:resolved`；
5. 同一 `requestId` 只登记一次；`listPendingPermissions()` 返回带 `createdAt` / `expiresAt` 的视图供重载恢复；`respondPermission` 回答成功但写回 CLI 失败时返回 `ok:false`（错误文案提示未送达）。

`respondPermission` 的 `{ ok:false, error }` 表示请求已失效（超时 / 已被回答 / 运行已结束）或控制应答未送达，界面据此清理弹窗或保留重试。

---

## 8. 版本探测

文件：`src/main/agents/probe.ts`

```ts
export async function probeVersion(bin, args = ["--version"]): Promise<AgentStatus>;
```

- 执行 `<bin> --version`；
- 失败即视为未安装；
- 用 `/v?(\d+\.\d+\.\d+(?:[.-][A-Za-z0-9]+)?)/` 从输出提取版本号并取第一捕获组（结果不含前导 `v`，可带 `-beta` / `.123` 等后缀）；提取不到时退回整段输出；
- 单次 20 秒超时；**超时类瞬时失败**（`killed` / `SIGTERM` / `ETIMEDOUT`）间隔 600ms 重试一次（最多 2 次尝试），「命令不存在」这类快速失败直接判定未安装；
- 异步执行，避免阻塞主进程启动。

**为什么给足超时并重试**：应用启动瞬间可能同时有多个探测（开发期 StrictMode 双挂载、页面自动检测），再加冷启动本身较慢（Electron 形态的 CLI 尤甚），单次 10 秒容易被误判成「未安装」。

`AgentService.listAgentInfos()` 对并发调用做**在途单飞**：同一时刻只有一次探测 Promise，后续并发调用共享它，完成后立刻清空（手动「检测 Agent」仍会重新探测）——避免多组并发探测互相拖过超时线。

---

## 9. 新增 provider 的最小清单

- [ ] `src/main/agents/<id>/index.ts` 导出 `provider`；
- [ ] `manifest.ts` 声明 id / displayName / order / capabilities / installCommand；
- [ ] 实现 `detect`（可复用 `probeVersion`）；
- [ ] 实现 `start`（行协议可复用 `startLineRun`，否则自己实现）；
- [ ] 实现 `normalizeSessionRef` / `historyVersion` / `readHistory` / `deleteSession`；
- [ ] 需要会话文件引用 / 子代理转录时实现 `sessionFilePath` / `readSubagentTranscript`（均为可选）；
- [ ] 聊天需要会话级 home 时实现 `prepareChatRun`；
- [ ] 如需按员工注入 MCP/Skill，实现 `prepareRun`（工作流）与 `prepareChatRun`（聊天）；
- [ ] 如需一次性文本生成，实现 `complete`（不建会话、禁用工具）；
- [ ] 需要自带模型目录时实现 `listModels`（可选，供员工运行时 / 聊天模型选择器）；
- [ ] 如需运行产物配置快照，实现 `describeRuntimeConfig`；
- [ ] 如需宿主管理安装 / 升级，实现 `install` / `checkUpgrade` / `upgrade`；
- [ ] 不需要改 registry / engine / IPC / UI。
