/**
 * MCP 服务定义解析与校验
 *
 * 从 catalog 抽出，供保存与「测试连接」共用同一套解析 / 校验规则；
 * 不依赖数据库 / Electron，便于单测直接覆盖。
 */

import { errorMessage } from "../../shared/error";
import { asString } from "../../shared/json";
import { splitArgs } from "../../shared/mcp";
import type { McpTransport } from "../../shared/types";
import { t } from "../i18n";

/** 解析后的服务定义（与 mcpServers[name] 的字段一一对应） */
export interface ParsedServer {
  name: string;
  description: string;
  transport: McpTransport;
  command: string;
  args: string[];
  env: Record<string, string>;
  url: string;
  headers: Record<string, string>;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (typeof value === "string") return splitArgs(value);
  return [];
}

function toRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === "string") result[key] = item;
    else if (item != null) result[key] = String(item);
  }
  return result;
}

/**
 * 归一化传输方式。
 *
 * 很多现成配置只写 `url` 不写 `type`（Claude 会按远程 HTTP 处理），
 * 因此有 url 时默认推断为 http；同时兼容常见的类型别名。
 */
export function normalizeTransport(value: unknown, url: string): McpTransport {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (
    raw === "http" ||
    raw === "streamable-http" ||
    raw === "streamablehttp" ||
    raw === "remote"
  ) {
    return "http";
  }
  if (raw === "sse") return "sse";
  if (raw === "stdio" || raw === "local" || raw === "command") return "stdio";
  return url.trim() ? "http" : "stdio";
}

/** 只有名称像密钥的字段才需要按「含字面量密钥」提醒（NODE_ENV 等普通配置不算） */
const SECRET_NAME_PATTERN =
  /(api[-_]?key|token|secret|pass(word|wd)?|credential|cookie|authorization|private[-_]?key|(^|[-_])auth([-_]|$))/i;

/**
 * 是否包含字面量密钥。
 * 字段名像密钥，且值里没有 ${VAR} 占位符（例如 `Bearer ${TOKEN}`）时才提示；
 * 完全字面量的值才标「含密钥」。
 */
export function hasLiteralSecrets(
  env: Record<string, string>,
  headers: Record<string, string>,
): boolean {
  return [...Object.entries(env), ...Object.entries(headers)].some(
    ([key, value]) =>
      SECRET_NAME_PATTERN.test(key) &&
      value.trim() !== "" &&
      !/\$\{[^}]+\}/.test(value),
  );
}

/**
 * 校验服务定义。
 * 返回空数组表示可正常使用；否则 UI 标「需处理」。
 */
export function validate(input: {
  name: string;
  transport: McpTransport;
  command: string;
  url: string;
  env: Record<string, string>;
  headers: Record<string, string>;
}): string[] {
  const problems: string[] = [];
  if (!input.name) {
    problems.push(t("assets.mcp.err.nameEmpty"));
  } else if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(input.name)) {
    problems.push(t("assets.mcp.err.nameInvalid"));
  }

  if (input.transport === "stdio") {
    if (!input.command.trim()) problems.push(t("assets.mcp.err.stdioCommand"));
  } else if (!/^https?:\/\//i.test(input.url.trim())) {
    problems.push(
      t("assets.mcp.err.httpUrl", { transport: input.transport }),
    );
  }

  for (const key of Object.keys(input.env)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      problems.push(t("assets.mcp.err.envKey", { key }));
    }
  }
  for (const key of Object.keys(input.headers)) {
    // HTTP token 允许下划线、点等字符，实际配置里 devops_access_key 这类很常见
    if (!/^[A-Za-z0-9._-]+$/.test(key)) {
      problems.push(t("assets.mcp.err.headerKey", { key }));
    }
  }

  return problems;
}

/**
 * 兼容多种常见写法：
 * - Nova 格式：{ name, description, transport, command, args, env, url, headers }
 * - Claude 格式：{ command, args, env } 或 { type: "http", url, headers }
 */
export function parseServerObject(raw: unknown, fallbackName: string): ParsedServer {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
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

export type ParsedDefinition =
  | { ok: true; parsed: ParsedServer; raw: Record<string, unknown> }
  | { ok: false; error: string };

/**
 * 解析并校验详情页提交的原始 JSON 定义。
 *
 * 保存与测试连接共用这一入口，保证「能测通」与「能保存」的判定口径一致。
 */
export function parseDefinitionInput(
  name: string,
  definition: string,
): ParsedDefinition {
  const trimmedName = name.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(trimmedName)) {
    return { ok: false, error: t("assets.mcp.err.nameInvalid") };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(definition);
  } catch (err) {
    return {
      ok: false,
      error: t("assets.mcp.err.jsonParse", { error: errorMessage(err) }),
    };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: t("assets.mcp.err.definitionObject") };
  }

  const parsed = parseServerObject(raw, trimmedName);
  const problems = validate(parsed);
  if (problems.length > 0) {
    return { ok: false, error: problems.join(t("assets.listSeparator")) };
  }
  return { ok: true, parsed, raw: raw as Record<string, unknown> };
}
