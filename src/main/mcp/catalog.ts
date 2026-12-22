/**
 * MCP 服务资产
 *
 * Nova 不再维护自己的 MCP 库。所有 MCP 定义统一存放在 Claude Code 的用户配置
 * `~/.claude.json` 的顶层 `mcpServers` 中：
 * - Nova 新增 / 修改 / 删除都直接读写这份配置；
 * - Claude Code 终端和 Nova 共用同一套 MCP；
 * - `~/.claude.json` 里已有的条目都可以在 Nova 中编辑，保存时直接写回该文件；
 * - 只扫描用户级顶层 `mcpServers`；项目级 local scope 与项目 `.mcp.json`
 *   属于具体工作区，不纳入 Nova 的 MCP 库。
 */

import { existsSync } from "fs";
import { readFile, stat } from "fs/promises";
import { formatKeyValue, parseKeyValueLines } from "../../shared/mcp";
import type {
  McpImportResult,
  McpServerAsset,
  McpServerDraft,
  McpSource,
  McpWriteResult,
} from "../../shared/types";
import {
  hasLiteralSecrets,
  normalizeTransport,
  parseDefinitionInput,
  parseServerObject,
  validate,
  type ParsedServer,
} from "./definition";
import { getDbContext } from "../db/default-context";
import { listDigitalEmployees, updateEmployeeBindings } from "../db/repositories/employees";
import { createCachedList } from "../utils/cached-list";
import { stripAssetOrigin } from "../employees/assets";
import {
  claudeUserConfigPath,
  readClaudeMcpServers,
  writeClaudeMcpServers,
} from "../agents/claude/config";
import { errorMessage } from "../../shared/error";
import { asString } from "../../shared/json";
import { t } from "../i18n";

/** 单文件 / 配置读取上限，防止异常文件拖垮主进程 */
const MAX_JSON_BYTES = 5_000_000;

const SOURCE: McpSource = "claude-global";

// ============================================================================
// 扫描
// ============================================================================

function toAsset(
  parsed: ParsedServer,
  input: {
    id: string;
    slug: string;
    path: string;
    definition: Record<string, unknown>;
    updatedAt: number;
  },
): McpServerAsset {
  const problems = validate(parsed);
  return {
    id: input.id,
    slug: input.slug,
    name: parsed.name,
    description: parsed.description,
    transport: parsed.transport,
    command: parsed.command,
    args: parsed.args,
    env: parsed.env,
    url: parsed.url,
    headers: parsed.headers,
    path: input.path,
    source: SOURCE,
    definition: input.definition,
    hasSecrets: hasLiteralSecrets(parsed.env, parsed.headers),
    valid: problems.length === 0,
    problems,
    updatedAt: input.updatedAt,
  };
}

/** 从一份 Claude 配置对象的 mcpServers 里生成资产 */
function serversFromConfig(
  config: unknown,
  input: {
    idPrefix: string;
    path: string;
    updatedAt: number;
  },
): McpServerAsset[] {
  const servers =
    config && typeof config === "object"
      ? (config as { mcpServers?: unknown }).mcpServers
      : null;
  if (!servers || typeof servers !== "object" || Array.isArray(servers)) {
    return [];
  }

  return Object.entries(servers as Record<string, unknown>).map(([name, raw]) =>
    toAsset(parseServerObject(raw, name), {
      id: `${input.idPrefix}:${name}`,
      slug: name,
      path: input.path,
      definition:
        raw && typeof raw === "object" && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {},
      updatedAt: input.updatedAt,
    }),
  );
}

/**
 * 扫描 Claude 用户级 MCP 配置：只读取 `~/.claude.json` 顶层的 mcpServers。
 *
 * 项目级 local scope（projects[<dir>].mcpServers）与项目 `.mcp.json` 属于
 * 具体工作区，不纳入 Nova 的全局 MCP 库。
 */
async function scanClaudeConfigs(): Promise<McpServerAsset[]> {
  const configPath = claudeUserConfigPath();
  if (!existsSync(configPath)) return [];

  let info;
  let data: unknown;
  try {
    info = await stat(configPath);
    if (info.size > MAX_JSON_BYTES) return [];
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

/**
 * MCP 目录缓存。
 *
 * 读取 ~/.claude.json 并解析全部服务；资产页 / 员工绑定 / @ 提及都会调用，
 * TTL 内复用结果，写操作后主动失效。
 */
const MCP_CACHE_TTL_MS = 3000;
const mcpCache = createCachedList(MCP_CACHE_TTL_MS, scanMcpServers);

function invalidateMcpCache(): void {
  mcpCache.invalidate();
}

/** 聚合扫描，按名称排序 */
async function scanMcpServers(): Promise<McpServerAsset[]> {
  const all = await scanClaudeConfigs();
  return all.sort((a, b) => a.slug.localeCompare(b.slug));
}

export function listMcpServers(): Promise<McpServerAsset[]> {
  return mcpCache.get();
}

export async function getMcpServer(id: string): Promise<McpServerAsset | null> {
  return (await listMcpServers()).find((server) => server.id === id) ?? null;
}

// ============================================================================
// 新建 / 更新 / 删除
// ============================================================================

function draftToParsed(draft: McpServerDraft): ParsedServer {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    transport: normalizeTransport(draft.transport, draft.url),
    command: draft.command.trim(),
    args: draft.args
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
    env: parseKeyValueLines(draft.env),
    url: draft.url.trim(),
    headers: parseKeyValueLines(draft.headers),
  };
}

/** 把解析后的服务转换成 Claude mcpServers 的原生结构 */
function toClaudeServer(parsed: ParsedServer): Record<string, unknown> {
  if (parsed.transport === "stdio") {
    return {
      command: parsed.command,
      args: parsed.args,
      env: parsed.env,
    };
  }
  return {
    type: parsed.transport,
    url: parsed.url,
    headers: parsed.headers,
  };
}

/** 保存后重建资产对象：id / path 等固定字段只写一份 */
function savedAsset(
  name: string,
  parsed: ParsedServer,
  definition: Record<string, unknown>,
): McpServerAsset {
  return toAsset(parsed, {
    id: `${SOURCE}:${name}`,
    slug: name,
    path: claudeUserConfigPath(),
    definition,
    updatedAt: Date.now(),
  });
}

/**
 * 把单个条目写回 `~/.claude.json`。
 *
 * `oldName` 为 null 表示新建；改名时同步迁移数字员工的引用。
 * 新建与编辑共用同一套重名判断 / 写入逻辑，避免两处实现漂移。
 */
function commitMcpServer(
  oldName: string | null,
  newName: string,
  value: Record<string, unknown>,
): { ok: true } | { ok: false; error: string } {
  const servers = readClaudeMcpServers();
  const renamed = oldName !== null && oldName !== newName;

  if (oldName !== newName && Object.prototype.hasOwnProperty.call(servers, newName)) {
    return { ok: false, error: t("assets.mcp.err.duplicate", { name: newName }) };
  }

  try {
    if (renamed) delete servers[oldName];
    servers[newName] = value;
    writeClaudeMcpServers(servers);
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }

  if (renamed) remapEmployeeMcpRefs(oldName, newName);
  return { ok: true };
}

/**
 * 用已知的目录快照完成一次保存。
 *
 * 导入多个服务时复用同一份 `all`，避免每条都全量扫描。
 * 所有写入都落到 `~/.claude.json` 顶层 mcpServers。
 */
async function saveWithCatalog(
  id: string | null,
  draft: McpServerDraft,
  all: McpServerAsset[],
): Promise<McpWriteResult> {
  const parsed = draftToParsed(draft);
  const problems = validate(parsed);
  if (problems.length > 0) {
    return { ok: false, error: problems.join(t("assets.listSeparator")) };
  }

  let oldName: string | null = null;

  if (id) {
    const existing = all.find((server) => server.id === id);
    if (!existing) return { ok: false, error: t("assets.mcp.err.notFound") };
    oldName = existing.slug;
  }

  const definition = toClaudeServer(parsed);
  const written = commitMcpServer(oldName, parsed.name, definition);
  if (!written.ok) return written;

  return {
    ok: true,
    asset: savedAsset(parsed.name, parsed, definition),
  };
}

/** MCP 重命名后，把员工里对旧服务名的引用同步到新名字 */
function remapEmployeeMcpRefs(oldName: string, newName: string): void {
  for (const employee of listDigitalEmployees(getDbContext())) {
    let changed = false;
    const next = employee.mcpServers.map((ref) => {
      const key = stripAssetOrigin(ref.assetId || ref.name);
      if (key !== oldName) return ref;
      changed = true;
      return { ...ref, assetId: `${SOURCE}:${newName}`, name: newName };
    });
    if (!changed) continue;
    updateEmployeeBindings(getDbContext(), 
      employee.id,
      JSON.stringify(next),
      JSON.stringify(employee.skills),
    );
  }
}

export async function saveMcpServer(
  id: string | null,
  draft: McpServerDraft,
): Promise<McpWriteResult> {
  const result = await saveWithCatalog(id, draft, await listMcpServers());
  if (result.ok) invalidateMcpCache();
  return result;
}

/**
 * 按原始 JSON 保存单个服务定义。
 *
 * 详情页直接编辑 `mcpServers[name]` 的值，不做字段拆解：
 * 用户写什么，配置里就存什么。服务名（即 mcpServers 的 key）单独传入，
 * 改名时同步迁移员工引用。
 */
export async function saveMcpDefinition(
  id: string | null,
  name: string,
  definition: string,
): Promise<McpWriteResult> {
  const input = parseDefinitionInput(name, definition);
  if (!input.ok) return input;
  const { parsed, raw: value } = input;
  const trimmedName = name.trim();

  let oldName: string | null = null;

  if (id) {
    const existing = await getMcpServer(id);
    if (!existing) return { ok: false, error: t("assets.mcp.err.notFound") };
    oldName = existing.slug;
  }

  const written = commitMcpServer(oldName, trimmedName, value);
  if (!written.ok) return written;

  invalidateMcpCache();
  return {
    ok: true,
    asset: savedAsset(trimmedName, parsed, value),
  };
}

/** MCP 服务被删除后，把员工里对它的引用一并移除，避免留下失效绑定 */
function dropEmployeeMcpRefs(name: string): void {
  for (const employee of listDigitalEmployees(getDbContext())) {
    const next = employee.mcpServers.filter((ref) => {
      const key = stripAssetOrigin(ref.assetId || ref.name);
      return key !== name;
    });
    if (next.length === employee.mcpServers.length) continue;
    updateEmployeeBindings(getDbContext(), 
      employee.id,
      JSON.stringify(next),
      JSON.stringify(employee.skills),
    );
  }
}

export async function deleteMcpServer(id: string): Promise<boolean> {
  const asset = await getMcpServer(id);
  if (!asset) return false;

  try {
    const servers = readClaudeMcpServers();
    delete servers[asset.slug];
    writeClaudeMcpServers(servers);
  } catch {
    return false;
  }

  dropEmployeeMcpRefs(asset.slug);
  invalidateMcpCache();
  return true;
}

// ============================================================================
// 导入
// ============================================================================

/** 把常见 JSON 形状拆成「名字 → 配置」列表 */
function collectImportEntries(raw: unknown): Array<[string, unknown]> {
  if (Array.isArray(raw)) {
    return raw.map((item, index) => {
      const value =
        item && typeof item === "object"
          ? (item as Record<string, unknown>)
          : {};
      return [asString(value.name) || `mcp-${index + 1}`, item];
    });
  }

  if (!raw || typeof raw !== "object") return [];

  const value = raw as Record<string, unknown>;
  if (
    value.mcpServers &&
    typeof value.mcpServers === "object" &&
    !Array.isArray(value.mcpServers)
  ) {
    return Object.entries(value.mcpServers as Record<string, unknown>);
  }

  return [[asString(value.name) || "mcp-server", raw]];
}

export async function importMcpServers(json: string): Promise<McpImportResult> {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (err) {
    return {
      ok: false,
      imported: [],
      error: t("assets.mcp.err.jsonParse", { error: errorMessage(err) }),
    };
  }

  const entries = collectImportEntries(raw);
  if (entries.length === 0) {
    return {
      ok: false,
      imported: [],
      error: t("assets.mcp.err.noImportable"),
    };
  }

  const imported: McpServerAsset[] = [];
  const errors: string[] = [];

  // 一次扫描，后续逐条在内存快照上做重名判断
  const all = [...(await listMcpServers())];
  for (const [name, config] of entries) {
    const parsed = parseServerObject(config, name);
    const result = await saveWithCatalog(
      null,
      {
        name: parsed.name,
        description: parsed.description,
        transport: parsed.transport,
        command: parsed.command,
        args: parsed.args.join("\n"),
        env: formatKeyValue(parsed.env),
        url: parsed.url,
        headers: formatKeyValue(parsed.headers),
      },
      all,
    );
    if (result.ok) {
      imported.push(result.asset);
      all.push(result.asset);
    } else {
      errors.push(
        t("assets.mcp.err.entry", { name: parsed.name, error: result.error }),
      );
    }
  }

  if (imported.length === 0) {
    return {
      ok: false,
      imported: [],
      error: errors.join(t("assets.listSeparator")) || t("common.importFailed"),
    };
  }

  invalidateMcpCache();
  return {
    ok: true,
    imported,
    ...(errors.length > 0
      ? {
          error: t("assets.mcp.err.partial", {
            errors: errors.join(t("assets.listSeparator")),
          }),
        }
      : {}),
  };
}

export async function importMcpFromPath(
  filePath: string,
): Promise<McpImportResult> {
  let content: string;
  try {
    const info = await stat(filePath);
    if (info.size > MAX_JSON_BYTES) {
      return { ok: false, imported: [], error: t("assets.mcp.err.fileTooLarge") };
    }
    content = await readFile(filePath, "utf8");
  } catch (err) {
    return {
      ok: false,
      imported: [],
      error: errorMessage(err),
    };
  }
  return importMcpServers(content);
}
