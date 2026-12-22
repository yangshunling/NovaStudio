# 18 MCP 服务管理

## 1. 目的与边界

MCP（Model Context Protocol）服务定义统一存放在 Claude Code 的用户配置中：

```
~/.claude.json
{
  "mcpServers": {
    "<service-name>": {
      "command": "...",
      "args": [...],
      "env": { ... }
    }
  }
}
```

Nova 不维护自己的 MCP 库：

- 新增 / 修改 / 删除直接读写这份配置；
- Claude Code 终端与 Nova 共用同一套；
- 只扫描**用户级顶层** `mcpServers`；
- 项目级 local scope（`projects[<dir>].mcpServers`）与项目 `.mcp.json` 不纳入 Nova 全局库；
- 设置 `CLAUDE_CONFIG_DIR` 时路径变为 `$CLAUDE_CONFIG_DIR/.claude.json`（见 `src/main/agents/claude/config.ts`）。

---

## 2. 数据模型

```ts
export type McpTransport = "stdio" | "http" | "sse";
export type McpSource = "claude-global";

export interface McpServerAsset {
  id: string;              // `claude-global:<service-name>`
  slug: string;            // service-name
  name: string;
  description: string;
  transport: McpTransport;
  command: string;
  args: string[];
  env: Record<string, string>;
  url: string;
  headers: Record<string, string>;
  path: string;            // ~/.claude.json
  source: McpSource;
  definition: Record<string, unknown>; // mcpServers[name] 原始对象
  hasSecrets: boolean;
  valid: boolean;
  problems: string[];
  updatedAt: number;
}
```

编辑表单结构（仅旧版内联 MCP 迁移与 `mcp:create` 兼容接口使用；当前主界面只编辑原始 JSON）：

```ts
export interface McpServerDraft {
  name: string;
  description: string;
  transport: McpTransport;
  command: string;
  args: string;      // 每行一个参数
  env: string;       // 每行 KEY=VALUE
  url: string;
  headers: string;   // 每行 KEY=VALUE
}
```

连接测试结果（`mcp:test` 返回）：

```ts
export interface McpTestResult {
  ok: boolean;
  /** 失败原因（已本地化，可多行，含 stdio stderr 尾部） */
  error?: string;
  /** initialize 返回的 serverInfo.name / serverInfo.version */
  serverName?: string;
  serverVersion?: string;
  /** 协商后的协议版本 */
  protocolVersion?: string;
  /** 服务端暴露的工具总数 */
  toolCount?: number;
  /** 工具名预览（上限 500 个） */
  tools?: string[];
  /** 从发起请求到完成握手的耗时（毫秒） */
  elapsedMs: number;
}
```

---

## 3. 解析

解析 / 归一化 / 校验位于 `src/main/mcp/definition.ts`（从 `catalog.ts` 抽出，供保存与连接测试共用）；`catalog.ts` 负责扫描、持久化、导入与缓存。

### 3.1 兼容多种写法

```ts
function parseServerObject(raw, fallbackName): ParsedServer {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const url = asString(value.url);
  return {
    name: asString(value.name) || fallbackName,
    description: asString(value.description),
    transport: normalizeTransport(value.transport ?? value.type, url),
    command: asString(value.command),
    args: toStringArray(value.args),
    env: toRecord(value.env ?? value.environment),
    url,
    headers: toRecord(value.headers),
  };
}
```

- `toStringArray`：数组逐项转字符串；字符串按 `splitArgs` 拆分；其余返回 `[]`。
- `toRecord`：只接受普通对象，非字符串值（非 `null` / `undefined`）转字符串。

支持：

- Nova 完整格式：`{ name, description, transport, command, args, env, url, headers }`
- Claude stdio：`{ command, args, env }`
- Claude remote：`{ type: "http", url, headers }`
- 字段别名：`type` → `transport`、`environment` → `env`

原始 JSON 保存与测试共用 `parseDefinitionInput(name, definition)`：先校验服务名，再解析 JSON（须为对象，不能是数组），最后 `parseServerObject` + `validate`，任一步失败返回 `{ ok: false, error }`。

### 3.2 传输方式推断

```ts
function normalizeTransport(value: unknown, url: string): McpTransport {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (["http","streamable-http","streamablehttp","remote"].includes(raw)) return "http";
  if (raw === "sse") return "sse";
  if (["stdio","local","command"].includes(raw)) return "stdio";
  return url.trim() ? "http" : "stdio";
}
```

很多配置只写 `url` 不写 `type`，按远程 HTTP 处理。

### 3.3 参数 / 环境变量

复用 `shared/mcp.ts`：

```ts
export function splitArgs(raw: string): string[];             // 支持单双引号、引号内空格、反斜杠转义与 --flag="a b"
export function parseKeyValueLines(raw: string): Record<string,string>; // 忽略空行、# 注释与无等号行
export function formatKeyValue(record: Record<string,string>): string;
```

**为什么放 shared**：UI 预览和运行时注入必须对同一份 args/env 得出相同结果。

---

## 4. 校验

```ts
function validate(input): string[] {
  const problems = [];

  if (!input.name) problems.push(t("assets.mcp.err.nameEmpty"));
  else if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(input.name)) {
    problems.push(t("assets.mcp.err.nameInvalid"));
  }

  if (input.transport === "stdio") {
    if (!input.command.trim()) problems.push(t("assets.mcp.err.stdioCommand"));
  } else if (!/^https?:\/\//i.test(input.url.trim())) {
    problems.push(t("assets.mcp.err.httpUrl", { transport: input.transport }));
  }

  for (const key of Object.keys(input.env)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      problems.push(t("assets.mcp.err.envKey", { key }));
    }
  }
  for (const key of Object.keys(input.headers)) {
    if (!/^[A-Za-z0-9._-]+$/.test(key)) {
      problems.push(t("assets.mcp.err.headerKey", { key }));
    }
  }

  return problems;
}
```

- 校验文案全部走 i18n（zh-CN：`服务名不能为空`、`服务名只能包含字母、数字、点、下划线和连字符`、`stdio 服务必须填写启动命令`、`{{transport}} 服务必须填写 http(s) URL`、`环境变量名不合法：{{key}}`、`请求头名称不合法：{{key}}`）；
- `valid = problems.length === 0`；
- UI 用 `problems` 标记「需处理」；多个问题用 `t("assets.listSeparator")`（zh-CN 为 `；`）拼接。

### 4.1 含密钥判断

```ts
/** 只有名称像密钥的字段才需要按「含字面量密钥」提醒（NODE_ENV 等普通配置不算） */
const SECRET_NAME_PATTERN =
  /(api[-_]?key|token|secret|pass(word|wd)?|credential|cookie|authorization|private[-_]?key|(^|[-_])auth([-_]|$))/i;

function hasLiteralSecrets(env, headers): boolean {
  return [...Object.entries(env), ...Object.entries(headers)].some(
    ([key, value]) =>
      SECRET_NAME_PATTERN.test(key) &&
      value.trim() !== "" &&
      !/\$\{[^}]+\}/.test(value),
  );
}
```

- 只有字段名匹配 `SECRET_NAME_PATTERN`（如 `API_KEY`、`token`、`secret`、`password`、`authorization`、`auth` 等）才参与判断；`NODE_ENV`、`LOG_LEVEL` 等普通配置即使为字面量也不会被标成「含密钥」；
- 密钥字段的值里包含 `${VAR}` → 视为环境注入，不标「含密钥」；
- 密钥字段的值为非空完全字面量 → 标记，提示用户注意。

---

## 5. 扫描

```ts
async function scanClaudeConfigs(): Promise<McpServerAsset[]> {
  const configPath = claudeUserConfigPath(); // ~/.claude.json 或 $CLAUDE_CONFIG_DIR/.claude.json
  if (!existsSync(configPath)) return [];

  let info;
  let data;
  try {
    info = await stat(configPath);
    if (info.size > MAX_JSON_BYTES) return [];  // 5MB 上限
    data = JSON.parse(await readFile(configPath, "utf8"));
  } catch {
    return [];
  }

  return serversFromConfig(data, {
    idPrefix: "claude-global",
    path: configPath,
    updatedAt: info.mtimeMs,
  });
}
```

- 只取顶层 `mcpServers`；
- `id = claude-global:<name>`；
- 按 `slug` 排序；
- 文件不存在 / 解析失败 / 超大 → 返回空数组，不抛错；
- 列表结果缓存 3 秒；新建 / 更新 / 删除 / 导入后主动失效。

---

## 6. 新建 / 更新 / 删除

### 6.1 保存流程

```ts
async function saveWithCatalog(id, draft, all) {
  const parsed = draftToParsed(draft);
  const problems = validate(parsed);
  if (problems.length) return { ok: false, error: problems.join(t("assets.listSeparator")) };

  let oldName = null;
  if (id) {
    const existing = all.find(s => s.id === id);
    if (!existing) return { ok: false, error: t("assets.mcp.err.notFound") };
    oldName = existing.slug;
  }

  const definition = toClaudeServer(parsed);
  const written = commitMcpServer(oldName, parsed.name, definition);
  if (!written.ok) return written;
  // saveMcpServer / saveMcpDefinition 成功后 invalidateMcpCache()
  return { ok: true, asset: savedAsset(parsed.name, parsed, definition) };
}
```

### 6.2 Claude 原生结构

```ts
function toClaudeServer(parsed) {
  if (parsed.transport === "stdio") {
    return { command: parsed.command, args: parsed.args, env: parsed.env };
  }
  return { type: parsed.transport, url: parsed.url, headers: parsed.headers };
}
```

### 6.3 写入与改名

```ts
function commitMcpServer(oldName, newName, value) {
  const servers = readClaudeMcpServers();
  const renamed = oldName !== null && oldName !== newName;

  if (oldName !== newName && Object.prototype.hasOwnProperty.call(servers, newName)) {
    return { ok: false, error: `已存在同名 MCP 服务：${newName}` };
  }

  try {
    if (renamed) delete servers[oldName];
    servers[newName] = value;
    writeClaudeMcpServers(servers);
  } catch (err) {
    return { ok: false, error: message };
  }

  if (renamed) remapEmployeeMcpRefs(oldName, newName);
  return { ok: true };
}
```

`writeClaudeMcpServers`：

- 只改顶层 `mcpServers`，保留其他键；
- 文件存在但无法解析 → 拒绝写入；
- 原子写入（临时文件 + rename）。

### 6.4 改名同步员工

```ts
function remapEmployeeMcpRefs(oldName, newName) {
  for (const employee of listDigitalEmployees(getDbContext())) {
    let changed = false;
    const next = employee.mcpServers.map(ref => {
      const key = stripAssetOrigin(ref.assetId || ref.name); // `claude-global:<key>` → `<key>`
      if (key !== oldName) return ref;
      changed = true;
      return { ...ref, assetId: `claude-global:${newName}`, name: newName };
    });
    if (!changed) continue;
    updateEmployeeBindings(getDbContext(), employee.id, JSON.stringify(next), JSON.stringify(employee.skills));
  }
}
```

### 6.5 删除同步员工

```ts
function dropEmployeeMcpRefs(name) {
  for (const employee of listDigitalEmployees(getDbContext())) {
    const next = employee.mcpServers.filter(ref => {
      const key = stripAssetOrigin(ref.assetId || ref.name);
      return key !== name;
    });
    if (next.length === employee.mcpServers.length) continue;
    updateEmployeeBindings(getDbContext(), employee.id, JSON.stringify(next), JSON.stringify(employee.skills));
  }
}
```

**为什么**：删除资产后员工引用会失效，运行时只会 warning，容易造成“悄悄失去能力”。

### 6.6 原始 JSON 编辑

`saveMcpDefinition(id, name, definition)`：

- 用户直接编辑 `mcpServers[name]` 的 JSON；
- 服务名单独传入，校验命名规则（与连接测试共用 `parseDefinitionInput`，保证「能测通」与「能保存」口径一致）；
- JSON 必须是对象（不能是数组），解析后再做 `validate`；
- 改名时同样同步员工引用；
- **用户写什么，配置里就存什么**，不做字段拆解；
- 保存成功后主动失效 MCP 列表缓存。

---

## 7. 导入

### 7.1 支持的形状

```ts
function collectImportEntries(raw) {
  // 1. 数组：[{ name?, ...config }, ...]
  if (Array.isArray(raw)) {
    return raw.map((item, i) => {
      const value = item && typeof item === "object" ? item : {};
      return [asString(value.name) || `mcp-${i + 1}`, item];
    });
  }
  if (!raw || typeof raw !== "object") return [];

  // 2. { mcpServers: { name: config } }
  if (raw.mcpServers && typeof raw.mcpServers === "object" && !Array.isArray(raw.mcpServers)) {
    return Object.entries(raw.mcpServers);
  }

  // 3. 单个服务对象
  return [[asString(raw.name) || "mcp-server", raw]];
}
```

### 7.2 批量导入

```ts
async function importMcpServers(json) {
  const entries = collectImportEntries(JSON.parse(json));
  const all = [...(await listMcpServers())];   // 一次扫描

  for (const [name, config] of entries) {
    const parsed = parseServerObject(config, name);
    const result = await saveWithCatalog(null, {
      name: parsed.name,
      description: parsed.description,
      transport: parsed.transport,
      command: parsed.command,
      args: parsed.args.join("\n"),
      env: formatKeyValue(parsed.env),
      url: parsed.url,
      headers: formatKeyValue(parsed.headers),
    }, all);
    if (result.ok) { imported.push(result.asset); all.push(result.asset); }
    else errors.push(t("assets.mcp.err.entry", { name: parsed.name, error: result.error }));
  }
}
```

- JSON 解析失败 / 没有可导入条目（`collectImportEntries` 返回空）时 `ok: false`；
- 单条错误用 `assets.mcp.err.entry` 格式化为 `名称：错误`；全部失败时 `ok: false`，错误用 `assets.listSeparator` 拼接；
- 部分成功时 `ok: true` + `imported: [...]` + `error: "部分失败：..."`，并失效缓存。

### 7.3 从文件导入

`importMcpFromPath(filePath)`：

- 文件超过 5MB 拒绝（`assets.mcp.err.fileTooLarge`）；
- 读取后走 `importMcpServers`；
- IPC 层（`mcp:importFile`）弹文件选择框。

---

## 8. 运行时注入

### 8.1 聊天

聊天按会话运行时投影 MCP：

- 未指定员工时，base home `~/.novastudio/runtime/<sessionId>/claude-home/` 写入**全部**全局 MCP（`readClaudeMcpServers()`），并传 `--mcp-config`（不传 `--strict-mcp-config`），项目 `.mcp.json` 仍可加载；
- `@` 员工时，员工 home `~/.novastudio/runtime/<sessionId>/employees/<employeeId>/claude-home/` 通过 `projectEmployeeAssets` 只写入该员工 `enabled` 的服务，并配合 `--strict-mcp-config` 阻断全局 / 项目 MCP 泄漏；
- 群聊换人只是在同一会话的不同 home 之间切换 `CLAUDE_CONFIG_DIR`，MCP 投影规则与普通聊天相同。

### 8.2 工作流节点

Claude provider 的 `prepareRun`（`src/main/agents/claude/prepare.ts` 委托 `employees/runtime.ts` 的 `syncEmployeeRuntime`）：

1. `resolveEmployeeMcpServers` 默认读取全局 `readClaudeMcpServers()`；
2. 遍历员工 `mcpServers` 中 `enabled` 的项（按引用键去重；引用键经 `stripAssetOrigin` 去掉 `claude-global:` 前缀）；
3. 新版有 `assetId` → 只从全局配置取定义；
4. 旧版（无 `assetId`）→ 优先用内联 `command/args/env` 生成定义，没有内联命令时回退按 `name` / `command` 从全局配置取；
5. 缺失 → warning（`assets.main.emp.mcpMissing`）并跳过；
6. 写 `~/.novastudio/runtime/<employeeId>/mcp.json`：

```json
{
  "mcpServers": {
    "service-a": { ... },
    "service-b": { ... }
  }
}
```

7. 通过命令行：

```
--mcp-config ~/.novastudio/runtime/<employeeId>/mcp.json
--strict-mcp-config
```

**即使一个都没选也写空对象**，配合 `--strict-mcp-config` 防止全局 MCP 泄漏给节点。

0.3.0 起不再为每个 attempt 创建临时投影目录：`mcp.json` 属于员工常驻 home，每次运行前按数据库幂等重写；技能 / MCP 都是派生物，运行结束不单独清理，删除员工时才随 `runtime/<employeeId>` 一起移除。

### 8.3 为什么用独立 mcp.json

- `--mcp-config` 精确指定本次可用的服务；
- `--strict-mcp-config` 让 CLI 忽略其他来源；
- 员工的“子集”语义才真正生效。

---

## 9. UI

`components/mcp/McpView.tsx`：

- 页面：标题 / 数量、搜索、重新扫描、导入、新建；列表为空时展示空态或加载 / 错误态；
- 服务卡片：名称、命令 / 端点（stdio 展示 `command + args`，远程展示 `url`）、传输方式标签、含密钥（`hasSecrets`）、校验状态（`problems` 作为 tooltip）、使用人数（`countUsage` 统计启用该服务的员工）、更新时间；
- 详情 / 编辑抽屉（`McpDrawer`）：配置文件路径、最近更新、使用情况、密钥提示（字面量 / 无或占位符）、校验问题；服务名 + `mcpServers[name]` 的原始 JSON 定义（不再提供 stdio / 远程字段表单）；前端即时提示 JSON 语法 / 服务名规则，字段合法性以主进程为准；
- 删除：提示受影响的员工数；删除后同步移除员工引用；删除按钮在抽屉底部；
- 导入：粘贴 JSON / 选择 JSON 文件；
- 打开配置文件（`mcp:reveal`）；
- 连接测试：编辑抽屉底部「测试连接」按钮与结果面板（见 9.1）。

员工绑定由 `components/employees/mcp/McpTab.tsx` 直接展示 MCP 库并勾选启用 / 移除；旧版内联绑定标记「旧版内联」，可一键写入 Claude MCP 配置完成迁移。

`components/mcp/presentation.ts` 提供展示辅助（传输方式标签与配色）。

### 9.1 连接测试

编辑抽屉使用**当前未保存的草稿**（服务名 + 原始 JSON 定义）调用 `mcp:test` → `src/main/mcp/probe.ts` 的 `testMcpConnection(name, definition)`；不读写已保存配置、不修改任何状态，只做一次握手与工具枚举。

- 入口与校验：与保存共用 `parseDefinitionInput`，定义非法时直接返回 `{ ok: false, error, elapsedMs }`；`${VAR}` 占位符会在 `command` / `args` / `env` 值 / `url` / `headers` 中按 `process.env` 展开，变量未设置直接报 `mcp.test.err.missingEnv`（避免带着字面量占位符去连）。
- 统一握手：JSON-RPC `initialize`（`protocolVersion: "2025-06-18"`，`clientInfo: { name: "novastudio", version: "1.0.0" }`）→ `notifications/initialized` → `tools/list`。若 `initialize` 的 `capabilities` 明确没有 `tools`，跳过工具枚举；`tools/list` 首屏遇到 `-32601` 也按无工具处理；按 `nextCursor` 翻页，最多 20 页（`MAX_TOOL_PAGES`），检测到游标重复即停止。
- 返回 `McpTestResult`：成功时带 `serverName` / `serverVersion`（来自 `serverInfo`）、协商后的 `protocolVersion`、`toolCount`（工具总数）、`tools`（工具名预览，最多 500 个，`MAX_TOOL_NAMES`）、`elapsedMs`；失败时 `ok: false` 并返回已本地化的 `error`（`mcp.test.err.*`）。
- 超时与清理：单次测试总超时 20 秒（`PROBE_TIMEOUT_MS`）；超时 / 失败主动结束子进程或 abort 请求；SSE / HTTP 响应缓冲上限 2MB。
- 三种传输：
  - **stdio**：按平台启动 `[command, ...args]` 子进程（`homedir()` 为 cwd，注入展开后的 env），JSON-RPC 按行经 stdin / stdout 收发；忽略非 JSON 日志行；stderr 只保留尾部，失败时去掉 ANSI 后取最后 1500 字符（`STDERR_TAIL_CHARS`）附加到错误信息；进程退出报 `mcp.test.err.exit`。
  - **HTTP（Streamable HTTP）**：每次 JSON-RPC 为一次 POST（`accept: application/json, text/event-stream`），捕获 `mcp-session-id` 并在后续请求透传，initialize 后透传协商的 `mcp-protocol-version`；响应可以是 JSON，也可以是 SSE 流（从流中按请求 id 取结果）；HTTP 非 2xx 透出状态码与截断到 300 字的响应体；兼容 202 / 204 通知无响应体。
  - **SSE（旧版 HTTP+SSE）**：GET 建立 `text/event-stream` 流，等待 `endpoint` 事件并解析为绝对地址；之后把 JSON-RPC POST 到该 endpoint，响应从 SSE 流按 id 回传。
- 渲染层交互：
  - 抽屉底部「测试连接」按钮（测试中显示「测试中…」），服务名或定义非法 / 保存中时禁用；点击后清空旧结果并发起请求；
  - 结果面板位于抽屉正文（编辑区上方）：「连接成功」显示耗时、服务名、版本、协议、工具数，以及工具列表；「连接失败」显示耗时与可换行的错误文本；
  - 工具数为 0 显示「未暴露工具」；预览工具名数量超过 12 个（`INLINE_TOOL_LIMIT`）时默认折叠，提供「查看全部（N）」/「收起」切换；当总数超过预览数时提示「仅显示前 N 个」；
  - 修改服务名或 JSON 定义会立即清空旧结果，并递增请求序号丢弃在途请求的返回，避免结果与当前草稿错配。

测试：`tests/mcp.test.ts` 覆盖 `shared/mcp.ts` 的参数 / 键值解析；`tests/mcp-probe.test.ts` 使用本地 fixture 覆盖非法定义拒绝、stdio 握手与列工具、命令无法启动、Streamable HTTP 握手 / 会话头透传 / 鉴权 401、旧版 SSE 从 `endpoint` 事件完成握手。

---

## 10. 关键文件索引

| 功能 | 文件 |
|---|---|
| 定义解析 / 校验 / 密钥判断 | `src/main/mcp/definition.ts` |
| 资产扫描与读写 | `src/main/mcp/catalog.ts` |
| 连接测试 | `src/main/mcp/probe.ts` |
| Claude 配置 | `src/main/agents/claude/config.ts` |
| 运行时投影 | `src/main/agents/claude/prepare.ts`、`chat-runtime.ts`；`src/main/employees/runtime.ts`、`assets.ts` |
| IPC | `src/main/ipc/handlers/mcp.ts`；契约 `src/shared/contracts/ipc.ts`（`mcp:*`） |
| 纯函数 | `src/shared/mcp.ts` |
| 类型 | `src/shared/types/assets.ts`（`McpServerAsset`、`McpServerDraft`、`McpTestResult`） |
| UI | `src/renderer/components/mcp/McpView.tsx`、`presentation.ts`；`src/renderer/components/employees/mcp/McpTab.tsx` |
| 测试 | `tests/mcp.test.ts`、`tests/mcp-probe.test.ts` |
