/**
 * MCP 连接测试
 *
 * 用详情页当前草稿（尚未保存的 mcpServers[name] 定义）实际发起一次 MCP 握手：
 * - stdio：按平台启动命令，走 JSON-RPC over stdio；
 * - http：Streamable HTTP（POST initialize / tools/list）；
 * - sse：旧版 HTTP+SSE（GET 建流拿 endpoint，再 POST 消息，响应从 SSE 回传）。
 *
 * 只验证连接与协议（initialize + tools/list），不执行任何工具。
 * 超时 / 失败时主动结束子进程与请求，避免测试按钮卡住。
 */

import { homedir } from "node:os";
import { errorMessage } from "../../shared/error";
import type { McpTestResult } from "../../shared/types";
import {
  createLineBuffer,
  spawnChild,
  stripAnsi,
  type Transport,
} from "../agents/transport";
import { t } from "../i18n";
import { parseDefinitionInput, type ParsedServer } from "./definition";

/** 单次测试的总超时：npx 首次拉包可能偏慢，给到 20 秒 */
const PROBE_TIMEOUT_MS = 20_000;
/** 工具名预览上限：避免超大工具集把结果塞爆 */
const MAX_TOOL_NAMES = 500;
/** tools/list 最多翻页数，防止服务端 nextCursor 死循环 */
const MAX_TOOL_PAGES = 20;
/** stderr 尾部保留长度 */
const STDERR_TAIL_CHARS = 1500;
/** 单条 SSE / HTTP 响应缓冲上限 */
const MAX_SSE_BUFFER = 2 * 1024 * 1024;

const MCP_PROTOCOL_VERSION = "2025-06-18";
const CLIENT_INFO = { name: "novastudio", version: "1.0.0" };

/** 带用户可读消息的探测错误（已本地化） */
class ProbeError extends Error {}

/** JSON-RPC 错误，保留 code 以便识别 method not found */
class RpcError extends ProbeError {
  readonly code: number | undefined;
  constructor(message: string, code: number | undefined) {
    super(message);
    this.code = code;
  }
}

function rpcError(error: unknown): RpcError {
  const record = isRecord(error) ? error : {};
  const message =
    typeof record.message === "string" && record.message
      ? record.message
      : JSON.stringify(error);
  const code = typeof record.code === "number" ? record.code : undefined;
  return new RpcError(
    t("mcp.test.err.rpc", { message, code: code ?? "—" }),
    code,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function timeoutMessage(): string {
  return t("mcp.test.err.timeout", {
    seconds: Math.round(PROBE_TIMEOUT_MS / 1000),
  });
}

// ============================================================================
// 环境变量占位符
// ============================================================================

const PLACEHOLDER_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** 展开 `${VAR}`；变量未设置时直接报错，避免带着字面量占位符去连 */
function expandTemplate(value: string, field: string): string {
  return value.replace(PLACEHOLDER_RE, (_match, name: string) => {
    const resolved = process.env[name];
    if (resolved === undefined) {
      throw new ProbeError(t("mcp.test.err.missingEnv", { name, field }));
    }
    return resolved;
  });
}

// ============================================================================
// 统一握手流程
// ============================================================================

interface RpcChannel {
  request(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  notify(method: string, params?: Record<string, unknown>): Promise<void>;
  /** HTTP 传输在 initialize 后需要携带协商后的协议版本 */
  setProtocolVersion?(version: string): void;
}

async function fetchTools(
  channel: RpcChannel,
  initResult: Record<string, unknown>,
): Promise<string[]> {
  // 明确声明没有 tools 能力的服务（只暴露 resources / prompts）直接跳过
  const capabilities = isRecord(initResult.capabilities)
    ? initResult.capabilities
    : null;
  if (capabilities && capabilities.tools === undefined) return [];

  const names: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_TOOL_PAGES; page += 1) {
    let result: Record<string, unknown>;
    try {
      result = await channel.request("tools/list", cursor ? { cursor } : {});
    } catch (err) {
      // 未声明 tools 能力且服务端返回 method not found：视为没有工具
      if (!cursor && err instanceof RpcError && err.code === -32601) return names;
      throw err;
    }
    const list = Array.isArray(result.tools) ? result.tools : [];
    for (const item of list) {
      if (isRecord(item) && typeof item.name === "string") names.push(item.name);
    }
    const next = typeof result.nextCursor === "string" ? result.nextCursor : "";
    if (!next || next === cursor) break;
    cursor = next;
  }
  return names;
}

async function handshake(
  channel: RpcChannel,
  startedAt: number,
): Promise<McpTestResult> {
  const init = await channel.request("initialize", {
    protocolVersion: MCP_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: CLIENT_INFO,
  });
  const protocolVersion =
    typeof init.protocolVersion === "string" ? init.protocolVersion : undefined;
  if (protocolVersion) channel.setProtocolVersion?.(protocolVersion);
  await channel.notify("notifications/initialized");

  const tools = await fetchTools(channel, init);
  const serverInfo = isRecord(init.serverInfo) ? init.serverInfo : {};
  const result: McpTestResult = {
    ok: true,
    elapsedMs: Date.now() - startedAt,
    toolCount: tools.length,
    tools: tools.slice(0, MAX_TOOL_NAMES),
  };
  if (typeof serverInfo.name === "string" && serverInfo.name) {
    result.serverName = serverInfo.name;
  }
  if (typeof serverInfo.version === "string" && serverInfo.version) {
    result.serverVersion = serverInfo.version;
  }
  if (protocolVersion) result.protocolVersion = protocolVersion;
  return result;
}

// ============================================================================
// stdio
// ============================================================================

function tailOf(text: string, max = STDERR_TAIL_CHARS): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `…${trimmed.slice(-max)}`;
}

function probeStdio(
  parsed: ParsedServer,
  envOverrides: Record<string, string>,
  startedAt: number,
): Promise<McpTestResult> {
  return new Promise((resolve) => {
    let settled = false;
    let transport: Transport | null = null;
    let nextId = 1;
    let stderr = "";
    const lines = createLineBuffer();
    const pending = new Map<
      number,
      {
        resolve: (value: Record<string, unknown>) => void;
        reject: (error: Error) => void;
      }
    >();

    const settle = (result: McpTestResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        transport?.kill();
      } catch {
        // 进程可能已退出
      }
      resolve(result);
    };

    const fail = (message: string): void => {
      if (settled) return;
      const tail = tailOf(stripAnsi(stderr));
      const error = tail && !message.includes(tail) ? `${message}\n${tail}` : message;
      settle({ ok: false, error, elapsedMs: Date.now() - startedAt });
    };

    const timer = setTimeout(() => fail(timeoutMessage()), PROBE_TIMEOUT_MS);

    const handleMessage = (message: unknown): void => {
      if (!isRecord(message) || typeof message.id !== "number") return;
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error !== undefined) {
        entry.reject(rpcError(message.error));
        return;
      }
      entry.resolve(isRecord(message.result) ? message.result : {});
    };

    const consumeLines = (rawLines: string[]): void => {
      for (const rawLine of rawLines) {
        const line = rawLine.trim();
        if (!line) continue;
        let message: unknown;
        try {
          message = JSON.parse(line);
        } catch {
          // 非协议行（部分服务会把日志写到 stdout）忽略
          continue;
        }
        handleMessage(message);
      }
    };

    transport = spawnChild(
      [parsed.command, ...parsed.args],
      homedir(),
      envOverrides,
      undefined,
      {
        onData(chunk) {
          consumeLines(lines.push(chunk));
        },
        onStderr(chunk) {
          stderr += chunk;
          // 只保留尾部，防止刷屏日志吃内存
          if (stderr.length > STDERR_TAIL_CHARS * 4) {
            stderr = stderr.slice(-STDERR_TAIL_CHARS * 2);
          }
        },
        onExit(code) {
          consumeLines([lines.take()]);
          fail(t("mcp.test.err.exit", { code }));
        },
      },
    );

    const channel: RpcChannel = {
      request(method, params) {
        return new Promise<Record<string, unknown>>((resolve, reject) => {
          if (settled) {
            reject(new ProbeError(t("mcp.test.err.closed")));
            return;
          }
          const id = nextId++;
          pending.set(id, { resolve, reject });
          transport?.write(
            `${JSON.stringify({
              jsonrpc: "2.0",
              id,
              method,
              ...(params ? { params } : {}),
            })}\n`,
          );
        });
      },
      async notify(method, params) {
        if (settled) return;
        transport?.write(
          `${JSON.stringify({
            jsonrpc: "2.0",
            method,
            ...(params ? { params } : {}),
          })}\n`,
        );
      },
    };

    void handshake(channel, startedAt)
      .then((result) => settle(result))
      .catch((err) => fail(errorMessage(err)));
  });
}

// ============================================================================
// HTTP（Streamable HTTP + 旧版 SSE）
// ============================================================================

interface AbortGuard {
  promise: Promise<McpTestResult>;
  signal: AbortSignal;
  settle: (result: McpTestResult) => void;
  isSettled: () => boolean;
}

/** 统一超时与清理：超时后 abort 所有进行中的请求 / 流 */
function startProbe(startedAt: number): AbortGuard {
  const controller = new AbortController();
  let settled = false;
  let resolvePromise!: (result: McpTestResult) => void;
  const promise = new Promise<McpTestResult>((resolve) => {
    resolvePromise = resolve;
  });

  const settle = (result: McpTestResult): void => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    controller.abort();
    resolvePromise(result);
  };

  const timer = setTimeout(
    () =>
      settle({
        ok: false,
        error: timeoutMessage(),
        elapsedMs: Date.now() - startedAt,
      }),
    PROBE_TIMEOUT_MS,
  );

  return {
    promise,
    signal: controller.signal,
    settle,
    isSettled: () => settled,
  };
}

interface SseEvent {
  event: string;
  data: string;
}

function parseSseBlock(block: string): SseEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const index = line.indexOf(":");
    const field = index >= 0 ? line.slice(0, index) : line;
    let value = index >= 0 ? line.slice(index + 1) : "";
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  if (data.length === 0) return null;
  return { event, data: data.join("\n") };
}

async function* iterateSse(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");
      if (buffer.length > MAX_SSE_BUFFER) {
        throw new ProbeError(t("mcp.test.err.responseTooLarge"));
      }
      let index = buffer.indexOf("\n\n");
      while (index >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const event = parseSseBlock(block);
        if (event) yield event;
        index = buffer.indexOf("\n\n");
      }
    }
    buffer = (buffer + decoder.decode()).replace(/\r\n/g, "\n");
    if (buffer.trim()) {
      const event = parseSseBlock(buffer);
      if (event) yield event;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // 流可能已经结束
    }
    reader.releaseLock();
  }
}

/** 从响应消息里取出匹配 id 的 result；error 抛 RpcError，不匹配返回 null */
function readRpcResult(
  message: unknown,
  expectedId: number,
): Record<string, unknown> | null {
  if (!isRecord(message) || message.id !== expectedId) return null;
  if (message.error !== undefined) throw rpcError(message.error);
  return isRecord(message.result) ? message.result : {};
}

function buildHeaders(
  custom: Record<string, string>,
  defaults: Record<string, string>,
): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(custom)) headers.set(key, value);
  for (const [key, value] of Object.entries(defaults)) headers.set(key, value);
  return headers;
}

async function httpError(response: Response): Promise<ProbeError> {
  const detail = (await response.text().catch(() => ""))
    .trim()
    .slice(0, 300);
  return new ProbeError(
    t("mcp.test.err.httpStatus", {
      status: response.status,
      detail: detail || response.statusText,
    }),
  );
}

/** Streamable HTTP：每次 JSON-RPC 消息都是一次 POST，响应可能是 JSON 或 SSE 流 */
async function sendHttpRpc(options: {
  url: string;
  headers: Record<string, string>;
  payload: Record<string, unknown>;
  expectedId: number | null;
  session: { id?: string; protocolVersion?: string };
  signal: AbortSignal;
}): Promise<Record<string, unknown> | null> {
  const { url, headers, payload, expectedId, session, signal } = options;
  const defaults: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (session.id) defaults["mcp-session-id"] = session.id;
  if (session.protocolVersion) {
    defaults["mcp-protocol-version"] = session.protocolVersion;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: buildHeaders(headers, defaults),
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new ProbeError(
      t("mcp.test.err.network", { error: errorMessage(err) }),
    );
  }

  const sessionId = response.headers.get("mcp-session-id");
  if (sessionId) session.id = sessionId;
  if (!response.ok) throw await httpError(response);

  // 通知类请求没有响应体（通常 202 / 204）
  if (expectedId === null) {
    await response.body?.cancel().catch(() => {});
    return null;
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("text/event-stream") && response.body) {
    for await (const event of iterateSse(response.body)) {
      let message: unknown;
      try {
        message = JSON.parse(event.data);
      } catch {
        continue;
      }
      const result = readRpcResult(message, expectedId);
      if (result) return result;
    }
    throw new ProbeError(t("mcp.test.err.noResponse"));
  }

  const text = await response.text();
  if (!text.trim()) throw new ProbeError(t("mcp.test.err.emptyResponse"));
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    throw new ProbeError(
      t("mcp.test.err.protocol", { detail: text.trim().slice(0, 200) }),
    );
  }
  const result = readRpcResult(message, expectedId);
  if (!result) throw new ProbeError(t("mcp.test.err.noResponse"));
  return result;
}

function probeHttp(
  url: string,
  headers: Record<string, string>,
  startedAt: number,
): Promise<McpTestResult> {
  const guard = startProbe(startedAt);
  const session: { id?: string; protocolVersion?: string } = {};
  let nextId = 1;

  const channel: RpcChannel = {
    async request(method, params) {
      const id = nextId++;
      const result = await sendHttpRpc({
        url,
        headers,
        payload: {
          jsonrpc: "2.0",
          id,
          method,
          ...(params ? { params } : {}),
        },
        expectedId: id,
        session,
        signal: guard.signal,
      });
      return result ?? {};
    },
    async notify(method, params) {
      await sendHttpRpc({
        url,
        headers,
        payload: {
          jsonrpc: "2.0",
          method,
          ...(params ? { params } : {}),
        },
        expectedId: null,
        session,
        signal: guard.signal,
      });
    },
    setProtocolVersion(version) {
      session.protocolVersion = version;
    },
  };

  void handshake(channel, startedAt)
    .then((result) => guard.settle(result))
    .catch((err) => {
      guard.settle({
        ok: false,
        error: errorMessage(err),
        elapsedMs: Date.now() - startedAt,
      });
    });
  return guard.promise;
}

/** 旧版 HTTP+SSE 传输：POST 消息到 endpoint，响应通过 SSE 流回传 */
async function postSseMessage(
  endpoint: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>,
  signal: AbortSignal,
): Promise<void> {
  const defaults: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: buildHeaders(headers, defaults),
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new ProbeError(
      t("mcp.test.err.network", { error: errorMessage(err) }),
    );
  }
  if (!response.ok) throw await httpError(response);
  await response.body?.cancel().catch(() => {});
}

function probeSse(
  url: string,
  headers: Record<string, string>,
  startedAt: number,
): Promise<McpTestResult> {
  const guard = startProbe(startedAt);
  const signal = guard.signal;
  let nextId = 1;
  let endpointUrl: string | null = null;
  let resolveEndpoint!: (endpoint: string) => void;
  let rejectEndpoint!: (error: Error) => void;
  const endpointReady = new Promise<string>((resolve, reject) => {
    resolveEndpoint = resolve;
    rejectEndpoint = reject;
  });
  const pending = new Map<
    number,
    {
      resolve: (value: Record<string, unknown>) => void;
      reject: (error: Error) => void;
    }
  >();

  const failAll = (error: Error): void => {
    rejectEndpoint(error);
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };

  // SSE 建流与响应分发在后台持续运行，直到握手完成 / 超时 / 出错
  void (async () => {
    try {
      const requestHeaders = buildHeaders(headers, {
        accept: "text/event-stream",
      });
      let response: Response;
      try {
        response = await fetch(url, {
          method: "GET",
          headers: requestHeaders,
          signal,
        });
      } catch (err) {
        if (signal.aborted) throw err;
        throw new ProbeError(
          t("mcp.test.err.network", { error: errorMessage(err) }),
        );
      }
      if (!response.ok) throw await httpError(response);
      if (!response.body) {
        throw new ProbeError(t("mcp.test.err.emptyResponse"));
      }

      for await (const event of iterateSse(response.body)) {
        if (event.event === "endpoint") {
          if (!endpointUrl) {
            endpointUrl = new URL(event.data.trim(), url).toString();
            resolveEndpoint(endpointUrl);
          }
          continue;
        }
        let message: unknown;
        try {
          message = JSON.parse(event.data);
        } catch {
          continue;
        }
        if (!isRecord(message) || typeof message.id !== "number") continue;
        const entry = pending.get(message.id);
        if (!entry) continue;
        pending.delete(message.id);
        if (message.error !== undefined) entry.reject(rpcError(message.error));
        else entry.resolve(isRecord(message.result) ? message.result : {});
      }
      if (!guard.isSettled()) {
        throw new ProbeError(t("mcp.test.err.closed"));
      }
    } catch (err) {
      if (guard.isSettled()) return;
      const error =
        err instanceof ProbeError
          ? err
          : signal.aborted
            ? new ProbeError(timeoutMessage())
            : new ProbeError(
                t("mcp.test.err.network", { error: errorMessage(err) }),
              );
      failAll(error);
      guard.settle({
        ok: false,
        error: error.message,
        elapsedMs: Date.now() - startedAt,
      });
    }
  })();

  const channel: RpcChannel = {
    async request(method, params) {
      const endpoint = await endpointReady;
      const id = nextId++;
      const promise = new Promise<Record<string, unknown>>((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });
      await postSseMessage(
        endpoint,
        headers,
        { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) },
        signal,
      );
      return promise;
    },
    async notify(method, params) {
      const endpoint = await endpointReady;
      await postSseMessage(
        endpoint,
        headers,
        { jsonrpc: "2.0", method, ...(params ? { params } : {}) },
        signal,
      );
    },
  };

  void handshake(channel, startedAt)
    .then((result) => guard.settle(result))
    .catch((err) => {
      guard.settle({
        ok: false,
        error: errorMessage(err),
        elapsedMs: Date.now() - startedAt,
      });
    });
  return guard.promise;
}

// ============================================================================
// 入口
// ============================================================================

/**
 * 用当前草稿测试 MCP 服务连接。
 * 不读写已保存配置，不修改任何状态；仅做一次握手与工具枚举。
 */
export async function testMcpConnection(
  name: string,
  definition: string,
): Promise<McpTestResult> {
  const startedAt = Date.now();
  const input = parseDefinitionInput(name, definition);
  if (!input.ok) {
    return { ok: false, error: input.error, elapsedMs: Date.now() - startedAt };
  }
  const parsed = input.parsed;

  try {
    if (parsed.transport === "stdio") {
      const command = expandTemplate(parsed.command, "command");
      const args = parsed.args.map((arg, index) =>
        expandTemplate(arg, `args[${index}]`),
      );
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed.env)) {
        env[key] = expandTemplate(value, `env.${key}`);
      }
      return await probeStdio(
        { ...parsed, command, args },
        env,
        startedAt,
      );
    }

    const url = expandTemplate(parsed.url, "url");
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.headers)) {
      headers[key] = expandTemplate(value, `headers.${key}`);
    }
    return parsed.transport === "sse"
      ? await probeSse(url, headers, startedAt)
      : await probeHttp(url, headers, startedAt);
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
      elapsedMs: Date.now() - startedAt,
    };
  }
}
