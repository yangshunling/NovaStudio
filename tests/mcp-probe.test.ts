import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

/**
 * MCP 连接测试（probe）集成测试。
 *
 * 用本地 fixture 覆盖三条传输链路：stdio 子进程、Streamable HTTP、旧版 SSE。
 * 不访问外网，不依赖 Electron。
 */
const bundled = await build({
  entryPoints: [
    fileURLToPath(new URL("../src/main/mcp/probe.ts", import.meta.url)),
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});
const probe = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as typeof import("../src/main/mcp/probe.ts");

function definitionOf(value: Record<string, unknown>): string {
  return JSON.stringify(value);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

async function listen(
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    void Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

test("非法定义在发起连接前就被拒绝", async () => {
  const result = await probe.testMcpConnection(
    "bad",
    definitionOf({ type: "http", url: "not-a-url" }),
  );
  assert.equal(result.ok, false);
  assert.ok(result.error && result.error.length > 0);
});

test("stdio：完成握手并列出工具", async () => {
  const dir = await mkdtemp(join(tmpdir(), "nova-mcp-probe-"));
  const script = join(dir, "server.cjs");
  await writeFile(
    script,
    `
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
rl.on("line", (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.method === "initialize") {
    send({ jsonrpc: "2.0", id: msg.id, result: {
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "fixture", version: "1.2.3" },
    }});
  } else if (msg.method === "tools/list") {
    send({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "alpha" }, { name: "beta" }] } });
  }
});
`,
    "utf8",
  );
  try {
    const result = await probe.testMcpConnection(
      "fixture",
      definitionOf({ command: process.execPath, args: [script] }),
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.serverName, "fixture");
    assert.equal(result.serverVersion, "1.2.3");
    assert.equal(result.protocolVersion, "2025-06-18");
    assert.equal(result.toolCount, 2);
    assert.deepEqual(result.tools, ["alpha", "beta"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("stdio：命令无法启动时返回失败原因", async () => {
  const result = await probe.testMcpConnection(
    "missing",
    definitionOf({ command: "nova-definitely-missing-command-xyz", args: [] }),
  );
  assert.equal(result.ok, false);
  assert.ok(result.error && result.error.length > 0);
});

test("Streamable HTTP：握手、会话头透传与工具列表", async () => {
  const server = await listen(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
    if (body.method === "initialize") {
      res.writeHead(200, {
        "content-type": "application/json",
        "mcp-session-id": "sess-1",
      });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: {
            protocolVersion: "2025-06-18",
            capabilities: { tools: {} },
            serverInfo: { name: "http-fixture", version: "0.1.0" },
          },
        }),
      );
      return;
    }
    if (req.headers["mcp-session-id"] !== "sess-1") {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32000, message: "missing session" },
        }),
      );
      return;
    }
    if (body.method === "notifications/initialized") {
      res.writeHead(202).end();
      return;
    }
    if (body.method === "tools/list") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { tools: [{ name: "echo" }, { name: "search" }] },
        }),
      );
      return;
    }
    res.writeHead(404).end();
  });
  try {
    const result = await probe.testMcpConnection(
      "http-fixture",
      definitionOf({ type: "http", url: `${server.baseUrl}/mcp` }),
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.serverName, "http-fixture");
    assert.equal(result.toolCount, 2);
    assert.deepEqual(result.tools, ["echo", "search"]);
  } finally {
    await server.close();
  }
});

test("Streamable HTTP：鉴权失败时透出状态码", async () => {
  const server = await listen((_req, res) => {
    res.writeHead(401, { "content-type": "text/plain" });
    res.end("unauthorized");
  });
  try {
    const result = await probe.testMcpConnection(
      "http-401",
      definitionOf({ type: "http", url: `${server.baseUrl}/mcp` }),
    );
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /401/);
  } finally {
    await server.close();
  }
});

test("旧版 SSE：从 endpoint 事件拿到地址后完成握手", async () => {
  const streams = new Set<ServerResponse>();

  const server = await listen(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/sse") {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
      });
      res.write("event: endpoint\ndata: /messages\n\n");
      streams.add(res);
      req.on("close", () => streams.delete(res));
      return;
    }
    if (req.method === "POST" && url.pathname === "/messages") {
      const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
      res.writeHead(202).end();
      if (typeof body.id !== "number") return;
      let result: Record<string, unknown> | null = null;
      if (body.method === "initialize") {
        result = {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "sse-fixture", version: "2.0.0" },
        };
      } else if (body.method === "tools/list") {
        result = { tools: [{ name: "sse_tool" }] };
      }
      if (!result) return;
      const message = JSON.stringify({ jsonrpc: "2.0", id: body.id, result });
      for (const stream of streams) {
        stream.write(`event: message\ndata: ${message}\n\n`);
      }
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const result = await probe.testMcpConnection(
      "sse-fixture",
      definitionOf({ type: "sse", url: `${server.baseUrl}/sse` }),
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.serverName, "sse-fixture");
    assert.equal(result.protocolVersion, "2024-11-05");
    assert.equal(result.toolCount, 1);
    assert.deepEqual(result.tools, ["sse_tool"]);
  } finally {
    for (const stream of streams) stream.end();
    await server.close();
  }
});
