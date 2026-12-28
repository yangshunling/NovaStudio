/**
 * Claude 本机 settings.json 的读取 / 编辑
 *
 * 「Agent 平台」直接编辑这份文件，Claude CLI 与 Nova 共用同一套配置：
 * - env.ANTHROPIC_BASE_URL / AUTH_TOKEN / API_KEY
 * - env.ANTHROPIC_MODEL（ANTHROPIC_DEFAULT_*_MODEL 别名只读，原样保留）
 * - permissions.defaultMode（作为 Nova 新会话与工作流节点的默认值；
 *   会话工具栏可以按会话覆盖，覆盖值通过 --permission-mode 显式传入，
 *   不再写回本文件）
 *
 * 写入时只改上述键，保留 settings.json 里的其它内容（hooks / plugins / statusLine 等）。
 */

import { existsSync, readFileSync } from "fs";
import { writeJsonFileAtomicSync } from "../../utils/fs";
import {
  AGENT_MODEL_ALIASES,
  type AgentAuthMode,
  type AgentModelAlias,
  type AgentModelEntry,
  type AgentSettingsDraft,
  type AgentSettingsView,
} from "../../../shared/contracts/agent";
import {
  claudeSettingsPath,
  isOfficialBaseUrl,
  stripApiEndpoint,
} from "./config";
import { formatModelEntry } from "./models";
import { isEffortLevel } from "../../../shared/effort";
import { errorMessage } from "../../../shared/error";
import { DEFAULT_PERMISSION_MODE } from "../../../shared/permission";
import { t } from "../../i18n";

const ALIASES = AGENT_MODEL_ALIASES;

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(t("agents.error.baseUrlInvalid"));
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(t("agents.error.baseUrlProtocol"));
  }
  // 清掉查询串 / 锚点，并还原误粘贴的完整接口地址
  // （Claude CLI 会自己在根地址后拼 /v1/messages）
  parsed.search = "";
  parsed.hash = "";
  const path = stripApiEndpoint(parsed.pathname);
  return `${parsed.origin}${path === "/" ? "" : path}`;
}

function normalizePermissionMode(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    return DEFAULT_PERMISSION_MODE;
  }
  const trimmed = value.trim();
  // settings 里手动模式叫 default，命令行开关叫 manual
  return trimmed === "manual" ? "default" : trimmed;
}

function maskSecret(secret: string): string {
  if (!secret) return "";
  if (secret.length <= 4) return "••••";
  return `••••${secret.slice(-4)}`;
}

/** 读取 env 里的字符串配置；非字符串一律视为未设置 */
function readEnvString(
  env: Record<string, unknown>,
  key: string,
): string {
  const value = env[key];
  return typeof value === "string" ? value.trim() : "";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * 解析模型 ID：`deepseek-flash[1M]` → { name: "deepseek-flash", context: "1M" }
 *
 * 上下文后缀只是模型 ID 的一部分约定，不是模型名本身。
 */
function parseModelEntry(
  rawModel: unknown,
  rawName: unknown = "",
): AgentModelEntry {
  const model = typeof rawModel === "string" ? rawModel.trim() : "";
  const fallbackName = typeof rawName === "string" ? rawName.trim() : "";

  if (model) {
    const match = /^(.*)\[([^\[\]]+)\]$/.exec(model);
    const name = (match?.[1] ?? model).trim();
    const context = match?.[2]?.trim() ?? "";
    return name
      ? { name, context }
      : { name: fallbackName, context };
  }

  return { name: fallbackName, context: "" };
}

interface SettingsFile {
  settings: Record<string, unknown>;
  exists: boolean;
}

function readSettings(): SettingsFile {
  const path = claudeSettingsPath();
  if (!existsSync(path)) {
    return { settings: {}, exists: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new Error(
      t("agents.error.settingsParseFailed", { error: errorMessage(err) }),
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(t("agents.error.settingsInvalid"));
  }

  return { settings: parsed as Record<string, unknown>, exists: true };
}

function writeSettings(settings: Record<string, unknown>): void {
  const path = claudeSettingsPath();
  writeJsonFileAtomicSync(path, settings);
}

function readEnv(settings: Record<string, unknown>): Record<string, unknown> {
  return asRecord(settings.env);
}

export function getClaudeSettingsView(): AgentSettingsView {
  const { settings, exists } = readSettings();
  const env = readEnv(settings);
  const permissions = asRecord(settings.permissions);

  const authToken = readEnvString(env, "ANTHROPIC_AUTH_TOKEN");
  const apiKeyEnv = readEnvString(env, "ANTHROPIC_API_KEY");
  const apiKey = authToken || apiKeyEnv;

  const apiKeyHelper =
    typeof settings.apiKeyHelper === "string"
      ? settings.apiKeyHelper.trim()
      : "";

  const defaultModel = parseModelEntry(env.ANTHROPIC_MODEL);
  const effortLevel =
    typeof settings.effortLevel === "string" ? settings.effortLevel.trim() : "";

  const modelAliases = Object.fromEntries(
    ALIASES.map((alias) => {
      const upper = alias.toUpperCase();
      return [
        alias,
        parseModelEntry(
          env[`ANTHROPIC_DEFAULT_${upper}_MODEL`],
          env[`ANTHROPIC_DEFAULT_${upper}_MODEL_NAME`],
        ),
      ];
    }),
  ) as Record<AgentModelAlias, AgentModelEntry>;

  const authMode: AgentAuthMode = apiKeyHelper
    ? "api-key-helper"
    : authToken
      ? "auth-token"
      : "api-key";

  return {
    agentId: "claude",
    settingsPath: claudeSettingsPath(),
    exists,
    baseUrl: readEnvString(env, "ANTHROPIC_BASE_URL"),
    apiKey,
    hasApiKey: Boolean(apiKey),
    apiKeyHint: maskSecret(apiKey),
    authMode,
    apiKeyHelper,
    customHeaders: readEnvString(env, "ANTHROPIC_CUSTOM_HEADERS"),
    defaultModel,
    effortLevel,
    modelAliases,
    permissionMode: normalizePermissionMode(permissions.defaultMode),
  };
}

export function saveClaudeSettings(
  draft: AgentSettingsDraft,
): AgentSettingsView {
  if (draft.agentId !== "claude") {
    throw new Error(
      t("agents.error.unsupportedAgentSettings", { agentId: draft.agentId }),
    );
  }

  const { settings } = readSettings();
  const env = readEnv(settings);
  const baseUrl = normalizeBaseUrl(draft.baseUrl);

  if (baseUrl) env.ANTHROPIC_BASE_URL = baseUrl;
  else delete env.ANTHROPIC_BASE_URL;

  // API Key：undefined 保持、"" 清除、其他更新。
  // 落点按 Base URL 推断：官方端点用 x-api-key，兼容网关用 Bearer。
  const existingKey =
    readEnvString(env, "ANTHROPIC_AUTH_TOKEN") ||
    readEnvString(env, "ANTHROPIC_API_KEY");
  const apiKey =
    draft.apiKey === undefined ? existingKey : draft.apiKey.trim();
  const authMode = isOfficialBaseUrl(baseUrl) ? "api-key" : "auth-token";

  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.ANTHROPIC_API_KEY;
  if (apiKey) {
    // ANTHROPIC_API_KEY → 请求头 x-api-key；ANTHROPIC_AUTH_TOKEN → Authorization: Bearer
    env[
      authMode === "auth-token"
        ? "ANTHROPIC_AUTH_TOKEN"
        : "ANTHROPIC_API_KEY"
    ] = apiKey;
  }

  // 默认模型：模型名与上下文分开，保存时重新拼成 model[context]
  const defaultModel = formatModelEntry(draft.defaultModel);
  if (defaultModel) env.ANTHROPIC_MODEL = defaultModel;
  else delete env.ANTHROPIC_MODEL;

  // 推理档位：settings.json 顶层 effortLevel；undefined 保持、"" 清除
  if (draft.effortLevel !== undefined) {
    const effort = draft.effortLevel.trim();
    if (!effort) {
      delete settings.effortLevel;
    } else if (isEffortLevel(effort)) {
      settings.effortLevel = effort;
    } else {
      throw new Error(t("agents.error.effortInvalid", { value: effort }));
    }
  }

  /*
   * 别名槽位（ANTHROPIC_DEFAULT_*_MODEL / _MODEL_NAME）不由 Nova 编辑：
   * 聊天会话的手选模型直接传完整 ID，未手选时走 ANTHROPIC_MODEL，
   * 别名只在用户直接使用 claude CLI 时才可能生效，因此原样保留不动。
   */

  settings.env = env;

  // 默认权限档位（保留 permissions 里的其它字段）
  const permissions = asRecord(settings.permissions);
  permissions.defaultMode = normalizePermissionMode(draft.permissionMode);
  settings.permissions = permissions;

  writeSettings(settings);
  return getClaudeSettingsView();
}
