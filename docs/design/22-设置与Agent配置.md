# 22 设置与 Agent 配置

## 1. 目的与边界

本层覆盖两类配置：

1. **应用设置**：字号、字体、皮肤、界面语言、默认 Agent / 工作目录、Issues 并发 / 轮询 / 超时、桌面通知；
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
  // 主进程原生 UI（对话框 / 通知 / 菜单）立即跟随新语言；
  // 先确保词典已按需加载，失败时保持现有语言词典可用
  for (const entry of entries) {
    if (entry.key === "language") {
      const locale = normalizeLocale(entry.value);
      await ensureLocaleLoaded(locale).catch(() => {});
      setMainLocale(locale);
    }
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

首次调用枚举系统字体（Windows 走 PowerShell + `InstalledFontCollection`，macOS 走 `system_profiler`，Linux 走 `fc-list`）并缓存；枚举失败时清空缓存以便下次重试，平台不支持或失败时返回空数组，渲染层回退到内置预设。

窗口控制（Windows 自绘标题栏，注册在 `src/main/ipc/handlers/window.ts`）：

```ts
handle("window:minimize", () => { getMainWindow()?.minimize(); return true; });
handle("window:toggleMaximize", () => { /* maximize / unmaximize，返回 { maximized } */ });
handle("window:close", () => { getMainWindow()?.close(); return true; });
handle("window:state", () => ({ maximized: getMainWindow()?.isMaximized() ?? false }));
handle("window:editCommand", ({ command }) => {
  /* 在聚焦的 webContents 上执行 paste / copy / cut / selectAll */
});
```

关闭走 `win.close()`，仍会触发主进程的未保存改动确认；最大化 / 还原状态
通过 `window:maximized` 推送给渲染层，双击拖拽区、Win+↑、贴边分屏都会触发。

---

## 6. 渲染层设置

`components/app/SettingsModal.tsx` 只负责左侧导航与面板切换，内容拆在 `components/settings/`，当前共 5 个分组（`AppearancePanel.tsx` 已不存在，主题与字体拆为两个面板）：

| 分组 | 文件 | 控件 |
|---|---|---|
| 通用 | `GeneralPanel.tsx` | 默认 Agent（已安装 Agent 下拉）、默认工作目录（选择目录 / 清空）、界面语言（`LOCALE_OPTIONS` 下拉）、桌面通知（开关） |
| 主题 | `ThemePanel.tsx` | 皮肤卡片网格（双列缩略预览，点击即切换并高亮当前皮肤） |
| 字体 | `FontPanel.tsx` | 界面字体（Combobox：系统默认 / 等宽 / 系统字体列表，枚举失败回退内置预设，带字体预览）、界面字号、聊天字号（均为 12 / 13 / 14 / 15 / 16px 分段按钮） |
| 关于与更新 | `AboutPanel.tsx` | 品牌区、版本 / 运行时信息（版本、Electron、Chromium、Node.js、系统与架构）、应用更新卡片（检查 / 下载 / 重启安装） |

- 布局统一为 `SettingsPage` + `SettingsCard` + `SettingsRow`（字体 / 字号分段按钮用 `OptionButton`，均定义在 `settings/SettingsLayout.tsx`）：页头说明分组，卡片内按行排列，左侧名称与提示、右侧控件；
- 运行类设置（默认目录、桌面通知、语言）由 `useAppSettingsStore`（`hooks/useAppSettings.ts`）统一读取并乐观更新，失败时回读主进程并提示；切换语言前先按需加载目标词典；
- 皮肤 / 字体 / 字号写入 `useThemeStore`，立即应用并持久化，写主进程失败时回滚界面与缓存并提示；字体候选来自 `settings:fonts`；
- 默认 Agent 读写 chat store 的 `selectedAgentId`（`selectAgent` 持久化 `defaultAgent`）；
- 皮肤切换在「主题」面板（侧栏不再有昼夜按钮）；
- 单次运行超时由主进程内部读取（无界面配置）；
- 更新状态：App 启动时调用 `initUpdaterSync()` 读取初始快照并订阅 `updater:changed`（`useUpdaterStore`），`AboutPanel` 直接读取该 store，不重复订阅；左侧「关于」分组在有可用新版本 / 下载中 / 待安装时显示红点；
- 关于信息来自 `app:info`。

---

## 7. 默认值的使用

| 设置 | 使用位置 |
|---|---|
| `defaultAgent` | 渲染层 `detectAgents` 恢复上次选择（已安装才恢复）、`selectAgent` 写回、Agent 配置页「默认 Agent」开关写回；主进程 `defaultAgentId()`（`agents/default-agent.ts`）：数字员工未显式配置执行器时的执行器、新建团队群的主 Agent 执行器、工作流 `resolveAgentId()`、Issues / 聊天运行时准备；一次性生成 `resolveCompletionProvider` 优先使用（所配置 provider 不支持 `complete` 时报错，未配置时取第一个支持 `complete` 的 provider） |
| `defaultCwd` | `session:create` / `chat-send` / `issue` / 记忆归档 / 周报的路径回退 |
| `theme` | 启动时 `loadSkinSettings`（`useThemeStore`） |
| `fontSize` | `useTheme` 的 `applyFontSize` |
| `chatFontSize` | `useTheme` 的 `applyChatFontSize` |
| `fontFamily` | `useTheme` 的 `applyFontFamily` |
| `agentTimeoutMinutes` | `AgentService.resolveTimeoutMs` + 工作流 `node-executor` 超时计算 |
| `desktopNotifications` | `system/notifications.ts` 通知开关 |
| `language` | 主进程启动 `setMainLocale`；渲染层 `document.documentElement.lang`、日期 / 数字格式化与导出 |

---

# 第二部分：Agent 配置

## 8. 设计原则

Nova 不维护自己的 Agent 接入配置：

- 登录、模型、权限全部复用 `~/.claude`；
- 「Agent 配置」页直接编辑 `~/.claude/settings.json`；
- 修改后显式保存写回（保存按钮或离开确认中选择保存，未保存修改会登记到未保存守卫），主要改 `env`、`permissions.defaultMode` 与顶层 `effortLevel`，另会写 / 删顶层 `apiKeyHelper`；其余 hooks / plugins / statusLine 保留；
- 当前配置页表单只编辑 Base URL、API Key、默认模型、推理档位与默认权限（不再编辑模型别名）；`saveClaudeSettings` 另支持 `provider` / `authMode` / `apiKeyHelper` / `customHeaders` / 网络 / 运行限制 / 云厂商字段，页面不提交时这些键保持原值；
- 旧版 `~/.novastudio/agent-connections` 会在启动时迁移并归档。

---

## 9. 读取视图

`getClaudeSettingsView()` 返回 `AgentSettingsView`，字段映射详见 `09-Claude-Code适配层` 第 7 节。

关键点：

- `apiKey` 优先取 `ANTHROPIC_AUTH_TOKEN`，其次 `ANTHROPIC_API_KEY`；
- `apiKeyHint` 脱敏为 `••••` + 后 4 位（长度 ≤ 4 时整体显示 `••••`）；`hasApiKey` 表示是否存在明文 Key；
- `provider` 由 `CLAUDE_CODE_USE_BEDROCK` / `_VERTEX` / `_FOUNDRY` 推导（`isEnvEnabled`：空串 / `"0"` / `"false"` 视为关闭），互斥，未设置时为 `anthropic`；
- `authMode` 优先级：`apiKeyHelper`（非空） > `AUTH_TOKEN` > `API_KEY`（两者都没有时也返回 `api-key`）；
- 模型 ID 的 `[context]` 后缀拆成 `{ name, context }`（无后缀时 context 为空串）；
- `modelCount` 按基础模型名去重（默认模型 + 四个别名）；`settingsPath` 为当前 `CLAUDE_CONFIG_DIR` 下的 `settings.json`，`exists` 表示文件是否存在。

---

## 10. 保存

`saveClaudeSettings(draft)`：

1. 校验 `agentId` 为 `claude`，读取 `settings.json`（无法解析或顶层不是对象时拒绝写入）；
2. 规范化 Base URL（只接受 http/https，去掉查询串 / 锚点、末尾斜杠与误粘贴的接口后缀）；
3. 写 `ANTHROPIC_BASE_URL` 或删除；
4. 传入 `provider` 时三个开关互斥（同类写 `"1"`，其余删除；`anthropic` 时三个全部删除）；
5. 先清空 `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_API_KEY`；`authMode` 未传时按 Base URL 推断（官方端点 `api-key`，其它 `auth-token`）。最终 `apiKey` 未传时沿用已有 Key，传空串则清除，其它值 trim 后更新；非 `api-key-helper` 且最终 `apiKey` 非空时按落点写回一个：
   - `api-key` → `ANTHROPIC_API_KEY`
   - `auth-token` → `ANTHROPIC_AUTH_TOKEN`
   - `api-key-helper` 模式不写 env；仅当 `draft.authMode` 显式传入且为 `api-key-helper` 时写入顶层 `apiKeyHelper`（必填，否则报错），显式传入非 helper 模式时删除顶层字段；表单不传 `authMode` 时保持现有 `apiKeyHelper` 不动；
6. 默认模型与推理档位：`ANTHROPIC_MODEL`（模型名为空时删除）与顶层 `effortLevel`（取值 `low` / `medium` / `high` / `xhigh` / `max`；`undefined` 保持、空串清除、非法值报错）；模型别名键不编辑也不删除；
7. 自定义请求头 / 网络 / 运行限制 / 云厂商字段（`undefined` 保持原值，空串删除）；
8. `permissions.defaultMode`（保留 `permissions` 里的其它字段）；
9. 原子写回并返回重新读取的视图。

### 10.1 `apiKey` 语义

| 值 | 行为 |
|---|---|
| `undefined` | 保持原值（取当前 `AUTH_TOKEN` 优先的已有 Key） |
| `""` | 清除（两端 env 键都删除） |
| 其他 | 更新（trim 后按 `authMode` 落点写入） |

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

`DEFAULT_PERMISSION_MODE = "bypassPermissions"`（`shared/permission.ts`）。配置页下拉选项由 `getPermissionModeOptions(locale)` 提供：`default` / `auto` / `acceptEdits` / `plan` / `dontAsk` / `bypassPermissions`；若 settings 里读到不在列表中的自定义值，界面会补一条「自定义」选项展示，避免下拉空白。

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
- 去重、过滤空 id；`shared/model-context.ts` 负责 `[1M]` 等上下文后缀的拆分与模型 ID 补齐；
- 当前配置页的模型下拉（`useModelCatalog`）调用 `agent:models:list` 时只传 `baseUrl` 与 `apiKey`，不传 `authMode` / `customHeaders`，因此按服务端规则由 Base URL 推断鉴权头且不附带自定义请求头；远端列表与当前已配置模型名合并展示，接入点（已落盘的 Base URL / API Key）变化或打开下拉时刷新。

**非 Claude Agent 的模型列表**：`agent:models:list` 对非 Claude 的 `agentId` 改为调用 `provider.listModels()`（未实现该能力才报 `unsupportedListModels`）。DeepSeek Harness 返回内置 deepseek-official 官方目录 + 桌面客户端 `llm-pi-ai` providers 配置的模型 + 当前默认模型，模型条目可带 `reasoningEfforts`（支持档位子集；缺省未知 / 空数组不支持），见 `28-DeepSeek-Harness适配层` §5。员工运行时页签与聊天模型选择器都消费该列表（模型选择器在 `agent:settings:get` 返回 `null` 时直接传空接入点调用 `agent:models:list`）。

---

## 12. Agent 配置页

入口为「Agent 配置」页（`viewMode = "agents"`，组件 `components/agents/AgentsView/`）。左侧为 Agent 列表（`manifest.order` 排序：Claude Code、DeepSeek Harness；默认 Agent 条目带「默认」徽标）；右侧按「选中 Agent 是否为 Claude」「是否已安装」切换：

- **页头**：Claude 可编辑，提供检测 / 放弃修改 / 保存修改 / 重新读取与保存状态；非 Claude Agent 为只读，隐藏保存 / 放弃 / 刷新，页头只显示当前默认 Agent 是谁（`默认 Agent  <名字>`）与「已同步 / 已安装」徽标；
- **自动检测**：进入页面时若 Agent 列表为空或没有任何已安装的 Agent，自动触发一次 `detectAgents()`；检测进行中且尚无已安装结果时显示「检测中…」占位（`agents.status.detecting`），避免启动后误显示「未安装」需要手动重新检测；
- **未安装**：只渲染 `AgentInstallView`（一键安装、实时输出、重新检测、手动安装命令复制 / 文档提示），不出现任何配置项；
- **已安装且为 Claude**：顶部 `AgentStatusCard` 概览端点（官方 / 自定义）、API Key 是否配置、默认模型、权限模式、推理档位，卡内提供「默认 Agent」开关（打开写入 `settings.defaultAgent`；关闭清空设置并回退到列表第一个执行器）；下方锚点导航 + `SettingsSections` 的 5 个分区：

| 分区 | 内容 |
|---|---|
| 连接配置 | Base URL、API Key（password 输入 + 显隐开关，placeholder 提示是否已配置） |
| 默认模型 | 模型名 Combobox + 上下文后缀 Select（默认 / 200K / 1M，当前配置的其它后缀自动追加）；推理档位 Select（默认 / low / medium / high / xhigh / max）；新会话未在输入栏单独选择模型或档位时生效，写入 `ANTHROPIC_MODEL` 与 `effortLevel` |
| 默认权限 | `permissions.defaultMode` 下拉，选项来自 `shared/permission.ts` 的 `getPermissionModeOptions`（含说明文案）；非预设值补自定义项 |
| 配置文件 | 展示 `settings.json` 路径与是否存在，提供「打开配置目录」（`agent:openConfigDir`） |
| 版本升级 | 当前版本 / 最新版本、状态文案、检查更新（选中且已安装时自动检查）、执行升级、实时输出日志（最多保留最近 12KB 文本）；已确认最新时禁用升级按钮 |

- 模型别名（`ANTHROPIC_DEFAULT_*_MODEL` / `_MODEL_NAME`）不提供编辑：Nova 会话的模型来源只有手选完整模型 ID（`--model`）或默认模型（`ANTHROPIC_MODEL`），别名仅在直接使用 `claude` CLI 时可能生效；保存配置时不修改、不删除本机已有的别名键，读取视图仍保留它们用于运行配置展示与上下文后缀补齐；
- **已安装且非 Claude（只读信息窗 `AgentReadonlyPane`）**：状态卡（含「默认 Agent」开关与「默认」标记、已支持能力 / 暂不支持指标：如 DeepSeek Harness 支持会话恢复 / 会话清理，暂不支持技能 / MCP 注入）+ 「本机配置」区（配置路径 / 是否存在 / 配置说明 + 打开配置目录 `agent:openConfigDir`）+ 「运行配置摘要」区（`agent:runtimeConfig` → `provider.describeRuntimeConfig()`，未实现返回空对象）；
- **显式保存**：表单修改不即时落盘；点击保存或离开确认中选择保存才调用 `agent:settings:save`，保存前若本次会清空已有 API Key / 默认模型 / 推理档位会弹确认框；未保存修改通过 `useUnsavedGuard` 登记；保存后把新视图写回 `useAgentSettingsStore`（`agent:settings:get` 对非 Claude 返回 `null`，store 不写缓存也不当作错误），读取 / 保存失败时展示错误并可重新读取；
- **上下文后缀**：表单中模型名与上下文分开编辑，保存时拼成 `name[context]`；读取时再拆回 `{ name, context }`；聊天模型选择补齐上下文只对 1M 配置补 `[1m]`（`shared/model-context.ts`）。

---

## 13. Agent 检测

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
- 推送 `agents:detected`；
- **在途单飞**：并发调用共享同一次探测 Promise（完成后立刻清空），避免启动期 StrictMode 双挂载 / 页面自动检测同时拉起多组 CLI 版本探测被误判「未安装」；手动「检测 Agent」仍会重新探测。

Claude 检测：`probeVersion("claude")`（执行 `claude --version`；单次 20 秒超时，超时类瞬时失败间隔 600ms 重试一次，详见 08 §8）；已安装时后台预热 `--forward-subagent-text` 与 `--system-prompt-snapshot off` 的能力探测（`claude/features.ts`）。DeepSeek Harness 检测：`probeVersion("dsh")`（同规则）。

### 13.1 安装、版本检查与升级

- `agent:install:run` → `provider.install(onProgress)`，实时输出经 `agent:install:progress` 推送；
- `agent:upgrade:check` → `provider.checkUpgrade()`，无副作用；
- `agent:upgrade:run` → `provider.upgrade(onProgress)`，过程文本经 `agent:upgrade:progress` 推送；
- 安装 / 升级入口在「Agent 配置」页（`viewMode = agents`）中，不再与员工列表耦合；
- 上述 IPC 通道名与 `src/shared/contracts/ipc.ts`、`renderer/lib/ipc.ts` 中的调用一致；provider 未实现 `install` / `checkUpgrade` / `upgrade` 时 IPC 明确报错（当前界面按选中 Agent 的安装状态展示安装引导 / 升级分区，不额外做能力隐藏）。

---

## 14. 配置迁移

`migration/legacy-assets.ts`：

- 旧 MCP：`~/.novastudio/mcp/*.json` → Claude 用户配置顶层 `mcpServers`（`$CLAUDE_CONFIG_DIR/.claude.json` 或 `~/.claude.json`）；
- 旧 Skill：`~/.novastudio/skills/*` → `~/.claude/skills`（`claudeSkillsDir()`，遵循 `CLAUDE_CONFIG_DIR`）；
- 旧 Agent 连接：`~/.novastudio/agent-connections` 归档；
- 员工引用从 `library:<slug>` 重映射为 `claude-global:<key>`；
- 迁移后旧目录移到 `~/.novastudio/legacy-assets/<时间戳>`；
- 幂等：旧目录不存在则跳过；归档失败时保留原目录，下次启动重试；
- 冲突（Claude 已有同名）跳过并保留旧数据。

---

## 15. 关键文件索引

| 功能 | 文件 |
|---|---|
| 设置类型 | `src/shared/types/settings.ts` |
| 设置 IPC | `src/main/ipc/handlers/settings.ts` |
| 窗口控制 IPC | `src/main/ipc/handlers/window.ts` |
| 设置弹框 | `src/renderer/components/app/SettingsModal.tsx` |
| 设置面板 | `src/renderer/components/settings/{General,Theme,Font,About}Panel.tsx` |
| 设置面板布局 | `src/renderer/components/settings/SettingsLayout.tsx` |
| 运行设置 store | `src/renderer/hooks/useAppSettings.ts` |
| 主题 hook | `src/renderer/hooks/useTheme.ts` |
| 字体枚举 | `src/main/system/fonts.ts` |
| Claude 配置读写 | `src/main/agents/claude/settings.ts` |
| Claude 模型列表 | `src/main/agents/claude/models.ts` |
| Claude 版本升级 | `src/main/agents/claude/upgrade.ts` |
| 模型上下文后缀 | `src/shared/model-context.ts` |
| 权限模式定义 | `src/shared/permission.ts` |
| Agent 配置页 | `src/renderer/components/agents/AgentsView/{index,SettingsSections,AgentInstallView,AgentReadonlyPane,AgentStatusCard,AgentsPageHeader,AgentListPane}.tsx` |
| Agent 配置 hooks | `src/renderer/components/agents/{useAgentInstall,useAgentUpgrade}.ts`、`AgentsView/useModelCatalog.ts` |
| Agent 配置 store | `src/renderer/stores/agentSettings.ts` |
| 默认 Agent 执行器 | `src/main/agents/default-agent.ts` |
| 推理档位定义 | `src/shared/effort.ts` |
| DeepSeek Harness 模型目录 | `src/main/agents/dsh/models.ts` |
| 模型目录（上下文窗口） | `src/renderer/stores/modelCatalog.ts` |
| 配置路径 | `src/main/agents/claude/config.ts` |
| Agent IPC | `src/main/ipc/handlers/agent.ts` |
| 迁移 | `src/main/migration/legacy-assets.ts` |
