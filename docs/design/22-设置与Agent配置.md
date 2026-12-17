# 22 设置与 Agent 配置

## 1. 目的与边界

本层覆盖两类配置：

1. **应用设置**：字号、字体、皮肤、界面语言、默认 Agent / 工作目录、自动化并发 / 轮询 / 超时、桌面通知；
2. **Agent 本机配置**：直接编辑 `~/.claude/settings.json` 的接入、模型、权限、网络与运行限制。

不包含：

- MCP（`~/.claude.json`，见 18）；
- Skill（`~/.claude/skills`，见 19）；
- 知识库（见 20）；
- Agent 记忆（`~/.novastudio/memory/global.md` 与 `memory:*` IPC，见 21）。

---

# 第一部分：应用设置

## 2. 数据模型

```ts
import { DEFAULT_LOCALE, type Locale } from "../i18n";

export interface AppSettings {
  defaultAgent: string;
  defaultCwd: string;
  theme: string;
  fontSize: number;
  chatFontSize: number;
  fontFamily: string;
  automationConcurrency: number;
  automationPollIntervalSec: number;
  agentTimeoutMinutes: number;
  desktopNotifications: boolean;
  language: Locale;
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultAgent: "",
  defaultCwd: "",
  theme: "",
  fontSize: 12,
  chatFontSize: 12,
  fontFamily: "",
  automationConcurrency: 3,
  automationPollIntervalSec: 30,
  agentTimeoutMinutes: 30,
  desktopNotifications: true,
  language: DEFAULT_LOCALE, // "zh-CN"
};
```

存储：SQLite `settings` 表（键值字符串）。

---

## 3. 编解码表

文件：`src/main/ipc/handlers/settings.ts`

```ts
const SETTING_CODECS: {
  [K in keyof AppSettings]: {
    encode: (value: AppSettings[K]) => string;
    decode: (raw: string) => AppSettings[K];
  };
} = {
  defaultAgent: { encode: String, decode: raw => raw },
  defaultCwd: { encode: String, decode: raw => raw },
  theme: { encode: String, decode: raw => raw },
  fontSize: { encode: String, decode: raw => Number(raw) },
  chatFontSize: { encode: String, decode: raw => Number(raw) },
  fontFamily: { encode: String, decode: raw => raw },
  automationConcurrency: { encode: String, decode: raw => Number(raw) },
  automationPollIntervalSec: { encode: String, decode: raw => Number(raw) },
  agentTimeoutMinutes: { encode: String, decode: raw => Number(raw) },
  desktopNotifications: { encode: String, decode: raw => raw !== "false" },
  language: { encode: String, decode: raw => normalizeLocale(raw) },
};

const SETTING_KEYS = Object.keys(SETTING_CODECS) as (keyof AppSettings)[];
```

**新增一个设置项**：只需在 `AppSettings` 加字段 + 在 `SETTING_CODECS` 加一行；类型约束会提示漏写。需要校验或夹紧时再在 `sanitizeSetting` / `INTEGER_LIMITS` / `BOOLEAN_KEYS` 中补充规则。

---

## 4. 数值夹紧

IPC 是进程边界，不能假设调用方来自本项目界面。

```ts
const BOOLEAN_KEYS = new Set<keyof AppSettings>(["desktopNotifications"]);

const INTEGER_LIMITS: Partial<Record<keyof AppSettings, [number, number]>> = {
  fontSize: [8, 64],
  chatFontSize: [8, 64],
  automationConcurrency: [1, 10],
  automationPollIntervalSec: [5, 600],
  agentTimeoutMinutes: [1, 1440],
};
```

`sanitizeSetting`：

- 数值型：非有限数 → `undefined`（由调用方报错）；四舍五入后夹在区间内；
- 布尔型（`desktopNotifications`）：只接受真正的 boolean；
- 语言（`language`）：必须是 `isLocale` 认可的已注册语言，否则 `undefined`；
- 其余字符串型只 `trim`，空串合法（表示未指定）；
- 类型不对 → `undefined`，明确报错，不悄悄丢弃。

### 4.1 先全量校验再落库

```ts
handle("settings:set", (patch) => {
  const entries: { key: string; value: string }[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const codec = SETTING_CODECS[key as keyof AppSettings];
    if (!codec) throw new Error(t("settings.errors.unknownKey", { key }));
    const sanitized = sanitizeSetting(key as keyof AppSettings, value);
    if (sanitized === undefined) {
      throw new Error(t("settings.errors.invalidValue", { key }));
    }
    entries.push({ key, value: codec.encode(sanitized) });
  }
  for (const entry of entries) setSetting(getDbContext(), entry.key, entry.value);
  // language 落库后立即同步主进程原生 UI 的语言
  for (const entry of entries) {
    if (entry.key === "language") setMainLocale(normalizeLocale(entry.value));
  }
  return true;
});
```

**为什么**：某个键非法时直接报错，而不是丢掉后仍返回成功——否则用户以为生效了，重启才发现没变。
`settings:get` 只返回已落库的键（`Partial<AppSettings>`），未落库项由渲染层用 `DEFAULT_SETTINGS` 补齐。

---

## 5. 原生外观

```ts
handle("window:setAppearance", ({ appearance }) => {
  nativeTheme.themeSource = appearance;
  try {
    setSetting(getDbContext(), "nativeAppearance", appearance);
  } catch {
    // 退出竞态下数据库可能已关闭
  }
  return true;
});
```

渲染层每次应用皮肤都会把 `appearance` 同步过来，驱动系统控件配色；同时把
`nativeAppearance` 写入 `settings` 表（不参与 `AppSettings` 编解码），供下次启动首帧窗口底色使用。
Windows 标题栏由应用自绘，颜色直接来自皮肤 token，不经过这里。

系统已安装字体（设置页字体下拉）：

```ts
handle("settings:fonts", () => listSystemFonts());
```

首次调用枚举系统字体并缓存，枚举失败或平台不支持时返回空数组，渲染层回退到内置预设。

窗口控制（Windows 自绘标题栏，注册在 `src/main/ipc/handlers/window.ts`）：

```ts
handle("window:minimize", () => { getMainWindow()?.minimize(); return true; });
handle("window:toggleMaximize", () => { /* maximize / unmaximize，返回 { maximized } */ });
handle("window:close", () => { getMainWindow()?.close(); return true; });
handle("window:state", () => ({ maximized: getMainWindow()?.isMaximized() ?? false }));
```

关闭走 `win.close()`，仍会触发主进程的未保存改动确认；最大化 / 还原状态
通过 `window:maximized` 推送给渲染层，双击拖拽区、Win+↑、贴边分屏都会触发。

---

## 6. 渲染层设置

`components/app/SettingsModal.tsx` 只负责左侧导航与面板切换，内容拆在 `components/settings/`：

| 分组 | 文件 | 控件 |
|---|---|---|
| 通用 | `GeneralPanel.tsx` | 默认 Agent、默认工作目录、界面语言、桌面通知 |
| 外观 | `AppearancePanel.tsx` | 皮肤、界面字体（系统字体列表，失败回退内置预设）、界面字号、聊天字号 |
| 自动化 | `AutomationPanel.tsx` | 并发数 1–10（下拉）、轮询间隔 5–600 秒、单次超时 1–1440 分钟 |
| 关于与更新 | `AboutPanel.tsx` | 版本 / 运行时信息、检查 / 下载 / 安装 |

- 布局统一为 `SettingsPage` + `SettingsCard` + `SettingsRow`：页头说明分组，卡片内按行排列，左侧名称与提示、右侧控件；
- 运行类设置（默认目录、自动化、桌面通知、语言）由 `useAppSettingsStore`（`hooks/useAppSettings.ts`）统一读取并乐观更新；
- 皮肤 / 字体 / 字号写入 `useThemeStore`，立即应用并持久化；字体候选来自 `settings:fonts`；
- 默认 Agent 读写 chat store 的 `selectedAgentId`（`selectAgent` 持久化 `defaultAgent`）；
- 皮肤切换也在此面板（侧栏不再有昼夜按钮）；
- 并发 / 轮询 / 超时读写主进程设置；
- 更新状态订阅 `updater:changed`（`useUpdaterStore`）；
- 关于信息来自 `app:info`。

---

## 7. 默认值的使用

| 设置 | 使用位置 |
|---|---|
| `defaultAgent` | 渲染层 `detectAgents` 恢复上次选择、`selectAgent` 写回；工作流 `resolveAgentId` 取第一个 provider；一次性生成 `resolveCompletionProvider` 优先使用 |
| `defaultCwd` | `session:create` / `chat-send` / `automation` / 记忆归档 / 周报的路径回退 |
| `theme` | 启动时 `loadSkinSettings`（`useThemeStore`） |
| `fontSize` | `useTheme` 的 `applyFontSize` |
| `chatFontSize` | `useTheme` 的 `applyChatFontSize` |
| `fontFamily` | `useTheme` 的 `applyFontFamily` |
| `automationConcurrency` | `scheduler.concurrencyLimit` |
| `automationPollIntervalSec` | `scheduler.pollIntervalMs` |
| `agentTimeoutMinutes` | `AgentService.resolveTimeoutMs` + 工作流 `node-executor` 超时计算 |
| `desktopNotifications` | `system/notifications.ts` 通知开关 |
| `language` | 主进程启动 `setMainLocale`；渲染层 `document.documentElement.lang`、日期 / 数字格式化与导出 |

---

# 第二部分：Agent 配置

## 8. 设计原则

Nova 不维护自己的 Agent 接入配置：

- 登录、模型、权限全部复用 `~/.claude`；
- 「Agent 配置」页直接编辑 `~/.claude/settings.json`；
- 修改后显式保存写回（保存按钮或离开确认中选择保存，未保存修改会登记到未保存守卫），主要改 `env` 与 `permissions.defaultMode`，另会写 / 删顶层 `apiKeyHelper`；其余 hooks / plugins / statusLine 保留；
- 旧版 `~/.novastudio/agent-connections` 会在启动时迁移并归档。

---

## 9. 读取视图

`getClaudeSettingsView()` 返回 `AgentSettingsView`，字段映射详见 `09-Claude-Code适配层` 第 7 节。

关键点：

- `apiKey` 取 `ANTHROPIC_AUTH_TOKEN` 或 `ANTHROPIC_API_KEY`；
- `apiKeyHint` 脱敏为 `••••` + 后 4 位（长度 ≤ 4 时整体显示 `••••`）；
- `provider` 由 `CLAUDE_CODE_USE_BEDROCK` / `_VERTEX` / `_FOUNDRY` 推导，互斥；
- `authMode` 优先级：`apiKeyHelper` > `AUTH_TOKEN` > `API_KEY`；
- 模型 ID 的 `[context]` 后缀拆成 `{ name, context }`；
- `modelCount` 按基础模型名去重。

---

## 10. 保存

`saveClaudeSettings(draft)`：

1. 校验 `agentId` 为 `claude`，读取 `settings.json`（无法解析时拒绝写入）；
2. 规范化 Base URL（只接受 http/https，去掉查询串 / 锚点与误粘贴的接口后缀）；
3. 写 `ANTHROPIC_BASE_URL` 或删除；
4. 传入 `provider` 时三个开关互斥（同类写 `"1"`，其余删除）；
5. 先清空 `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_API_KEY`；`authMode` 未传时按 Base URL 推断（官方端点 `api-key`，其它 `auth-token`）；非 `api-key-helper` 时按落点写回一个：
   - `api-key` → `ANTHROPIC_API_KEY`
   - `auth-token` → `ANTHROPIC_AUTH_TOKEN`
   - `api-key-helper` → 不写 env，写顶层 `apiKeyHelper`（必填，否则报错）；切换出 helper 模式时删除顶层字段；
6. 默认模型 + 四个别名（`fable` / `opus` / `sonnet` / `haiku`：`_MODEL` 完整 ID，`_MODEL_NAME` 基础名）；
7. 自定义请求头 / 网络 / 运行限制 / 云厂商字段（`undefined` 保持原值，空串删除）；
8. `permissions.defaultMode`（保留 `permissions` 里的其它字段）；
9. 原子写回并返回重新读取的视图。

### 10.1 `apiKey` 语义

| 值 | 行为 |
|---|---|
| `undefined` | 保持原值 |
| `""` | 清除 |
| 其他 | 更新 |

### 10.2 权限模式

```ts
function normalizePermissionMode(value) {
  // 未配置时回退到全局默认（bypassPermissions），不是字符串 "default"
  if (typeof value !== "string" || !value.trim()) {
    return DEFAULT_PERMISSION_MODE;
  }
  const trimmed = value.trim();
  return trimmed === "manual" ? "default" : trimmed; // settings 里叫 default，命令行叫 manual
}
```

### 10.3 正整数校验

`API_TIMEOUT_MS` / `CLAUDE_CODE_MAX_OUTPUT_TOKENS` / `MAX_THINKING_TOKENS`：

- 空串 → 删除；
- 非 `^\d+$` 或 ≤0 → 报错；
- 否则转字符串写入。

---

## 11. 模型列表

`listClaudeModels(baseUrl, apiKey, authMode, customHeaders)`：

- 候选地址由 `modelsUrlCandidates(baseUrl)` 生成并按顺序尝试：
  - 根地址：`GET <baseUrl>/v1/models?limit=1000`、`GET <baseUrl>/models?limit=1000`；
  - 已带 `/v1`：只请求 `/models?limit=1000`，不重复拼；
  - 误粘贴完整接口地址（`/v1/messages`、`/v1/chat/completions` 等）时先还原成根路径，保留 `/anthropic` 等网关前缀；
  - 路径以 `/anthropic` 结尾时再回退到去掉 `/anthropic` 的父路径 `/v1/models` 与 `/models`；
  - 忽略查询串与锚点；空 Base URL 用官方 `https://api.anthropic.com`；拒绝非 http(s)；
- 鉴权方式与 CLI 实际请求头一致；`authMode` 未传时按官方 / 自定义 Base URL 推断：
  - `auth-token` → `Authorization: Bearer`
  - `api-key` → `x-api-key`
  - 请求头还带 `accept: application/json`、`anthropic-version: 2023-06-01` 与 `ANTHROPIC_CUSTOM_HEADERS` 解析出的自定义头；
- `apiKeyHelper` 模式返回 `unsupported` 说明，不报错；非 helper 模式缺少 API Key 时报错；
- 15 秒超时（AbortController）；
- 单个候选 404 / 405 或 200 但响应不是合法模型列表时继续尝试下一个地址；
  所有候选都不可用时返回空列表 + `unsupported`（附已尝试路径），界面降级为手动输入模型 ID，不当作配置错误；
- `parseModels` 兼容 `data: [{id, display_name, context_window}]`（也认 `contextWindow`）与 `data: [string]`，解析出 `contextWindow`；
- 去重、过滤空 id；`shared/model-context.ts` 负责 `[1M]` 等上下文后缀的拆分与模型 ID 补齐。

---

## 12. Agent 检测

`agent:detect`（实现位于 `AgentService.listAgentInfos`）：

```ts
const providers = listProviders();
const statuses = await Promise.all(
  providers.map((p) => p.detect().catch(() => ({ installed: false }))),
);
return providers.map((p, i) => ({
  ...p.manifest,
  status: statuses[i],
  ...(p.configInfo?.() ?? { configPath: null, configExists: false }),
}));
```

- provider 按 `manifest.order` 升序并行检测；
- 检测异常视为未安装；
- 返回 manifest + status + 配置路径（含 `configNote`）；
- 推送 `agents:detected`。

Claude 检测：`probeVersion("claude")` 执行 `claude --version`，10 秒超时并解析版本号。

### 12.1 安装、版本检查与升级

- `agent:install:run` → `provider.install(onProgress)`，实时输出经 `agent:install:progress` 推送；
- `agent:upgrade:check` → `provider.checkUpgrade()`，无副作用；
- `agent:upgrade:run` → `provider.upgrade(onProgress)`，过程文本经 `agent:upgrade:progress` 推送；
- 安装 / 升级入口在「Agent 配置」页（`viewMode = agents`）中，不再与员工列表耦合；
- provider 未实现 `install` / `checkUpgrade` / `upgrade` 时 IPC 明确报错，界面不展示对应入口。

---

## 13. 配置迁移

`migration/legacy-assets.ts`：

- 旧 MCP：`~/.novastudio/mcp/*.json` → `~/.claude.json` 顶层 `mcpServers`；
- 旧 Skill：`~/.novastudio/skills/*` → `~/.claude/skills`；
- 旧 Agent 连接：`~/.novastudio/agent-connections` 归档；
- 员工引用从 `library:<slug>` 重映射为 `claude-global:<key>`；
- 迁移后旧目录移到 `~/.novastudio/legacy-assets/<时间戳>`；
- 幂等：旧目录不存在则跳过；
- 冲突（Claude 已有同名）跳过并保留旧数据。

---

## 14. 关键文件索引

| 功能 | 文件 |
|---|---|
| 设置类型 | `src/shared/types/settings.ts` |
| 设置 IPC | `src/main/ipc/handlers/settings.ts` |
| 窗口控制 IPC | `src/main/ipc/handlers/window.ts` |
| 设置弹框 | `src/renderer/components/app/SettingsModal.tsx` |
| 设置面板 | `src/renderer/components/settings/*` |
| 运行设置 store | `src/renderer/hooks/useAppSettings.ts` |
| 主题 hook | `src/renderer/hooks/useTheme.ts` |
| Claude 配置读写 | `src/main/agents/claude/settings.ts` |
| Claude 模型列表 | `src/main/agents/claude/models.ts` |
| 模型上下文后缀 | `src/shared/model-context.ts` |
| Agent 配置 store | `src/renderer/stores/agentSettings.ts` |
| 模型目录（上下文窗口） | `src/renderer/stores/modelCatalog.ts` |
| 配置路径 | `src/main/agents/claude/config.ts` |
| Agent IPC | `src/main/ipc/handlers/agent.ts` |
| 迁移 | `src/main/migration/legacy-assets.ts` |
